import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { CEPH_FULL, CEPH_NEARFULL, cephCapacity, maxData, pct } from './cephCapacity.ts';
import { RAM_TIGHT, VCPU_HIGH, computeSizing, formatRatio } from './computeSizing.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import {
  simulateSwitchFailure,
  switchCount,
  switchLetter,
  uplinksOf,
  type FailureEffect,
  type LinkState,
  type Severity,
} from './switchFailure.ts';

/**
 * Failure simulations (PLAN.md v1.6 item 4): a switch, a server, a disk, one cable of a
 * bond, one mesh cable. Each gives the same report, a verdict and its effects worst first,
 * computed from the plan, the compute sizing and the Ceph capacity model. Pure.
 */

export type FailureScenario =
  | { kind: 'switch'; index: number }
  | { kind: 'server'; node: number }
  | { kind: 'disk'; node: number }
  | { kind: 'bond-cable'; node: number; link: string }
  | { kind: 'mesh-cable'; cable: number };

export type Verdict = 'ok' | 'degraded' | 'outage';

export interface FailureSim {
  scenario: FailureScenario;
  verdict: Verdict;
  effects: FailureEffect[];
  /** State of every uplink, cluster-wide (only a switch failure changes these). */
  links: Record<string, LinkState>;
  /** Members left per uplink, cluster-wide. */
  left: Record<string, number>;
}

export const sameScenario = (a: FailureScenario | null | undefined, b: FailureScenario) =>
  a !== null && a !== undefined && JSON.stringify(a) === JSON.stringify(b);

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

function finish(
  scenario: FailureScenario,
  plan: NetworkPlan,
  effects: FailureEffect[],
): FailureSim {
  const links: Record<string, LinkState> = {};
  const left: Record<string, number> = {};
  for (const l of uplinksOf(plan)) {
    links[l.name] = 'up';
    left[l.name] = l.members.length;
  }
  // A lost server, disk or cable always costs redundancy, so it is never better than degraded.
  const verdict: Verdict = effects.some((e) => e.severity === 'critical') ? 'outage' : 'degraded';
  return {
    scenario,
    verdict,
    effects: [...effects].sort((a, b) => RANK[a.severity] - RANK[b.severity]),
    links,
    left,
  };
}

/** Severity of a Ceph fill level after recovery. */
const fillSeverity = (fill: number): Severity =>
  fill >= CEPH_FULL ? 'critical' : fill >= CEPH_NEARFULL ? 'warning' : 'info';

/**
 * The server whose loss hurts most: with Ceph the one with the most raw capacity (ties: the
 * lowest number), else the first. Its name goes on the button.
 */
export function worstServer(config: ProjectConfig): number {
  if (config.storage.primary !== 'ceph') return 1;
  const hosts = cephCapacity(config).hosts;
  return hosts.reduce((best, h) => (h.rawTb > hosts[best - 1]!.rawTb ? h.node : best), 1);
}

export function simulateFailure(
  config: ProjectConfig,
  plan: NetworkPlan,
  scenario: FailureScenario,
  locale: Locale = 'en',
): FailureSim {
  switch (scenario.kind) {
    case 'switch': {
      const sw = simulateSwitchFailure(config, plan, scenario.index, locale);
      return { scenario, verdict: sw.verdict, effects: sw.effects, links: sw.links, left: sw.left };
    }
    case 'server':
      return finish(scenario, plan, serverEffects(config, plan, scenario.node, locale));
    case 'disk':
      return finish(scenario, plan, diskEffects(config, plan, scenario.node, locale));
    case 'bond-cable':
      return finish(scenario, plan, bondCableEffects(config, plan, scenario, locale));
    case 'mesh-cable':
      return finish(scenario, plan, meshCableEffects(config, plan, scenario.cable, locale));
  }
}

function serverEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  locale: Locale,
): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const d = plan.derived;
  const nodes = allNodes(config);
  const host = nodes[node - 1]?.hostname ?? `#${node}`;
  const effects: FailureEffect[] = [];
  const add = (severity: Severity, text: string) => effects.push({ severity, text });
  if (nodes.length === 1) {
    add('critical', t.server.standalone);
    return effects;
  }

  // Quorum: every server has one vote, the QDevice one more.
  const votes = d.expectedVotes - 1;
  const quorate = votes >= d.quorum;
  if (quorate) add('info', t.server.quorumHolds(votes, d.expectedVotes, d.quorum));
  else add('critical', t.server.quorumLost(votes, d.quorum, config.cluster.haRequired));

  // HA restarts the guests elsewhere, if they fit.
  if (quorate) {
    if (config.cluster.haRequired) {
      const s = computeSizing(config);
      const use = s.ramUseAfterFailure;
      if (use === null) add('info', t.server.haUnknown(host));
      else if (use > 1) add('critical', t.server.haNoRoom(host, pct(use)));
      else if (use > RAM_TIGHT) add('warning', t.server.haTight(host, pct(use)));
      else add('info', t.server.haRestarts(host, pct(use)));
      const cpu = s.vcpuRatioAfterFailure;
      if (cpu !== null && cpu > VCPU_HIGH) add('warning', t.server.vcpuHigh(formatRatio(cpu)));
    } else add('warning', t.server.noHa(host));
  }

  // Storage.
  const { primary } = config.storage;
  if (primary === 'ceph') {
    const cap = cephCapacity(config);
    const leftHosts = cap.nodes - 1;
    if (leftHosts >= cap.size) {
      const caps = cap.hosts.map((h) => h.rawTb).toSpliced(node - 1, 1);
      const room = maxData(caps, cap.size);
      if (cap.plannedTb === null || room === 0) add('info', t.server.cephRecovers(host));
      else {
        const fill = cap.plannedTb / room;
        add(fillSeverity(fill), t.server.cephFill(host, pct(fill)));
      }
    } else if (leftHosts >= cap.minSize)
      add('warning', t.server.cephDegraded(host, leftHosts, cap.size));
    else add('critical', t.server.cephStops(leftHosts, cap.minSize));
    // Monitors run on the first three servers.
    if (node <= 3 && cap.nodes >= 3)
      add('info', t.server.monsLeft(Math.min(3, cap.nodes) - 1, Math.min(3, cap.nodes)));
  } else if (primary === 'zfs-replication' && config.cluster.haRequired && quorate)
    add('warning', t.server.zfsReplica(host));

  if (plan.mesh) add('info', t.server.meshCut(host));
  return effects;
}

function diskEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  locale: Locale,
): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const host = allNodes(config)[node - 1]?.hostname ?? `#${node}`;
  const effects: FailureEffect[] = [];
  const add = (severity: Severity, text: string) => effects.push({ severity, text });

  if (config.storage.primary !== 'ceph') {
    // The disk that matters is the boot disk: a mirror keeps running, a single one does not.
    if (config.storage.bootDisk === 'single') {
      add('info', t.disk.bootSingle(host));
      effects.push(...serverEffects(config, plan, node, locale));
    } else add('warning', t.disk.bootMirror(host));
    return effects;
  }

  const cap = cephCapacity(config);
  const h = cap.hosts[node - 1]!;
  add('warning', t.disk.osdDown(host, h.osdsPerNode - 1, h.osdsPerNode));
  if (cap.nodes > cap.size) {
    // Host failure domain with spare hosts: the copies are re-created anywhere else.
    const caps = cap.hosts.map((x) => x.rawTb);
    caps[node - 1] = Math.max(0, caps[node - 1]! - h.osdSizeTb);
    const room = maxData(caps, cap.size);
    if (cap.plannedTb === null || room === 0) add('info', t.disk.recovers);
    else {
      const fill = cap.plannedTb / room;
      add(fillSeverity(fill), t.disk.fill(pct(fill)));
    }
  } else if (h.osdsPerNode > 1) {
    // As many hosts as copies: the lost copies can only move to this host's other disks.
    const room = (h.osdsPerNode - 1) * h.osdSizeTb;
    if (cap.plannedTb === null) add('info', t.disk.recoversHost(host));
    else {
      const fill = cap.plannedTb / room;
      add(fillSeverity(fill), t.disk.fillHost(host, pct(fill)));
    }
  } else add('warning', t.disk.noRoom(host, cap.size - 1, cap.size));
  return effects;
}

function bondCableEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  s: { node: number; link: string },
  locale: Locale,
): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const host = allNodes(config)[s.node - 1]?.hostname ?? `#${s.node}`;
  const link = plan.links.find((l) => l.name === s.link);
  if (!link) return [];
  const total = link.members.length;
  return [
    { severity: 'warning', text: t.cable.bondDegraded(host, link.name, total - 1, total) },
    {
      severity: 'info',
      text: link.bondMode === '802.3ad' ? t.cable.lacp : t.cable.activeBackup,
    },
  ];
}

function meshCableEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  cable: number,
  locale: Locale,
): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const mesh = plan.mesh;
  const c = mesh?.cabling[cable];
  if (!mesh || !c) return [];
  const nodes = allNodes(config);
  const a = nodes[c.a.node - 1]?.hostname ?? `#${c.a.node}`;
  const b = nodes[c.b.node - 1]?.hostname ?? `#${c.b.node}`;
  // A routing protocol finds the way through a third server; static routes and the
  // broadcast bond do not, so the two lose each other on the mesh.
  const reroutes = (mesh.mode === 'frr-openfabric' || mesh.mode === 'frr-ospf') && nodes.length > 2;
  const ceph = config.storage.primary === 'ceph';
  return reroutes
    ? [{ severity: 'warning', text: t.cable.meshRerouted(a, b) }]
    : [{ severity: 'critical', text: ceph ? t.cable.meshCutCeph(a, b) : t.cable.meshCut(a, b) }];
}

/** Whether the scenario exists in this plan (a server, bond or cable it really has). */
export function scenarioFits(
  config: ProjectConfig,
  plan: NetworkPlan,
  s: FailureScenario,
): boolean {
  const n = allNodes(config).length;
  const node = (i: number) => Number.isInteger(i) && i >= 1 && i <= n;
  switch (s.kind) {
    case 'switch':
      return uplinksOf(plan).length > 0 && s.index >= 0 && s.index < switchCount(config);
    case 'server':
    case 'disk':
      return node(s.node);
    case 'bond-cable':
      return (
        node(s.node) &&
        uplinksOf(plan).some((l) => l.name === s.link && l.kind === 'bond' && l.members.length > 1)
      );
    case 'mesh-cable':
      return plan.mesh !== undefined && s.cable >= 0 && s.cable < plan.mesh.cabling.length;
  }
}

export interface FailureOption {
  scenario: FailureScenario;
  label: string;
}

/** The failures to offer for this plan, in the order of the buttons. */
export function failureOptions(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): FailureOption[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const nodes = allNodes(config);
  const out: FailureOption[] = [];
  const swCount = switchCount(config);
  if (uplinksOf(plan).length > 0)
    for (let i = 0; i < swCount; i++)
      out.push({
        scenario: { kind: 'switch', index: i },
        label: swCount === 1 ? t.failsSingle : t.fails(switchLetter(i)),
      });
  const worst = worstServer(config);
  const host = nodes[worst - 1]?.hostname ?? '';
  out.push({ scenario: { kind: 'server', node: worst }, label: t.server.label(host) });
  out.push({
    scenario: { kind: 'disk', node: worst },
    label: config.storage.primary === 'ceph' ? t.disk.labelOsd(host) : t.disk.labelBoot(host),
  });
  for (const l of uplinksOf(plan))
    if (l.kind === 'bond' && l.members.length > 1)
      out.push({
        scenario: { kind: 'bond-cable', node: 1, link: l.name },
        label: t.cable.labelBond(l.name, nodes[0]!.hostname),
      });
  if (plan.mesh && plan.mesh.cabling.length > 0) {
    const c = plan.mesh.cabling[0]!;
    out.push({
      scenario: { kind: 'mesh-cable', cable: 0 },
      label: t.cable.labelMesh(
        nodes[c.a.node - 1]?.hostname ?? '',
        nodes[c.b.node - 1]?.hostname ?? '',
      ),
    });
  }
  return out;
}
