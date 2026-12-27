import { hasCeph, onEthernet, planStorages, type PlanStorage } from '../model/extraStorage.ts';
import {
  backupRoom,
  isMetro,
  NIC_SPEED_GBPS,
  qdeviceRoom,
  storageRoom,
  switchRoom,
  switchesActAsOne,
  type Room,
} from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isRouterDevice, isRouterPair, routerOf, routerOnBoth } from '../model/router.ts';
import type { NicSpeed, ProjectConfig, TrafficRole, UplinkSwitch } from '../model/schema.ts';
import type { Link, NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';

/**
 * Which switch every uplink port goes to, and what a switch failure does to the cluster.
 * Pure. The cabling rule is the one the plan tells the user to follow (prep.switches), so
 * the failure simulation in the topology diagram matches the real cabling.
 */

/** The uplinks: every link that carries something (unused ports stay unplugged). */
export const uplinksOf = (plan: NetworkPlan): Link[] =>
  plan.links.filter((l) => !l.purposes.includes('unused'));

export const switchCount = (config: ProjectConfig): number =>
  config.network.switch.redundantSwitches ? 2 : 1;

/** Switch letter (A, B) for a switch index. */
export const switchLetter = (index: number): string => 'AB'[index] ?? String(index + 1);

/** The management switch in a cabling: it is none of the two that everything runs over. */
export const MANAGEMENT_SWITCH = 2;

/** Whether a port of this speed can go to the management switch, which has slow ports only. */
export const fitsManagement = (config: ProjectConfig, speed: NicSpeed): boolean =>
  config.network.oob.placement === 'separate' && NIC_SPEED_GBPS[speed] <= 2.5;

/** The switch the user picked for a port on its own; null = StrataProx places it. */
function pickedSwitch(config: ProjectConfig, l: Link): number | null {
  const [only] = l.members;
  if (l.members.length !== 1 || !only) return null;
  const pick = config.network.portSwitch?.[only.ref];
  if (pick === 'oob') return fitsManagement(config, only.speed) ? MANAGEMENT_SWITCH : null;
  return pick && switchCount(config) > 1 ? (pick === 'b' ? 1 : 0) : null;
}

/**
 * Switch index per member of every uplink, in member order.
 *
 * - A port on its own goes where the user says.
 *
 * - One switch: everything goes to it.
 * - Two switches: bond members alternate A, B, A, B (each bond survives either switch).
 *   Single ports carrying the two Corosync rings go to different switches (link0 on A,
 *   link1 on B), so one ring always survives. The other single ports are spread evenly.
 */
export function switchCabling(config: ProjectConfig, plan: NetworkPlan): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const uplinks = uplinksOf(plan);
  const one = switchCount(config) === 1;
  const singles: Link[] = [];
  for (const l of uplinks) {
    const chosen = pickedSwitch(config, l);
    if (chosen !== null) out[l.name] = [chosen];
    else if (one) out[l.name] = l.members.map(() => 0);
    else if (l.members.length > 1) out[l.name] = l.members.map((_, i) => i % 2);
    else singles.push(l);
  }
  const ringLink = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  const ring0 = ringLink('corosync0');
  const ring1 = ringLink('corosync1');
  const load = [0, 0];
  const place = (l: Link, sw: number) => {
    out[l.name] = [sw];
    load[sw]!++;
  };
  const single0 = singles.find((l) => l.name === ring0);
  const single1 = singles.find((l) => l.name === ring1 && l !== single0);
  if (single0) place(single0, 0);
  if (single1) place(single1, 1);
  for (const l of singles)
    if (l !== single0 && l !== single1) place(l, load[1]! < load[0]! ? 1 : 0);
  return out;
}

/** Switches a link reaches (sorted, unique). */
export const switchesOf = (cabling: Record<string, number[]>, link: string): number[] =>
  [...new Set(cabling[link] ?? [])].sort();

/** Traffic that stops something when its link is gone. */
export type VitalTraffic = 'vm' | 'ceph' | 'storage' | 'corosync';

/**
 * Links that reach only one switch although there are two, with the traffic that has no
 * other way: the failure of that switch stops the VMs, the storage or the quorum.
 */
export function singleSwitchLinks(
  config: ProjectConfig,
  plan: NetworkPlan,
): { link: string; traffic: VitalTraffic[] }[] {
  const cabling = switchCabling(config, plan);
  const linkOf = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  const rings = [linkOf('corosync0'), linkOf('corosync1')].filter((l) => l !== undefined);
  const reached = new Set(rings.flatMap((l) => cabling[l] ?? []));
  return uplinksOf(plan)
    .filter((l) => switchesOf(cabling, l.name).length === 1)
    .map((l) => {
      const carries = (...roles: TrafficRole[]) => roles.some((r) => linkOf(r) === l.name);
      const traffic: VitalTraffic[] = [
        ...(carries('vm') ? (['vm'] as const) : []),
        ...(carries('cephPublic', 'cephCluster') ? (['ceph'] as const) : []),
        ...(carries('storage') ? (['storage'] as const) : []),
        // Corosync only when no ring reaches the other switch.
        ...(rings.includes(l.name) && reached.size === 1 ? (['corosync'] as const) : []),
      ];
      return { link: l.name, traffic };
    })
    .filter((l) => l.traffic.length > 0);
}

/** The link the web interface and SSH hang on, when it reaches only one of two switches. */
export function managementOnOne(config: ProjectConfig, plan: NetworkPlan): string | null {
  const link = plan.assignments.find((a) => a.role === 'management')?.link;
  const reached = link ? switchesOf(switchCabling(config, plan), link) : [];
  // A management switch of its own is planned that way.
  return link && switchCount(config) > 1 && reached.length === 1 && reached[0] !== MANAGEMENT_SWITCH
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

/** The switch picked for a single uplink, when there are two switches to pick from. */
const picked = (config: ProjectConfig, dual: boolean, pick: UplinkSwitch | null): number | null =>
  !dual && pick !== null && switchCount(config) > 1 ? (pick === 'b' ? 1 : 0) : null;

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
/** The other switch, for a second NIC (with two switches). */
export const otherSwitch = (index: number): number => (index === 0 ? 1 : 0);

/** The switch a firewall or router is connected to; a pair has one on each. */
export const routerSwitch = (config: ProjectConfig): number =>
  switchIn(config, config.rooms.router ?? 'a') ?? 0;
export const routerDual = (config: ProjectConfig): boolean => {
  const r = routerOf(config);
  return (
    r !== null &&
    isRouterDevice(r) &&
    (isRouterPair(r) || routerOnBoth(r)) &&
    switchCount(config) > 1
  );
};

/** The switch a NAS or Ethernet SAN hangs on when it has ports on one switch only. */
export const storageSwitch = (config: ProjectConfig): number =>
  picked(config, config.storage.sharedDualUplink, config.storage.sharedUplink) ??
  switchIn(config, storageRoom(config)) ??
  0;

/**
 * NAS and Ethernet SANs (iSCSI, NVMe/TCP), main or extra: reached over the switches. A metro
 * pair is left out: its arrays stand at their own sites with their own paths.
 */
export const switchedStorages = (config: ProjectConfig): PlanStorage[] =>
  planStorages(config).filter((p) => onEthernet(p) && !(p.main && isMetro(config.storage)));

/** Whether those storages have ports on both switches (`storage.sharedDualUplink`). */
export const storageDualHomed = (config: ProjectConfig): boolean =>
  config.storage.sharedDualUplink && switchCount(config) > 1;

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
  !(host === 'pbs' && config.backup.pbsPlacement === 'remote');

export type LinkState = 'up' | 'degraded' | 'down';
export type Severity = 'critical' | 'warning' | 'info';

export interface FailureEffect {
  severity: Severity;
  text: string;
}

export interface SwitchFailure {
  failed: number;
  /** State of every uplink, by link name. */
  links: Record<string, LinkState>;
  /** Members left per link (for "1 of 2"). */
  left: Record<string, number>;
  /** outage: something stops; degraded: runs with less redundancy; ok: nothing changes. */
  verdict: 'ok' | 'degraded' | 'outage';
  effects: FailureEffect[];
}

/** What happens when switch `failed` (0 = A) goes down. */
export function simulateSwitchFailure(
  config: ProjectConfig,
  plan: NetworkPlan,
  failed: number,
  locale: Locale = 'en',
): SwitchFailure {
  const t = MESSAGES[locale].engine.topology.failure;
  const cabling = switchCabling(config, plan);
  const links: Record<string, LinkState> = {};
  const left: Record<string, number> = {};
  for (const l of uplinksOf(plan)) {
    const sw = cabling[l.name] ?? [];
    const alive = sw.filter((s) => s !== failed).length;
    left[l.name] = alive;
    links[l.name] = alive === 0 ? 'down' : alive < sw.length ? 'degraded' : 'up';
  }
  // A role on the mesh (or on a link not in the plan) never depends on a switch.
  const roleDown = (role: TrafficRole) => {
    const a = plan.assignments.find((x) => x.role === role);
    return a !== undefined && links[a.link] === 'down' ? a.link : null;
  };
  const effects: FailureEffect[] = [];
  const add = (severity: Severity, text: string) => {
    if (!effects.some((e) => e.text === text)) effects.push({ severity, text });
  };

  const ceph = hasCeph(config);
  const cluster = allNodes(config).length > 1;

  let link = roleDown('vm');
  if (link) add('critical', t.vmDown(link));
  link = roleDown('cephPublic');
  if (link) add('critical', t.cephPublicDown(link));
  link = roleDown('cephCluster');
  if (link) add('critical', t.cephClusterDown(link));
  link = roleDown('storage');
  if (link)
    add(
      'critical',
      t.storageDown(
        link,
        planStorages(config)
          .filter(onEthernet)
          .map((p) => p.id)
          .join(', '),
      ),
    );

  if (cluster) {
    const rings = (['corosync0', 'corosync1'] as const)
      .map((role) => plan.assignments.find((a) => a.role === role))
      .filter((a) => a !== undefined);
    const alive = rings.filter((a) => links[a.link] !== 'down');
    if (rings.length > 0 && alive.length === 0)
      add('critical', t.corosyncDown(config.cluster.haRequired));
    else if (alive.length < rings.length)
      add('info', t.corosyncOneLeft(alive.map((a) => a.link).join(', ')));
  }

  link = roleDown('management');
  if (link) add('warning', t.managementDown(link));
  link = roleDown('migration');
  if (link) add('warning', t.migrationDown(link));
  link = roleDown('backup');
  if (link) add('warning', t.backupNetworkDown(link));

  // External hosts are connected to one switch each (see the diagram).
  const letter = switchLetter(failed);
  // A NAS or Ethernet SAN with ports on both switches keeps serving; on one, Switch A takes
  // it with it.
  const stored = switchedStorages(config).map((p) => p.id);
  if (stored.length && switchCount(config) > 1) {
    if (storageDualHomed(config))
      add('info', t.storageOtherSwitch(stored.join(', '), switchLetter(failed === 0 ? 1 : 0)));
    else if (failed === storageSwitch(config))
      add('critical', t.storageHostDown(stored.join(', '), letter));
  }
  // Out-of-band management on the cluster switches: the BMCs on this one are out of reach.
  const bmcs = oobOnSwitch(oobPlan(config, locale), failed).map((p) =>
    p.device === p.port ? p.device : `${p.device} (${p.port})`,
  );
  if (bmcs.length) add('info', t.oobLost(bmcs.join(', ')));
  // A QDevice with a second NIC keeps its vote over the other switch, whichever fails.
  if (cluster && qdeviceDualHomed(config))
    add('info', t.qdeviceOtherSwitch(switchLetter(failed === 0 ? 1 : 0)));
  else if (cluster && config.cluster.qdevice === 'available' && failed === qdeviceSwitch(config))
    add('warning', t.qdeviceDown(letter));
  // Veeam, or a PBS that is its own machine (a PBS VM moves with the cluster). One with a
  // second NIC on Switch A keeps running on the other switch, whichever fails.
  const hosts = backupHosts(config);
  if (hosts.some((h) => !dualHomed(config, h)) && failed === backupSwitch(config))
    add('warning', t.backupHostDown(letter));
  else if (hosts.some((h) => dualHomed(config, h)))
    add('info', t.backupHostOtherSwitch(switchLetter(failed === 0 ? 1 : 0)));

  // What connects the networks: the switch itself, or a device on it.
  const routing = MESSAGES[locale].engine.router;
  const router = routerOf(config);
  if (config.network.router?.kind === 'switch') {
    if (switchCount(config) < 2) add('critical', routing.switchRoutes);
    else if (switchesActAsOne(config)) add('info', routing.otherSwitchRoutes);
    else add('warning', routing.otherSwitchMaybe);
  } else if (router && isRouterDevice(router)) {
    const name = routing.the[router.kind];
    if (routerDual(config) && isRouterPair(router)) add('warning', routing.oneOfPair(letter));
    else if (routerDual(config))
      add('info', routing.otherCable(name, switchLetter(failed === 0 ? 1 : 0)));
    else if (failed === routerSwitch(config)) add('critical', routing.onSwitch(name, letter));
  }

  for (const l of uplinksOf(plan))
    if (links[l.name] === 'degraded')
      add('warning', t.degraded(l.name, left[l.name]!, l.members.length));

  if (plan.mesh && ceph) add('info', t.meshUnaffected);

  const verdict = effects.some((e) => e.severity === 'critical')
    ? 'outage'
    : effects.some((e) => e.severity === 'warning')
      ? 'degraded'
      : 'ok';
  // Most severe first.
  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  effects.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { failed, links, left, verdict, effects };
}
