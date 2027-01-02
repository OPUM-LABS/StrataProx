// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { cephLoss, cephMonitors, cephCapacity } from './cephCapacity.ts';
import { maintenanceRoom } from './cables.ts';
import { pathedSans } from '../model/inactive.ts';
import { upsRooms } from '../model/ups.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { cutOffServers, islandsOf, qdeviceReached, type CutOff } from './switchNet.ts';
import { itemsAlone } from './switchItems.ts';
import {
  storageNodes,
  hasCeph,
  onEthernet,
  planStorages,
  storageDetails,
  type PlanStorage,
  holdsDisks,
} from '../model/extraStorage.ts';
import {
  backupRoom,
  isMetro,
  managerRoom,
  qdeviceRoom,
  storageRoom,
  switchRoom,
  switchesActAsOne,
  type Room,
} from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  bondSwitches,
  networkSwitches,
  onlyForMaintenance,
  pairFrom,
  pickedFor,
  pickedIndex,
  switchIndex,
  THIRD_SWITCH,
} from '../model/switches.ts';
import { isRouterDevice, isRouterPair, routerOf, routerOnBoth } from '../model/router.ts';
import type { ProjectConfig, SwitchItem, TrafficRole, UplinkSwitch } from '../model/schema.ts';
import { planForNode, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';
import { switchWord } from './switchNames.ts';

/**
 * Which switch every uplink port goes to, and what a switch failure does to the cluster.
 * Pure. The cabling rule is the one the plan tells the user to follow (prep.switches), so
 * the failure simulation in the topology diagram matches the real cabling.
 */

/** The uplinks to the switches: every link that carries something (unused ports stay unplugged). */
export const uplinksOf = (plan: NetworkPlan): Link[] =>
  plan.links.filter((l) => !l.purposes.includes('unused') && !l.to);
/** Those whose cable goes straight to the router of the internet line. */
export const routerLinks = (plan: NetworkPlan): Link[] => plan.links.filter((l) => l.to);

/** One, or the two the servers are plugged into; further ones carry what somebody puts there. */
export const switchCount = (config: ProjectConfig): number =>
  config.network.switch.redundantSwitches ? 2 : 1;

/** The third switch in a cabling, also while it is there for remote maintenance only. */
export const MANAGEMENT_SWITCH = THIRD_SWITCH;

/**
 * Switch index per member of every uplink, in member order.
 *
 * - A port goes where the user says.
 *
 * - One switch: everything goes to it.
 * - Two switches: bond members alternate A, B, A, B (each bond survives either switch).
 *   Single ports carrying the two Corosync rings go to different switches (link0 on A,
 *   link1 on B), so one ring always survives. The other single ports are spread evenly.
 *
 * `node`: as it is on this server, where single ports can go elsewhere than on the others.
 */
export function switchCabling(
  config: ProjectConfig,
  plan: NetworkPlan,
  node?: number,
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const uplinks = uplinksOf(plan);
  const one = switchCount(config) === 1;
  const singles: Link[] = [];
  for (const l of uplinks) {
    if (l.members.length !== 1 || one || pickedFor(config, l.members)[0] !== null)
      out[l.name] = bondSwitches(config, l.members);
    else singles.push(l);
  }
  const ringLink = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  const ring0 = ringLink('corosync0');
  const ring1 = ringLink('corosync1');
  const load = [0, 0];
  const at = (l: Link) => plan.nics.findIndex((n) => n.ref === l.members[0]!.ref);
  const place = (l: Link, sw: number) => {
    out[l.name] = [sw];
    load[sw]!++;
  };
  const single0 = singles.find((l) => l.name === ring0);
  const single1 = singles.find((l) => l.name === ring1 && l !== single0);
  // Both links on one port: that one stays where the order of the ports puts it, also when the
  // other link has only just been moved there.
  const alone = plan.links.filter((l) => l.members.length === 1).sort((a, b) => at(a) - at(b));
  if (single0) place(single0, ring0 === ring1 ? alone.indexOf(single0) % 2 : 0);
  if (single1) place(single1, 1);
  // The two paths to a SAN too.
  const path2 = singles.find((l) => l.name === ringLink('storage2'));
  const path1 = path2 && singles.find((l) => l.name === ringLink('storage') && l !== path2);
  if (path1 && path2 && !out[path1.name] && !out[path2.name]) {
    place(path1, 0);
    place(path2, 1);
  }
  for (const l of singles) if (!out[l.name]) place(l, load[1]! < load[0]! ? 1 : 0);
  const own = node === undefined ? undefined : config.network.nodeSwitches?.[String(node)];
  if (own)
    for (const l of uplinks) {
      const mine = pickedFor(config, l.members, node);
      out[l.name] = out[l.name]!.map((s, i) => (own[l.members[i]!.ref] ? (mine[i] ?? s) : s));
    }
  return out;
}

export interface ServerCabling {
  index: number;
  hostname: string;
  plan: NetworkPlan;
  /** As `switchCabling`, on this server. */
  cabling: Record<string, number[]>;
}
/** Each server with its own ports and cables; those like the others share one plan. */
export function serverCablings(config: ProjectConfig, plan: NetworkPlan): ServerCabling[] {
  const shared = { plan, cabling: switchCabling(config, plan) };
  const { nodePorts, nodeSwitches } = config.network;
  return allNodes(config).map(({ index, hostname }) => {
    const own = planForNode(config, index, plan);
    const like = own === plan && !nodePorts?.[String(index)] && !nodeSwitches?.[String(index)];
    return { index, hostname, ...(like ? shared : { plan: own, cabling: switchCabling(config, own, index) }) }; // prettier-ignore
  });
}

/**
 * The port something hangs on, by server where they differ: `nic4`, `nic4 (pve3: nic5)`, or
 * `nic3 (pve1, pve2)` where it goes on on the others.
 */
export function portsByServer(
  list: readonly { hostname: string; link: string | undefined }[],
  usual: string,
): string {
  const groups = new Map<string, string[]>();
  for (const { hostname, link } of list)
    if (link) groups.set(link, [...(groups.get(link) ?? []), hostname]);
  if (groups.size === 0) return usual;
  const named = [...groups].sort(([a], [b]) => Number(b === usual) - Number(a === usual));
  if (list.some((s) => !s.link)) return named.map(([l, hosts]) => `${l} (${hosts.join(', ')})`).join(', '); // prettier-ignore
  const [first, ...rest] = named;
  return rest.length === 0 ? first![0] : `${first![0]} (${rest.map(([l, hosts]) => `${hosts.join(', ')}: ${l}`).join('; ')})`; // prettier-ignore
}

/** Switches a link reaches (sorted, unique). */
export const switchesOf = (cabling: Record<string, number[]>, link: string): number[] =>
  [...new Set(cabling[link] ?? [])].sort();

/** Nothing but SANs on the storage network: what has a second path loses nothing with the first. */
const onlySans = (config: ProjectConfig): boolean =>
  planStorages(config)
    .filter(onEthernet)
    .every((p) => p.kind === 'shared-block');

/** Traffic that stops something when its link is gone. */
export type VitalTraffic = 'vm' | 'ceph' | 'storage' | 'corosync';

/**
 * Links that reach only one switch although there are two, with the traffic that has no
 * other way: the failure of that switch stops the VMs, the storage or the quorum.
 */
export function singleSwitchLinks(
  config: ProjectConfig,
  plan: NetworkPlan,
  node?: number,
): { link: string; traffic: VitalTraffic[] }[] {
  const whole = switchCabling(config, plan, node);
  // On one server only the cables that are there count: left out on purpose is still left out.
  const cabling =
    node === undefined
      ? whole
      : Object.fromEntries(
          uplinksOf(plan).map((l) => [
            l.name,
            (whole[l.name] ?? []).filter(
              (_, i) => !isWithoutCable(config, node, l.members[i]!.ref),
            ),
          ]),
        );
  const linkOf = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  const rings = [linkOf('corosync0'), linkOf('corosync1')].filter((l) => l !== undefined);
  const reached = new Set(rings.flatMap((l) => cabling[l] ?? []));
  const paths = [linkOf('storage'), linkOf('storage2')].map((l) => (l ? (cabling[l] ?? []) : []));
  const twoPaths = onlySans(config) && new Set(paths.flat()).size > 1 && paths[1]!.length > 0;
  return uplinksOf(plan)
    .filter((l) => switchesOf(cabling, l.name).length === 1)
    .map((l) => {
      const carries = (...roles: TrafficRole[]) => roles.some((r) => linkOf(r) === l.name);
      const traffic: VitalTraffic[] = [
        ...(carries('vm') ? (['vm'] as const) : []),
        ...(carries('cephPublic', 'cephCluster') ? (['ceph'] as const) : []),
        // A SAN goes on over its other path.
        ...(carries('storage', 'storage2') && !twoPaths ? (['storage'] as const) : []),
        // Corosync only when no ring reaches the other switch.
        ...(rings.includes(l.name) && reached.size === 1 ? (['corosync'] as const) : []),
      ];
      return { link: l.name, traffic };
    })
    .filter((l) => l.traffic.length > 0);
}

/** Bridges beside the main one whose only cables reach one of several switches, with their link. */
export function bridgesOnOne(
  config: ProjectConfig,
  plan: NetworkPlan,
  node?: number,
): { link: string; bridge: string }[] {
  const cabling = switchCabling(config, plan, node);
  const main = plan.assignments.find((a) => a.role === 'vm')?.link;
  return uplinksOf(plan).flatMap((l) =>
    l.bridge && l.name !== main && l.purposes.includes('bridge') && switchesOf(cabling, l.name).length === 1 // prettier-ignore
      ? [{ link: l.name, bridge: l.bridge }]
      : [],
  );
}

/** The link the web interface and SSH hang on, when it reaches only one of two switches. */
export function managementOnOne(
  config: ProjectConfig,
  plan: NetworkPlan,
  node?: number,
): string | null {
  const link = plan.assignments.find((a) => a.role === 'management')?.link;
  const reached = link ? switchesOf(switchCabling(config, plan, node), link) : [];
  // A switch of its own for it is planned that way.
  return link &&
    switchCount(config) > 1 &&
    reached.length === 1 &&
    !(reached[0] === THIRD_SWITCH && onlyForMaintenance(config))
    ? link
    : null;
}

/**
 * The links of the storage traffic (Ceph, NAS, Ethernet SAN, ZFS replication), and the one
 * among them that the VMs use too, if any.
 */
export function storageNetwork(
  config: ProjectConfig,
  plan: NetworkPlan,
): { links: string[]; shared: string | null; roles: TrafficRole[] } {
  const kinds: TrafficRole[] = ['storage', 'cephPublic', 'cephCluster'];
  if (config.storage.primary === 'zfs-replication') kinds.push('migration');
  const here = plan.assignments.filter((a) => kinds.includes(a.role));
  const links = [...new Set(here.map((a) => a.link))];
  const frontend = plan.links.find((l) => l.purposes.includes('frontend'))?.name;
  return {
    links,
    shared: links.find((l) => l === frontend) ?? null,
    roles: here.map((a) => a.role),
  };
}

/**
 * The storage traffic by the ways it takes, when it takes more than one: e.g. Ceph with the VMs, and
 * a NAS with the management. Empty = it has one way, and `storageNetwork` says all of it. Pure.
 */
export function storageWays(
  config: ProjectConfig,
  plan: NetworkPlan,
): { roles: TrafficRole[]; link: string; withVms: boolean }[] {
  const { links, roles, shared } = storageNetwork(config, plan);
  if (links.length < 2 || plan.mesh) return [];
  return links.map((link) => ({
    link,
    withVms: link === shared,
    roles: roles.filter((r) => plan.assignments.some((a) => a.role === r && a.link === link)),
  }));
}

/** The first switch standing in a room, if any (v1.14 rooms). */
function switchIn(config: ProjectConfig, room: Room | null): number | null {
  // Every switch in one room: keep the fixed ones.
  if (
    new Set(Array.from({ length: switchCount(config) }, (_, i) => switchRoom(config, i))).size < 2
  )
    return null;
  for (let i = 0; i < switchCount(config); i++) if (switchRoom(config, i) === room) return i;
  return null;
}

/** The switch picked for a single uplink, when there are several to pick from. */
const picked = (config: ProjectConfig, dual: boolean, pick: UplinkSwitch | null): number | null =>
  dual ? null : pickedIndex(config, pick);
/** The two switches of something with two cables: the first two, unless another one was picked. */
const pairOf = (config: ProjectConfig, pick: UplinkSwitch | null): number[] =>
  pairFrom(config, pickedIndex(config, pick) ?? 0);

/**
 * The external hosts' switch: the one picked for a single uplink, else one in their own room,
 * else the QDevice on A and the backup server on the last switch. A second NIC goes to the
 * other switch.
 */
export const qdeviceSwitch = (config: ProjectConfig): number =>
  picked(config, config.cluster.qdeviceDualUplink, config.cluster.qdeviceUplink) ??
  switchIn(config, qdeviceRoom(config)) ??
  0;
export const backupSwitch = (config: ProjectConfig): number =>
  picked(config, config.backup.dualUplink, config.backup.uplink) ??
  switchIn(config, backupRoom(config)) ??
  switchCount(config) - 1;
/** A Datacenter Manager of its own has one cable, to a switch in its room. */
export const managerSwitch = (config: ProjectConfig): number =>
  switchIn(config, managerRoom(config)) ?? 0;
/** The switches these are plugged into, one or two. */
export const qdeviceSwitches = (config: ProjectConfig): number[] =>
  qdeviceDualHomed(config) ? pairOf(config, config.cluster.qdeviceUplink) : [qdeviceSwitch(config)];
export const backupSwitches = (config: ProjectConfig, host: 'pbs' | 'veeam'): number[] =>
  dualHomed(config, host) ? pairOf(config, config.backup.uplink) : [backupSwitch(config)];
/** Those of one storage; without one, of the storage of new VMs. */
export function storageSwitches(
  config: ProjectConfig,
  p: PlanStorage = planStorages(config)[0]!,
): number[] {
  return storageDualHomed(config, p)
    ? pairOf(config, storageDetails(config, p).uplink.pick)
    : [storageSwitch(config, p)];
}
/**
 * The switches the cables of a storage, the QDevice or a backup server go to by turns. A SAN has
 * several cables also where nobody asked for a second way.
 */
export function deviceSwitches(
  config: ProjectConfig,
  device: 'nas' | 'san' | 'qdevice' | 'pbs' | 'veeam' | 'pdm' | 'ups',
  cables: number,
  /** Which NAS or SAN, by its ID. */
  storage?: string,
  /** Which UPS. */
  key?: string,
): number[] {
  const at =
    device === 'qdevice'
      ? qdeviceSwitches(config)
      : device === 'pdm'
        ? [managerSwitch(config)]
        : device === 'ups'
          ? [
              jackSwitch(
                config,
                `${key}/1`,
                switchIn(
                  config,
                  upsRooms(config).find((r) => r.names.includes(key!))?.room ?? null,
                ) ?? 0,
              ),
            ]
          : device === 'nas' || device === 'san'
            ? storageSwitches(
                config,
                planStorages(config).find((p) => p.id === storage),
              )
            : backupSwitches(config, device);
  // Whoever chose one switch for it wants all of its cables there.
  const p = storage === undefined ? undefined : planStorages(config).find((x) => x.id === storage);
  const chosen =
    p && !storageDetails(config, p).uplink.dual && storageDetails(config, p).uplink.pick;
  return cables > 1 && at.length === 1 && switchCount(config) > 1 && !chosen
    ? pairFrom(config, at[0]!)
    : at;
}
/**
 * Where a cable that needs an RJ45 port goes: to the usual switch, or to one in the same room that
 * has a port for it (`network.jackOn`, engine/placesKept.ts). `key` as in the pictures.
 */
export function jackSwitch(config: ProjectConfig, key: string, usual: number): number {
  const id = config.network.jackOn?.[key];
  if (!id) return usual;
  const index = switchIndex(id);
  const there = networkSwitches(config).includes(index);
  if (!there) return usual;
  // In the room of the usual one, or in that of the device itself.
  const room = switchRoom(config, index);
  const near = room === switchRoom(config, usual) || (key.startsWith('oob/') && room === maintenanceRoom(config, key.slice(4))); // prettier-ignore
  return near ? index : usual;
}

/** The other one of the first two, for a second NIC. */
export const otherSwitch = (index: number): number => (index === 0 ? 1 : 0);

/**
 * The cables of a firewall or router beside the servers, each with its switch: the first goes to one
 * in its room, a second one to the other, unless somebody picked another.
 */
export function routerCables(
  config: ProjectConfig,
): { key: 'router' | 'router-2' | 'router/2'; switch: number }[] {
  const r = routerOf(config);
  if (!r || !isRouterDevice(r)) return [];
  const several = switchCount(config) > 1;
  const first = switchIn(config, config.rooms.router ?? 'a') ?? 0;
  const second = isRouterPair(r) ? 'router-2' : routerOnBoth(r) && several ? 'router/2' : null;
  const keys = second ? (['router', second] as const) : (['router'] as const);
  return keys.map((key, i) => {
    const id = r.on?.[key];
    const picked = id === undefined ? -1 : switchIndex(id);
    const usual = i === 1 && several ? otherSwitch(first) : first;
    return { key, switch: networkSwitches(config).includes(picked) ? picked : usual };
  });
}
/** The switches a firewall or router is connected to, each once. */
export const routerSwitches = (config: ProjectConfig): number[] => [
  ...new Set(routerCables(config).map((c) => c.switch)),
];

/** The switch a NAS or Ethernet SAN hangs on when it has ports on one switch only. */
export function storageSwitch(
  config: ProjectConfig,
  p: PlanStorage = planStorages(config)[0]!,
): number {
  const { uplink, room } = storageDetails(config, p);
  const own = p.index !== undefined && config.storage.extra[p.index]?.uplink !== undefined;
  return (
    picked(config, uplink.dual, uplink.pick) ??
    switchIn(config, own ? room : storageRoom(config)) ??
    0
  );
}

/**
 * NAS and Ethernet SANs (iSCSI, NVMe/TCP), main or extra: reached over the switches. A metro
 * pair is left out: its arrays stand at their own sites with their own paths.
 */
export const switchedStorages = (config: ProjectConfig): PlanStorage[] =>
  planStorages(config).filter((p) => onEthernet(p) && !(p.main && isMetro(config.storage)));

/**
 * Whether the port a device is reached at works together with one on the other switch: its ports go
 * to the two by turns. As long as nobody said something else, both of them do.
 */
export const reachesBoth = (config: ProjectConfig, key: string): boolean => {
  const own = config.network.devicePorts?.[key];
  const bond = own?.bonds.find((b) => b.ports.includes(1));
  return !own || (bond?.ports.some((p) => p % 2 === 0 && p <= own.count) ?? false);
};

/** Whether such a storage has ports on two switches. */
export const storageDualHomed = (
  config: ProjectConfig,
  p: PlanStorage = planStorages(config)[0]!,
): boolean =>
  storageDetails(config, p).uplink.dual &&
  switchCount(config) > 1 &&
  reachesBoth(config, `nas-${p.id}`);

/** Whether the QDevice also has a NIC on the last switch (`cluster.qdeviceDualUplink`). */
export const qdeviceDualHomed = (config: ProjectConfig): boolean =>
  config.cluster.qdevice === 'available' &&
  config.cluster.qdeviceDualUplink &&
  switchCount(config) > 1;

/** Backup hosts reached over the cluster's switches: Veeam, and a PBS of its own (not a VM). */
export function backupHosts(config: ProjectConfig): ('pbs' | 'veeam')[] {
  const { solution, pbsPlacement } = config.backup;
  return [
    ...(solution.includes('pbs') && pbsPlacement !== 'vm' ? (['pbs'] as const) : []),
    ...(solution.includes('veeam') ? (['veeam'] as const) : []),
  ];
}

/**
 * Whether a backup host also has a NIC on Switch A (`backup.dualUplink`). Needs a second
 * switch, and a host on site: a remote PBS is reached over one way in.
 */
export const dualHomed = (config: ProjectConfig, host: 'pbs' | 'veeam'): boolean =>
  config.backup.dualUplink &&
  switchCount(config) > 1 &&
  reachesBoth(config, host) &&
  !(host === 'pbs' && config.backup.pbsPlacement === 'remote');

export type LinkState = 'up' | 'degraded' | 'down';
export type Severity = 'critical' | 'warning' | 'info';

export interface FailureEffect {
  severity: Severity;
  text: string;
  /** Something people use is out of reach, though the guests run on. */
  cuts?: true;
  /** Nobody misses it as long as all runs, but whoever stands before the failure does. */
  lacks?: true;
  /** The whole cluster stops with it. */
  all?: true;
  /** Guests are down for a moment: they start again on another server. */
  restarts?: true;
}

/**
 * outage: something stops; partly: the guests run on, something else is out of reach; degraded:
 * runs with less redundancy; ok: nothing changes.
 */
export type SwitchVerdict = 'ok' | 'degraded' | 'partly' | 'outage';

export interface SwitchFailure {
  /** State of every uplink, by link name. */
  links: Record<string, LinkState>;
  /** Members left per link (for "1 of 2"). */
  left: Record<string, number>;
  verdict: SwitchVerdict;
  effects: FailureEffect[];
}

/**
 * A device of the user's own without a cable to a switch that is left; without `down`, one that
 * hangs on a single switch. Two entries with one name are two cables of one device.
 */
export const ownAlone = (
  config: ProjectConfig,
  item: SwitchItem,
  down: readonly number[] = [switchIndex(item.on)],
): boolean =>
  !(config.switchFaces?.own ?? []).some(
    (x) =>
      (x.device !== undefined || item.device !== undefined
        ? x.device === item.device
        : x.name !== '' && x.name === item.name) && !down.includes(switchIndex(x.on)),
  );

/** Servers that still run and have cables, but no way to the others. */
function apartEffects(
  config: ProjectConfig,
  apart: readonly CutOff[],
  locale: Locale,
): FailureEffect[] {
  const M = MESSAGES[locale];
  const t = M.engine.topology.failure;
  const hosts = allNodes(config);
  return apart.map(({ role, nodes }): FailureEffect => {
    const names = nodes.map((n) => hosts[n - 1]!.hostname).join(', ');
    if (role === 'corosync')
      return { severity: 'critical', text: t.ringsApart(names, config.cluster.haRequired) };
    const text = t.netApart(names, M.common.labels.trafficRole[role]);
    return role === 'management' || role === 'migration'
      ? { severity: 'warning', text, cuts: true }
      : { severity: 'critical', text };
  });
}

/** What happens when a switch goes down, or several at once, as with their room. */
export function simulateSwitchFailure(
  config: ProjectConfig,
  plan: NetworkPlan,
  failed: number | readonly number[],
  locale: Locale = 'en',
): SwitchFailure {
  const down: readonly number[] = typeof failed === 'number' ? [failed] : failed;
  const t = MESSAGES[locale].engine.topology.failure;
  const cabling = switchCabling(config, plan);
  const links: Record<string, LinkState> = {};
  const left: Record<string, number> = {};
  for (const l of uplinksOf(plan)) {
    const sw = cabling[l.name] ?? [];
    const alive = sw.filter((s) => !down.includes(s)).length;
    left[l.name] = alive;
    links[l.name] = alive === 0 ? 'down' : alive < sw.length ? 'degraded' : 'up';
  }
  const servers = serverCablings(config, plan);
  /** Its port by server, as far as it is down there. */
  const portDown = (usual: string, linkIn: (p: NetworkPlan) => string | undefined) =>
    portsByServer(
      servers.map((s) => {
        const link = linkIn(s.plan);
        const at = (link && s.cabling[link]) || [];
        return { hostname: s.hostname, link: at.length > 0 && at.every((i) => down.includes(i)) ? link : undefined }; // prettier-ignore
      }),
      usual,
    );
  // A role on the mesh (or on a link not in the plan) never depends on a switch.
  const roleDown = (role: TrafficRole) => {
    const on = (p: NetworkPlan) => p.assignments.find((x) => x.role === role)?.link;
    const link = on(plan);
    return link !== undefined && links[link] === 'down' ? portDown(link, on) : null;
  };
  const effects: FailureEffect[] = [];
  const add = (severity: Severity, text: string, cuts = false) => {
    if (!effects.some((e) => e.text === text))
      effects.push({ severity, text, ...(cuts && { cuts: true as const }) });
  };

  const ceph = hasCeph(config);
  const cluster = allNodes(config).length > 1;
  const apart = cutOffServers(config, plan, down);

  let link = roleDown('vm');
  if (link) add('critical', t.vmDown(link));
  // A bridge beside the main one has cables of its own.
  const main = plan.assignments.find((a) => a.role === 'vm')?.link;
  for (const l of uplinksOf(plan))
    if (l.bridge && l.name !== main && l.purposes.includes('bridge') && links[l.name] === 'down')
      // With other ports the same bridge hangs on another one there.
      add('critical', t.bridgeDown(l.bridge, portDown(l.name, (p) => p.links.find((x) => x.bridge === l.bridge)?.name))); // prettier-ignore
  link = roleDown('cephPublic');
  if (link) add('critical', t.cephPublicDown(link));
  // Single servers with all their cables for Ceph in these switches, while the others go on.
  else if (ceph) {
    const cut = servers.filter((s) => {
      const l = s.plan.links.find((x) => x.name === s.plan.assignments.find((a) => a.role === 'cephPublic')?.link); // prettier-ignore
      const at = l?.members.flatMap((m, i) => (isWithoutCable(config, s.index, m.ref) ? [] : (s.cabling[l.name]?.[i] ?? []))) ?? []; // prettier-ignore
      return at.length > 0 && at.every((i) => down.includes(i));
    });
    if (cut.length > 0 && cut.length < servers.length) {
      const names = cut.map((s) => s.hostname).join(', ');
      const gone = new Set(cut.map((s) => s.index));
      const cap = cephCapacity(config);
      const pool = planStorages(config).find((p) => p.kind === 'ceph');
      const cephServers = pool ? storageNodes(config, pool) : [];
      const osds = cephServers.filter((n) => gone.has(n)).length;
      const mons = cephMonitors(config);
      const left = mons.filter((n) => !gone.has(n)).length;
      const stops = cap.nodes - osds < cap.minSize || left * 2 <= mons.length || cephLoss(cap.nodes, osds, cap.size, cap.minSize).stopped > 0; // prettier-ignore
      add('critical', stops ? t.cephCutStops(names) : t.cephCut(names, left, mons.length));
    }
  }
  link = roleDown('cephCluster');
  if (link) add('critical', t.cephClusterDown(link));
  link = roleDown('storage');
  const path2 = roleDown('storage2');
  const second = plan.assignments.some((a) => a.role === 'storage2');
  // A SAN with two paths goes on over the other one; a NAS has only the first.
  const paths = pathedSans(config).map((p) => p.id);
  const cut = planStorages(config)
    .filter(onEthernet)
    .filter((p) => !(second && !path2 && paths.includes(p.id)));
  // The guests go on where only backups and files are.
  const [disks, files] = [true, false].map((x) => cut.filter((p) => holdsDisks(p) === x).map((p) => p.id)); // prettier-ignore
  if (link && disks!.length > 0) add('critical', t.storageDown(link, disks!.join(', ')));
  if (link && files!.length > 0) add('warning', t.storageNetFiles(link, files!.join(', ')), true);
  if (second && Boolean(link) !== Boolean(path2))
    add('info', t.storageOtherPath((link ?? path2)!, paths.join(', ')));

  if (cluster) {
    const rings = (['corosync0', 'corosync1'] as const)
      .map((role) => plan.assignments.find((a) => a.role === role))
      .filter((a) => a !== undefined);
    const alive = rings.filter((a) => links[a.link] !== 'down');
    if (rings.length > 0 && alive.length === 0)
      add('critical', t.corosyncDown(config.cluster.haRequired));
    // Said below, with the servers that are left alone.
    else if (alive.length < rings.length && !apart.some((x) => x.role === 'corosync'))
      add('info', t.corosyncOneLeft(alive.map((a) => {
        // On a server with other ports it is another one that goes on.
        const list = servers.map((s) => ({ hostname: s.hostname, link: s.plan.assignments.find((x) => x.role === a.role)?.link })); // prettier-ignore
        return portsByServer(list, a.link);
      }).join(', '))); // prettier-ignore
  }

  link = roleDown('management');
  const overManagement = link !== null && backupHosts(config).length > 0 && !plan.assignments.some((a) => a.role === 'backup' && a.link !== link); // prettier-ignore
  if (link) add('warning', t.managementDown(link), true);
  if (link && overManagement) add('warning', t.backupNetworkDown(link), true);
  link = roleDown('migration');
  if (link) add('warning', t.migrationDown(link), true);
  link = roleDown('backup');
  if (link) add('warning', t.backupNetworkDown(link), true);

  // External hosts are connected to one switch each (see the diagram).
  const letter = down.map((i) => switchWord(config, i)).join(', ');
  /** What has cables to these switches: cut off, on what is left of them, or not concerned. */
  const reach = (at: readonly number[]): 'cut' | 'left' | 'whole' =>
    at.every((i) => down.includes(i)) ? 'cut' : at.some((i) => down.includes(i)) ? 'left' : 'whole';
  const leftOf = (at: readonly number[]) =>
    at
      .filter((i) => !down.includes(i))
      .map((i) => switchWord(config, i))
      .join(', ');
  // A NAS or Ethernet SAN with ports on both switches keeps serving; on one, Switch A takes
  // it with it.
  if (switchCount(config) > 1) {
    // Those on the same switches are named together.
    const byWay = new Map<string, { at: number[]; disks: boolean; ids: string[] }>();
    for (const p of switchedStorages(config)) {
      const at = storageSwitches(config, p);
      const key = `${at.toSorted().join()} ${holdsDisks(p)}`;
      byWay.set(key, { at, disks: holdsDisks(p), ids: [...(byWay.get(key)?.ids ?? []), p.id] });
    }
    for (const { at, disks, ids } of byWay.values()) {
      // Its own second cable helps nobody while the servers have no way there.
      if (reach(at) === 'left' && !roleDown('storage'))
        add('info', t.storageOtherSwitch(ids.join(', '), leftOf(at)));
      if (reach(at) !== 'cut') continue;
      if (disks) add('critical', t.storageHostDown(ids.join(', '), letter));
      // The guests go on: only backups and files are away for a while.
      else effects.push({ severity: 'warning', text: t.storageFilesDown(ids.join(', '), letter), cuts: true }); // prettier-ignore
    }
  }
  // Out-of-band management on the cluster switches: the BMCs on this one are out of reach.
  const oob = oobPlan(config, locale);
  // Also on a switch that had its way to the others over one of these.
  const [most = []] = islandsOf(config, down).toSorted((a, b) => b.length - a.length);
  const alone = islandsOf(config).length === 1 ? networkSwitches(config).filter((i) => !down.includes(i) && !most.includes(i)) : []; // prettier-ignore
  const bmcs = [...down, ...alone]
    .flatMap((i) => oobOnSwitch(oob, i))
    .map((p) => (p.device === p.port ? p.device : `${p.device} (${p.port})`));
  if (bmcs.length)
    effects.push({ severity: 'info', text: t.oobLost(bmcs.join(', ')), lacks: true });
  // The servers ask a UPS over the network whether there still is power.
  if (config.power.connection === 'network') {
    const deaf = upsRooms(config).flatMap((r) => r.names.filter((name) => reach(deviceSwitches(config, 'ups', 1, undefined, name)) === 'cut')); // prettier-ignore
    if (deaf.length > 0) add('warning', t.upsUnheard(deaf.join(', ')), true);
  }
  // A QDevice with a second NIC keeps its vote over the other switch, whichever fails.
  const votes = qdeviceSwitches(config);
  if (cluster && config.cluster.qdevice === 'available') {
    if (reach(votes) === 'cut') add('warning', t.qdeviceDown(letter));
    else if (!qdeviceReached(config, plan, { down })) add('warning', t.qdeviceNoWay);
    else if (reach(votes) === 'left') add('info', t.qdeviceOtherSwitch(leftOf(votes)));
  }
  // Veeam, or a PBS that is its own machine (a PBS VM moves with the cluster). One with a
  // second NIC on Switch A keeps running on the other switch, whichever fails.
  const hosts = backupHosts(config);
  const ways = hosts.map((h) => backupSwitches(config, h));
  const other = ways.find((at) => reach(at) === 'left');
  if (ways.some((at) => reach(at) === 'cut')) add('warning', t.backupHostDown(letter), true);
  else if (other && !overManagement) add('info', t.backupHostOtherSwitch(leftOf(other)));

  // Servers whose switches have no way to each other any more.
  effects.push(...apartEffects(config, apart, locale));

  if (managerRoom(config) && reach([managerSwitch(config)]) === 'cut')
    add('info', t.managerDown, true);

  // What somebody plugged in besides the plan; one with a cable to another switch goes on.
  const cutOff = itemsAlone(config, locale).filter((o) => down.includes(switchIndex(o.item.on)) && ownAlone(config, o.item, down)); // prettier-ignore
  const names = [...new Set(cutOff.flatMap((o) => o.name || []))];
  if (names.length > 0) add('warning', t.ownDown(names.join(', '), letter), true);
  const nameless = cutOff.filter((o) => !o.name).length;
  if (nameless > 0) add('info', t.ownNameless(nameless, letter), true);

  // What connects the networks: the switch itself, or a device on it.
  const routing = MESSAGES[locale].engine.router;
  const router = routerOf(config);
  if (config.network.router?.kind === 'switch') {
    // Which one routes is not planned: one of the first two.
    if (!down.some((i) => i < 2)) add('info', routing.othersRoute);
    else if (switchCount(config) < 2 || reach([0, 1]) === 'cut')
      add('critical', routing.switchRoutes);
    else if (switchesActAsOne(config)) add('info', routing.otherSwitchRoutes);
    else add('warning', routing.otherSwitchMaybe);
  } else if (router && isRouterDevice(router)) {
    const name = routing.the[router.kind];
    const at = routerSwitches(config);
    if (reach(at) === 'cut') add('critical', routing.onSwitch(name, letter));
    else if (reach(at) === 'left' && isRouterPair(router))
      add('warning', routing.oneOfPair(letter));
    else if (reach(at) === 'left') add('info', routing.otherCable(name, leftOf(at)));
  }
  // The firewall may be cut off, but not what has a cable past it and the switches.
  const straight = [...new Set(routerLinks(plan).flatMap((l) => l.bridge ?? []))];
  if (straight.length > 0) add('info', routing.straight(straight.join(', ')));

  for (const l of uplinksOf(plan))
    if (links[l.name] === 'degraded')
      add(
        'warning',
        t.degraded(l.name, left[l.name]!, l.members.length, l.bondMode !== 'active-backup'),
      );

  if (plan.mesh && ceph) add('info', t.meshUnaffected);

  const verdict = effects.some((e) => e.severity === 'critical')
    ? 'outage'
    : effects.some((e) => e.cuts)
      ? 'partly'
      : effects.some((e) => e.severity === 'warning')
        ? 'degraded'
        : 'ok';
  // Most severe first.
  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  effects.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { links, left, verdict, effects };
}
