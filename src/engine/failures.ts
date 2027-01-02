// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { storageDualHomed } from './switchFailure.ts';
import { bothHavePorts, hasTwoControllers } from '../model/nasControllers.ts';
import { portsOfDevice } from './devicePorts.ts';
import { linkedPairs, otherSwitch, peerEffects } from './peerFailure.ts';
import { isWithoutCable } from '../model/noCable.ts';
import {
  contentOf,
  disksStay,
  hasCeph,
  holdsDisks,
  isLocal,
  planStorages,
  storageNodes,
  zfsReplication,
} from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  backupRoom,
  extraRoom,
  isMetro,
  twoRoomsInUse,
  qdeviceRoom,
  serversAt,
  siteName,
  siteRoom,
  storageRoom,
  switchRoom,
  nodeCompute,
} from '../model/derive.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { routerEffects } from './router.ts';
import {
  CEPH_FULL,
  CEPH_NEARFULL,
  cephCapacity,
  cephLoss,
  cephMonitors,
  formatTb,
  maxData,
  pct,
} from './cephCapacity.ts';
import { poolsOn, storageCapacity } from './storageCapacity.ts';
import { RAM_TIGHT, VCPU_HIGH, computeSizing, formatRatio } from './computeSizing.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { switchWord } from './switchNames.ts';
import { qdeviceVotesLost } from './switchNet.ts';
import { lostParts, outsideExtras, type LostParts } from './lostParts.ts';
import { networkSwitches } from '../model/switches.ts';
import { allNodes } from './networkRenderer.ts';
import { withoutSpareCables } from './withoutCable.ts';
import {
  simulateSwitchFailure,
  uplinksOf,
  type FailureEffect,
  type LinkState,
  type Severity,
  type SwitchVerdict,
} from './switchFailure.ts';

/**
 * Failure simulations (PLAN.md v1.6 item 4): a switch, a server, a disk, one cable of a
 * bond, one mesh cable. Each gives the same report, a verdict and its effects worst first,
 * computed from the plan, the compute sizing and the Ceph capacity model. Pure.
 */

export type FailureScenario =
  | { kind: 'switch'; index: number }
  | { kind: 'server'; node: number }
  /** An OSD or a boot disk; with `zfs` a disk of the server's own ZFS pool for the VMs. */
  /** Of Ceph, where it has disks; `boot`: the one the server starts from, beside Ceph. */
  | { kind: 'disk'; node: number; zfs?: true; boot?: true }
  | { kind: 'bond-cable'; node: number; link: string }
  | { kind: 'mesh-cable'; cable: number }
  | { kind: 'site'; site: 0 | 1 }
  /** What connects the networks: a firewall or the internet router, one of them. */
  | { kind: 'router' }
  /** The central storage as a whole, or one of its two controllers. */
  | { kind: 'storage'; controller?: true }
  /** The cable between two switches. */
  | { kind: 'peer'; pair: [number, number] };

/**
 * `partly`: the guests run on, but something people use is out of reach. `restart`: guests are
 * down for a moment and start again on another server.
 */
export type Verdict = SwitchVerdict | 'restart';

export interface FailureSim {
  scenario: FailureScenario;
  verdict: Verdict;
  /** The whole cluster stands still, not only some services. */
  everything?: true;
  /** Guests are planned on a bridge that no server has: what they do nobody can tell. */
  unknown?: true;
  effects: FailureEffect[];
  /** State of every uplink, cluster-wide (only a switch failure changes these). */
  links: Record<string, LinkState>;
  /** Members left per uplink, cluster-wide. */
  left: Record<string, number>;
  /** Everything it takes down, for the topology and the port strip. */
  lost: LostParts;
}

export const sameScenario = (a: FailureScenario | null | undefined, b: FailureScenario) =>
  a !== null && a !== undefined && JSON.stringify(a) === JSON.stringify(b);

const RESTARTS = { restarts: true } as const;
const CUTS = { cuts: true } as const;
/** The cluster stops as a whole. */
const ALL = { all: true } as const;

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

function finish(
  config: ProjectConfig,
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
  const verdict: Verdict = effects.some((e) => e.severity === 'critical')
    ? 'outage'
    : effects.some((e) => e.restarts)
      ? 'restart'
      : effects.some((e) => e.cuts)
        ? 'partly'
        : 'degraded';
  return {
    scenario,
    verdict,
    ...(effects.some((e) => e.all) && { everything: true as const }),
    effects: [...effects].sort((a, b) => RANK[a.severity] - RANK[b.severity]),
    links,
    left,
    lost: lostParts(config, plan, scenario, links),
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
  // With the guests' disks on some servers only, one of those.
  if (!hasCeph(config)) return storageNodes(config)[0]!;
  const hosts = cephCapacity(config).hosts;
  return hosts.reduce((best, h) => (h.rawTb > hosts[best - 1]!.rawTb ? h.node : best), 1);
}

export const simulateFailure = (
  config: ProjectConfig,
  plan: NetworkPlan,
  scenario: FailureScenario,
  locale: Locale = 'en',
): FailureSim => withoutSpareCables(config, plan, planned(config, plan, scenario, locale), locale);

/** As it is with every cable of the plan in place. */
function planned(
  config: ProjectConfig,
  plan: NetworkPlan,
  scenario: FailureScenario,
  locale: Locale,
): FailureSim {
  switch (scenario.kind) {
    case 'switch': {
      const sw = simulateSwitchFailure(config, plan, scenario.index, locale);
      return {
        scenario,
        verdict: sw.verdict,
        effects: sw.effects,
        links: sw.links,
        left: sw.left,
        lost: lostParts(config, plan, scenario, sw.links),
      };
    }
    case 'server':
      return finish(config, scenario, plan, serverEffects(config, plan, scenario.node, locale));
    case 'disk':
      return finish(
        config,
        scenario,
        plan,
        scenario.zfs
          ? zfsDiskEffects(config, scenario.node, locale)
          : diskEffects(config, plan, scenario.node, locale, scenario.boot),
      );
    case 'bond-cable':
      return finish(config, scenario, plan, bondCableEffects(config, plan, scenario, locale));
    case 'mesh-cable':
      return finish(config, scenario, plan, meshCableEffects(config, plan, scenario.cable, locale));
    case 'router':
      return finish(config, scenario, plan, routerEffects(config, plan, locale));
    case 'storage':
      return finish(
        config,
        scenario,
        plan,
        storageEffects(config, scenario.controller === true, locale),
      );
    case 'peer':
      return finish(config, scenario, plan, peerEffects(config, plan, scenario.pair, locale));
    case 'site': {
      // A room with some of the switches: the servers left run on the others.
      const sim = finish(config, scenario, plan, siteEffects(config, plan, scenario.site, locale));
      const room = siteRoom(scenario.site);
      const all = networkSwitches(config);
      const here = all.filter((i) => switchRoom(config, i) === room);
      if (here.length === 0 || here.length === all.length) return sim;
      const sw = simulateSwitchFailure(config, plan, here, locale);
      return {
        ...sim,
        links: sw.links,
        left: sw.left,
        lost: lostParts(config, plan, scenario, sw.links),
      };
    }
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
  const add = (
    severity: Severity,
    text: string,
    more: Omit<FailureEffect, 'severity' | 'text'> = {},
  ) => effects.push({ severity, text, ...more });
  if (nodes.length === 1) {
    add('critical', t.server.standalone);
    return effects;
  }

  // Quorum: every server has one vote, the QDevice one more.
  const votes = d.expectedVotes - 1;
  const quorate = votes >= d.quorum;
  if (quorate) add('info', t.server.quorumHolds(votes, d.expectedVotes, d.quorum));
  else add('critical', t.server.quorumLost(votes, d.quorum, config.cluster.haRequired), ALL);

  // HA restarts the guests elsewhere, if they fit. Not from disks only this server has.
  const own = localDiskExtras(config, [node]);
  if (disksStay(config) && storageNodes(config).includes(node))
    add('critical', t.server.localDown(host));
  else if (quorate) {
    if (config.cluster.haRequired) {
      const s = computeSizing(config);
      const use = s.ramUseAfterFailure;
      if (use === null) add('info', t.server.haUnknown(host, ramGiven(config)), RESTARTS);
      else if (use > 1) add('critical', t.server.haNoRoom(host, pct(use)));
      else if (use > RAM_TIGHT) add('warning', t.server.haTight(host, pct(use)), RESTARTS);
      else add('info', t.server.haRestarts(host, pct(use)), RESTARTS);
      const cpu = s.vcpuRatioAfterFailure;
      if (cpu !== null && cpu > VCPU_HIGH) add('warning', t.server.vcpuHigh(formatRatio(cpu)));
      // Its guests are down, whatever else runs on.
    } else add('critical', own ? t.server.noHaLocal(host, own) : t.server.noHa(host));
  }

  // Storage.
  const { primary } = config.storage;
  if (hasCeph(config)) {
    const cap = cephCapacity(config);
    const leftHosts = cap.nodes - 1;
    const { stopped } = cephLoss(cap.nodes, 1, cap.size, cap.minSize);
    if (leftHosts >= cap.minSize && stopped > 0)
      add('critical', t.server.cephPartStops(host, pct(stopped), leftHosts >= cap.size));
    if (leftHosts >= cap.size) {
      const caps = cap.hosts.map((h) => h.rawTb).toSpliced(node - 1, 1);
      const room = maxData(caps, cap.size);
      if (cap.plannedTb === null || room === 0) add('info', t.server.cephRecovers(host));
      else {
        const fill = cap.plannedTb / room;
        add(fillSeverity(fill), t.server.cephFill(host, pct(fill)));
      }
    } else if (leftHosts >= cap.minSize) {
      if (stopped === 0) add('warning', t.server.cephDegraded(host, leftHosts, cap.size));
    } else add('critical', t.server.cephStops(leftHosts, cap.minSize));
    monitorEffects(config, [node], locale).forEach((e) => effects.push(e));
  }
  if (primary === 'zfs-replication' && config.cluster.haRequired && quorate) {
    const copied = zfsReplication(config);
    if (copied === 'yes') add('warning', t.server.zfsReplica(host));
    else if (copied === 'unknown') add('warning', t.server.zfsUnknown(host));
  }
  const local = localDiskExtras(config, [node]);
  // Without HA it is said above already.
  if (local && (config.cluster.haRequired || !quorate))
    add('warning', t.server.localExtra(local, host));

  // Which server a firewall runs on is not planned.
  const router = routerOf(config);
  if (router && !isRouterDevice(router) && !isRouterPair(router)) {
    const r = MESSAGES[locale].engine.router;
    add('warning', config.cluster.haRequired && quorate ? r.vmMoves(host) : r.vmStays(host));
  }
  if (plan.mesh) add('info', t.server.meshCut(host));
  return effects;
}

/** What the loss of these servers leaves of Ceph's monitors, which need a majority of their own. */
function monitorEffects(config: ProjectConfig, lost: number[], locale: Locale): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const mons = cephMonitors(config);
  const left = mons.filter((n) => !lost.includes(n)).length;
  if (left === mons.length) return [];
  return [
    left * 2 > mons.length
      ? { severity: 'info', text: t.server.monsLeft(left, mons.length) }
      : { severity: 'critical', text: t.site.monsLost(left, mons.length) },
  ];
}

/** Whether the VMs are on ZFS disks of their own, apart from the boot disks. */
const ownZfsDisks = (config: ProjectConfig) =>
  config.storage.primary === 'zfs-replication' && config.storage.zfs.place === 'own';

/** A disk of the VMs' ZFS pool: what is left depends on the layout. */
function zfsDiskEffects(config: ProjectConfig, node: number, locale: Locale): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure.disk;
  const host = allNodes(config)[node - 1]?.hostname ?? `#${node}`;
  return [{ severity: 'warning', text: t.zfsDown(host, config.storage.zfs.layout) }];
}

function diskEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  locale: Locale,
  boot = false,
): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const host = allNodes(config)[node - 1]?.hostname ?? `#${node}`;
  const effects: FailureEffect[] = [];
  const add = (severity: Severity, text: string) => effects.push({ severity, text });

  if (boot || !hasCeph(config)) {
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
  // With as many copies as Ceph asks for, one less stops the data on this disk.
  if (cap.size <= cap.minSize) add('critical', t.disk.partStops);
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
  const link = planForNode(config, s.node, plan).links.find((l) => l.name === s.link);
  if (!link) return [];
  const total = link.members.length;
  const other = otherSwitch(config, plan, s.node, s.link);
  return [
    {
      severity: 'warning',
      text: t.cable.bondDegraded(
        host,
        link.name,
        total - 1,
        total,
        link.bondMode !== 'active-backup',
      ),
    },
    {
      severity: 'info',
      text:
        link.bondMode === '802.3ad'
          ? t.cable.lacp
          : other
            ? t.cable.changesOver
            : t.cable.activeBackup,
    },
    ...(other
      ? [
          other.line === null
            ? { severity: 'critical' as const, text: t.cable.alone(host, other.from, other.to) }
            : { severity: 'warning' as const, text: t.cable.slowWay(host, other.from, other.line) }, // prettier-ignore
        ]
      : []),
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
  const ceph = hasCeph(config);
  return reroutes
    ? [{ severity: 'warning', text: t.cable.meshRerouted(a, b) }]
    : [
        // Without Ceph the mesh carries the replication and migrations: the guests run on.
        ceph
          ? { severity: 'critical', text: t.cable.meshCutCeph(a, b, nodes.length === 2) }
          : { severity: 'warning', text: t.cable.meshCut(a, b, nodes.length === 2) },
      ];
}

/**
 * A whole site down (v1.12 item 5): its servers, and the storage that stands there. A
 * QDevice stands at a third site and keeps its vote; a single SAN or NAS stands at site A.
 */
function siteEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  site: 0 | 1,
  locale: Locale,
): FailureEffect[] {
  const m = MESSAGES[locale];
  const t = m.engine.topology.failure;
  const d = plan.derived;
  const lost = serversAt(config, site);
  const room = siteRoom(site);
  const name = t.site.name(siteName(config, site));
  const own = siteName(config, site);
  const other = siteName(config, site === 0 ? 1 : 0);
  const effects: FailureEffect[] = [];
  const add = (
    severity: Severity,
    text: string,
    more: Omit<FailureEffect, 'severity' | 'text'> = {},
  ) => effects.push({ severity, text, ...more });
  const hosts = allNodes(config);
  add(
    'info',
    lost.length
      ? t.site.down(name, lost.map((n) => hosts[n - 1]?.hostname ?? `#${n}`).join(', '))
      : t.site.downNoServers(name),
  );

  // Quorum: a QDevice in another room keeps its votes; one in this room loses them too.
  // The same for one whose only switch stands here; the switch's own effects say so.
  if (d.hasQDevice && qdeviceRoom(config) === room) add('warning', t.site.qdeviceDown(own));
  const votes = d.expectedVotes - lost.length - qdeviceVotesLost(config, plan, site);
  const quorate = votes >= d.quorum;
  if (quorate) add('info', t.server.quorumHolds(votes, d.expectedVotes, d.quorum));
  else add('critical', t.server.quorumLost(votes, d.quorum, config.cluster.haRequired), ALL);

  // Storage that stands at the lost site.
  const { storage } = config;
  let storageLost = false;
  if (isMetro(storage)) {
    if (storage.sanMirror.witness) add('info', t.site.metroTakesOver(other));
    else {
      add('critical', t.site.metroNoWitness(other));
      storageLost = true;
    }
  } else if (
    (storage.primary === 'shared-block' || storage.primary === 'shared-file') &&
    storageRoom(config) === room
  ) {
    add('critical', t.site.storageLost(storage.primary === 'shared-block' ? 'SAN' : 'NAS', own));
    storageLost = true;
  }

  // The switches in the room go down with it.
  const all = networkSwitches(config);
  const switchesHere = all.filter((i) => switchRoom(config, i) === room);
  // Of servers in the other room only where there are some.
  if (switchesHere.length === all.length && lost.length < d.nodeCount)
    add('critical', t.site.switchesDown(own, other), ALL);
  else if (switchesHere.length === all.length) add('critical', t.site.allSwitchesDown(own), ALL);
  else if (switchesHere.length > 0) {
    const letters = (list: number[]) => list.map((i) => switchWord(config, i)).join(', ');
    const left = all.filter((i) => !switchesHere.includes(i));
    add('warning', t.site.switchDown(letters(switchesHere), own, letters(left)));
    for (const e of simulateSwitchFailure(config, plan, switchesHere, locale).effects)
      if (e.severity !== 'info' || e.cuts) effects.push(e);
  }
  const router = routerOf(config);
  if (
    router &&
    isRouterDevice(router) &&
    (isRouterPair(router) || (config.rooms.router ?? 'a') === room)
  ) {
    const r = m.engine.router;
    if (isRouterPair(router)) add('warning', r.takesOver);
    else add('critical', r.inRoom(r.the[router.kind], own));
  }
  const backupHere = backupRoom(config) === room;
  if (backupHere) add('warning', t.site.backupDown(own, !config.backup.offsiteCopy), CUTS);

  // HA restarts the guests at the other site, if they fit.
  if (quorate && !storageLost && lost.length) {
    if (config.cluster.haRequired) {
      const s = computeSizing(config);
      const c = config.cluster.compute;
      const left = s.hosts.filter((h) => !lost.includes(h.node)).reduce((a, h) => a + h.guestGb, 0);
      if (!s.ramKnown) add('info', t.server.haUnknown(name, ramGiven(config)), RESTARTS);
      else {
        const use = left > 0 ? c.plannedRamGb / left : Infinity;
        if (use > 1) add('critical', t.server.haNoRoom(name, pct(use)));
        else if (use > RAM_TIGHT) add('warning', t.server.haTight(name, pct(use)), RESTARTS);
        else add('info', t.server.haRestarts(name, pct(use)), RESTARTS);
      }
      if (s.cpuKnown) {
        const cores = s.hosts
          .filter((h) => !lost.includes(h.node))
          .reduce((a, h) => a + nodeCompute(config, h.node).cores, 0);
        const cpu = c.plannedVcpu / cores;
        if (cpu > VCPU_HIGH) add('warning', t.server.vcpuHigh(formatRatio(cpu)));
      }
    } else add('critical', t.server.noHa(name));
  }

  // Extra NAS and SANs in the room stop; local ones go down with their servers.
  for (const p of outsideExtras(config)) {
    if (extraRoom(config, p.index!) !== room) continue;
    const holds = contentOf(config.storage.extra[p.index!]!)
      .map((c) => m.storage.step.extra.contents[c])
      .join(', ');
    if (holdsDisks(p)) add('critical', t.site.extraLost(p.id, own));
    else add('warning', t.site.extraOutOfReach(p.id, holds, own), CUTS);
  }
  const local = localDiskExtras(config, lost);
  if (local) add('warning', t.site.localExtra(local, name));

  if (hasCeph(config) && lost.length) {
    const cap = cephCapacity(config);
    const leftHosts = cap.nodes - lost.length;
    // Ceph spreads its copies over servers and knows nothing of rooms.
    const { stopped, gone } = cephLoss(cap.nodes, lost.length, cap.size, cap.minSize);
    if (leftHosts < cap.minSize) add('critical', t.server.cephStops(leftHosts, cap.minSize));
    else if (stopped > 0)
      add('critical', t.site.cephPartStops(name, pct(stopped), gone > 0 ? pct(gone) : ''));
    if (leftHosts >= cap.size) {
      add('warning', t.site.cephRebuilds(name));
      const room = maxData(
        cap.hosts.filter((h) => !lost.includes(h.node)).map((h) => h.rawTb),
        cap.size,
      );
      if (cap.plannedTb !== null && room > 0) {
        const fill = cap.plannedTb / room;
        if (fill >= CEPH_NEARFULL) add(fillSeverity(fill), t.server.cephFill(name, pct(fill)));
      }
    } else if (leftHosts >= cap.minSize && stopped === 0)
      add('warning', t.server.cephDegraded(name, leftHosts, cap.size));
    monitorEffects(config, lost, locale).forEach((e) => effects.push(e));
  }
  if (disksStay(config) && lost.length) add('critical', t.server.localDown(name));
  else if (
    storage.primary === 'zfs-replication' &&
    config.cluster.haRequired &&
    quorate &&
    lost.length
  )
    add(
      'warning',
      zfsReplication(config) === 'unknown' ? t.server.zfsUnknown(name) : t.server.zfsReplica(name),
    );
  // The guests come back only from copies in the other room, and all of them have to fit there.
  const space = storageCapacity(config);
  if (space?.twoRooms && space.poolTb !== null && lost.length) {
    const main = planStorages(config)[0]!;
    const left = poolsOn(
      config,
      main,
      storageNodes(config).filter((n) => !lost.includes(n)),
    );
    if (space.plannedTb !== null && space.plannedTb > left)
      add('critical', t.site.zfsNoRoom(formatTb(space.plannedTb), formatTb(left), other));
    else add('info', t.site.zfsOtherRoom(other));
  }
  return effects;
}

/** IDs of the extra local storages on these servers holding guest disks (`scratch-zfs, scratch-lvm`), or null. */
function localDiskExtras(config: ProjectConfig, on: number[]): string | null {
  const ids = planStorages(config)
    .filter((p) => !p.main && isLocal(p) && holdsDisks(p))
    .filter((p) => storageNodes(config, p).some((n) => on.includes(n)))
    .map((p) => p.id);
  return ids.length ? ids.join(', ') : null;
}

/** The one storage beside the servers that holds the disks of the VMs, by its name; null = there is none. */
const centralStorage = (config: ProjectConfig): string | null => {
  const p = planStorages(config).find((x) => x.main);
  return p && (p.kind === 'shared-file' || p.kind === 'shared-block') && !isMetro(config.storage) ? p.id : null; // prettier-ignore
};
/** A SAN is planned with two. */
const twoControllers = (config: ProjectConfig): boolean =>
  config.storage.primary === 'shared-block' || config.storage.nasControllers === 2;

function storageEffects(config: ProjectConfig, one: boolean, locale: Locale): FailureEffect[] {
  const t = MESSAGES[locale].engine.topology.failure.central;
  const id = centralStorage(config) ?? '';
  // The plan knows the cables of a NAS. Of a SAN each path ends at a controller of its own.
  const key = `nas-${id}`;
  const cabled = hasTwoControllers(config, key) ? bothHavePorts(portsOfDevice(config, key, storageDualHomed(config, planStorages(config).find((p) => p.main)!) ? 4 : 2)) : null; // prettier-ignore
  if (one && cabled === false) return [{ severity: 'critical', text: t.noPorts(id), all: true }];
  return one
    ? [
        {
          severity: 'warning',
          text: config.storage.primary === 'shared-block' ? t.pathsLeft(id) : t.takesOver(id),
        },
        { severity: 'info', text: cabled ? t.hasPorts : t.itsPorts },
      ]
    : [
        { severity: 'critical', text: t.stops(id), all: true },
        { severity: 'info', text: t.servers },
      ];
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
      return uplinksOf(plan).length > 0 && networkSwitches(config).includes(s.index);
    case 'server':
    case 'disk':
      return node(s.node) && (s.kind === 'server' || !s.boot || hasCeph(config));
    case 'bond-cable':
      return (
        node(s.node) &&
        uplinksOf(plan).some((l) => l.name === s.link) &&
        hasBond(config, plan, s.node, s.link)
      );
    case 'mesh-cable':
      return plan.mesh !== undefined && s.cable >= 0 && s.cable < plan.mesh.cabling.length;
    case 'site':
      return twoRoomsInUse(config) && (s.site === 0 || s.site === 1);
    case 'router':
      return routerOf(config) !== null;
    case 'storage':
      return centralStorage(config) !== null && (!s.controller || twoControllers(config));
    case 'peer':
      return linkedPairs(config).some((x) => x.pair.toSorted().join() === s.pair.toSorted().join());
  }
}

/** Whether a server has this bond, with a cable to spare. */
const hasBond = (config: ProjectConfig, plan: NetworkPlan, node: number, link: string): boolean =>
  planForNode(config, node, plan).links.some(
    (l) => l.name === link && l.kind === 'bond' && l.members.length > 1,
  );

export interface FailureOption {
  scenario: FailureScenario;
  label: string;
}

const MAX_EACH = 8;

/** The RAM of the servers is entered: then only the load is missing. */
const ramGiven = (c: ProjectConfig): boolean =>
  allNodes(c).every((n) => nodeCompute(c, n.index).ramPerNodeGb > 0);

/** The failures to offer for this plan, in the order of the buttons. */
export function failureOptions(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  /** In the drawing each server has a button, as long as they are few; papers take the worst one. */
  each = false,
): FailureOption[] {
  const t = MESSAGES[locale].engine.topology.failure;
  const nodes = allNodes(config);
  const out: FailureOption[] = [];
  const there = networkSwitches(config);
  if (uplinksOf(plan).length > 0)
    for (const index of there)
      out.push({
        scenario: { kind: 'switch', index },
        label: there.length === 1 ? t.failsSingle : t.fails(switchWord(config, index)),
      });
  for (const { pair } of linkedPairs(config))
    out.push({
      scenario: { kind: 'peer', pair: [pair[0], pair[1]] },
      label: t.peer.label(switchWord(config, pair[0]), switchWord(config, pair[1])),
    });
  const router = routerOf(config);
  if (router)
    out.push({ scenario: { kind: 'router' }, label: MESSAGES[locale].engine.router.fails[isRouterPair(router) ? 'one' : router.kind] }); // prettier-ignore
  if (twoRoomsInUse(config))
    for (const site of [0, 1] as const)
      out.push({ scenario: { kind: 'site', site }, label: t.site.label(siteName(config, site)) });
  const central = centralStorage(config);
  if (central) {
    out.push({ scenario: { kind: 'storage' }, label: t.central.label(central) });
    if (twoControllers(config)) out.push({ scenario: { kind: 'storage', controller: true }, label: t.central.labelOne(central) }); // prettier-ignore
  }
  const worst = worstServer(config);
  const host = nodes[worst - 1]?.hostname ?? '';
  for (const n of each && nodes.length <= MAX_EACH ? nodes : [nodes[worst - 1]!])
    out.push({ scenario: { kind: 'server', node: n.index }, label: t.server.label(n.hostname) });
  out.push({
    scenario: { kind: 'disk', node: worst },
    label: hasCeph(config) ? t.disk.labelOsd(host) : t.disk.labelBoot(host),
  });
  if (each && hasCeph(config))
    out.push({
      scenario: { kind: 'disk', node: worst, boot: true },
      label: t.disk.labelBoot(host),
    });
  if (ownZfsDisks(config))
    out.push({ scenario: { kind: 'disk', node: worst, zfs: true }, label: t.disk.labelZfs(host) });
  for (const l of uplinksOf(plan))
    if (l.kind === 'bond' && l.members.length > 1) {
      // The first server that has it: an imported one can use its ports in another way.
      const at = nodes.filter((n) => hasBond(config, plan, n.index, l.name) && l.members.some((m) => !isWithoutCable(config, n.index, m.ref))); // prettier-ignore
      // In the drawing also each server that is cabled in another way: it loses something else.
      const { noCable = {}, nodeSwitches = {}, nodePorts = {} } = config.network;
      const own = { ...noCable, ...nodeSwitches, ...nodePorts };
      for (const n of each && nodes.length <= MAX_EACH
        ? at.filter((x, i) => i === 0 || own[String(x.index)])
        : at.slice(0, 1))
        out.push({
          scenario: { kind: 'bond-cable', node: n.index, link: l.name },
          label: t.cable.labelBond(l.name, n.hostname),
        });
    }
  // Bonds a server has by its own ports: the one that carries Ceph there was not among them (round 27).
  if (each && nodes.length <= MAX_EACH)
    for (const n of nodes.filter((x) => config.network.nodePorts?.[String(x.index)]))
      for (const l of uplinksOf(planForNode(config, n.index, plan)))
        if (l.kind === 'bond' && l.members.length > 1 && l.members.some((m) => !isWithoutCable(config, n.index, m.ref)) && !out.some((o) => o.scenario.kind === 'bond-cable' && o.scenario.node === n.index && o.scenario.link === l.name)) // prettier-ignore
          out.push({ scenario: { kind: 'bond-cable', node: n.index, link: l.name }, label: t.cable.labelBond(l.name, n.hostname) }); // prettier-ignore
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
