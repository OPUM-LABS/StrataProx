// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasTwoControllers } from '../model/nasControllers.ts';
import { routerCablesOf } from './routerCables.ts';
import {
  backupRoom,
  NIC_SPEED_GBPS,
  isMetro,
  isTwoSites,
  managerRoom,
  qdeviceRoom,
  siteOf,
  siteRoom,
  switchRoom,
  type Room,
} from '../model/derive.ts';
import { onEthernet, onHba, planStorages, storageDetails } from '../model/extraStorage.ts';
import { nameableDevices } from '../model/naming.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { isRouterDevice, routerOf } from '../model/router.ts';
import type { CableChoice, CableKind, NicSpeed, ProjectConfig, SwitchId, SwitchPlug } from '../model/schema.ts'; // prettier-ignore
import {
  actingAsOne,
  allSwitches,
  networkSwitches,
  indexOfKey,
  switchId,
  switchIndex,
  THIRD_SWITCH,
} from '../model/switches.ts';
import { containsIp } from '../lib/ipv4.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { meshEnds, planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobCables, oobPlan, type OobPlan } from './oobPlan.ts';
import { upsRooms } from '../model/ups.ts';
import { plannedServersJack, plannedSwitchJack } from '../model/jacks.ts';
import { onlySlots, usualPlug } from './plugs.ts';
import { usualRouterSpeed } from './router.ts';
import {
  backupHosts,
  dualHomed,
  qdeviceDualHomed,
  routerCables,
  deviceSwitches,
  storageDualHomed,
  switchCabling,
  switchCount,
  uplinksOf,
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
  /** The port of the server is a slot, with a module for this RJ45 cable. */
  module?: true;
}

/** 1 GbE is copper (RJ45) or an SFP port, which takes a module or a DAC; 2.5 GbE is copper. */
export function cableKinds(speed: NicSpeed): readonly CableKind[] {
  if (speed === '2.5G') return ['copper'];
  if (speed === '1G') return ['copper', 'dac', 'multimode', 'singlemode'];
  return speed === '10G'
    ? ['copper', 'dac', 'aoc', 'multimode', 'singlemode']
    : ['dac', 'aoc', 'multimode', 'singlemode'];
}

/** At this speed there are slots, and modules that make an RJ45 jack of one. */
export const takesModule = (speed: NicSpeed): boolean => speed === '10G';
/** What it is called on a list: `SFP+ RJ45 (10GBASE-T)`. */
export const copperModule = (speed: NicSpeed): string =>
  speed === '10G' ? `${MODULE['10G']} RJ45 (10GBASE-T)` : `${MODULE['1G']} RJ45 (1000BASE-T)`;

const LENGTH_M = 3;

/** Between room A and B: what stands elsewhere has a way of its own. */
export const isBetweenRooms = (x: Room | null, y: Room | null): boolean =>
  x !== y && (x === 'a' || x === 'b') && (y === 'a' || y === 'b');

/** Cables of the servers go to the other room: some servers stand there, or one of their switches. */
export function serversApart(config: ProjectConfig): boolean {
  if (isTwoSites(config)) return true;
  const room = siteRoom(siteOf(config, 1));
  return networkSwitches(config).some((i) => isBetweenRooms(room, switchRoom(config, i)));
}

/** Where a device beside the servers stands; null = nowhere of its own. */
export function roomOfDevice(
  config: ProjectConfig,
  device: NonNullable<CableRun['device']>,
  storage?: string,
  /** Which UPS. */
  key?: string,
): Room | null {
  if (device === 'ups') return upsRooms(config).find((r) => r.names.includes(key!))?.room ?? null;
  if (device === 'router') return config.rooms.router ?? 'a';
  if (device === 'qdevice') return qdeviceRoom(config);
  if (device === 'pdm') return managerRoom(config);
  if (device === 'pbs' || device === 'veeam') return backupRoom(config);
  return storageDetails(
    config,
    planStorages(config).find((p) => p.id === storage)!,
  ).room;
}

/**
 * Within a rack a copper cable of three metres does. Between two rooms the length is open, and
 * fast ports need fibre.
 */
export function suggestedCable(
  config: ProjectConfig,
  speed: NicSpeed,
  /** From one room to the other; of the servers and between the switches when nothing is said. */
  rooms = serversApart(config),
  /** What a port with 10 GbE takes. */
  ten: SwitchPlug = plannedServersJack(config),
): Cable {
  const jack = speed === '10G' && ten === 'rj45';
  const slow = NIC_SPEED_GBPS[speed] <= 2.5;
  const lengthM = rooms ? (config.rooms.distanceM ?? 0) : LENGTH_M;
  return { kind: slow || jack ? 'copper' : rooms ? 'multimode' : 'dac', lengthM };
}

/** What was chosen, as far as it fits the port, else what is suggested. */
export function cableOf(
  config: ProjectConfig,
  speed: NicSpeed,
  choice: CableChoice | undefined,
  rooms?: boolean,
  ten?: SwitchPlug,
): Cable {
  const base = suggestedCable(config, speed, rooms, ten);
  const kind = choice?.kind && cableKinds(speed).includes(choice.kind) ? choice.kind : base.kind;
  const module = choice?.module === true && choice.kind === 'copper' && takesModule(speed);
  return {
    kind,
    lengthM: choice?.lengthM ?? base.lengthM,
    ...(module && { module: true as const }),
  };
}

/** The cable of a server's port; a server with ports of its own has cables of its own. */
export const portCable = (
  config: ProjectConfig,
  ref: string,
  speed: NicSpeed,
  node?: number,
  /** Its other end stands in the other room; when nothing is said, whether any does. */
  rooms?: boolean,
): Cable => {
  const from = node === undefined ? config : configForNode(config, node);
  const cable = cableOf(config, speed, from.network.cables?.[ref], rooms, plannedServersJack(from));
  // One length is entered for all servers: those in the other room have the way between the two.
  const { distanceM } = config.rooms;
  return rooms && distanceM ? { ...cable, lengthM: distanceM } : cable;
};

/** The room of server `node`. */
const roomOfServer = (config: ProjectConfig, node: number): Room => siteRoom(siteOf(config, node));

/** The cable from a server to this switch: fibre only where it leaves the room. */
export const cableToSwitch = (
  config: ProjectConfig,
  ref: string,
  speed: NicSpeed,
  node: number,
  at: number,
): Cable =>
  portCable(config, ref, speed, node, isBetweenRooms(roomOfServer(config, node), switchRoom(config, at))); // prettier-ignore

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

/** What the port of a server itself looks like: with a module in it, still a slot. */
export const socketOf = (
  { kind, module }: Pick<Cable, 'kind' | 'module'>,
  speed: NicSpeed,
): string => (module ? MODULE[speed] : connector(kind, speed));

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

/** Between two switches that act as one: two, so that one can fail, unless somebody took one out. */
export const peerCables = ({ network }: ProjectConfig): number => network.switch.pairCables ?? 2;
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

/**
 * The cables between switches that act as one, pair by pair, with their keys at both ends: one in
 * the middle of a stack has cables to both sides.
 */
export function peerLinks(
  config: ProjectConfig,
): { pair: [number, number]; keys: [string[], string[]] }[] {
  // prettier-ignore
  const used = new Map<number, number>();
  return peerPairs(config).map((pair) => {
    const keys = pair.map((i) => {
      const from = used.get(i) ?? 0;
      used.set(i, from + peerCables(config));
      return Array.from({ length: peerCables(config) }, (_, k) => `peer/${from + k + 1}`);
    }) as [string[], string[]];
    return { pair, keys };
  });
}

/** Those between these two: as fast as both of them allow, whatever a third one has. */
export function peerCable(
  config: ProjectConfig,
  plan: NetworkPlan,
  link: ReturnType<typeof peerLinks>[number],
): { speed: NicSpeed; cable: Cable } {
  const choice = config.order?.cables?.peer;
  const speed = choice?.speed ?? peerSpeed(config, plan, link);
  const [x, y] = link.pair;
  const apart = isBetweenRooms(switchRoom(config, x), switchRoom(config, y));
  // Both ends are ports of a switch.
  // One of them has jacks only: then the other one gets a module for the RJ45 cable.
  const jack = link.pair.some((i) => jackAt(config, i) === 'rj45');
  return { speed, cable: cableOf(config, speed, choice, apart, jack ? 'rj45' : 'sfp') };
}

export type CableUse = 'server' | 'direct' | 'mesh' | 'oob' | 'peer' | 'link' | 'own' | 'device';

export interface CableRun {
  use: CableUse;
  /** Key of the choice in `order.cables`; missing for the ports of the servers. */
  key?: string;
  /** The device beside the servers. */
  device?: 'pbs' | 'veeam' | 'pdm' | 'qdevice' | 'nas' | 'san' | 'router' | 'ups';
  /** The storage of a NAS or SAN. */
  storage?: string;
  count: number;
  speed: NicSpeed;
  cable: Cable;
  /** It goes to the other room. */
  far?: boolean;
  /** Of a device beside the servers: every cable by itself, as the switch and the room it goes to need it. */
  each?: { cable: Cable; far: boolean }[];
}

const fastest = (speeds: readonly NicSpeed[]): NicSpeed =>
  speeds.reduce((a, b) => (NIC_SPEED_GBPS[b] > NIC_SPEED_GBPS[a] ? b : a), '1G');

/** Of the ports that go to a switch: the cables between the servers say nothing about it. */
const fastestToSwitch = (plan: NetworkPlan): NicSpeed =>
  fastest(
    plan.links
      .filter((l) => !l.purposes.includes('unused') && !l.to)
      .flatMap((l) => l.members.map((m) => m.speed)),
  );

/** Where each firewall stands: two of them apart, where the servers are in two rooms. */
export const routerRooms = (config: ProjectConfig): Room[] =>
  nameableDevices(config).flatMap((d) => (/^router(-2)?$/.test(d.key) ? [d.room] : []));

/** How fast the ports of each server cable have to be, by the switch it goes to. */
function serverNeeds(config: ProjectConfig, plan: NetworkPlan): Map<number, NicSpeed[]> {
  const out = new Map<number, NicSpeed[]>();
  for (const { index } of allNodes(config)) {
    const own = planForNode(config, index, plan);
    const cabling = switchCabling(config, own, index);
    for (const link of uplinksOf(own))
      link.members.forEach((m, i) => {
        if (isWithoutCable(config, index, m.ref)) return;
        const at = cabling[link.name]?.[i] ?? 0;
        out.set(at, [...(out.get(at) ?? []), m.speed]);
      });
  }
  return out;
}

/** A device beside the servers, before its cables are chosen. */
interface Beside {
  device: NonNullable<CableRun['device']>;
  key: string;
  count: number;
  speed: NicSpeed;
  storage?: string;
  /** The switch of each cable, by turns. */
  at: number[];
  /** Nobody said how fast its ports are, and nothing depends on it: it takes what is free. */
  open: boolean;
}

/** The switch of each of its cables. */
const homes = (d: Beside): number[] =>
  Array.from({ length: d.at.length ? d.count : 0 }, (_, k) => d.at[k % d.at.length]!);

/**
 * Of a firewall or a backup server nobody has said how fast its ports are: with the real ports of
 * the switches known, it is as fast as the port it is in, or as the fastest one that is free. A
 * storage is not asked for less: too few fast ports for it are worth a word.
 */
function withFreeSpeeds(config: ProjectConfig, plan: NetworkPlan, all: Beside[]): Beside[] {
  const portsAt = new Map(all.flatMap((d) => d.at).map((i) => [i, portSpeeds(config, i)]));
  if (!all.some((d) => d.open && d.at.some((i) => portsAt.get(i)))) return all;
  const gbps = (s: NicSpeed) => NIC_SPEED_GBPS[s];
  const needs = serverNeeds(config, plan);
  const take = (i: number, s: NicSpeed) => needs.set(i, [...(needs.get(i) ?? []), s]);
  const placeAt = (i: number) => config.switchFaces?.faces[switchId(i)]?.place ?? {};
  for (const o of config.switchFaces?.own ?? []) {
    const i = switchIndex(o.on);
    const port = portsAt.get(i)?.[(placeAt(i)[o.id] ?? 0) - 1];
    if (port) take(i, port);
  }
  for (const d of all) if (!d.open) for (const i of homes(d)) take(i, d.speed);
  // What the switches pass to each other comes before a firewall that would like to be faster.
  if (!config.meta.running) {
    for (const l of peerLinks(config)) {
      const speed = config.order?.cables?.peer?.speed ?? peerSpeed(config, plan, l);
      for (const i of l.pair) for (let k = 0; k < peerCables(config); k++) take(i, speed);
    }
    for (const l of plainLinks(config))
      if (!isPlaced(config, l)) for (const i of l.pair) take(i, linkSpeed(config, plan, l));
  }
  const routers = routerCables(config).map((c) => c.key as string);
  const slower = (a: NicSpeed, b: NicSpeed) => (gbps(b) < gbps(a) ? b : a);
  return all.map((d) => {
    if (!d.open) return d;
    const on = homes(d);
    const speed = on
      .map((i, k): NicSpeed => {
        const ports = portsAt.get(i);
        if (!ports) return d.speed;
        const key = d.device === 'router' ? routers[k] : `${d.key}/${k + 1}`;
        const mine = ports[(placeAt(i)[key ?? ''] ?? 0) - 1];
        if (mine) return slower(d.speed, mine);
        const many = on.filter((x) => x === i).length;
        const free = (s: NicSpeed) =>
          ports.filter((p) => gbps(p) >= gbps(s)).length -
          (needs.get(i) ?? []).filter((n) => gbps(n) >= gbps(s)).length;
        const fits = [...new Set(ports)].filter((s) => gbps(s) <= gbps(d.speed) && free(s) >= many);
        return free(d.speed) >= many || fits.length === 0
          ? d.speed
          : fits.reduce((a, b) => (gbps(b) > gbps(a) ? b : a));
      })
      .reduce(slower, d.speed);
    for (const i of on) take(i, speed);
    return { ...d, speed };
  });
}

/** The devices beside the servers, as fast as they would like to be. */
function devicesBeside(config: ProjectConfig, plan: NetworkPlan): Beside[] {
  const beside: Beside[] = [];
  const add = (
    device: NonNullable<CableRun['device']>,
    key: string,
    /** So many cables, as long as nobody said how many ports it has. */
    usual: number,
    speed: NicSpeed,
    storage?: string,
  ) => {
    const chosen = config.order?.cables?.[key]?.speed;
    const count = config.network.devicePorts?.[key]?.count ?? usual;
    const at = device === 'router' ? routerCables(config).map((c) => c.switch) : deviceSwitches(config, device, count, storage, key); // prettier-ignore
    const open = chosen === undefined && ['router', 'pbs', 'veeam'].includes(device);
    beside.push({ device, key, count, speed: chosen ?? speed, at, open, ...(storage && { storage }) }); // prettier-ignore
  };
  const top = fastestToSwitch(plan);
  // Backups come from every server at once, so 10 GbE where the servers have it.
  const host: NicSpeed = NIC_SPEED_GBPS[top] >= 10 ? '10G' : top;
  for (const h of backupHosts(config))
    if (!(h === 'pbs' && config.backup.pbsPlacement !== 'dedicated'))
      add(h, h, dualHomed(config, h) ? 2 : 1, host);
  const router = routerOf(config);
  if (router && isRouterDevice(router))
    add('router', 'router', routerCables(config).length, usualRouterSpeed(config, plan));
  if (managerRoom(config)) add('pdm', 'pdm', 1, '1G');
  // The network card of a UPS: the servers ask it over the network.
  if (config.power.connection === 'network')
    for (const r of upsRooms(config)) for (const name of r.names) add('ups', name, 1, '1G');
  if (plan.derived.hasQDevice) add('qdevice', 'qdevice', qdeviceDualHomed(config) ? 2 : 1, '1G');
  // One that kept its address in another network has the ports of that one.
  const speedAt = (address: string | undefined): NicSpeed => {
    const own = plan.assignments.filter((a) => a.hostAddressed && !a.sharesAddressWith);
    const storage = plan.assignments.find((a) => a.role === 'storage');
    const there = address ? own.filter((a) => containsIp(a.subnet, address)) : [];
    const at = there.length === 0 || there.some((a) => a.role === 'storage') ? storage : there[0];
    return plan.links.find((l) => l.name === at?.link)?.members[0]?.speed ?? top;
  };
  for (const p of planStorages(config).filter(onEthernet)) {
    const both = storageDualHomed(config, p) ? 2 : 1;
    if (p.kind === 'shared-file') add('nas', `nas-${p.id}`, hasTwoControllers(config, `nas-${p.id}`) ? both * 2 : both, speedAt(p.addresses[0]), p.id); // prettier-ignore
    if (p.kind === 'shared-block') {
      const arrays = p.main && isMetro(config.storage) ? 2 : 1;
      add('san', `san-${p.id}`, arrays * Math.max(p.paths, both), speedAt(p.addresses[0]), p.id); // prettier-ignore
    }
  }
  return beside;
}

/** RJ45 where no port with 10 GbE of this switch is a slot. */
function jackAt(config: ProjectConfig, index: number): SwitchPlug {
  const id = switchId(index);
  const ten = portLooks(config, id)?.filter((p) => p.speed === '10G') ?? [];
  if (ten.length === 0) return plannedSwitchJack(config, id);
  return ten.every((p) => p.plug === 'rj45') ? 'rj45' : 'sfp';
}

/** The Ethernet cables of the devices beside the servers, to the cluster's switches. */
export function deviceCables(config: ProjectConfig, plan: NetworkPlan): CableRun[] {
  const run = ({ device, key, count, speed: s, storage, at }: Beside): CableRun => {
    const choice = config.order?.cables?.[key];
    // The arrays of a mirrored pair stand one in each room, each at a switch there.
    const pair = device === 'san' && isMetro(config.storage) && planStorages(config).some((p) => p.main && p.id === storage); // prettier-ignore
    // Of two firewalls each stands in a room of its own where there are two.
    const rooms = device === 'router' ? routerRooms(config) : [roomOfDevice(config, device, storage, key)]; // prettier-ignore
    const crosses = Array.from({ length: count }, (_, k) => !pair && isBetweenRooms(rooms[k % rooms.length]!, switchRoom(config, at[k % at.length]!))); // prettier-ignore
    const far = crosses.some(Boolean);
    // Alone in a third room: nobody has said how far that is.
    const alone = device === 'qdevice' && rooms[0] === 'c' && choice?.lengthM === undefined;
    const cableAt = (i: number, away: boolean): Cable => {
      const cable = cableOf(config, s, choice, away, jackAt(config, i));
      return alone ? { ...cable, lengthM: 0 } : cable;
    };
    return {
      ...{ use: 'device', device, key, count, speed: s },
      cable: cableAt(at[0] ?? 0, far),
      each: crosses.map((x, k) => ({ cable: cableAt(at[k % at.length] ?? 0, x), far: x })),
      ...(far && { far }),
      ...(storage ? { storage } : {}),
    };
  };
  return withFreeSpeeds(config, plan, devicesBeside(config, plan)).map(run);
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
function peerSpeed(
  config: ProjectConfig,
  plan: NetworkPlan,
  { pair, keys }: ReturnType<typeof peerLinks>[number],
  count = peerCables(config),
): NicSpeed {
  // Of every server: one of them can have faster ports than the others.
  const own = Object.keys(config.network.nodePorts ?? {}).filter((n) => Number(n) <= allNodes(config).length); // prettier-ignore
  const top = fastest([fastestToSwitch(plan), ...own.map((n) => fastestToSwitch(planForNode(config, Number(n), plan)))]); // prettier-ignore
  const gbps = (s: NicSpeed) => NIC_SPEED_GBPS[s];
  // The port plan asks for the devices, and those ask for this: without a running cluster by itself.
  const servers = config.meta.running
    ? new Map(switchPortPlan(config, plan).switches.map((s) => [s.index, s.rows.map((r) => r.speed)])) // prettier-ignore
    : serverNeeds(config, plan);
  const devices = config.meta.running
    ? deviceCables(config, plan).flatMap((r) => {
        const at = r.device === 'router' ? [] : deviceSwitches(config, r.device!, r.count, r.storage); // prettier-ignore
        return Array.from({ length: at.length ? r.count : 0 }, (_, i) => ({ speed: r.speed, on: at[i % at.length]! })); // prettier-ignore
      })
    : // Those that take what is free come after it, unless somebody has put them into a port.
      devicesBeside(config, plan).flatMap((d) => (d.open ? [] : homes(d).map((on) => ({ speed: d.speed, on })))); // prettier-ignore
  let speed = top;
  for (const [side, index] of pair.entries()) {
    // On a running cluster they are in the ports they were drawn in: faster servers change nothing.
    const drawn = config.network.switch.drawn?.[switchId(index)];
    const ports = portSpeeds(config, index) ?? drawn?.groups.flatMap((g) => Array.from({ length: g.count }, () => g.speed)); // prettier-ignore
    if (!ports) continue;
    const place = config.switchFaces?.faces[switchId(index)]?.place ?? drawn?.place ?? {};
    const put = Object.entries(place).flatMap(([key, n]) => keys[side]!.includes(key) ? (ports[n - 1] ?? []) : []); // prettier-ignore
    const needs = [
      ...(servers.get(index) ?? []),
      ...devices.filter((d) => d.on === index).map((d) => d.speed),
      ...(config.meta.running ? [] : Object.entries(place).flatMap(([key, n]) => (/^(?:router|pbs|veeam)/.test(key) && config.order?.cables?.[key.split('/')[0]!]?.speed === undefined ? (ports[n - 1] ?? []) : []))), // prettier-ignore
    ];
    const room = (s: NicSpeed) =>
      ports.filter((p) => gbps(p) >= gbps(s)).length - needs.filter((n) => gbps(n) >= gbps(s)).length; // prettier-ignore
    const possible = put.length > 0 ? put : [...new Set(ports)].filter((s) => room(s) >= count);
    if (possible.length === 0) continue;
    const here =
      put.length > 0
        ? possible.reduce((a, b) => (gbps(b) < gbps(a) ? b : a))
        : possible.reduce((a, b) => (gbps(b) > gbps(a) ? b : a));
    if (gbps(here) < gbps(speed)) speed = here;
  }
  return speed;
}

const placeOfEnd = (config: ProjectConfig, on: number, id: string) =>
  config.switchFaces?.faces[switchId(on)]?.place?.[id];
const isPlaced = (config: ProjectConfig, { ends, pair }: PlainLink): boolean =>
  ends.some((id, i) => placeOfEnd(config, pair[i]!, id) !== undefined);
/** One that is in no port yet: as fast as both switches still have a port for it. */
function linkSpeed(config: ProjectConfig, plan: NetworkPlan, link: PlainLink): NicSpeed {
  const others = plainLinks(config).filter((l) => !isPlaced(config, l));
  const most = Math.max(1, ...link.pair.map((i) => others.filter((l) => l.pair.includes(i)).length)); // prettier-ignore
  const { ends, pair } = link;
  return peerSpeed(config, plan, { pair, keys: [[ends[0]], [ends[1]]] }, most);
}

interface PortLook {
  speed: NicSpeed;
  plug: SwitchPlug;
}
/** Speed and connector of each port of a switch; null while nobody has said them. */
function portLooks(config: ProjectConfig, id: SwitchId): PortLook[] | null {
  const face = config.switchFaces?.faces[id];
  if (!face) return null;
  const names = face.groups.flatMap((g) => Array.from({ length: g.count }, () => g.name));
  return portSpeeds(config, switchIndex(id))!.map((speed, i) => ({
    speed,
    plug: onlySlots(speed)
      ? 'sfp'
      : (face.plugs?.[String(i + 1)] ?? usualPlug(speed, names[i], plannedSwitchJack(config, id))),
  }));
}

export interface LinkCable {
  ends: PlainLink['ends'];
  pair: PlainLink['pair'];
  speed: NicSpeed;
  cable: Cable;
}

/**
 * The cables somebody plugged in between two switches: as fast as the slower of their two ports, or
 * as the switches allow while they are in none, and with a plug that goes into both where one does.
 */
export function linkCables(config: ProjectConfig, plan: NetworkPlan): LinkCable[] {
  const choice = config.order?.cables?.link;
  const top = fastestToSwitch(plan);
  const gbps = (s: NicSpeed) => NIC_SPEED_GBPS[s];
  const least = (list: readonly NicSpeed[]) => list.reduce((a, b) => (gbps(b) < gbps(a) ? b : a), top); // prettier-ignore
  return plainLinks(config).map(({ ends, pair }) => {
    const looks = ends.map((id, i) => {
      const all = portLooks(config, switchId(pair[i]!));
      const at = config.switchFaces?.faces[switchId(pair[i]!)]?.place?.[id];
      const port = at === undefined ? undefined : all?.[at - 1];
      return port ? [port] : (all ?? []);
    });
    const known = looks.filter((l) => l.length > 0);
    const link = { ends, pair };
    const speed = choice?.speed ?? (isPlaced(config, link) || config.meta.running ? least(known.map((l) => fastest(l.map((p) => p.speed)))) : linkSpeed(config, plan, link)); // prettier-ignore
    // In a port already: what that one takes. In none yet: what those of its speed take.
    const free = !config.meta.running && !isPlaced(config, link);
    const takes = (l: PortLook[]) => {
      const same = free ? l.filter((p) => p.speed === speed) : [];
      return same.length > 0 ? same : l.filter((p) => gbps(p.speed) >= gbps(speed));
    };
    const jack = known.some((l) => takes(l).every((p) => p.plug === 'rj45'));
    const apart = isBetweenRooms(switchRoom(config, pair[0]), switchRoom(config, pair[1]));
    const base = cableOf(config, speed, choice, apart);
    const slots = known.length > 0 && !jack && base.kind === 'copper' && speed !== '2.5G';
    const kind = choice?.kind ? base.kind : jack && !onlySlots(speed) ? 'copper' : slots ? 'dac' : base.kind; // prettier-ignore
    return { ends, pair, speed, cable: { ...base, kind } };
  });
}

/** The cable of each device somebody plugged in: what its port takes. */
function ownCables(config: ProjectConfig): { speed: NicSpeed; cable: Cable }[] {
  const there = allSwitches(config);
  return (config.switchFaces?.own ?? []).flatMap((o) => {
    if (o.far || !there.includes(switchIndex(o.on))) return [];
    const at = config.switchFaces?.faces[o.on]?.place?.[o.id];
    const port = at === undefined ? undefined : portLooks(config, o.on)?.[at - 1];
    const choice = config.order?.cables?.own;
    const speed = choice?.speed ?? port?.speed ?? '1G';
    const base = cableOf(config, speed, choice, false);
    const jack = !port || port.plug === 'rj45';
    const kind = choice?.kind ? base.kind : jack ? 'copper' : base.kind === 'copper' ? 'dac' : base.kind; // prettier-ignore
    return [
      { speed, cable: { ...base, kind: cableKinds(speed).includes(kind) ? kind : base.kind } },
    ];
  });
}

/** The room of what a port for remote maintenance belongs to, by its ID (`bmc-1`, `san-vm-A`). */
export function maintenanceRoom(config: ProjectConfig, id: string): Room | null {
  const server = /^bmc-(\d+)$/.exec(id);
  if (server) return roomOfServer(config, Number(server[1]));
  const sw = indexOfKey(id);
  if (sw !== null) return switchRoom(config, sw === 1 && switchCount(config) === 1 ? 0 : sw);
  if (id.startsWith('bmc-')) return backupRoom(config);
  // `san-tank-A` is the controller of `san-tank`, `san-tankB-A` that of the array in room B.
  const key = id.replace(/^(san-.+)-[AB]$/, '$1');
  return nameableDevices(config).find((d) => d.key === key)?.room ?? null;
}

/** How many cables of the remote maintenance go to the other room, by where their device stands. */
export function maintenanceApart(config: ProjectConfig, oob: OobPlan): number {
  const count = switchCount(config);
  const roomOf = (sw: number): Room => switchRoom(config, sw === 1 && count === 1 ? 0 : sw);
  return oob.ports.filter(
    (p) =>
      p.cabled && isBetweenRooms(maintenanceRoom(config, p.id), roomOf(p.switch ?? THIRD_SWITCH)),
  ).length;
}

/** From a server straight to the router of the internet line, which may stand in the other room. */
export const cableToRouter = (config: ProjectConfig, { ref, speed }: { ref: string; speed: NicSpeed }, node: number) => // prettier-ignore
  portCable(config, ref, speed, node, isBetweenRooms(roomOfServer(config, node), config.rooms.router ?? 'a')); // prettier-ignore

/** Every Ethernet cable of the plan, those of a kind for one purpose together. */
export function cableRuns(config: ProjectConfig, plan: NetworkPlan): CableRun[] {
  const out = new Map<string, CableRun>();
  const add = (run: CableRun) => {
    const id = [run.use, run.key, run.speed, run.cable.kind, run.cable.lengthM, run.cable.module].join('|'); // prettier-ignore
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
      cable: cableToSwitch(config, ref, row.speed, row.node, row.switch),
    });
  }
  // Straight to the router of the internet line.
  for (const { node, member } of routerCablesOf(config, plan))
    add({ use: 'direct', count: 1, speed: member.speed, cable: cableToRouter(config, member, node) }); // prettier-ignore
  // From server to server, as fast as the slower of the two ports.
  meshEnds(config, plan).forEach(({ a, b }, i) => {
    const slow = a && b && b.gbps < a.gbps ? b : a;
    if (!slow || !b) return;
    const ends = plan.mesh!.cabling[i]!;
    const { node } = ends[slow === a ? 'a' : 'b'];
    const apart = isBetweenRooms(roomOfServer(config, ends.a.node), roomOfServer(config, ends.b.node)); // prettier-ignore
    add({
      ...{ use: 'mesh', count: 1, speed: slow.speed },
      cable: portCable(config, slow.ref, slow.speed, node, apart),
    });
  });
  const choice = (key: string) => config.order?.cables?.[key];
  if (plan.links.some((l) => !l.purposes.includes('unused')))
    for (const link of peerLinks(config))
      add({
        use: 'peer',
        key: 'peer',
        count: peerCables(config),
        ...peerCable(config, plan, link),
      });
  for (const { speed, cable } of linkCables(config, plan))
    add({ use: 'link', key: 'link', count: 1, speed, cable });
  for (const { speed, cable } of ownCables(config))
    add({ use: 'own', key: 'own', count: 1, speed, cable });
  // BMCs and management ports are RJ45.
  const oob = oobPlan(config);
  const apart = maintenanceApart(config, oob);
  for (const [count, far] of [[oobCables(oob) - apart, false], [apart, true]] as const) // prettier-ignore
    if (count > 0)
      add({ use: 'oob', key: 'oob', count, speed: '1G', cable: { ...cableOf(config, '1G', choice('oob'), far), kind: 'copper' } }); // prettier-ignore
  for (const { each = [], ...run } of deviceCables(config, plan))
    for (const { cable, far } of each) add({ ...run, count: 1, cable, ...(run.far && { far }) });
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
      const cable = portCable(config, `${group}.${position}`, g.speed, node);
      return { speed: g.speed, rdma: !!g.rdma, plug: socketOf(cable, g.speed) };
    }),
  );

/** The cables a port has on these servers, each as long as its way needs it. */
export function cablesOfPort(
  config: ProjectConfig,
  plan: NetworkPlan,
  ref: string,
  speed: NicSpeed,
  nodes: readonly number[],
): Cable[] {
  const { switches, management } = switchPortPlan(config, plan);
  const rows = [...switches.flatMap((s) => s.rows), ...management];
  const mine = rows.filter((r) => nodes.some((n) => r.key === `server-${n}/${ref}`));
  return mine.length > 0
    ? mine.map((r) => cableToSwitch(config, ref, r.speed, r.node, r.switch))
    : [portCable(config, ref, speed, nodes[0])];
}

/** Cables that are longer than their kind reaches at this speed. */
export const tooLongCables = (config: ProjectConfig, plan: NetworkPlan): CableRun[] =>
  cableRuns(config, plan).filter((r) => r.cable.lengthM > reach(r.cable.kind, r.speed));

type Chosen = Record<string, CableChoice>;
/** Every length that was entered goes through `fit`; the kinds stay. */
function withChoices(c: ProjectConfig, fit: (x: CableChoice) => CableChoice): ProjectConfig {
  const all = (list: Chosen): Chosen =>
    Object.fromEntries(Object.entries(list).map(([k, x]) => [k, fit(x)]));
  const { cables, nodePorts } = c.network;
  return {
    ...c,
    network: {
      ...c.network,
      ...(cables && { cables: all(cables) }),
      ...(nodePorts && {
        nodePorts: Object.fromEntries(
          Object.entries(nodePorts).map(([k, p]) => [
            k,
            p.cables ? { ...p, cables: all(p.cables) } : p,
          ]),
        ),
      }),
    },
    ...(c.order?.cables && { order: { ...c.order, cables: all(c.order.cables) } }),
  };
}

/** Lengths that are only right between two rooms are the usual ones of a rack again. */
export const withRackLengths = (c: ProjectConfig): ProjectConfig =>
  withChoices(
    c,
    ({ lengthM, ...x }) =>
    lengthM !== undefined && lengthM > reach('dac', '1G') ? x : { ...x, ...(lengthM !== undefined && { lengthM }) }, // prettier-ignore
  );
/** Fibre instead of cables with fixed ends that are longer than those reach. */
export const withFibreForLong = (c: ProjectConfig): ProjectConfig =>
  withChoices(c, (x) =>
    (x.lengthM ?? c.rooms.distanceM ?? 0) > reach('dac', '1G') && x.kind !== 'singlemode'
      ? { ...x, kind: 'multimode' }
      : x,
  );
