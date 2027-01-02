// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { qdeviceVotesGone } from './switchNet.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import type { FailureScenario, FailureSim } from './failures.ts';
import { cephCapacity, cephLoss, cephMonitors } from './cephCapacity.ts';
import { hasCeph, planStorages, storageNodes } from '../model/extraStorage.ts';
import { planForNode, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf, type FailureEffect } from './switchFailure.ts';

/**
 * A port without a cable is no second way, nor is one that goes to the same switch on this server.
 * The simulation goes by the plan of all servers; this adds what else goes down with a switch or a
 * cable on a single one, also where it has other ports than the rest. Pure.
 */

const VITAL: readonly TrafficRole[] = ['vm', 'storage', 'cephPublic', 'cephCluster'];
const RANK = { critical: 0, warning: 1, info: 2 } as const;

/** Which ports a failure takes: those on these switches, or the last one of a bond. */
type Fails = (at: { switch: number; link: string; last: boolean }) => boolean;

function failsIn(scenario: FailureScenario, node: number, downSwitches: readonly number[]): Fails {
  if (scenario.kind === 'bond-cable')
    return (p) => scenario.node === node && p.link === scenario.link && p.last;
  return (p) => downSwitches.includes(p.switch);
}

/**
 * What is left of Ceph when servers restart at the same time as others lose their way to it: counted
 * one by one, two monitors out of three seemed to be left where it was one. Null = no Ceph.
 */
function cephBeside(
  config: ProjectConfig,
  plan: NetworkPlan,
  scenario: FailureScenario,
  lost: FailureSim['lost'],
  restarts: readonly number[],
  locale: Locale,
): FailureEffect[] | null {
  const pool = planStorages(config).find((p) => p.kind === 'ceph');
  if (!pool) return null;
  const t = MESSAGES[locale].engine.topology.failure;
  const all = allNodes(config);
  const cut = all
    .filter(({ index: node }) => {
      if (lost.servers.includes(node)) return false;
      const own = planForNode(config, node, plan);
      const link = own.links.find((l) => l.name === own.assignments.find((a) => a.role === 'cephPublic')?.link); // prettier-ignore
      if (!link) return false;
      const to = switchCabling(config, own, node)[link.name];
      const fails = failsIn(scenario, node, lost.switches);
      const end = link.members.findLastIndex((m) => !isWithoutCable(config, node, m.ref));
      const ports = link.members.flatMap((m, i) => (isWithoutCable(config, node, m.ref) ? [] : [fails({ switch: to?.[i] ?? -1, link: link.name, last: i === end })])); // prettier-ignore
      return ports.length > 0 && ports.every(Boolean);
    })
    .map((n) => n.index);
  // Nobody reaches it any more: that is said already.
  if (cut.length + lost.servers.length >= all.length) return null;
  const gone = new Set([...lost.servers, ...cut, ...restarts]);
  const mons = cephMonitors(config);
  const left = mons.filter((n) => !gone.has(n)).length;
  const cap = cephCapacity(config);
  const disks = storageNodes(config, pool).filter((n) => gone.has(n)).length;
  const part = cephLoss(cap.nodes, disks, cap.size, cap.minSize).stopped;
  const names = (list: readonly number[]) =>
    all.filter((n) => list.includes(n.index)).map((n) => n.hostname).join(', '); // prettier-ignore
  const away = cut.filter((n) => !restarts.includes(n));
  const stops = left * 2 <= mons.length || cap.nodes - disks < cap.minSize;
  if (!stops && part === 0)
    return away.length > 0
      ? [{ severity: 'critical', text: t.cephCut(names(away), left, mons.length) }]
      : left < mons.length
        ? [{ severity: 'info', text: t.server.monsLeft(left, mons.length) }]
        : [];
  return [{ severity: 'critical', text: t.cephWithRestart(names(away), names(restarts), left, mons.length, stops) }]; // prettier-ignore
}

/** The simulation with what one server loses, as a cable is not there or goes to another switch. */
export function withoutSpareCables(
  config: ProjectConfig,
  plan: NetworkPlan,
  sim: FailureSim,
  locale: Locale,
): FailureSim {
  const { scenario, lost } = sim;
  const { noCable = {}, nodeSwitches = {}, nodePorts = {} } = config.network;
  if (Object.keys({ ...noCable, ...nodeSwitches, ...nodePorts }).length === 0) return sim;
  if (!['switch', 'site', 'bond-cable'].includes(scenario.kind)) return sim;
  const t = MESSAGES[locale].engine.topology.failure;
  const more: FailureEffect[] = [];
  /** With ports or cables of their own. */
  const differing = new Set<string>();
  const cutOff = [...lost.cutOff];
  const whole = scenario.kind !== 'bond-cable';
  const linkDown = (link: string | undefined) => link !== undefined && sim.links[link] === 'down';
  const roleOn = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  /** On a server with other ports: whether all it carries is said to be down already. */
  const said = (own: NetworkPlan, l: Link): boolean => {
    const roles = own.assignments.filter((a) => a.link === l.name);
    const bridge = l.bridge && plan.links.find((x) => x.bridge === l.bridge)?.name;
    return (
      (roles.length > 0 || bridge !== undefined) &&
      roles.every((a) => linkDown(roleOn(a.role))) &&
      (!bridge || linkDown(bridge))
    );
  };
  let ringsGone = false;
  /** Left alone by Corosync, each with what is said of it. */
  const alone: { node: number; text: string }[] = [];
  /** Of each link, the servers where it goes on with fewer ports. */
  const thinner = new Map<string, string[]>();
  for (const { index: node, hostname } of allNodes(config)) {
    const key = String(node);
    if ((!noCable[key] && !nodeSwitches[key] && !nodePorts[key]) || lost.servers.includes(node)) continue; // prettier-ignore
    const own = planForNode(config, node, plan);
    differing.add(hostname);
    const cabling = switchCabling(config, own, node);
    /** As it is on the others: what the simulation went by. */
    const usual = switchCabling(config, own);
    const fails = failsIn(scenario, node, lost.switches);
    const ways = uplinksOf(own).map((l) => {
      // The cable that fails is one that is there: a port left empty cannot lose anything.
      const end = l.members.findLastIndex((m) => !isWithoutCable(config, node, m.ref));
      const ports = l.members.map((m, i) => ({
        there: !isWithoutCable(config, node, m.ref),
        left: !fails({ switch: cabling[l.name]?.[i] ?? -1, link: l.name, last: i === end }), // prettier-ignore
        planned: !fails({ switch: usual[l.name]?.[i] ?? -1, link: l.name, last: i === l.members.length - 1 }), // prettier-ignore
      }));
      return {
        name: l.name,
        /** In the plan it goes on; for real it does not. */
        planned: whole && nodePorts[key] ? !said(own, l) : ports.some((p) => p.planned),
        /** All of its cables are there: they only go to what fails. */
        whole: ports.every((p) => p.there),
        before: ports.some((p) => p.there),
        after: ports.some((p) => p.there && p.left),
        /** Some of its ports are gone, though none of the others' under that name. */
        fewer: whole && nodePorts[key] !== undefined && sim.links[l.name] !== 'degraded' && ports.some((p) => p.there && !p.left) ? ports.filter((p) => p.there && p.left).length : 0, // prettier-ignore
        thin: ports.some((p) => p.there && p.left) && ports.some((p) => p.there && !p.left),
        of: l.members.length,
        both: l.bondMode !== 'active-backup',
      };
    });
    for (const w of ways)
      if (w.thin) thinner.set(w.name, [...(thinner.get(w.name) ?? []), hostname]);
    /** Corosync has another link, which is looked at below; without management the guests run on. */
    const carries = (link: string): FailureEffect['severity'] => {
      const roles = own.assignments.filter((a) => a.link === link).map((a) => a.role);
      if (roles.some((r) => VITAL.includes(r)) || own.bridges.some((b) => b.port === link)) return 'critical'; // prettier-ignore
      return roles.every((r) => r === 'corosync0' || r === 'corosync1') ? 'info' : 'warning';
    };
    for (const w of ways)
      if (w.planned && w.before && !w.after) {
        const severity = carries(w.name);
        const roles = own.assignments.filter((a) => a.link === w.name).map((a) => a.role);
        const names = MESSAGES[locale].common.labels.trafficRole;
        const vms = own.bridges.some((b) => b.port === w.name) && !roles.includes('vm');
        const loses = [...(vms ? [names.vm] : []), ...roles.map((r) => names[r])];
        // As long as Corosync goes on, HA sees a server that is well and moves nothing.
        const stays = severity === 'critical' && config.cluster.haRequired && !roles.some((r) => /^corosync/.test(r)) && ways.some((x) => x.after && own.assignments.some((a) => a.link === x.name && /^corosync/.test(a.role))); // prettier-ignore
        const text = [(w.whole ? t.allOnIt : t.noSpareCable)(hostname, w.name), loses.length > 0 && t.loses(hostname, loses.join(', ')), stays && t.haStays].filter(Boolean).join(' '); // prettier-ignore
        more.push({ severity, text, ...(severity === 'warning' && { cuts: true as const }) });
      } else if (w.fewer > 0)
        more.push({ severity: 'warning', text: t.degraded(`${hostname} ${w.name}`, w.fewer, w.of, w.both) }); // prettier-ignore
    const rings = (['corosync0', 'corosync1'] as const).flatMap((role) => {
      const link = own.assignments.find((a) => a.role === role)?.link;
      return ways.filter((w) => w.name === link);
    });
    const known = cutOff.some((c) => c.node === node);
    if (
      rings.some((w) => w.planned) &&
      rings.some((w) => w.before) &&
      !rings.some((w) => w.after)
    ) {
      ringsGone = true;
      alone.push({ node, text: (rings.every((w) => w.whole) ? t.ringsOnIt : t.noRingCable)(hostname) }); // prettier-ignore
      if (!known) cutOff.push({ node, why: 'quorum' });
    }
  }
  // Only all of them together tell whether the rest still has the majority: looked at one by one, two
  // servers out of four seemed to be left to a cluster that in truth stood still (round 24).
  const { expectedVotes, quorum } = plan.derived;
  const out = new Set(cutOff.filter((c) => c.why === 'quorum').map((c) => c.node));
  // A QDevice nobody reaches has no vote either: it was called missing, and counted all the same (round 30).
  const votes = expectedVotes - out.size - lost.servers.length - qdeviceVotesGone(config, plan, lost.switches, [...out, ...lost.servers]); // prettier-ignore
  const stands = alone.length > 0 && votes < quorum;
  const ha = config.cluster.haRequired && !stands;
  if (stands) {
    more.unshift({ severity: 'critical', text: t.server.quorumLost(Math.max(0, votes), quorum, config.cluster.haRequired), all: true }); // prettier-ignore
    for (const { index: node } of allNodes(config))
      if (!lost.servers.includes(node) && !cutOff.some((c) => c.node === node))
        cutOff.push({ node, why: 'quorum' });
  }
  if (stands && config.cluster.haRequired) {
    // Each server restarts then, also the one whose Corosync goes on: nobody moves a VM by hand.
    for (const e of more) e.text = e.text.replace(` ${t.haStays}`, '');
    if (hasCeph(config)) more.push({ severity: 'critical', text: t.cephAllRestart });
  }
  for (const { text } of alone)
    // HA does not leave a server alone: it restarts it, and its guests start on the others.
    more.push({ severity: ha ? 'warning' : 'critical', text: `${text}${ha ? ` ${t.haFences}` : ''}`, ...(ha && { restarts: true as const }) }); // prettier-ignore
  // A server that restarts takes its monitor and its Ceph disks along, beside those that are cut off.
  const restarts = ha ? alone.map((a) => a.node) : [];
  const ceph = restarts.length > 0 ? cephBeside(config, plan, scenario, lost, restarts, locale) : null; // prettier-ignore
  if (ceph) more.push(...ceph);
  if (ha && alone.length > 0) more.push({ severity: 'info', text: t.server.quorumHolds(votes, expectedVotes, quorum) }); // prettier-ignore
  // What the plan says of a pair of ports is not true of a server that has it otherwise.
  const hosts = allNodes(config).filter((n) => !lost.servers.includes(n.index)).map((n) => n.hostname); // prettier-ignore
  let changed = false;
  /** The bond has no other cable on this server: that it goes on over one is not true. */
  const bondGone = scenario.kind === 'bond-cable' && more.length > 0;
  const told = (bondGone ? [] : sim.effects).flatMap((e): FailureEffect[] => {
    const l = uplinksOf(plan).find((x) => sim.links[x.name] === 'degraded' && e.text === t.degraded(x.name, sim.left[x.name]!, x.members.length, x.bondMode !== 'active-backup')); // prettier-ignore
    if (!l) return [e];
    const there = hosts.filter((h) => !differing.has(h) || thinner.get(l.name)?.includes(h));
    if (there.length === hosts.length) return [e];
    changed = true;
    return there.length === 0 ? [] : [{ ...e, text: t.degraded(`${l.name} (${there.join(', ')})`, sim.left[l.name]!, l.members.length, l.bondMode !== 'active-backup') }]; // prettier-ignore
  });
  if (more.length === 0) return changed ? { ...sim, effects: told } : sim;
  // Said of all servers, and not true for one of them.
  const wrong = [
    ...(ringsGone ? [t.corosyncOneLeft('').split('.')[0]!.trimEnd()] : []),
    ...(ceph || (stands && config.cluster.haRequired) ? [t.cephCutStops('').split(':')[0]!] : []),
  ];
  const effects = told.filter((e) => !wrong.some((w) => e.text.startsWith(w)));
  return {
    ...sim,
    ...(stands && { everything: true as const }),
    verdict: more.some((e) => e.severity === 'critical')
      ? 'outage'
      : more.some((e) => e.restarts) && ['ok', 'degraded', 'partly'].includes(sim.verdict)
        ? 'restart'
        : more.some((e) => e.cuts) && ['ok', 'degraded'].includes(sim.verdict)
          ? 'partly'
          : sim.verdict === 'ok'
            ? 'degraded'
            : sim.verdict,
    effects: [...more, ...effects].sort((a, b) => RANK[a.severity] - RANK[b.severity]),
    lost: { ...lost, cutOff },
  };
}
