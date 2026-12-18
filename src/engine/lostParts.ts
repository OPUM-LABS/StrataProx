import { isMetro, serversAt } from '../model/derive.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { cephCapacity } from './cephCapacity.ts';
import type { FailureScenario } from './failures.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf, type LinkState } from './switchFailure.ts';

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
  /** Storage that stops: the single SAN or NAS, an array of a metro pair, or Ceph. */
  storage: ('shared' | 'san-a' | 'san-b' | 'ceph')[];
  /** Servers whose way to the storage is gone (its traffic no longer reaches it). */
  storagePaths: number[];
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
  if (config.storage.primary === 'ceph')
    lost.osds.push(...down.map((node) => ({ node, all: true })));
}

/** Without quorum the servers left are cut off: every one is on its own. */
function quorum(config: ProjectConfig, plan: NetworkPlan, lost: LostParts, down: number[]) {
  const d = plan.derived;
  const n = allNodes(config).length;
  if (n < 2 || d.expectedVotes - down.length >= d.quorum) return;
  for (const node of range(n)) if (!down.includes(node)) lost.cutOff.push({ node, why: 'quorum' });
}

/** Ceph stops with fewer servers than min_size, or without a majority of its monitors. */
function cephStops(config: ProjectConfig, down: number[]): boolean {
  if (config.storage.primary !== 'ceph' || down.length === 0) return false;
  const cap = cephCapacity(config);
  const mons = Math.min(3, cap.nodes);
  const monsLeft = mons - down.filter((n) => n <= mons).length;
  return cap.nodes - down.length < cap.minSize || monsLeft * 2 <= mons;
}

/** The storage stops: every server left loses its way to it. */
function storageStops(
  config: ProjectConfig,
  lost: LostParts,
  what: LostParts['storage'][number][],
) {
  lost.storage.push(...what);
  const n = allNodes(config).length;
  const left = range(n).filter((x) => !lost.servers.includes(x));
  lost.storagePaths.push(...left);
  if (hasHba(config)) lost.hba.push(...left);
}

export function lostParts(
  config: ProjectConfig,
  plan: NetworkPlan,
  scenario: FailureScenario,
  links: Record<string, LinkState>,
): LostParts {
  const lost = none();
  const n = allNodes(config).length;
  switch (scenario.kind) {
    case 'switch': {
      lost.switches.push(scenario.index);
      lost.links = Object.keys(links).filter((l) => links[l] === 'down');
      // Ports cabled to the failed switch, the same on every server.
      const cabling = switchCabling(config, plan);
      for (const node of range(n)) {
        const own = planForNode(config, node, plan);
        const slots = uplinksOf(own).flatMap((l) =>
          l.members.filter((_, i) => cabling[l.name]?.[i] === scenario.index).map((m) => m.slot),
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
      if (config.storage.primary === 'ceph' && roleDown('cephPublic'))
        storageStops(config, lost, ['ceph']);
      else if (sharedStorage(config) && roleDown('storage')) {
        lost.storagePaths.push(...range(n));
      }
      break;
    }
    case 'server':
    case 'disk': {
      const { node } = scenario;
      const serverLost =
        scenario.kind === 'server' ||
        (config.storage.primary !== 'ceph' && config.storage.bootDisk === 'single');
      if (!serverLost) {
        if (config.storage.primary === 'ceph') lost.osds.push({ node, all: false });
        break;
      }
      serversDown(config, plan, lost, [node]);
      quorum(config, plan, lost, [node]);
      if (cephStops(config, [node])) storageStops(config, lost, ['ceph']);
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
    case 'site': {
      const down = serversAt(config, scenario.site);
      lost.sites.push(scenario.site);
      serversDown(config, plan, lost, down);
      quorum(config, plan, lost, down);
      const { storage } = config;
      if (isMetro(storage)) {
        // The array there; without a witness the other one stops too (no tie-breaker).
        const here = scenario.site === 0 ? 'san-a' : 'san-b';
        if (storage.sanMirror.witness) lost.storage.push(here);
        else storageStops(config, lost, ['san-a', 'san-b']);
      } else if (sharedStorage(config) && scenario.site === 0)
        storageStops(config, lost, ['shared']);
      if (cephStops(config, down)) storageStops(config, lost, ['ceph']);
      break;
    }
  }
  lost.hba = [...new Set(lost.hba)].sort((a, b) => a - b);
  lost.storagePaths = [...new Set(lost.storagePaths)].sort((a, b) => a - b);
  return lost;
}

/** Whether a server's port (by NIC slot) is down. */
export const portLost = (lost: LostParts, node: number, slot: string): boolean =>
  lost.servers.includes(node) || (lost.ports[node]?.includes(slot) ?? false);
