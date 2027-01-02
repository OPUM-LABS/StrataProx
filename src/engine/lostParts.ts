// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { pathedSans, twoStorageNetworks } from '../model/inactive.ts';
import { cutOffServers, qdeviceVotesLost } from './switchNet.ts';
import {
  cephStorage,
  hasCeph,
  onEthernet,
  planStorages,
  type PlanStorage,
} from '../model/extraStorage.ts';
import {
  extraRoom,
  isMetro,
  serversAt,
  siteRoom,
  storageRoom,
  switchRoom,
} from '../model/derive.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { cephCapacity, cephLoss, cephMonitors } from './cephCapacity.ts';
import type { FailureScenario } from './failures.ts';
import { networkSwitches } from '../model/switches.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import {
  storageSwitches,
  switchCabling,
  switchCount,
  switchedStorages,
  uplinksOf,
  type LinkState,
} from './switchFailure.ts';

/**
 * Everything a simulated failure takes down (PLAN.md v1.13 item 2), so the live topology and
 * the port strip draw the same parts red: not only the failed part, but the ports and links
 * that go down with it, the servers cut off, the storage that stops and the storage paths
 * that no longer reach it. Pure; read from the same model as the failure report.
 */
export interface LostParts {
  /** Servers that are down. */
  servers: number[];
  /** Servers still running but cut off: no uplink left, or no quorum. */
  cutOff: { node: number; why: 'network' | 'quorum' }[];
  /** Ethernet ports down, by server: the NIC slots (`1.0`, …), the same on every server. */
  ports: Record<number, string[]>;
  /** Servers whose SAN ports (FC or SAS HBAs) are down or have nothing left to reach. */
  hba: number[];
  /** Uplinks down on every server. */
  links: string[];
  /** Mesh cables down, by index in the plan's cabling. */
  meshCables: number[];
  /**
   * Storage that stops: the main SAN or NAS, an array of a metro pair, Ceph (main or extra),
   * or an extra NAS or SAN (`extra-<index>`, the id of its box).
   */
  storage: ('shared' | 'san-a' | 'san-b' | 'ceph' | `extra-${number}`)[];
  /** Servers whose way to the main storage is gone (its traffic no longer reaches it). */
  storagePaths: number[];
  /** The same for each extra NAS, SAN or Ceph, by storage ID (v1.13 item 5). */
  extraPaths: Record<string, number[]>;
  /** Servers whose OSDs are down: all of them, or one disk. */
  osds: { node: number; all: boolean }[];
  sites: (0 | 1)[];
  switches: number[];
}

const none = (): LostParts => ({
  servers: [],
  cutOff: [],
  ports: {},
  hba: [],
  links: [],
  meshCables: [],
  storage: [],
  storagePaths: [],
  extraPaths: {},
  osds: [],
  sites: [],
  switches: [],
});

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const hasHba = (c: ProjectConfig) =>
  c.storage.primary === 'shared-block' &&
  ['fc', 'sas', 'nvme-fc'].includes(c.storage.sharedBlockProtocol);
const sharedStorage = (c: ProjectConfig) =>
  c.storage.primary === 'shared-block' || c.storage.primary === 'shared-file';

/** Extra storages outside the servers: a NAS or a SAN, standing at site A like the main one. */
export const outsideExtras = (c: ProjectConfig): PlanStorage[] =>
  planStorages(c).filter((p) => !p.main && (p.kind === 'shared-file' || p.kind === 'shared-block'));

/** Servers still up, which lose their way to a storage when it stops. */
const serversLeft = (config: ProjectConfig, lost: LostParts) =>
  range(allNodes(config).length).filter((x) => !lost.servers.includes(x));

/** Servers that lose their way to an extra storage. */
function extraPathsLost(lost: LostParts, id: string, nodes: number[]) {
  lost.extraPaths[id] = [...new Set([...(lost.extraPaths[id] ?? []), ...nodes])].sort(
    (a, b) => a - b,
  );
}

/** An extra NAS or SAN stops: every server left loses its way to it. */
function extraStops(config: ProjectConfig, lost: LostParts, p: PlanStorage) {
  lost.storage.push(`extra-${p.index!}`);
  extraPathsLost(lost, p.id, serversLeft(config, lost));
}

/** Ceph stops, as the main storage or as an extra one. */
function cephDown(config: ProjectConfig, lost: LostParts) {
  const p = cephStorage(config);
  if (!p) return;
  if (p.main) storageStops(config, lost, ['ceph']);
  else {
    lost.storage.push('ceph');
    extraPathsLost(lost, p.id, serversLeft(config, lost));
  }
}

/** Every port of a server that carries something (its uplinks and its mesh ports). */
function allSlots(config: ProjectConfig, plan: NetworkPlan, node: number): string[] {
  const own = planForNode(config, node, plan);
  const used = new Set(uplinksOf(own).flatMap((l) => l.members.map((m) => m.slot)));
  for (const nic of own.nics) if (own.mesh?.ports.includes(nic.name)) used.add(nic.slot);
  return [...used];
}

/** Servers down: their ports, HBAs, mesh cables and OSDs go with them. */
function serversDown(config: ProjectConfig, plan: NetworkPlan, lost: LostParts, down: number[]) {
  lost.servers.push(...down);
  for (const n of down) lost.ports[n] = allSlots(config, plan, n);
  if (hasHba(config)) lost.hba.push(...down);
  plan.mesh?.cabling.forEach((c, i) => {
    if (down.includes(c.a.node) || down.includes(c.b.node)) lost.meshCables.push(i);
  });
  if (hasCeph(config)) lost.osds.push(...down.map((node) => ({ node, all: true })));
}

/**
 * Without quorum the servers left are cut off: every one is on its own. `votesLost` counts
 * votes lost beyond the servers' (a QDevice in a failed room).
 */
function quorum(
  config: ProjectConfig,
  plan: NetworkPlan,
  lost: LostParts,
  down: number[],
  votesLost = 0,
) {
  const d = plan.derived;
  const n = allNodes(config).length;
  if (n < 2 || d.expectedVotes - down.length - votesLost >= d.quorum) return;
  for (const node of range(n)) if (!down.includes(node)) lost.cutOff.push({ node, why: 'quorum' });
}

/** Ceph stops where too few copies are left, with fewer servers than min_size, or without a majority of its monitors. */
function cephStops(config: ProjectConfig, down: number[]): boolean {
  if (!hasCeph(config) || down.length === 0) return false;
  const cap = cephCapacity(config);
  const mons = cephMonitors(config);
  const monsLeft = mons.filter((n) => !down.includes(n)).length;
  return (
    cap.nodes - down.length < cap.minSize ||
    monsLeft * 2 <= mons.length ||
    // Part of the data is enough for every guest on it to hang.
    cephLoss(cap.nodes, down.length, cap.size, cap.minSize).stopped > 0
  );
}

/** The storage stops: every server left loses its way to it. */
function storageStops(
  config: ProjectConfig,
  lost: LostParts,
  what: LostParts['storage'][number][],
) {
  lost.storage.push(...what);
  const left = serversLeft(config, lost);
  lost.storagePaths.push(...left);
  if (hasHba(config)) lost.hba.push(...left);
}

export function lostParts(
  config: ProjectConfig,
  plan: NetworkPlan,
  /** `all`: the switches that go down at once, with their room. */
  scenario: FailureScenario | { kind: 'switch'; index: number; all: number[] },
  links: Record<string, LinkState>,
): LostParts {
  const lost = none();
  const n = allNodes(config).length;
  switch (scenario.kind) {
    case 'switch': {
      const down = lost.switches;
      down.push(...('all' in scenario ? scenario.all : [scenario.index]));
      lost.links = Object.keys(links).filter((l) => links[l] === 'down');
      // Ports cabled to the failed switch.
      for (const node of range(n)) {
        const own = planForNode(config, node, plan);
        const cabling = switchCabling(config, own, node);
        const slots = uplinksOf(own).flatMap((l) =>
          l.members.filter((_, i) => down.includes(cabling[l.name]?.[i] ?? -1)).map((m) => m.slot),
        );
        if (slots.length) lost.ports[node] = slots;
      }
      const roleDown = (role: TrafficRole) => {
        const a = plan.assignments.find((x) => x.role === role);
        return a !== undefined && lost.links.includes(a.link);
      };
      // Every uplink down: the servers are cut off from the network and from each other.
      const uplinks = uplinksOf(plan);
      if (uplinks.length > 0 && uplinks.every((l) => lost.links.includes(l.name)) && n > 1)
        for (const node of range(n)) lost.cutOff.push({ node, why: 'network' });
      else if (n > 1) {
        const rings = (['corosync0', 'corosync1'] as const).filter((r) =>
          plan.assignments.some((a) => a.role === r),
        );
        if (rings.length > 0 && rings.every(roleDown))
          for (const node of range(n)) lost.cutOff.push({ node, why: 'quorum' });
      }
      for (const { role, nodes } of cutOffServers(config, plan, down))
        if (role === 'corosync')
          for (const node of nodes)
            if (!lost.cutOff.some((c) => c.node === node)) lost.cutOff.push({ node, why: 'quorum' }); // prettier-ignore
      if (hasCeph(config) && roleDown('cephPublic')) cephDown(config, lost);
      // A NAS or Ethernet SAN on Switch A alone is cut off with it.
      if (switchCount(config) > 1)
        for (const p of switchedStorages(config))
          if (!storageSwitches(config, p).every((i) => down.includes(i))) continue;
          else if (p.main) storageStops(config, lost, ['shared']);
          else extraStops(config, lost, p);
      // The storage network carries every NAS and every iSCSI or NVMe/TCP/RoCE SAN.
      if (roleDown('storage'))
        for (const p of planStorages(config).filter(onEthernet))
          if (
            twoStorageNetworks(config) &&
            !roleDown('storage2') &&
            pathedSans(config).some((x) => x.id === p.id)
          )
            continue; // prettier-ignore
          else if (p.main) lost.storagePaths.push(...range(n));
          else extraPathsLost(lost, p.id, range(n));
      break;
    }
    case 'server':
    case 'disk': {
      const { node } = scenario;
      const serverLost =
        scenario.kind === 'server' ||
        (!scenario.zfs &&
          (scenario.boot || !hasCeph(config)) &&
          config.storage.bootDisk === 'single');
      if (!serverLost) {
        if (scenario.kind === 'disk' && !scenario.zfs && !scenario.boot && hasCeph(config))
          lost.osds.push({ node, all: false });
        break;
      }
      serversDown(config, plan, lost, [node]);
      quorum(config, plan, lost, [node]);
      if (cephStops(config, [node])) cephDown(config, lost);
      break;
    }
    case 'bond-cable': {
      // The cable of the bond's last member (on switch B with two switches).
      const own = planForNode(config, scenario.node, plan);
      const link = own.links.find((l) => l.name === scenario.link);
      const member = link?.members.at(-1);
      if (member) lost.ports[scenario.node] = [member.slot];
      break;
    }
    case 'mesh-cable': {
      const c = plan.mesh?.cabling[scenario.cable];
      if (!c) break;
      lost.meshCables.push(scenario.cable);
      for (const end of [c.a, c.b]) {
        const nic = planForNode(config, end.node, plan).nics.find((x) => x.name === end.port);
        if (nic) lost.ports[end.node] = [...(lost.ports[end.node] ?? []), nic.slot];
      }
      break;
    }
    // Nothing of the cluster goes with it; the diagram marks its box.
    case 'router':
    case 'peer':
      break;
    case 'storage':
      if (!scenario.controller) storageStops(config, lost, ['shared']);
      break;
    case 'site': {
      // Everything in the room goes down: its servers, switches, storage and QDevice.
      const room = siteRoom(scenario.site);
      const down = serversAt(config, scenario.site);
      lost.sites.push(scenario.site);
      serversDown(config, plan, lost, down);
      quorum(config, plan, lost, down, qdeviceVotesLost(config, plan, scenario.site));
      const { storage } = config;
      if (isMetro(storage)) {
        // The array there; without a witness the other one stops too (no tie-breaker).
        const here = scenario.site === 0 ? 'san-a' : 'san-b';
        if (storage.sanMirror.witness) lost.storage.push(here);
        else storageStops(config, lost, ['san-a', 'san-b']);
      } else if (sharedStorage(config) && storageRoom(config) === room)
        storageStops(config, lost, ['shared']);
      for (const p of outsideExtras(config))
        if (extraRoom(config, p.index!) === room) extraStops(config, lost, p);
      if (cephStops(config, down)) cephDown(config, lost);
      roomSwitchesDown(config, plan, lost, room, links);
      break;
    }
  }
  lost.hba = [...new Set(lost.hba)].sort((a, b) => a - b);
  lost.storagePaths = [...new Set(lost.storagePaths)].sort((a, b) => a - b);
  return lost;
}

/**
 * The switches in a failed room go down with it. With every switch there, the servers left
 * are cut off from the network; with some of them, they lose what those carried.
 */
function roomSwitchesDown(
  config: ProjectConfig,
  plan: NetworkPlan,
  lost: LostParts,
  room: 'a' | 'b',
  links: Record<string, LinkState>,
) {
  const all = networkSwitches(config);
  const here = all.filter((i) => switchRoom(config, i) === room);
  if (here.length === 0) return;
  lost.switches.push(...here);
  const left = serversLeft(config, lost);
  if (here.length === all.length) {
    lost.links = uplinksOf(plan).map((l) => l.name);
    for (const node of left)
      if (!lost.cutOff.some((c) => c.node === node)) lost.cutOff.push({ node, why: 'network' });
    return;
  }
  const sw = lostParts(config, plan, { kind: 'switch', index: here[0]!, all: here }, links);
  lost.links = sw.links;
  for (const node of left) if (sw.ports[node]) lost.ports[node] = sw.ports[node];
  for (const c of sw.cutOff)
    if (left.includes(c.node) && !lost.cutOff.some((x) => x.node === c.node)) lost.cutOff.push(c);
  for (const s of sw.storage) if (!lost.storage.includes(s)) lost.storage.push(s);
  lost.storagePaths.push(...sw.storagePaths.filter((n) => left.includes(n)));
  for (const [id, nodes] of Object.entries(sw.extraPaths))
    extraPathsLost(
      lost,
      id,
      nodes.filter((n) => left.includes(n)),
    );
}

/** Whether a server's port (by NIC slot) is down. */
export const portLost = (lost: LostParts, node: number, slot: string): boolean =>
  lost.servers.includes(node) || (lost.ports[node]?.includes(slot) ?? false);
