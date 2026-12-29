import { NIC_SPEED_GBPS, isMetro, isTwoSites, managerRoom } from '../model/derive.ts';
import { onEthernet, onHba, planStorages } from '../model/extraStorage.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import type { CableChoice, CableKind, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { actingAsOne, allSwitches, indexOfKey, switchId, switchIndex } from '../model/switches.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobCables, oobPlan } from './oobPlan.ts';
import { routerSpeed } from './router.ts';
import {
  backupHosts,
  dualHomed,
  qdeviceDualHomed,
  routerDual,
  deviceSwitches,
  storageDualHomed,
} from './switchFailure.ts';
import { switchPortPlan } from './switchPortPlan.ts';

/**
 * The cables of the plan: which kinds fit a port, what is suggested, how far each reaches, and
 * every cable there is, from the servers to the devices beside them. Pure.
 */

export interface Cable {
  kind: CableKind;
  /** 0 = not decided. */
  lengthM: number;
}

/** 1 GbE is copper (RJ45) or an SFP port, which takes a module or a DAC; 2.5 GbE is copper. */
export function cableKinds(speed: NicSpeed): readonly CableKind[] {
  if (speed === '2.5G') return ['copper'];
  if (speed === '1G') return ['copper', 'dac', 'multimode', 'singlemode'];
  return speed === '10G'
    ? ['copper', 'dac', 'aoc', 'multimode', 'singlemode']
    : ['dac', 'aoc', 'multimode', 'singlemode'];
}

const LENGTH_M = 3;

/**
 * Within a rack a copper cable of three metres does. Between two rooms the length is open, and
 * fast ports need fibre.
 */
export function suggestedCable(config: ProjectConfig, speed: NicSpeed): Cable {
  const rooms = isTwoSites(config);
  const slow = NIC_SPEED_GBPS[speed] <= 2.5;
  return { kind: slow ? 'copper' : rooms ? 'multimode' : 'dac', lengthM: rooms ? 0 : LENGTH_M };
}

/** What was chosen, as far as it fits the port, else what is suggested. */
export function cableOf(
  config: ProjectConfig,
  speed: NicSpeed,
  choice: CableChoice | undefined,
): Cable {
  const base = suggestedCable(config, speed);
  const kind = choice?.kind && cableKinds(speed).includes(choice.kind) ? choice.kind : base.kind;
  return { kind, lengthM: choice?.lengthM ?? base.lengthM };
}

/** The cable of a server's port; a server with ports of its own has cables of its own. */
export const portCable = (
  config: ProjectConfig,
  ref: string,
  speed: NicSpeed,
  node?: number,
): Cable =>
  cableOf(
    config,
    speed,
    (node === undefined ? config : configForNode(config, node)).network.cables?.[ref],
  );

/** How far a cable usually reaches at this speed, in metres. */
export function reach(kind: CableKind, speed: NicSpeed): number {
  switch (kind) {
    case 'copper':
      return 100;
    case 'dac':
      return speed === '1G' || speed === '10G' ? 7 : 5;
    case 'aoc':
      return 100;
    case 'multimode':
      return { '1G': 550, '2.5G': 300, '10G': 300, '25G': 100, '40G': 150, '100G': 100 }[speed];
    case 'singlemode':
      return 10_000;
  }
}

/** The kind of module a port of this speed takes. */
export const MODULE: Record<NicSpeed, string> = {
  ...{ '1G': 'SFP', '2.5G': 'SFP', '10G': 'SFP+', '25G': 'SFP28', '40G': 'QSFP+' },
  '100G': 'QSFP28',
};
/** What the port of a server or a switch looks like for this cable. */
export const connector = (kind: CableKind, speed: NicSpeed): string =>
  kind === 'copper' ? 'RJ45' : MODULE[speed];

const OPTICS: Partial<Record<NicSpeed, readonly [string, string]>> = {
  ...{ '1G': ['1000BASE-SX', '1000BASE-LX'], '10G': ['10GBASE-SR', '10GBASE-LR'] },
  ...{ '25G': ['25GBASE-SR', '25GBASE-LR'], '40G': ['40GBASE-SR4', '40GBASE-LR4'] },
  '100G': ['100GBASE-SR4', '100GBASE-LR4'],
};
/** The transceiver at each end of a fibre cable; null for cables that have their own ends. */
export function transceiver(kind: CableKind, speed: NicSpeed): string | null {
  const both = OPTICS[speed];
  if (!both || (kind !== 'multimode' && kind !== 'singlemode')) return null;
  return `${MODULE[speed]} ${both[kind === 'multimode' ? 0 : 1]}`;
}

/** Four fibres each way in one plug, for 40 and 100 GbE over a short distance. */
export const fibrePlug = (kind: CableKind, speed: NicSpeed): 'LC' | 'MPO' =>
  kind === 'multimode' && (speed === '40G' || speed === '100G') ? 'MPO' : 'LC';

/** Between two switches that act as one, so that one cable can fail. */
export const PEER_CABLES = 2;
/** The switches with cables between them: each group that acts as one, one after the other. */
export const peerPairs = (config: ProjectConfig): [number, number][] =>
  actingAsOne(config).flatMap((g) => g.slice(1).map((b, i): [number, number] => [g[i]!, b]));

/** What a cable is for; `device` names one of `deviceCables`. */
/** A cable somebody plugged in between two switches: its ends, and the switch of each. */
interface PlainLink {
  ends: [id: string, far: string];
  pair: [number, number];
}
export const plainLinks = (config: ProjectConfig): PlainLink[] => {
  const there = allSwitches(config);
  return (config.switchFaces?.own ?? []).flatMap((o): PlainLink[] => {
    const to = o.far && o.device ? indexOfKey(o.device) : null;
    const from = switchIndex(o.on);
    // Each of its ends names the other one: it counts once.
    if (to === null || !o.far || o.id > o.far) return [];
    return there.includes(from) && there.includes(to)
      ? [{ ends: [o.id, o.far], pair: [from, to] }]
      : [];
  });
};

export type CableUse = 'server' | 'mesh' | 'oob' | 'peer' | 'link' | 'device';

export interface CableRun {
  use: CableUse;
  /** Key of the choice in `order.cables`; missing for the ports of the servers. */
  key?: string;
  /** The device beside the servers. */
  device?: 'pbs' | 'veeam' | 'pdm' | 'qdevice' | 'nas' | 'san' | 'router';
  /** The storage of a NAS or SAN. */
  storage?: string;
  count: number;
  speed: NicSpeed;
  cable: Cable;
}

const fastest = (speeds: readonly NicSpeed[]): NicSpeed =>
  speeds.reduce((a, b) => (NIC_SPEED_GBPS[b] > NIC_SPEED_GBPS[a] ? b : a), '1G');

/** Of the ports that go to a switch: the cables between the servers say nothing about it. */
const fastestToSwitch = (plan: NetworkPlan): NicSpeed =>
  fastest(
    plan.links
      .filter((l) => !l.purposes.includes('unused'))
      .flatMap((l) => l.members.map((m) => m.speed)),
  );

/** The Ethernet cables of the devices beside the servers, to the cluster's switches. */
export function deviceCables(config: ProjectConfig, plan: NetworkPlan): CableRun[] {
  const out: CableRun[] = [];
  const add = (
    device: NonNullable<CableRun['device']>,
    key: string,
    count: number,
    speed: NicSpeed,
    storage?: string,
  ) => {
    const choice = config.order?.cables?.[key];
    const s = choice?.speed ?? speed;
    out.push({
      ...{ use: 'device', device, key, count, speed: s, cable: cableOf(config, s, choice) },
      ...(storage ? { storage } : {}),
    });
  };
  const top = fastestToSwitch(plan);
  // Backups come from every server at once, so 10 GbE where the servers have it.
  const host: NicSpeed = NIC_SPEED_GBPS[top] >= 10 ? '10G' : top;
  for (const h of backupHosts(config))
    if (!(h === 'pbs' && config.backup.pbsPlacement !== 'dedicated'))
      add(h, h, dualHomed(config, h) ? 2 : 1, host);
  const router = routerOf(config);
  if (router && isRouterDevice(router))
    add(
      'router',
      'router',
      isRouterPair(router) || routerDual(config) ? 2 : 1,
      routerSpeed(config, plan),
    );
  if (managerRoom(config)) add('pdm', 'pdm', 1, '1G');
  if (plan.derived.hasQDevice) add('qdevice', 'qdevice', qdeviceDualHomed(config) ? 2 : 1, '1G');
  const link = plan.assignments.find((a) => a.role === 'storage')?.link;
  const storageSpeed = plan.links.find((l) => l.name === link)?.members[0]?.speed ?? top;
  for (const p of planStorages(config).filter(onEthernet)) {
    const both = storageDualHomed(config, p) ? 2 : 1;
    if (p.kind === 'shared-file') add('nas', `nas-${p.id}`, both, storageSpeed, p.id);
    if (p.kind === 'shared-block') {
      const arrays = p.main && isMetro(config.storage) ? 2 : 1;
      add('san', `san-${p.id}`, arrays * Math.max(p.paths, both), storageSpeed, p.id);
    }
  }
  return out;
}

/** The speed of each port of a switch, in their order; null while nobody has said them. */
export function portSpeeds(config: ProjectConfig, index: number): NicSpeed[] | null {
  const face = config.switchFaces?.faces[switchId(index)];
  if (!face) return null;
  const all = face.groups.flatMap((g) => Array.from({ length: g.count }, () => g.speed));
  return all.map((speed, i) => face.speeds?.[String(i + 1)] ?? speed);
}

/**
 * The cables between two switches: as fast as the fastest server port, as long as both switches
 * have ports for that. Plugged into slower ones, or with the fast ones taken by the servers, they
 * are of the speed of those ports: a faster cable would only cost more.
 */
function peerSpeed(config: ProjectConfig, plan: NetworkPlan): NicSpeed {
  const top = fastestToSwitch(plan);
  const gbps = (s: NicSpeed) => NIC_SPEED_GBPS[s];
  const { switches } = switchPortPlan(config, plan);
  const devices = deviceCables(config, plan).flatMap((r) => {
    const at = r.device === 'router' ? [] : deviceSwitches(config, r.device!, r.count, r.storage);
    return Array.from({ length: at.length ? r.count : 0 }, (_, i) => ({ speed: r.speed, on: at[i % at.length]! })); // prettier-ignore
  });
  let speed = top;
  for (const index of new Set(peerPairs(config).flat())) {
    const ports = portSpeeds(config, index);
    if (!ports) continue;
    const place = config.switchFaces?.faces[switchId(index)]?.place ?? {};
    const put = Object.entries(place).flatMap(([key, n]) => key.startsWith('peer/') ? (ports[n - 1] ?? []) : []); // prettier-ignore
    const needs = [
      ...(switches.find((s) => s.index === index)?.rows ?? []).map((r) => r.speed),
      ...devices.filter((d) => d.on === index).map((d) => d.speed),
    ];
    const room = (s: NicSpeed) =>
      ports.filter((p) => gbps(p) >= gbps(s)).length - needs.filter((n) => gbps(n) >= gbps(s)).length; // prettier-ignore
    const possible =
      put.length > 0 ? put : [...new Set(ports)].filter((s) => room(s) >= PEER_CABLES);
    if (possible.length === 0) continue;
    const here =
      put.length > 0
        ? possible.reduce((a, b) => (gbps(b) < gbps(a) ? b : a))
        : possible.reduce((a, b) => (gbps(b) > gbps(a) ? b : a));
    if (gbps(here) < gbps(speed)) speed = here;
  }
  return speed;
}

/** The plain cables between switches by speed: as fast as the slower of their two ports. */
function linkSpeeds(config: ProjectConfig, plan: NetworkPlan): Map<NicSpeed, number> {
  const out = new Map<NicSpeed, number>();
  for (const { ends, pair } of plainLinks(config)) {
    const known = ends.flatMap((id, i) => {
      const port = config.switchFaces?.faces[switchId(pair[i]!)]?.place?.[id];
      return port === undefined ? [] : (portSpeeds(config, pair[i]!)?.[port - 1] ?? []);
    });
    const slower = (a: NicSpeed, b: NicSpeed) => (NIC_SPEED_GBPS[b] < NIC_SPEED_GBPS[a] ? b : a);
    const speed = known.length > 0 ? known.reduce(slower) : fastestToSwitch(plan);
    out.set(speed, (out.get(speed) ?? 0) + 1);
  }
  return out;
}

/** Every Ethernet cable of the plan, those of a kind for one purpose together. */
export function cableRuns(config: ProjectConfig, plan: NetworkPlan): CableRun[] {
  const out = new Map<string, CableRun>();
  const add = (run: CableRun) => {
    const id = [run.use, run.key, run.speed, run.cable.kind, run.cable.lengthM].join('|');
    const known = out.get(id);
    if (known) known.count += run.count;
    else out.set(id, { ...run });
  };
  const refs = new Map(
    allNodes(config).map((n) => [
      n.index,
      new Map(namedNics(config, n.index).map((x) => [x.name, `${x.group}.${x.position}`])),
    ]),
  );
  const { switches, management } = switchPortPlan(config, plan);
  for (const row of [...switches.flatMap((s) => s.rows), ...management]) {
    const ref = refs.get(row.node)?.get(row.port) ?? '';
    add({
      ...{ use: 'server', count: 1, speed: row.speed },
      cable: portCable(config, ref, row.speed, row.node),
    });
  }
  if (plan.mesh) {
    const nic = plan.nics.find((x) => x.name === plan.mesh!.ports[0]);
    if (nic)
      add({
        ...{ use: 'mesh', count: plan.mesh.cabling.length, speed: nic.speed },
        cable: portCable(config, nic.ref, nic.speed),
      });
  }
  const choice = (key: string) => config.order?.cables?.[key];
  const peers = peerPairs(config).length;
  if (peers > 0 && plan.links.some((l) => !l.purposes.includes('unused'))) {
    const speed = choice('peer')?.speed ?? peerSpeed(config, plan);
    add({ use: 'peer', key: 'peer', count: peers * PEER_CABLES, speed, cable: cableOf(config, speed, choice('peer')) }); // prettier-ignore
  }
  for (const [port, count] of linkSpeeds(config, plan)) {
    const speed = choice('link')?.speed ?? port;
    add({ use: 'link', key: 'link', count, speed, cable: cableOf(config, speed, choice('link')) });
  }
  // BMCs and management ports are RJ45.
  const oob = oobCables(oobPlan(config));
  if (oob > 0)
    add({ use: 'oob', key: 'oob', count: oob, speed: '1G', cable: { ...cableOf(config, '1G', choice('oob')), kind: 'copper' } }); // prettier-ignore
  for (const run of deviceCables(config, plan)) add(run);
  return [...out.values()];
}

/**
 * HBA ports per server for this many paths over Fibre Channel: from three paths on, each port
 * reaches both controllers of the array through its switch.
 */
export const portsForPaths = (paths: number): number => (paths <= 2 ? paths : Math.ceil(paths / 2));

/** Fibre Channel: the cables from the servers and the arrays to the switches of each SAN. */
export function fibreChannel(config: ProjectConfig): {
  id: string;
  main: boolean;
  switches: number;
  cables: number;
  cable: Cable;
}[] {
  const n = allNodes(config).length;
  return planStorages(config)
    .filter((p) => onHba(p) && p.blockProtocol !== 'sas')
    .map((p) => {
      const arrays = p.main && isMetro(config.storage) ? 2 : 1;
      const choice = config.order?.cables?.[`fc-${p.id}`];
      const rooms = isTwoSites(config);
      return {
        ...{ id: p.id, main: p.main, switches: p.paths > 1 ? 2 : 1 },
        cables: n * portsForPaths(p.paths) + arrays * p.paths,
        cable: {
          kind: choice?.kind === 'singlemode' ? 'singlemode' : 'multimode',
          lengthM: choice?.lengthM ?? (rooms ? 0 : 5),
        },
      };
    });
}

/** The plugs of a server's ports, one entry per port. */
export const serverPorts = (config: ProjectConfig, node: number) =>
  configForNode(config, node).network.nicGroups.flatMap((g, group) =>
    Array.from({ length: g.count }, (_, position) => {
      const { kind } = portCable(config, `${group}.${position}`, g.speed, node);
      return { speed: g.speed, rdma: !!g.rdma, plug: connector(kind, g.speed) };
    }),
  );
