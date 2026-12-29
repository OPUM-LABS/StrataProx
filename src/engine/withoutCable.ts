import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import type { FailureScenario, FailureSim } from './failures.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf, type FailureEffect } from './switchFailure.ts';

/**
 * A port without a cable is no second way, nor is one that goes to the same switch on this server.
 * The simulation goes by the plan of all servers; this adds what else goes down with a switch or a
 * cable on a single one. Pure.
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

/** The simulation with what one server loses, as a cable is not there or goes to another switch. */
export function withoutSpareCables(
  config: ProjectConfig,
  plan: NetworkPlan,
  sim: FailureSim,
  locale: Locale,
): FailureSim {
  const { scenario, lost } = sim;
  const { noCable = {}, nodeSwitches = {} } = config.network;
  if (Object.keys({ ...noCable, ...nodeSwitches }).length === 0) return sim;
  if (!['switch', 'site', 'bond-cable'].includes(scenario.kind)) return sim;
  const t = MESSAGES[locale].engine.topology.failure;
  const more: FailureEffect[] = [];
  const cutOff = [...lost.cutOff];
  for (const { index: node, hostname } of allNodes(config)) {
    const key = String(node);
    if ((!noCable[key] && !nodeSwitches[key]) || lost.servers.includes(node)) continue;
    const own = planForNode(config, node, plan);
    const cabling = switchCabling(config, own, node);
    /** As it is on the others: what the simulation went by. */
    const usual = switchCabling(config, own);
    const fails = failsIn(scenario, node, lost.switches);
    const ways = uplinksOf(own).map((l) => {
      const ports = l.members.map((m, i) => ({
        there: !isWithoutCable(config, node, m.ref),
        left: !fails({ switch: cabling[l.name]?.[i] ?? -1, link: l.name, last: i === l.members.length - 1 }), // prettier-ignore
        planned: !fails({ switch: usual[l.name]?.[i] ?? -1, link: l.name, last: i === l.members.length - 1 }), // prettier-ignore
      }));
      return {
        name: l.name,
        /** In the plan it goes on; for real it does not. */
        planned: ports.some((p) => p.planned),
        /** All of its cables are there: they only go to what fails. */
        whole: ports.every((p) => p.there),
        before: ports.some((p) => p.there),
        after: ports.some((p) => p.there && p.left),
      };
    });
    /** Corosync has another link, which is looked at below; without management the guests run on. */
    const carries = (link: string): FailureEffect['severity'] => {
      const roles = own.assignments.filter((a) => a.link === link).map((a) => a.role);
      if (roles.some((r) => VITAL.includes(r)) || own.bridges.some((b) => b.port === link)) return 'critical'; // prettier-ignore
      return roles.every((r) => r === 'corosync0' || r === 'corosync1') ? 'info' : 'warning';
    };
    for (const w of ways)
      if (w.planned && w.before && !w.after) {
        const severity = carries(w.name);
        const text = (w.whole ? t.allOnIt : t.noSpareCable)(hostname, w.name);
        more.push({ severity, text, ...(severity === 'warning' && { cuts: true as const }) });
      }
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
      more.push({ severity: 'critical', text: (rings.every((w) => w.whole) ? t.ringsOnIt : t.noRingCable)(hostname) }); // prettier-ignore
      if (!known) cutOff.push({ node, why: 'quorum' });
    }
  }
  if (more.length === 0) return sim;
  return {
    ...sim,
    verdict: more.some((e) => e.severity === 'critical')
      ? 'outage'
      : more.some((e) => e.cuts) && ['ok', 'degraded'].includes(sim.verdict)
        ? 'partly'
        : sim.verdict === 'ok'
          ? 'degraded'
          : sim.verdict,
    effects: [...more, ...sim.effects].sort((a, b) => RANK[a.severity] - RANK[b.severity]),
    lost: { ...lost, cutOff },
  };
}
