// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { moveLines } from './maintenanceMove.ts';
import { watchedSince } from './haChoice.ts';
import { backupJobsOf } from './backupJobs.ts';
import { plainLinks } from './cables.ts';
import { switchId } from '../model/switches.ts';
import { diskToPull } from './repairProof.ts';
import { isHomelab } from '../model/derive.ts';
import { ssdClasses } from './ssdWear.ts';
import { isMachine } from './billOfMaterials.ts';
import { diskRulesOf, swapOf } from './diskRoles.ts';
import { otherPorts } from './designOnly.ts';
import { notThere } from './notThere.ts';
import { stepsFor } from './scriptFor.ts';
import { zpoolCreate } from './storageCapacity.ts';
import { nicSummary, nicSpeed } from './inventory.ts';
import { onlyThere } from '../lib/onlyThere.ts';
import { guestsToBridge } from './guestBridge.ts';
import { upsForServers } from '../model/ups.ts';
import { twoStorageNetworks } from '../model/inactive.ts';
import { cableChange, type CableAt } from './cableChange.ts';
import { bringBack, goHome, keepConfigCommands, keepDisks, knownDead, namesWithDead, type OwnStorage } from './deadServer.ts'; // prettier-ignore
import { cablesOfHost, cableTables, cableTablesText } from './cableTable.ts';
import { pbsStorageId, plannedJobs, storageTargets, usesPbs } from '../model/backupTargets.ts';
import { hostName } from '../model/naming.ts';
import { renderAnswerFile } from './answerFile.ts';
import { DEFAULT_SAFETY_MINUTES, NETBACK } from './netback.ts';
import { renderSetupScript } from './setupScript.ts';
import { guestVlanId, guestVlans } from './guestVlans.ts';
import { guestNetworks, networkCalled } from './guestGuide.ts';
import { guestHomes, guestReach, guestsSwitched, intoText } from './guestReach.ts';
import type { Guest } from '../model/guests.ts';
import { pveAlias } from '../model/schema.ts';
import { pbsStore } from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import {
  derive,
  isMetro,
  isNvme,
  isTwoSites,
  nodeCompute,
  NIC_SPEED_LABEL,
  qdeviceSetupCommand,
  siteName,
  siteOf,
} from '../model/derive.ts';
import {
  isLocal,
  afterLoss,
  zfsReplication,
  storageDetails,
  disksOn,
  hasCeph,
  holdsDisks,
  cephPoolName,
  iscsiId,
  mainStorageId,
  sanVolumeGroup,
  planStorages,
  type PlanStorage,
  storageNodes,
} from '../model/extraStorage.ts';
import type { Locale } from '../i18n/types.ts';
import {
  MAX_NODES,
  type Change,
  type NicSpeed,
  type ProjectConfig,
  type Repair,
  type TrafficRole,
  type Vlan,
} from '../model/schema.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { movedLast, renumberServers } from '../model/serverOrder.ts';
import type { WizardStep } from '../lib/routes.ts';
import { CEPH_MIN_SIZE, osdLayout, cephRelease, formatTb } from './cephCapacity.ts';
import { guestCover, wouldBeLost } from './guestCover.ts';
import { dataPools, poolSteps, type DataPool } from './poolRepair.ts';
import { METRICS_ID, MONITOR_USER, sendsMetrics } from './monitoring.ts';
import { POWERDOWN_SCRIPT } from './power.ts';
import { namespaceCommands, pbsSpace } from '../model/pbsNamespace.ts';
import {
  diffSettings,
  withOldNamespace,
  type SettingArea,
  type UnplannedSetting,
  cardChange,
  withoutUps,
} from './settingsChange.ts';
import { TIME_FILE } from './timeServers.ts';
import { osdFlags, RSYSLOG_FILE, serverHardening, SSHD_FILE } from './hardening.ts';
import {
  ensuredNotifications,
  changedNotifications,
  changedRules,
  deletedTargets,
} from './notificationChange.ts';
import { CEPH_POOL } from './clusterScript.ts';
import { billOfMaterials, type BomLine } from './billOfMaterials.ts';
import { buildDeploymentPlan, type PlanStep } from './deploymentPlan.ts';
import { type KeptDisk, generateChecklist } from './checklistGenerator.ts';
import { evaluate, type Finding } from './rulesEngine.ts';
import type { FailureScenario } from './failures.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { networkCidr } from '../lib/ipv4.ts';
import { changeNames, diskLabel, guestMoves, guestNames, usesHardware } from './changeNames.ts';
import { guestNetworkIds, guestStorageIds } from './guestList.ts';
import { letterOf } from '../model/switches.ts';
import type { LiveGuest } from '../model/serverFacts.ts';
import { pruneChange } from './pruneChange.ts';
import { changedCommands } from './changeUpdate.ts';
import { firewallChanges } from './firewallChange.ts';
import { networkStages, type NetworkStages } from './networkStages.ts';
import { portsBeyond, switchFaces } from './switchFaces.ts';
import { plugName } from './plugs.ts';
import {
  diffNetwork,
  portVlansChanged,
  type ClassifiedChange,
  type UnplannedNetwork,
} from './networkChange.ts';
import {
  diffStorage,
  type ClassifiedStorageChange,
  type UnplannedStorage,
  mainStays,
  sameMain,
} from './storageChange.ts';
import {
  allRows,
  switchPortPlan,
  type SwitchPortPlan,
  type SwitchPortRow,
} from './switchPortPlan.ts';
import { mainBridge } from './mainBridge.ts';
import { planSdn, renderSdnCommands, subnetId, vnetCreate } from './sdnGenerator.ts';
import { guestNetwork, planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import {
  nodeInfo,
  allNodes,
  renderHosts,
  renderInterfaces,
  roleIp,
  roleSubnet,
  type NodeInfo,
} from './networkRenderer.ts';

/**
 * Changes to a running cluster (PLAN.md v1.8 item 4). The project holds the target, and
 * `change.before` the cluster as it runs; what differs between the two becomes a plan in
 * three stages: Before (a backup and a healthy cluster), Change (one step per difference)
 * and After (healthy again, checked against the target). Differences StrataProx does not
 * plan yet, such as the network, are listed instead (decision (e) of v1.8).
 */

export type ChangeItem =
  | { kind: 'create-cluster'; host: string }
  | { kind: 'add-server'; host: string; index: number }
  | { kind: 'remove-server'; host: string; index: number }
  | { kind: 'osd'; host: string; index: number; before: number; after: number; same: boolean }
  | { kind: 'upgrade'; from: number; to: number }
  /** The QDevice is set up (true) or removed (false) in the target. */
  | { kind: 'qdevice'; setup: boolean }
  /** Servers that move to the other site, or a cluster split onto two sites (v1.12 item 6). */
  | { kind: 'sites'; split: boolean; moves: { host: string; index: number; to: 0 | 1 }[] }
  /** Cables that come, go or get another port, where nothing else of the change says so. */
  | { kind: 'cables'; added: number; removed: number; moved: number }
  | { kind: 'update'; stepId: string; title: string }
  /** A setting switched off, or one set on every server (settingsChange.ts). */
  | { kind: 'setting'; area: SettingArea }
  /** Parts to build into a server that stays: it is switched off for them. */
  | ({ kind: 'hardware'; host: string; index: number } & HardwareChange)
  /** A change to the network, with what it can interrupt (v1.9 item 2). */
  | ({ kind: 'network' } & ClassifiedChange)
  | ({ kind: 'storage' } & ClassifiedStorageChange);

export interface HardwareChange {
  /** From and to, in GB; missing = the same, or not known before. */
  ram?: [number, number];
  cores?: [number, number];
  /** Ports the server does not have yet. */
  cards: { speed: NicSpeed; count: number }[];
}

export type UnplannedArea =
  UnplannedNetwork | UnplannedStorage | UnplannedSetting | 'clusterName' | 'downgrade';

export interface ChangeDiff {
  items: ChangeItem[];
  unplanned: UnplannedArea[];
}

/** Why a change cannot work at all: no steps are given for it, only the way out. */
export type ChangeBlocker =
  /** Fewer servers with Ceph disks than copies: Ceph would never be healthy again. */
  | { kind: 'ceph-copies'; hosts: string[]; stays: number; size: number }
  /** One of two servers with Ceph is dead: the monitors have no majority, Ceph stands still. */
  | { kind: 'ceph-monitors'; host: string }
  /** Every Corosync link gets other addresses: the servers would lose each other. */
  | { kind: 'corosync-links'; links: number; renumbered: boolean }
  /** The new network needs the ports that still carry the old storage or the cluster. */
  | { kind: 'network-overlap'; hosts: string[] }
  /** The monitors of Ceph would get other addresses, or not reach each other half way through. */
  | { kind: 'ceph-network'; vlan: number | null; subnet: string };

/** Phases whose changed steps are safe to apply on a running cluster, step by step. */
const stopOsd = (id: string) => `pveceph stop --service osd.${id}`;
/**
 * Ceph itself says whether the data of a disk is elsewhere; else nothing is destroyed. A line above
 * that says “wait” protects nobody who pastes all of it at once (round 26).
 */
const destroyOsd = (id: string, clean = ' --cleanup') =>
  `ceph osd safe-to-destroy ${id} && ${stopOsd(id)} && pveceph osd destroy ${id}${clean}`;
/** Shows disks of guests that are still there and says so; what stands behind `||` runs without any. */
const unlessUsed = (list: string, says: string) =>
  `${list} | grep -E '(vm|subvol|base)-[0-9]+-' && echo "${says}"`;
/** Each disk with a part of Ceph on it, and whether that is this one. */
const WHOSE_OSD = (mine: string, other: string) =>
  `ceph-volume lvm list 2>/dev/null | awk -v f="$(ceph fsid)" '/cluster fsid/{c=$3} /devices/{print $2, (c==f ? "${mine}" : "${other}")}' | sort -u`;

const UPDATE_PHASES = new Set(['ha', 'backup', 'security', 'alerts', 'monitoring', 'power']);

const isCluster = (c: ProjectConfig) => c.cluster.deployment === 'cluster';

/** The storage protocol in use, for a SAN or NAS. */
function protocolOf(c: ProjectConfig): string {
  return c.storage.primary === 'shared-block'
    ? c.storage.sharedBlockProtocol
    : c.storage.sharedFileProtocol;
}

/**
 * The guests' storage as the generated plan names it in Proxmox VE: a SAN or NAS added next
 * to one of the same kind gets the protocol as a suffix (v1.10 item 4).
 */
function storageId(c: ProjectConfig, suffix: string | null): string {
  const base = mainStorageId(c);
  return suffix && c.storage.primary.startsWith('shared') ? `${base}-${suffix}` : base;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A server's addresses on the Corosync links; null = no such link. */
function corosyncLinks(p: NetworkPlan, n: NodeInfo): [string | null, string | null] {
  const l0 = roleIp(p, 'corosync0', n) ?? roleIp(p, 'management', n);
  const l1 = p.assignments.some((a) => a.role === 'corosync1') ? roleIp(p, 'corosync1', n) : null;
  return [l0, l1];
}

/** The links of every server that stays, now and in the target; null = no cluster before and after. */
function linkChange(before: ProjectConfig, target: ProjectConfig) {
  if (!isCluster(before) || !isCluster(target)) return null;
  const [wasPlan, nowPlan] = [planNetwork(before), planNetwork(target)];
  const was = new Map(allNodes(before).map((m) => [m.index, m]));
  const rows = allNodes(target)
    .filter((n) => was.has(n.index))
    .map((n) => ({
      n,
      was: corosyncLinks(wasPlan, was.get(n.index)!),
      now: corosyncLinks(nowPlan, n),
    }));
  const count = (l: [string | null, string | null]) => l.filter((a) => a !== null).length;
  return {
    rows,
    changed: rows.some((r) => !same(r.was, r.now)),
    linksWas: count(rows[0]!.was),
    linksNow: count(rows[0]!.now),
    /** One link keeps its addresses on every server, so the cluster holds together. */
    steady: [0, 1].some((k) => rows.every((r) => r.was[k] !== null && r.was[k] === r.now[k])),
  };
}

/** The networks a server needs until the end of the change, although the target has none of it. */
function neededUntilLast(before: ProjectConfig, target: ProjectConfig): TrafficRole[] {
  const storageGoes = diffStorage(before, target).changes.some(
    ({ change: c }) =>
      ['primary', 'blockProtocol', 'fileProtocol'].includes(c.area) ||
      (c.area === 'extra' && c.op === 'remove'),
  );
  return [
    ...(storageGoes ? (['storage', 'cephPublic', 'cephCluster'] as const) : []),
    ...(isCluster(before) && !isCluster(target)
      ? (['corosync0', 'corosync1', 'migration'] as const)
      : []),
  ];
}

/** The two network files of every server that stays, by its number. */
function stagesOf(
  before: ProjectConfig,
  target: ProjectConfig,
  locale: Locale,
): Map<number, NetworkStages> {
  const keep = neededUntilLast(before, target);
  const note = MESSAGES[locale].engine.change.network.stays;
  const there = new Set(allNodes(before).map((n) => n.index));
  return new Map(
    allNodes(target)
      .filter((n) => there.has(n.index))
      .map((n) => {
        const stages = networkStages(before, target, n.index, keep, locale, note);
        // New cards under the names of the old ones: the same file, but it has to come up.
        const again =
          !stages.first && !stages.last && hardwareChange(before, target, n.index)?.cards.length;
        return [
          n.index,
          again
            ? { ...stages, first: renderInterfaces(target, planNetwork(target), n, locale) }
            : stages,
        ];
      }),
  );
}

/** The servers (1-based) with Ceph disks, as the main or an additional storage. */
const cephNodes = (c: ProjectConfig): number[] => {
  const p = planStorages(c).find((s) => s.kind === 'ceph');
  return p ? storageNodes(c, p) : [];
};

/**
 * Ceph's network as it is, when the change would give it another VLAN or subnet while several
 * servers run it: one server after the other would lose the rest. Null = it stays.
 */
function cephNetworkBefore(before: ProjectConfig, target: ProjectConfig): Vlan | null {
  if (!hasCeph(before) || !hasCeph(target) || allNodes(before).length < 2) return null;
  if (before.network.switch.vlan8021q !== target.network.switch.vlan8021q) return null;
  const of = (c: ProjectConfig, role: TrafficRole) =>
    c.network.addressing.vlans[c.network.addressing.uses?.[role] ?? role];
  for (const role of ['cephPublic', 'cephCluster'] as const) {
    const was = of(before, role);
    const now = of(target, role);
    if (was.id !== now.id || networkCidr(was.subnet) !== networkCidr(now.subnet)) return was;
  }
  return null;
}

/** What keeps a change from working, before any step of it is run. */
export function changeBlockers(
  before: ProjectConfig,
  target: ProjectConfig,
  repair?: Repair,
): ChangeBlocker[] {
  const had = cephNodes(before);
  if (repair?.kind === 'server') {
    const host = allNodes(before).find((n) => n.index === repair.node)?.hostname;
    return host && had.length === 2 && had.includes(repair.node)
      ? [{ kind: 'ceph-monitors', host }]
      : [];
  }
  const ceph = cephNetworkBefore(before, target);
  if (ceph) return [{ kind: 'ceph-network', vlan: ceph.id, subnet: ceph.subnet }];
  const links = linkChange(before, target);
  if (links?.changed && !links.steady)
    return [
      {
        kind: 'corosync-links',
        links: Math.min(links.linksWas, links.linksNow),
        renumbered: before.network.addressing.firstHostId !== target.network.addressing.firstHostId,
      },
    ];
  const stages = stagesOf(before, target, 'en');
  const overlap = allNodes(target).filter((n) => stages.get(n.index)?.overlap);
  if (overlap.length > 0)
    return [{ kind: 'network-overlap', hosts: overlap.map((n) => n.hostname) }];
  const left = allNodes(target).length;
  const leaving = allNodes(before).filter((n) => n.index > left && had.includes(n.index));
  if (leaving.length === 0) return [];
  // New servers take their number after those that stay, so they only count when none leaves.
  const stays = had.length - leaving.length;
  const size = hasCeph(target)
    ? Math.min(before.storage.ceph.replicas, target.storage.ceph.replicas)
    : before.storage.ceph.replicas;
  return stays < size
    ? [{ kind: 'ceph-copies', hosts: leaving.map((n) => n.hostname), stays, size }]
    : [];
}

/** What keeps server `node` from leaving; null = nothing. */
export function removalBlocker(c: ProjectConfig, node: number): ChangeBlocker | null {
  const before = renumberServers(c, movedLast(c.cluster.nodeCount, node));
  const target = { ...before, cluster: { ...c.cluster, nodeCount: c.cluster.nodeCount - 1 } };
  return changeBlockers(before, target)[0] ?? null;
}

/**
 * The servers that can be chosen to leave. In a full mesh each is cabled by its number, so only
 * the last one can go without the others' cables changing.
 */
export const removable = (c: ProjectConfig): number[] => {
  const { nodeCount } = c.cluster;
  return derive(c).isFullMesh ? [nodeCount] : Array.from({ length: nodeCount }, (_, i) => i + 1);
};

/** RAM, CPU and network ports a server gets; null = none. Unknown to known is no work. */
function hardwareChange(
  before: ProjectConfig,
  after: ProjectConfig,
  node: number,
): HardwareChange | null {
  const a = nodeCompute(before, node);
  const b = nodeCompute(after, node);
  const ports = (c: ProjectConfig) => {
    const m = new Map<NicSpeed, number>();
    for (const g of configForNode(c, node).network.nicGroups)
      m.set(g.speed, (m.get(g.speed) ?? 0) + g.count);
    return m;
  };
  const had = ports(before);
  const cards = [...ports(after)]
    .map(([speed, count]) => ({ speed, count: count - (had.get(speed) ?? 0) }))
    .filter((c) => c.count > 0);
  const differs = (x: number, y: number) => x > 0 && y > 0 && x !== y;
  const out: HardwareChange = {
    ...(differs(a.ramPerNodeGb, b.ramPerNodeGb) ? { ram: [a.ramPerNodeGb, b.ramPerNodeGb] } : {}),
    ...(differs(a.cores, b.cores) ? { cores: [a.cores, b.cores] } : {}),
    cards,
  };
  return out.ram || out.cores || cards.length ? out : null;
}

/** What a step does: its commands and files (texts aside). */
/** What can be replaced in this project (v1.8 item 8), in the order of the choice. */
export function repairKinds(c: ProjectConfig): Repair['kind'][] {
  return [
    ...(c.storage.primary === 'ceph' ? (['osd'] as const) : []),
    ...(c.storage.bootDisk === 'zfs-mirror' ? (['boot-disk'] as const) : []),
    'server',
  ];
}

/** Common planned changes the Change page offers to start in one click. */
export type QuickChange =
  | 'guest-network'
  | 'add-server'
  | 'swap-server'
  | 'remove-server'
  | 'upgrade'
  | 'qdevice'
  | 'ceph-disks'
  | 'storage'
  | 'hardware'
  | 'ports';

/** Where each quick change is edited: the wizard step and field it opens. */
export const QUICK_CHANGE_FIELD: Record<QuickChange, { step: WizardStep; field?: string }> = {
  'guest-network': { step: 'network', field: 'network.add' },
  'add-server': { step: 'cluster', field: 'cluster.nodeCount' },
  'swap-server': { step: 'cluster', field: 'cluster.nodeCount' },
  'remove-server': { step: 'cluster', field: 'cluster.nodeCount' },
  // The version is switched in the header; the plan shows the upgrade straight away.
  upgrade: { step: 'cluster' },
  qdevice: { step: 'cluster', field: 'cluster.qdevice' },
  'ceph-disks': { step: 'storage', field: 'storage.ceph.osdsPerNode' },
  storage: { step: 'storage', field: 'storage.add' },
  hardware: { step: 'cluster', field: 'cluster.compute.ramPerNodeGb' },
  ports: { step: 'network', field: 'network.nicGroups' },
};

/** The quick changes that make sense for this project, in the order they are offered. */
export function quickChanges(c: ProjectConfig): QuickChange[] {
  const cluster = c.cluster.deployment === 'cluster';
  return [
    'guest-network',
    ...(c.cluster.nodeCount < MAX_NODES ? (['add-server'] as const) : []),
    ...(cluster && c.cluster.nodeCount < MAX_NODES && !derive(c).isFullMesh
      ? (['swap-server'] as const)
      : []),
    ...(cluster && c.cluster.nodeCount > 1 ? (['remove-server'] as const) : []),
    ...(c.meta.pveVersion === 8 ? (['upgrade'] as const) : []),
    // A witness helps an even number of servers; an odd one has a tie-breaker already.
    ...(cluster && c.cluster.qdevice === 'none' && c.cluster.nodeCount % 2 === 0
      ? (['qdevice'] as const)
      : []),
    ...(hasCeph(c) ? (['ceph-disks'] as const) : []),
    'storage',
    'hardware',
    'ports',
  ];
}

/**
 * The replacement for a simulated failure: a failed server, or a failed disk (an OSD with
 * Ceph, else a boot disk: a ZFS mirror is repaired, a single boot disk takes the server with
 * it, a hardware RAID is the controller's job).
 */
export function repairFor(c: ProjectConfig, scenario: FailureScenario): Repair | null {
  if (scenario.kind === 'server') return { kind: 'server', node: scenario.node };
  // A disk of the VMs' ZFS pool is swapped with `zpool replace`: no plan of its own.
  if (scenario.kind !== 'disk' || scenario.zfs) return null;
  if (c.storage.primary === 'ceph') return { kind: 'osd', node: scenario.node };
  if (c.storage.bootDisk === 'zfs-mirror') return { kind: 'boot-disk', node: scenario.node };
  return c.storage.bootDisk === 'single' ? { kind: 'server', node: scenario.node } : null;
}

/** Where every disk has a name that stays. */
const BY_ID = '/dev/disk/by-id/';
/** The part of the system's mirror that has failed or is out, as ZFS itself calls it. */
const FAILED_PART =
  "zpool status rpool | awk 'NF > 4 && $1 !~ /^(rpool|mirror)/ && $2 ~ /^(OFFLINE|UNAVAIL|REMOVED|FAULTED)$/ {print $1}'";
/** It does nothing on another server, also where one types over the comment above it. */
const guardOf = (host: string): string => `[ "$(hostname)" = ${host} ] && `;
const NETBACK_COPY = '/root/interfaces.strataprox-before';

/**
 * The way back before a network reload (v1.9 item 3): a copy of /etc/network/interfaces and
 * a timer that puts it back and reloads, unless it is stopped once the checks pass. A server
 * that lost its network therefore comes back by itself.
 */
export function safetyNet(
  minutes: number,
  t: { copy: string; timer: (minutes: number) => string },
): string[] {
  return [
    `cp /etc/network/interfaces ${NETBACK_COPY}   ${t.copy}`,
    `systemd-run --unit=${NETBACK} --on-active=${minutes}min /bin/sh -c 'cp ${NETBACK_COPY} /etc/network/interfaces && ifreload -a'   ${t.timer(minutes)}`,
  ];
}

/** The project as if it already ran the given Proxmox VE version. */
function atVersion(c: ProjectConfig, version: ProjectConfig['meta']['pveVersion']): ProjectConfig {
  return { ...c, meta: { ...c.meta, pveVersion: version } };
}

function stepContent(s: PlanStep) {
  return JSON.stringify([s.commands ?? '', s.files.map((f) => f.code)]);
}

/** The witness gets another address: it is removed and set up again under the new one. */
const qdeviceMoved = (before: ProjectConfig, after: ProjectConfig) =>
  before.cluster.qdevice === 'available' &&
  after.cluster.qdevice === 'available' &&
  before.cluster.qdeviceAddress !== '' &&
  after.cluster.qdeviceAddress !== '' &&
  before.cluster.qdeviceAddress !== after.cluster.qdeviceAddress;

export function diffProjects(
  was0: ProjectConfig,
  is0: ProjectConfig,
  guests: readonly Guest[] = [],
): ChangeDiff {
  const { before, after } = sameMain(was0, is0);
  const items: ChangeItem[] = [];
  const unplanned: UnplannedArea[] = [];
  const was = allNodes(before);
  const now = allNodes(after);

  const net = diffNetwork(before, after);
  items.push(...net.changes.map((c) => ({ kind: 'network' as const, ...c })));
  unplanned.push(...net.unplanned);
  const sto = diffStorage(was0, is0, guests);
  items.push(...sto.changes.map((c) => ({ kind: 'storage' as const, ...c })));
  unplanned.push(...sto.unplanned);
  const settings = diffSettings(before, after);
  unplanned.push(...settings.unplanned);
  if (
    isCluster(before) &&
    isCluster(after) &&
    before.cluster.clusterName !== after.cluster.clusterName
  )
    unplanned.push('clusterName');
  if (after.meta.pveVersion < before.meta.pveVersion) unplanned.push('downgrade');

  if (after.meta.pveVersion > before.meta.pveVersion)
    items.push({ kind: 'upgrade', from: before.meta.pveVersion, to: after.meta.pveVersion });
  if (
    isCluster(after) &&
    (before.cluster.qdevice !== after.cluster.qdevice || qdeviceMoved(before, after))
  )
    items.push({ kind: 'qdevice', setup: after.cluster.qdevice === 'available' });
  if (!isCluster(before) && isCluster(after))
    items.push({ kind: 'create-cluster', host: now[0]!.hostname });
  // All of them can move as well: the cluster stands in one room before and after.
  const moves = now
    .slice(0, Math.min(was.length, now.length))
    .filter((n) => siteOf(before, n.index) !== siteOf(after, n.index))
    .map((n) => ({ host: n.hostname, index: n.index, to: siteOf(after, n.index) }));
  if (isTwoSites(before) || isTwoSites(after) || moves.length > 0) {
    const split = !isTwoSites(before) && isTwoSites(after);
    if (moves.length || split || (isTwoSites(before) && !isTwoSites(after)))
      items.push({ kind: 'sites', split, moves });
  }
  for (const n of now.slice(was.length))
    items.push({ kind: 'add-server', host: n.hostname, index: n.index });
  for (const n of was.slice(now.length).reverse())
    items.push({ kind: 'remove-server', host: n.hostname, index: n.index });

  for (const n of now.slice(0, Math.min(was.length, now.length))) {
    const parts = hardwareChange(before, after, n.index);
    if (parts) items.push({ kind: 'hardware', host: n.hostname, index: n.index, ...parts });
  }

  if (before.storage.primary === 'ceph' && after.storage.primary === 'ceph') {
    for (const n of now.slice(0, Math.min(was.length, now.length))) {
      const a = osdLayout(before, n.index);
      const b = osdLayout(after, n.index);
      if (same(a, b)) continue;
      items.push({
        kind: 'osd',
        host: n.hostname,
        index: n.index,
        before: a.osdsPerNode,
        after: b.osdsPerNode,
        same: a.osdSizeTb === b.osdSizeTb && a.media === b.media,
      });
    }
  }

  // Steps of the safe phases that do something else in the target, compared at the target's
  // version: what only differs between Proxmox VE 8 and 9 (HA groups becoming rules) the
  // upgrade takes care of.
  const was8 = atVersion(before, after.meta.pveVersion);
  const old = new Map(
    buildDeploymentPlan(was8, planNetwork(was8)).cluster.map((s) => [s.id, stepContent(s)]),
  );
  const then = withOldNamespace(before, after);
  for (const s of buildDeploymentPlan(then, planNetwork(then)).cluster) {
    if (!UPDATE_PHASES.has(s.phase) || old.get(s.id) === stepContent(s)) continue;
    items.push({ kind: 'update', stepId: s.id, title: s.title });
  }
  items.push(...settings.changes.map((area) => ({ kind: 'setting' as const, area })));
  const cables = ownCableChange(was0, is0);
  if (cables) items.push(cables);
  return { items, unplanned };
}

/**
 * Cables between switches, to devices somebody added, and those that get another port: no other
 * difference names them. Null = none; everything else a change brings has its cables with it.
 */
function ownCableChange(
  before: ProjectConfig,
  after: ProjectConfig,
): Extract<ChangeItem, { kind: 'cables' }> | null {
  // The same switches with the same things on them: nothing to look for.
  const on = (c: ProjectConfig) => [c.switchFaces ?? null, c.network.switch, c.network.portSwitch ?? null, c.network.nodeSwitches ?? null]; // prettier-ignore
  if (same(on(before), on(after))) return null;
  const c = cableChange(planOf(before), planOf(after));
  const own = new Set([before, after].flatMap((x) => (x.switchFaces?.own ?? []).map((o) => o.id)));
  const mine = ({ row }: CableAt) => row.to !== undefined || own.has(row.key);
  const [added, removed] = [c.added.filter(mine).length, c.removed.filter(mine).length];
  const moved = c.moved.length;
  return added + removed + moved > 0 ? { kind: 'cables', added, removed, moved } : null;
}
/** Cables between two switches that come or go. */
export function switchLinkChange(before: ProjectConfig, after: ProjectConfig) {
  const on = (c: ProjectConfig) => [c.switchFaces ?? null, c.network.switch.pairCables ?? null];
  if (same(on(before), on(after))) return { added: 0, removed: 0 };
  const c = cableChange(planOf(before), planOf(after));
  const links = (list: readonly CableAt[]) => list.filter(({ row }) => row.to !== undefined).length;
  return { added: links(c.added), removed: links(c.removed) };
}
const planOf = (config: ProjectConfig) => ({ config, plan: planNetwork(config) });

/** Why a change cannot work, and the ways out. */
export function blockerText(
  blocker: ChangeBlocker,
  locale: Locale,
): { text: string; ways: string[] } {
  const b = MESSAGES[locale].engine.change.blocked;
  if (blocker.kind === 'ceph-monitors')
    return {
      text: b.cephMonitors(blocker.host),
      ways: [b.repairHost(blocker.host), b.restoreMonitor, b.newCluster],
    };
  if (blocker.kind === 'corosync-links')
    return {
      text: b.corosyncLinks(blocker.links),
      ways: [
        ...(blocker.renumbered ? [b.keepNumbers] : []),
        blocker.links > 1 ? b.oneLink : b.secondLink,
      ],
    };
  if (blocker.kind === 'network-overlap')
    return { text: b.networkOverlap(blocker.hosts.join(', ')), ways: [b.storageFirst, b.ownPorts] };
  if (blocker.kind === 'ceph-network')
    return {
      text: b.cephNetwork(blocker.vlan, blocker.subnet),
      ways: [b.keepCephNetwork, b.cephGuide],
    };
  const { hosts, stays, size } = blocker;
  return {
    text: b.cephCopies(hosts.join(', '), stays, size),
    // One copy is no way out: a single failure would lose the data.
    ways: [b.addServer, ...(stays >= 2 ? [b.fewerCopies(stays, size)] : [])],
  };
}

/** What of the running cluster stands still during the change: each thing it can be. */
export type Interruption =
  | 'none'
  | 'byHand'
  | 'guestNetwork'
  | 'servers'
  | 'reload'
  | 'repair'
  /** Something was edited while the repair was open. */
  | 'repairMore'
  /** Disks are swapped below running guests. */
  | 'slower'
  /** Only a server that goes for good. */
  | 'leaves'
  | 'guestEdits';

/** From the steps that are really there, so that nothing is announced that does not come. Pure. */
export function interruptionOf({
  change,
  unplanned = [],
  items,
  vms,
  guestEdits = false,
}: Pick<ChangePlan, 'change'> &
  Partial<Pick<ChangePlan, 'unplanned' | 'items' | 'vms'>> & {
    /** VMs were edited too: many a setting counts only after a restart. */
    guestEdits?: boolean;
  }): Interruption {
  const has = (re: RegExp) => change.some((s) => re.test(s.id));
  const servers = /^change\.((upgrade|hardware|remove|sites\.move)\.|prep\.power$)/;
  const swaps = /^change\.(osd\.|extra\..+\.grow\.)/;
  if (has(/^change\.repair\./))
    return has(servers) || has(swaps) || has(/^change\.net(-last)?\./) ? 'repairMore' : 'repair';
  if (has(/^change\.remove\./) && !has(/^change\.((upgrade|hardware|sites\.move)\.|prep\.power$)/) && !has(/^change\.net(-last)?\./)) return 'leaves'; // prettier-ignore
  if (has(/^change\.((upgrade|hardware|remove|sites\.move)\.|prep\.power$)/)) return 'servers';
  if (has(/^change\.net(-last)?\./)) return 'reload';
  // A network that is only added is in nobody's way: no guest is in it yet.
  const added = vms?.length === 0 && items?.every((i) => i.kind !== 'network' || i.risk === 'none') === true; // prettier-ignore
  if (has(added ? /^change\.vlans\.(taken|switched|guests)$/ : /^change\.(vnets|vlans\.(taken|switched|guests))$/)) return 'guestNetwork'; // prettier-ignore
  if (has(swaps)) return 'slower';
  if (unplanned.length > 0) return 'byHand';
  return guestEdits ? 'guestEdits' : 'none';
}

/**
 * Only who gets the messages, or a further network that no guest is in yet: no guest can lose
 * anything by it, so nobody has to make backups first.
 */
function harmless({ items }: ChangeDiff, before: ProjectConfig, target: ProjectConfig): boolean {
  const stays = before.network.sdn.vnets.every((v) =>
    target.network.sdn.vnets.some((x) => JSON.stringify(x) === JSON.stringify(v)),
  );
  return (
    items.length > 0 &&
    items.every(
      (i) =>
        (i.kind === 'update' && /^(alerts|monitoring|backup\.jobs?)\b/.test(i.stepId)) ||
        (i.kind === 'network' && i.risk === 'none' && stays),
    )
  );
}

const named = (g: Guest) => (g.name ? `${g.name} (${g.id})` : String(g.id));

export interface ChangePlan extends ChangeDiff {
  /** Why it cannot work: then there are no steps. */
  blockers: ChangeBlocker[];
  /** When the servers were read whose guests and disks the steps name; '' = none. */
  namesFrom: string;
  /** The design differs, but in nothing that is work on the servers. */
  onlyDesign: boolean;
  /** VMs that are without their network for a moment, or for good, by name. */
  vms: string[];
  before: PlanStep[];
  change: PlanStep[];
  after: PlanStep[];
  /** What the rules report on the target that they did not before, and what they no longer report. */
  rules: { added: Finding[]; resolved: Finding[] };
  /** Hardware the target needs more of than the cluster has (bill of materials, by line). */
  order: { id: string; count: number; item: string }[];
}

const step = (
  id: string,
  phase: PlanStep['phase'],
  title: string,
  detail: string,
  commands?: string[],
): PlanStep => ({
  id,
  key: id,
  kind: 'hand',
  phase,
  title,
  detail,
  ...(commands?.length ? { commands: commands.join('\n') } : {}),
  files: [],
});

function healthCommands(
  c: ProjectConfig,
  t: (typeof MESSAGES)['en']['engine']['change'],
  /** What the answers should be; not healthy when something has failed. */
  expect: { quorum: string; ceph: string; ha: string } = t.before.health,
  /** HA is paused: it tells nothing then. */
  paused = false,
) {
  return [
    ...(isCluster(c) ? [`pvecm status   ${expect.quorum}`] : []),
    ...(hasCeph(c) ? [`ceph -s   ${expect.ceph}`] : []),
    ...(isCluster(c) && c.cluster.haRequired && !paused
      ? [`ha-manager status   ${expect.ha}`]
      : []),
  ];
}

/** What the design says apart from names, dates and the documents' settings. */
const designOf = (c: ProjectConfig) => ({ ...c, meta: c.meta.pveVersion, report: null });

/** Corosync link options of a server, as in the cluster script. */
function links(plan: NetworkPlan, n: NodeInfo): string {
  const l0 = roleIp(plan, 'corosync0', n);
  const l1 = plan.assignments.some((a) => a.role === 'corosync1')
    ? roleIp(plan, 'corosync1', n)
    : null;
  return `${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`;
}

const HA_RULES = new Set(['storage.local-ha', 'storage.extra-local-ha']);
const WEIGHT = { info: 0, warning: 1, critical: 2 } as const;
/**
 * Whether a finding of the target is something the cluster does not have today: its text names the
 * servers and changes with each of them, so the matter is compared and not the words.
 */
function isWorse(
  f: Finding,
  was: readonly Finding[],
  before: ProjectConfig,
  target: ProjectConfig,
) {
  // Before, HA watched nobody: that it cannot watch everybody is no step back.
  if (HA_RULES.has(f.ruleId) && !before.cluster.haRequired && target.cluster.haRequired) return false; // prettier-ignore
  const old = was.filter((x) => x.ruleId === f.ruleId);
  if (old.length === 0) return true;
  if (old.every((x) => WEIGHT[x.severity] < WEIGHT[f.severity])) return true;
  const hosts = [...allNodes(before), ...allNodes(target)].map((n) => n.hostname);
  const matter = (name: string) => hosts.reduce((s, h) => s.replaceAll(h, ''), name).trim();
  const known = new Set(old.flatMap((x) => x.items.map((i) => matter(i.name))));
  return f.items.some((i) => !known.has(matter(i.name)));
}

/** Steps whose commands can run again on a server that has it already. */
const WHOLE = new Set(['alerts.target', 'alerts.ceph', 'power.ups', 'security.ssh']);

/** A new account needs its group: the one that was planned before may never have been made. */
function withGroups(lines: readonly string[], step: string, note: string): string[] {
  const all = step.split('\n');
  const wanted = new Set(
    lines.flatMap((l) => /^pveum user add .*--groups (\S+)/.exec(l)?.[1] ?? []),
  );
  const first = [...wanted].flatMap((g) =>
    all
      .filter(
        (l) =>
          (l.startsWith(`pveum group add ${g} `) ||
            l.startsWith(`pveum acl modify / --groups ${g} `)) &&
          !lines.includes(l),
      ) // prettier-ignore
      .map((l) => (l.startsWith('pveum group add') ? `${l}   ${note}` : l)),
  );
  return [...first, ...lines];
}

const keptOf = (d: ServerFacts['disks'][number]): KeptDisk => ({
  name: d.name,
  serial: d.serial ?? '',
  label: diskLabel(d),
});
/** `4 TB`: what its disks need; '' = not entered. */
const sizeWords = (gb = 0): string => (gb > 0 ? formatTb(gb / 1000) : '');
const keptLine = (d: KeptDisk): string => `#   ${d.label}${d.why ? ` (${d.why})` : ''}`;

/** The plan with the customer in the names of its files and in them. */
export function changePlanFor(plan: ChangePlan, whose: string, locale: Locale): ChangePlan {
  const of = (steps: PlanStep[]) => stepsFor(steps, whose, locale);
  return { ...plan, before: of(plan.before), change: of(plan.change), after: of(plan.after) };
}

export function buildChangePlan(
  design: ProjectConfig,
  change: Change,
  locale: Locale = 'en',
  /** The servers as read, in the change's order: the steps then name what is there. */
  reads: Record<string, ServerFacts> = {},
  /** The backup server as read: its rule may keep more than the design says. */
  backupServer?: BackupServerFacts,
  /** The guests as the design has them now, to name those the change is about. */
  guests: readonly Guest[] = [],
): ChangePlan {
  /** Of a dead server: what was known when the repair began, whatever a later read says. */
  const dead =
    change.repair?.kind === 'server'
      ? (change.known ?? knownDead(change.before, reads, change.repair.node, Date.parse(change.startedAt) || Infinity)) // prettier-ignore
      : null;
  const deadHost = dead && allNodes(change.before).find((n) => n.index === change.repair!.node)?.hostname; // prettier-ignore
  const real = dead && deadHost ? namesWithDead(changeNames(reads), deadHost, dead) : changeNames(reads); // prettier-ignore
  /** VMs the change takes the network from, or puts into another one, though nobody moved them. */
  const { moved: taken } = guestReach(change.before, design, guests, { homes: guestHomes(reads) });
  const t = MESSAGES[locale].engine.change;
  const diff = diffProjects(change.before, design, change.guests ?? guests);
  /** HA runs already, and only who it watches is another: the guests carry that, not the design. */
  const watch = isCluster(design) && design.cluster.haRequired && change.before.cluster.haRequired && change.guests ? watchedSince(change.guests, guests) : { on: [], off: [] }; // prettier-ignore
  if (
    watch.on.length + watch.off.length > 0 &&
    !diff.items.some((i) => i.kind === 'update' && i.stepId === 'ha.resources')
  )
    // prettier-ignore
    diff.items.push({ kind: 'update', stepId: 'ha.resources', title: t.haGuests.title });
  // The steps are those for one and the same storage of new VMs; a step of its own names the new.
  const { before, after: target } = sameMain(change.before, design);
  const plan = planNetwork(target);
  const nodes = allNodes(target);
  const first = nodes[0]!;
  // Ceph that comes with this change is set up on every server by steps of its own.
  const ceph = hasCeph(target) && hasCeph(before);
  const blockers = changeBlockers(before, target, change.repair);
  const repo = target.backup.repository === 'no-subscription' ? 'no-subscription' : 'enterprise';
  const sameVersion = atVersion(before, target.meta.pveVersion);
  /** The example in the plan, with the guests there are: those chosen for HA, else whoever can move. */
  function forEachGuest(line: string): string[] {
    if (!/^ha-manager add vm:100\b/.test(line)) return [line];
    const local = new Set(
      planStorages(target)
        .filter((p) => afterLoss(target, p) === 'gone')
        .map((p) => p.id),
    );
    const there = guests.filter((g) => !g.draft);
    const chosen = there.filter((g) => g.ha);
    const live = Object.values(currentReads(reads)).flatMap((f) => f.guests.list ?? []);
    // One that is off on purpose would be started by it.
    const runs = (id: number) => live.length === 0 || live.some((g) => g.id === id && g.running);
    const list = chosen.length > 0 ? chosen : there.filter((g) => runs(g.id) && !guestStorageIds(g).some((id) => local.has(id))); // prettier-ignore
    if (list.length === 0) return [line];
    const hint = chosen.length > 0 ? [] : [`# ${t.update.haPick}`];
    return [...hint, ...list.map((g) => `${line.replace('vm:100', `${g.kind === 'container' ? 'ct' : 'vm'}:${g.id}`)}   # ${g.name}`)]; // prettier-ignore
  }
  /** Read from servers that others have set up, not built from this design. */
  const takenOver = change.before.meta.running === true && change.before.meta.built !== true;
  const oldSteps = new Map(
    buildDeploymentPlan(sameVersion, planNetwork(sameVersion), locale).cluster.map((s) => [
      s.id,
      s,
    ]),
  );
  const targetSteps = new Map(
    buildDeploymentPlan(withOldNamespace(before, target), plan, locale).cluster.map((s) => [
      s.id,
      s,
    ]),
  );

  // Something has failed: the cluster cannot be healthy, only healthy apart from that.
  const failed = change.repair;
  const failedHost = failed
    ? (allNodes(before).find((n) => n.index === failed.node)?.hostname ?? '')
    : '';
  const expectFailed = (kind: Repair['kind']) => {
    const { health, failed: f } = t.before;
    const alone =
      isCluster(before) && allNodes(before).length === 2 && before.cluster.qdevice !== 'available';
    if (kind === 'boot-disk' || kind === 'pool-disk') return health;
    if (kind === 'osd') return { ...health, ceph: f.cephDisk };
    return {
      quorum: alone ? f.noMajority : f.quorum(failedHost),
      ceph: cephNodes(before).includes(failed!.node) ? f.cephServer(failedHost) : health.ceph,
      ha: f.ha(failedHost),
    };
  };
  /** The pool a failed disk belongs to; what was not read has only its name. */
  function failedPool(): DataPool {
    const pools = dataPools(Object.values(currentReads(reads)));
    const its = pools.filter((p) => p.host === failedHost);
    const found = failed?.pool ? its.find((p) => p.name === failed.pool) : its[0];
    const name = failed?.pool || '<POOL>';
    return found ?? { key: name, host: failedHost, name, well: null, alone: false, spare: null, storages: [], suspects: [] }; // prettier-ignore
  }
  /** What lies on it, and which of that has no backup: said before anything is pulled. */
  /** Repairs behind this one: what they are about is broken as well, and known. */
  function waitingRepairs(): string[] {
    const out: string[] = [];
    for (let p = change.paused; p; p = p.change.paused) if (p.change.repair) out.push(`“${p.change.name}”`); // prettier-ignore
    return out;
  }
  function backupStorage(): string {
    return (before.backup.jobs ?? []).find((j) => j.storage)?.storage || '<STORAGE>';
  }
  function atRisk(): string {
    if (failed?.kind !== 'pool-disk') return '';
    const { name, storages } = failedPool();
    const on = (change.guests ?? []).filter((g) =>
      guestStorageIds(g).some((id) => storages.includes(id)),
    );
    if (on.length === 0) return '';
    const cover = guestCover(before, reads, Date.now());
    const x = MESSAGES[locale].projects.change.poolRepair;
    const list = on.map((g) => {
      const its = cover?.find((c) => c.guest.id === g.id);
      return its && wouldBeLost(its) ? x.noBackup(named(g)) : named(g);
    });
    return `${x.atRisk(name, list.join('; '))} `;
  }
  /** Ceph and the cluster say nothing about a ZFS pool; `ill`: one of them has lost a disk. */
  /** Pools that have lost a disk already, as read, and not the one this repair is about. */
  function sickPools(): string[] {
    const mine = failed?.kind === 'pool-disk' ? failedPool().key : '';
    return dataPools(Object.values(currentReads(reads)))
      .filter((p) => p.well === false && p.key !== mine)
      .map((p) => `${p.name} (${p.host})`);
  }
  function poolCheck(ill = false): string[] {
    // Also one of a dead server: with its disks put back it is as it was, and no repair of this change.
    const sick = sickPools();
    if (sick.length > 0)
      return [`zpool status -x   ${t.before.health.poolKnown(sick.join(', '), ill)}`];
    const any = Object.values(currentReads(reads)).some((f) => (f.zfs?.length ?? 0) > 0);
    const planned = planStorages(before).some((p) => p.kind === 'local-zfs' || p.kind === 'zfs-replication'); // prettier-ignore
    return any || planned || ill
      ? [`zpool status -x   ${ill ? t.before.health.poolIll : t.before.health.pool}`]
      : [];
  }
  function backupStep(): PlanStep {
    // They run on another server by then: nothing keeps them from being saved.
    const host = failed?.kind === 'server' ? allNodes(before).find((n) => n.index === failed.node)?.hostname : undefined; // prettier-ignore
    const nameOf = (g: { id: number; name: string }) => (g.name ? `${g.name} (${g.id})` : String(g.id)); // prettier-ignore
    /** Those that were saved since the change began: nobody has to do it twice. */
    const covers = guestCover(before, reads, Date.now()) ?? [];
    const since = Date.parse(change.startedAt) / 1000;
    const saved = new Set(covers.filter((c) => c.newest !== null).map((c) => c.guest.id));
    /** Their last backup failed, and none was made since. */
    const again = new Set((dead?.missed ?? []).filter((id) => !covers.some((c) => c.guest.id === id && c.newest !== null && c.newest.newest > since))); // prettier-ignore
    const unsavedMoved = host
      ? (real.guestsOf(host) ?? []).filter((g) => ((dead?.unsaved.includes(g.id) && !saved.has(g.id)) || again.has(g.id)) && onItsDisks(g).length === 0) // prettier-ignore
      : [];
    const made = step(
      'change.before.backup',
      'validate',
      t.before.backup.title,
      failed
        ? `${atRisk()}${t.before.failed.backup(failed.kind === 'server', unsavedMoved.map(nameOf).join(', '))}`
        : t.before.backup.detail,
      [
        `pvesh get /cluster/backup-info/not-backed-up   ${t.before.backup.notBackedUp}`,
        ...(unsavedMoved.length > 0 ? [t.before.failed.whereNow] : []),
        ...unsavedMoved.map((g) => `vzdump ${g.id} --storage ${backupStorage()} --mode snapshot   # ${nameOf(g)}`), // prettier-ignore
      ],
    );
    return { ...made, embed: 'guest-backups' };
  }
  const told = Object.values(currentReads(reads)).flatMap((f) =>
    f.guests.list ? [f.guests.list.length] : [],
  );
  const noGuests =
    told.length > 0 && told.every((n) => n === 0) && guests.every((g) => g.draft || !g.seen);
  const beforeSteps = [
    // Of a dead server the guests come first: then this stands after them (repairSteps).
    // Nor is there anything to back up where the servers run no guest at all.
    ...((!failed && (harmless(diff, before, target) || noGuests)) || failed?.kind === 'server' ? [] : [backupStep()]), // prettier-ignore
    step(
      'change.before.health',
      'validate',
      failed ? t.before.failed.title : t.before.health.title,
      failed
        ? [t.before.failed.detail, waitingRepairs().length > 0 && t.before.failed.waits(waitingRepairs().join(', '))].filter(Boolean).join(' ') // prettier-ignore
        : t.before.health.detail(hasCeph(before), isCluster(before) && before.cluster.haRequired),
      [
        ...(failed ? healthCommands(before, t, expectFailed(failed.kind)) : healthCommands(before, t)), // prettier-ignore
        ...poolCheck(failed?.kind === 'pool-disk' || failed?.kind === 'boot-disk'),
      ],
    ),
  ];

  const ct = MESSAGES[locale].engine.checklist;
  const hadQdevice = isCluster(before) && before.cluster.qdevice === 'available';
  const wantsQdevice = isCluster(target) && target.cluster.qdevice === 'available';
  const hadHa = isCluster(before) && before.cluster.haRequired;
  // Servers join, leave or are replaced: a QDevice has to be off meanwhile.
  const membership =
    allNodes(before).length !== nodes.length ||
    isCluster(before) !== isCluster(target) ||
    change.repair?.kind === 'server';
  /** Set up before anything is switched off, as its vote may be the one that counts then. */
  const qdeviceEarly = wantsQdevice && !hadQdevice && !membership;
  /** One of two servers off, and the other has no majority: HA would restart it as well. */
  const lonely = isCluster(before) && allNodes(before).length === 2 && !hadQdevice && !qdeviceEarly;
  const lonelyAfter = isCluster(target) && nodes.length === 2 && !wantsQdevice;
  const otherOf = (host: string) => allNodes(before).find((n) => n.hostname !== host)!.hostname;
  /** On the other one of two servers, while `host` is off. */
  const holdOn = (host: string) => [
    t.corosync.whileOff(otherOf(host), host),
    `pvecm expected 1   ${t.corosync.alone(host)}`,
  ];
  /** HA paused and started again, around what would make it restart servers. */
  const pause = (key: string, why: string) =>
    step(
      `change.${key}.ha-off`,
      'cluster',
      t.corosync.haOffTitle,
      `${why} ${t.corosync.haOffDetail}`,
      [
        t.corosync.everyServerFirst,
        'systemctl stop pve-ha-lrm',
        t.corosync.thenEveryServer,
        'systemctl stop pve-ha-crm',
      ],
    );
  const resume = (key: string) =>
    step(`change.${key}.ha-on`, 'cluster', t.corosync.haOnTitle, t.corosync.haOnDetail, [
      t.corosync.everyServerFirst,
      'systemctl start pve-ha-lrm',
      t.corosync.thenEveryServer,
      'systemctl start pve-ha-crm',
      `ha-manager status   ${t.before.health.ha}`,
    ]);
  // Steps by kind, put together in a safe order at the end.
  const upgrade: PlanStep[] = [];
  const create: PlanStep[] = [];
  const joins: PlanStep[] = [];
  const cephHosts: NodeInfo[] = [];
  /** New Ceph disks come first, as the data of those that go needs the room. */
  const newDisksFirst: PlanStep[] = [];
  const disks: PlanStep[] = [];
  const updates: PlanStep[] = [];
  /** What is let in before anything new needs it, and what goes once nothing does. */
  const firewall: PlanStep[] = [];
  const firewallLast: PlanStep[] = [];
  let qdevice: boolean | null = null;
  let sites: Extract<ChangeItem, { kind: 'sites' }> | null = null;
  const gone: NodeInfo[] = [];
  for (const item of diff.items) {
    switch (item.kind) {
      case 'qdevice':
        qdevice = item.setup;
        break;
      case 'sites':
        sites = item;
        break;
      case 'upgrade':
        upgrade.push(...upgradeSteps());
        break;
      case 'create-cluster':
        create.push(
          step(
            'change.create-cluster',
            'cluster',
            t.createCluster.title(target.cluster.clusterName, item.host),
            t.createCluster.detail,
            [`pvecm create ${target.cluster.clusterName}${links(plan, first)}`],
          ),
        );
        break;
      case 'add-server': {
        const n = nodes.find((x) => x.index === item.index)!;
        joins.push(...addSteps(n, first));
        if (ceph && cephNodes(target).includes(n.index)) cephHosts.push(n);
        break;
      }
      case 'remove-server':
        gone.push(allNodes(before).find((n) => n.index === item.index)!);
        break;
      case 'osd': {
        const layout = osdLayout(target, item.index);
        const more = item.after - item.before;
        const detail = !item.same
          ? t.osd.replace(item.host)
          : more > 0
            ? t.osd.more(
                item.host,
                more,
                `${MESSAGES[locale].common.num(String(layout.osdSizeTb))} TB`,
              )
            : t.osd.fewer(item.host, -more);
        const r = t.removeServer;
        (more > 0 && item.same ? newDisksFirst : disks).push(
          step(
            `change.osd.${item.host}`,
            'storage',
            t.osd.title(item.host),
            detail,
            more > 0 && item.same
              ? createOsds(item.index, more, t.osd.create)
              : [
                  ...(item.same
                    ? []
                    : [`pveceph osd create /dev/<disk>${osdFlags(target)}   ${t.osd.create}`]),
                  `ceph osd ls-tree ${item.host}   ${r.osdList}`,
                  `ceph osd out <ID>   ${r.osdOut}`,
                  `ceph -s   ${r.waitHealthy}`,
                  `${destroyOsd('<ID>', '')}   ${r.osdDestroy}`,
                ],
          ),
        );
        break;
      }
      case 'update': {
        const s = targetSteps.get(item.stepId)!;
        if (item.stepId === 'security.firewall') {
          const x = t.firewall;
          const files = [oldSteps.get(item.stepId), s].map((y) => y?.files[0]?.code ?? '') as [
            string,
            string,
          ];
          for (const [part, list] of [
            ['new', firewall],
            ['old', firewallLast],
          ] as const) {
            const code = firewallChanges(...files, part);
            if (!code) continue;
            const id = `change.update.security.firewall${part === 'old' ? '-old' : ''}`;
            const f = step(id, 'security', part === 'old' ? x.oldTitle : x.title, x.detail, [
              `pve-firewall status   ${x.status}`,
              `cat /etc/pve/firewall/cluster.fw   ${x.now}`,
            ]);
            f.files = [{ name: x.file, code, download: `cluster.fw-changes-${part}.txt` }];
            list.push(f);
          }
          break;
        }
        const old = oldSteps.get(item.stepId)?.commands ?? '';
        const prune =
          item.stepId === 'backup.pbs-maintenance'
            ? pruneChange(target, backupServer, locale)
            : null;
        const lines = changedCommands(old, s.commands ?? '', t.update).flatMap((l) =>
          prune && l.startsWith('proxmox-backup-manager prune-job update') ? prune.commands : [l],
        );
        const told = prune && lines.includes(prune.commands[0]!) ? `${prune.detail} ` : '';
        // Only what differs of the entries that are there, not both files once more.
        const alerts =
          item.stepId !== 'alerts.target'
            ? null
            : takenOver
              ? ensuredNotifications(target, locale)
              : changedNotifications(before, target, locale);
        if (alerts?.length === 0) break;
        if (alerts) lines.splice(0, lines.length, ...alerts);
        // Others have set it up: that the design had it before does not say that the servers have it.
        const whole = takenOver && WHOLE.has(item.stepId) && oldSteps.has(item.stepId);
        if (whole && !alerts) lines.splice(0, lines.length, ...(s.commands ?? '').split('\n'));
        if (item.stepId === 'ha.resources') lines.splice(0, lines.length, ...lines.flatMap(forEachGuest)); // prettier-ignore
        // It runs already: only the guests that come or go, not all of them once more.
        const ofGuests = item.stepId === 'ha.resources' && watch.on.length + watch.off.length > 0;
        const id = (g: Guest) => `${g.kind === 'container' ? 'ct' : 'vm'}:${g.id}`;
        if (ofGuests)
          lines.splice(0, lines.length, ...watch.on.map((g) => `ha-manager add ${id(g)} --state started   # ${g.name}`), ...watch.off.map((g) => `ha-manager remove ${id(g)}   # ${g.name}`)); // prettier-ignore
        if (takenOver && item.stepId === 'security.admins') lines.splice(0, lines.length, ...withGroups(lines, s.commands ?? '', t.update.groupThere)); // prettier-ignore
        updates.push({
          ...s,
          ...(alerts ? { files: [] } : {}),
          commands: lines.length ? lines.join('\n') : undefined,
          id: `change.update.${s.id}`,
          key: `change.update.${s.id}`,
          // What the cluster has none of yet is no update.
          title: ofGuests ? t.haGuests.title : !oldSteps.has(item.stepId) ? s.title : item.stepId === 'backup.job' ? t.update.job : t.update.title(s.title), // prettier-ignore
          detail: ofGuests ? t.haGuests.detail : `${told}${alerts && takenOver ? t.update.messages : whole ? t.update.whole(s.detail) : oldSteps.has(item.stepId) ? t.update.detail(s.detail) : s.detail}`, // prettier-ignore
          kind: 'hand',
          script: undefined,
        });
        break;
      }
      case 'setting':
        updates.push(settingStep(item.area));
        break;
    }
  }

  /** A bridge or VNet with another name, or VMs somebody put elsewhere in the design. */
  const nets = [before, target].map((c) => guestNetworks(c, planNetwork(c), locale));
  const switched = guestsSwitched(change.guests ?? [], guests).flatMap((s) => {
    const [from, to] = [networkCalled(nets[0]!, s.from), networkCalled(nets[1]!, s.to)];
    return from && to && (from.bridge !== to.bridge || from.tag !== to.tag) ? [{ ...s, from, to }] : []; // prettier-ignore
  });
  const switchedLines = () =>
    switched.flatMap((s) => [
      t.vlans.switchedLine(s.guests.map((g) => named(g)).join(', '), s.from.id, s.to.id),
      ...guestsToBridge(s.guests, s.from, s.to),
    ]);
  /** The first network of the VMs has another number, or none of its own any more. */
  const retagged =
    target.network.stack === 'linux' &&
    before.network.stack === 'linux' &&
    guestNetwork(before).id !== guestNetwork(target).id;
  const onMain = () => (change.guests ?? guests).filter((g) => !g.draft && guestNetworkIds(g).includes(mainBridge(before))); // prettier-ignore

  const removes = gone.length ? removeSteps(gone) : [];
  const trunks = trunkSteps();
  const mtu = mtuSteps();
  const coro = corosyncSteps();
  const stages = stagesOf(before, target, locale);
  /** Servers whose network step cannot be given yet: the ports the design has are not in them. */
  const unmoved = nodes.filter((n) => Object.values(stages.get(n.index) ?? {}).some((file) => typeof file === 'string') && missingCards(n).length > 0).map((n) => n.hostname); // prettier-ignore
  const q = t.qdevice;
  // The command refuses while a server is off: then the entry goes by hand.
  const qdeviceByHand = [
    'cp /etc/pve/corosync.conf /etc/pve/corosync.conf.new',
    `nano /etc/pve/corosync.conf.new   ${q.byHandEdit}`,
    'mv /etc/pve/corosync.conf.new /etc/pve/corosync.conf',
    ...(allNodes(before).length === 2
      ? [`pvecm expected 1   ${t.corosync.alone(failedHost)}`]
      : []),
    q.byHandEvery,
    'systemctl disable --now corosync-qdevice',
    'rm -rf /etc/corosync/qdevice',
    `corosync-cfgtool -s   ${q.byHandStatus}`,
  ];
  const isDeadServer = change.repair?.kind === 'server';
  const qdeviceOff =
    hadQdevice && (membership || qdevice !== null)
      ? [
          step(
            'change.qdevice.remove',
            'cluster',
            wantsQdevice ? q.removeForNowTitle : q.removeTitle,
            `${wantsQdevice ? q.removeForNowDetail : q.removeDetail(nodes.length % 2 === 1)}${isDeadServer ? ` ${q.byHand}` : ''}`,
            isDeadServer
              ? qdeviceByHand
              : ['pvecm qdevice remove', `pvecm status   ${q.statusComment}`],
          ),
        ]
      : [];
  const witness = target.cluster.qdeviceAddress || '<QDEVICE-IP>';
  const qdeviceOn =
    wantsQdevice && (membership || qdevice === true)
      ? [
          step(
            'change.qdevice.setup',
            'cluster',
            hadQdevice ? q.setupAgainTitle : q.setupTitle,
            q.setupDetail(witness),
            [
              `apt install corosync-qdevice   ${q.everyServer}`,
              `${qdeviceSetupCommand(target, witness)}   ${q.once}`,
              `pvecm status   ${q.statusComment}`,
            ],
          ),
        ]
      : [];

  const extra = extraSteps();
  const cephAdd = cephHosts.length ? [cephStep(cephHosts)] : [];
  // A replacement comes first: the cluster is whole again before anything else changes. The
  // QDevice goes only once the guests run elsewhere, as its vote may be the majority until then.
  const repair = change.repair ? repairSteps(change.repair, qdeviceOff) : [];
  // Fewer copies first where the servers that stay could not hold all of them.
  const replicas = replicaSteps();
  // Fewer copies before anything is emptied: then less has to find room.
  const copiesFirst = target.storage.ceph.replicas < before.storage.ceph.replicas;
  const lastNetwork = networkSteps('last');
  const siteWork = siteSteps();
  const cables = cableSteps();
  /** The servers get their first UPS: their power supplies are plugged over, and it is tried. */
  const newUps = upsForServers(before).length === 0 && upsForServers(target).length > 0;
  const cephGoes = hasCeph(before) && !hasCeph(target) && isCluster(target);
  // Whoever gets a backup with this change gets it before anything else is touched (round 31).
  const isJob = (s: PlanStep) => /(?:^|\.)backup\.jobs?$/.test(s.id);
  const jobsFirst = before.backup.solution === target.backup.solution && !change.repair && backupJobsOf(target).every((j) => !j.storage || planStorages(before).some((p) => p.id === j.storage) || backupJobsOf(before).some((b) => b.storage === j.storage)) ? updates.filter(isJob) : []; // prettier-ignore
  const changeSteps = [
    ...repair,
    ...jobsFirst,
    ...takenStep(),
    ...(qdeviceEarly ? qdeviceOn : []),
    ...firewall,
    ...cables.add,
    ...cables.move,
    ...(newUps ? fromChecklist('prep.power') : []),
    ...runningSteps(),
    ...mtu.check,
    ...vlanSteps(),
    // Setting it up again elsewhere follows right away when no server joins or leaves.
    ...(isDeadServer ? [] : qdeviceOff),
    ...(membership || qdeviceEarly ? [] : qdeviceOn),
    ...create,
    ...joins,
    ...(create.length > 0 ? migrationSteps('created') : []),
    ...cephAdd,
    ...newDisksFirst,
    ...(copiesFirst ? replicas : []),
    ...extra.spread,
    ...extra.leaving,
    ...removes,
    ...disks,
    ...(copiesFirst ? [] : replicas),
    ...sharedSteps(),
    ...mirrorSteps(),
    ...setupSteps(),
    ...extra.add,
    ...extra.settings,
    ...moveSteps(),
    ...retireSteps(),
    ...extra.remove,
    ...(membership ? qdeviceOn : []),
    ...(lonelyAfter && hadHa && siteWork.some((s) => s.id.startsWith('change.sites.move'))
      ? [pause('sites', t.corosync.whyLonely), ...siteWork, resume('sites')]
      : siteWork),
    ...(cephGoes && (lastNetwork.length > 0 || trunks.remove.length > 0) ? [cephApart()] : []),
    ...meshOff(),
    // Nothing uses the old networks any more: they go from the servers, then from the switches.
    ...(lastNetwork.length > 0 && hadHa && isCluster(target)
      ? [pause('net-last', t.corosync.whyNetwork), ...lastNetwork, resume('net-last')]
      : lastNetwork),
    // Without its new network a server still uses the old VLANs: nobody takes them off before (round 28).
    ...(unmoved.length > 0
      ? trunks.remove.map((s) => ({
          ...step(s.id, s.phase, s.title, ''),
          detail: t.vlans.switchRemoveWaits(unmoved.join(', ')),
        }))
      : trunks.remove),
    ...firewallLast,
    ...updates.filter((s) => !jobsFirst.includes(s)),
    ...(newUps ? fromChecklist('validate.power') : []),
    // Whatever still talks over a cable has been switched off or moved by now.
    ...cables.remove,
  ];

  /**
   * What the running servers go through one after the other: the upgrade, new parts, their new
   * network and the Corosync links. HA is never in the way: where a server is switched off or
   * gets other ports, its guests leave it first (maintenance mode, which needs HA running);
   * where the network is only reloaded, or where one of two servers would be left without a
   * majority, HA is paused instead.
   */
  function runningSteps(): PlanStep[] {
    const network = networkSteps('first');
    const hardware = hardwareSteps(network);
    const servers = nodes.flatMap((n) => [
      ...hardware.filter((s) => s.id === `change.hardware.${n.hostname}`),
      ...network.filter((s) => s.id === `change.net.${n.hostname}`),
    ]);
    const work = [...migrationSteps('before'), ...servers, ...migrationSteps('after')];
    const prepared = [...trunks.add, ...mtu.switch];
    const around = (key: string, why: string, steps: PlanStep[]) =>
      hadHa && steps.length > 0 ? [pause(key, why), ...steps, resume(key)] : steps;
    const conf = (list: PlanStep[]) => around('corosync', t.corosync.whyCorosync, list);
    if (lonely && upgrade.length + servers.length > 0)
      return [
        ...prepared,
        ...around('lonely', t.corosync.whyLonely, [
          ...(coro.first ? coro.conf : []),
          ...upgrade,
          ...work,
          ...(coro.first ? [] : coro.conf),
        ]),
      ];
    const paused = network.length > 0 && !emptied();
    return [
      ...upgrade,
      ...prepared,
      ...(paused
        ? around('network', t.corosync.whyNetwork, [
            ...(coro.first ? coro.conf : []),
            ...work,
            ...(coro.first ? [] : coro.conf),
          ])
        : [
            ...(coro.first ? conf(coro.conf) : []),
            ...work,
            ...(coro.first ? [] : conf(coro.conf)),
          ]),
    ];
  }

  /** A step of a new cluster that this change needs as well, as it is there. */
  function fromChecklist(id: string): PlanStep[] {
    const s = generateChecklist(target, plan, locale).find((c) => c.id === id);
    if (!s) return [];
    const made = step(`change.${id}`, s.phase as PlanStep['phase'], s.title, s.detail, s.commands ? [s.commands] : []); // prettier-ignore
    return [{ ...made, ...(s.listing && { listing: s.listing }) }];
  }

  /** Its monitors and OSDs talk over the network that goes next: they have to be gone by then. */
  function cephApart(): PlanStep {
    const x = t.cephApart;
    const hosts = cephNodes(before).map((i) => allNodes(before).find((n) => n.index === i)!);
    return step('change.ceph-apart', 'storage', x.title, x.detail, [
      `ceph df   ${x.empty}`,
      ...hosts.flatMap((h) => [
        t.shared.onHost(h.hostname),
        `ceph osd ls-tree ${h.hostname}   ${t.removeServer.osdList}`,
        `${stopOsd('<ID>')} && pveceph osd destroy <ID> --cleanup   ${t.removeServer.osdDestroy}`,
      ]),
      x.monitors,
      `pveceph mon destroy <${x.server}>`,
      `pveceph purge   ${x.purge}`,
    ]);
  }

  /** The routing of a full mesh that nothing uses any more. */
  function meshOff(): PlanStep[] {
    const mode = derive(before).isFullMesh ? planNetwork(before).mesh?.mode : undefined;
    if (!mode?.startsWith('frr') || derive(target).isFullMesh) return [];
    const x = t.meshOff;
    const nine = target.meta.pveVersion === 9;
    return [
      step('change.mesh-off', 'network', x.title, nine ? x.detailFabric : x.detailFrr, [
        nine ? x.fabric : `systemctl disable --now frr   ${x.everyServer}`,
      ]),
    ];
  }

  /** The guests leave a server before its network changes: its ports or parts change as well. */
  function emptied(): boolean {
    return (
      diff.items.some((i) => i.kind === 'hardware') ||
      nodes.some((n) => stages.get(n.index)?.first && switchSide(n.hostname, 'first').length > 0)
    );
  }

  /**
   * The cluster names the network for migration and replication: without an address in it, no
   * guest can move. A new one is named once every server has it, one that goes is no longer
   * named before the first server loses it.
   */
  function migrationSteps(when: 'before' | 'after' | 'created'): PlanStep[] {
    if (!isCluster(target) || isCluster(before) === (when === 'created')) return [];
    const named = (p: NetworkPlan) => {
      const subnet = roleSubnet(p, 'migration');
      return subnet === roleSubnet(p, 'management') ? null : subnet;
    };
    const now = named(plan);
    if (when === 'created' ? !now : named(planNetwork(before)) === now) return [];
    if (when !== 'created' && when !== (now ? 'after' : 'before')) return [];
    const x = t.migrationNetwork;
    return [
      step('change.migration-network', 'cluster', x.title, now ? x.newOne : x.management, [
        now
          ? `pvesh set /cluster/options --migration secure,network=${now}`
          : 'pvesh set /cluster/options --delete migration',
        `cat /etc/pve/datacenter.cfg   ${x.check}`,
      ]),
    ];
  }

  /** RAM, CPUs or network cards built into the servers that stay, each switched off for it. */
  function hardwareSteps(network: PlanStep[]): PlanStep[] {
    const x = t.hardware;
    const cluster = isCluster(before);
    // Paused where one of two is left alone: then every guest is moved by hand.
    const ha = hadHa && !lonely;
    return diff.items.flatMap((item) => {
      if (item.kind !== 'hardware') return [];
      const h = item.host;
      const osds = cephNodes(before).includes(item.index);
      const parts = [
        ...(item.ram ? [x.ram(...item.ram)] : []),
        ...(item.cores ? [x.cores(...item.cores)] : []),
        ...item.cards.map((c) => x.ports(c.count, NIC_SPEED_LABEL[c.speed])),
      ].join(', ');
      // Its new network follows: the guests come back only after that.
      const goesOn = network.some((s) => s.id === `change.net.${h}`);
      const made = step(
        `change.hardware.${h}`,
        'prep',
        x.title(h),
        `${x.detail(h, parts, cluster)}${item.cards.length ? ` ${x.cardsDetail(h)}` : ''}`,
        [
          ...(ha
            ? [
                `ha-manager crm-command node-maintenance enable ${h}   ${t.removeServer.maintenance}`,
              ]
            : []),
          ...(cluster ? awayMeanwhile(h) : [x.stopGuests]),
          ...(osds ? [`ceph osd set noout   ${x.noout}`] : []),
          t.shared.onHost(h),
          `qm list; pct list   ${x.nothingRuns}`,
          ...(lonely
            ? [`shutdown -h now   ${x.off}`, ...holdOn(h), t.shared.onHost(h), x.shutdown]
            : [`shutdown -h now   ${x.shutdown}`]),
          ...(item.ram ? [`free -g   ${x.ramCheck(item.ram[1])}`] : []),
          ...(item.cores ? [`lscpu | grep -E 'Socket|Core'   ${x.coresCheck(item.cores[1])}`] : []),
          ...(item.cards.length ? [`ip -br link   ${x.cardsCheck}`] : []),
          ...(osds ? [`ceph osd unset noout   ${x.unsetNoout}`] : []),
          ...healthCommands(before, t, undefined, lonely),
          ...(ha && !goesOn ? [`ha-manager crm-command node-maintenance disable ${h}`] : []),
        ],
      );
      return [cluster ? { ...made, maintenance: item.index } : made];
    });
  }

  /** Whether the servers follow the new clock, a minute later. */
  function withTimeCheck(s: PlanStep): PlanStep {
    return { ...s, commands: `${s.commands}\nchronyc sources   ${t.settings.timeCheck}` };
  }

  /** A setting switched off, or one set on every server. */
  function settingStep(area: SettingArea): PlanStep {
    const x = t.settings;
    const id = `change.setting.${area}`;
    // Set on every server: the step of the target's deployment plan, for all of them.
    /** `on`: only these servers, where it is not all of them. */
    const namesOf = (on: readonly number[]) =>
      on.length === nodes.length
        ? null
        : on.map((n) => nodes[n - 1]?.hostname ?? hostName(target, n)).join(', ');
    const perServer = (
      stepId: string,
      s: PlanStep = buildDeploymentPlan(target, plan, locale).perNode[0]!.find(
        (p) => p.id === stepId,
      )!,
      on: readonly number[] = nodes.map((n) => n.index),
    ): PlanStep => {
      const only = namesOf(on);
      if (only !== null)
        return {
          ...s,
          id,
          key: id,
          title: `${s.title} (${only})`,
          kind: 'hand',
          script: undefined,
        };
      return {
        ...s,
        id,
        key: id,
        title: x.everyServer.title(s.title),
        detail: x.everyServer.detail(s.detail),
        kind: 'hand',
        script: undefined,
      };
    };
    switch (area) {
      case 'repository': {
        const s = perServer('repos.configure');
        s.detail += ` ${repo === 'enterprise' ? x.toEnterprise : x.toNoSubscription}`;
        s.commands = [s.commands, 'apt update'].filter(Boolean).join('\n');
        return s;
      }
      case 'timeOn':
        return withTimeCheck(perServer('repos.time-servers'));
      case 'timeOff':
        return withTimeCheck(
          step(
            id,
            'repos',
            x.timeOff.title,
            `${x.timeOff.detail}${usesPbs(target) ? ` ${x.timeOff.pbs}` : ''}`,
            [`rm -f ${TIME_FILE} && chronyc reload sources   ${x.onEvery}`],
          ),
        );
      case 'lldpOn':
        return perServer('features.lldp');
      case 'lldpOff':
        return step(id, 'features', x.lldpOff.title, x.lldpOff.detail, [
          `apt purge -y lldpd   ${x.onEvery}`,
        ]);
      case 'gpuOn': {
        const { on } = cardChange(before, target);
        const s = buildDeploymentPlan(target, plan, locale).perNode[on[0]! - 1]!.find(
          (p) => p.id === 'features.iommu',
        )!;
        return perServer('features.iommu', s, on);
      }
      case 'nestedOn':
        return perServer('features.nested');
      case 'haOff':
        return step(id, 'ha', x.haOff.title, x.haOff.detail, [
          `ha-manager status   ${x.haOff.list}`,
          `ha-manager remove vm:<VMID>   ${x.haOff.remove}`,
          x.haOff.policy,
        ]);
      case 'gpuOff':
        return step(
          id,
          'features',
          x.gpuOff.title(namesOf(cardChange(before, target).off)),
          x.gpuOff.detail,
          [
            "sed -i '/^vfio/d' /etc/modules",
            'rm -f /etc/modules-load.d/strataprox-vfio.conf',
            'update-initramfs -u -k all',
            `reboot   ${x.gpuOff.reboot}`,
          ],
        );
      case 'nestedOff':
        return step(id, 'features', x.nestedOff.title, x.nestedOff.detail, [
          `qm set <VMID> --cpu x86-64-v2-AES   ${x.nestedOff.each}`,
        ]);
      case 'alertsOff':
      case 'alertsFewer':
        // The rules first: a target they name cannot be removed.
        return step(id, 'alerts', x[area].title, x[area].detail, [
          ...changedRules(before, target),
          ...deletedTargets(before, target),
        ]);
      case 'maintenanceNet':
        return step(id, 'network', x.maintenanceNet.title, x.maintenanceNet.detail, moveLines(before, target, locale)); // prettier-ignore
      case 'cephAlertsOff':
        return step(id, 'alerts', x.cephAlertsOff.title, x.cephAlertsOff.detail, [
          'ceph mgr module disable alerts',
        ]);
      case 'pbsOff':
        return step(id, 'backup', x.pbsOff.title, x.pbsOff.detail, [
          `pvesh get /cluster/backup   ${x.pbsOff.list}`,
          'pvesh delete /cluster/backup/<JOB-ID>',
          `pvesm remove ${pbsStorageId(before)}   ${x.pbsOff.storage}`,
        ]);
      case 'storageJobsOff': {
        const ids = storageTargets(before).map((p) => p.id);
        return step(id, 'backup', x.storageJobsOff.title(ids.join(', ')), x.storageJobsOff.detail, [
          `pvesh get /cluster/backup   ${x.pbsOff.list}`,
          ...plannedJobs(before).map((j) => `pvesh delete /cluster/backup/${j.id ?? '<JOB-ID>'}`),
        ]);
      }
      case 'veeamOff':
        return step(id, 'backup', x.veeamOff.title, x.veeamOff.detail);
      case 'otherBackupOff':
        return step(
          id,
          'backup',
          x.otherBackupOff.title(before.backup.product ?? ''),
          x.otherBackupOff.detail,
        );
      case 'offsiteOff':
        return step(
          id,
          'backup',
          x.offsiteOff.title,
          x.offsiteOff.detail,
          derive(target).usesPbs && derive(before).usesPbs
            ? [
                x.offsiteOff.onOffsite,
                'proxmox-backup-manager sync-job remove offsite',
                x.offsiteOff.onPrimary,
                'proxmox-backup-manager user delete-token sync@pbs offsite',
              ]
            : [],
        );
      case 'encryptionOff':
        return step(id, 'backup', x.encryptionOff.title, x.encryptionOff.detail, [
          `cp /etc/pve/priv/storage/${pbsStorageId(before)}.enc /root/${pbsStorageId(before)}.enc   ${x.encryptionOff.copy}`,
          `pvesm set ${pbsStorageId(before)} --delete encryption-key`,
        ]);
      case 'pbsNamespace': {
        const n = x.pbsNamespace;
        const space = pbsSpace(target);
        const entry = pbsStorageId(before);
        return step(id, 'backup', space ? n.title(space) : n.titleOff, n.detail, [
          ...(space ? [n.onPbs, ...namespaceCommands(target), '', n.onPve] : []),
          space
            ? `pvesm set ${entry} --namespace ${space}`
            : `pvesm set ${entry} --delete namespace`,
          `pvesm status --storage ${entry}   ${n.status}`,
          n.runNow,
        ]);
      }
      case 'managerOff':
        return step(id, 'monitoring', x.managerOff.title, x.managerOff.detail, [
          `pveum user token list root@pam   ${x.managerOff.list}`,
          `pveum user token remove root@pam <TOKEN-ID>   ${x.managerOff.token}`,
        ]);
      case 'monitoringOff':
        return step(
          id,
          'monitoring',
          x.monitoringOff.title,
          x.monitoringOff.detail,
          sendsMetrics(before)
            ? [`pvesh delete /cluster/metrics/server/${METRICS_ID}`]
            : [`pveum user delete ${MONITOR_USER}`],
        );
      case 'upsRoomOff': {
        const hosts = allNodes(target).filter((n) => withoutUps(before, target).includes(n.index));
        const names = hosts.map((n) => n.hostname).join(', ');
        return step(id, 'power', x.upsRoomOff.title(names), x.upsRoomOff.detail(names), [
          `apt purge -y nut nut-client nut-server nut-snmp   ${x.upsRoomOff.on(names)}`,
          `rm -f ${POWERDOWN_SCRIPT}   ${x.upsRoomOff.on(names)}`,
        ]);
      }
      case 'upsOff':
        return step(id, 'power', x.upsOff.title, x.upsOff.detail, [
          `apt purge -y nut nut-client nut-server nut-snmp   ${x.onEvery}`,
          `rm -f ${POWERDOWN_SCRIPT}   ${x.onEvery}`,
        ]);
      case 'sshOff':
        return step(id, 'security', x.sshOff.title, x.sshOff.detail, [
          `rm ${SSHD_FILE} && sshd -t && systemctl reload ssh   ${x.onEvery}`,
        ]);
      case 'syslogOff':
        return step(id, 'security', x.syslogOff.title, x.syslogOff.detail, [
          `rm ${RSYSLOG_FILE} && systemctl restart rsyslog   ${x.onEvery}`,
        ]);
      case 'acmeOff':
        return step(id, 'security', x.acmeOff.title, x.acmeOff.detail, [
          `pvenode config set --delete acmedomain0   ${x.onEvery}`,
        ]);
      case 'certificateOff':
        return step(id, 'security', x.certificateOff.title, x.certificateOff.detail, [
          `pvenode cert delete 1   ${x.onEvery}`,
        ]);
    }
  }

  /**
   * One SAN array becomes a mirrored pair, or the pair one array (v1.12 item 6). Adding: the
   * arrays mirror the LUN in use first, then every server gets its paths to the second array,
   * one server at a time, and prefers its array. Removing: all I/O goes to array A, the paths
   * to array B go, then the pair is split. The guests keep running on the same LUN.
   */
  function mirrorSteps(): PlanStep[] {
    const item = diff.items.find((i) => i.kind === 'storage' && i.change.area === 'mirror');
    if (!item || item.kind !== 'storage' || item.change.area !== 'mirror') return [];
    const x = t.mirror;
    const proto = target.storage.sharedBlockProtocol;
    const nvme = isNvme(proto);
    const hosts = allNodes(target).map((n) => n.hostname);
    const source = generateChecklist(item.change.to === 'metro' ? target : before, plan, locale);
    const from = (id: string, key: string, extra = '') => {
      const s = source.find((c) => c.id === id);
      return s
        ? [
            step(
              key,
              'storage',
              s.title,
              `${s.detail}${extra ? ` ${extra}` : ''}`,
              s.commands ? [s.commands] : [],
            ),
          ]
        : [];
    };
    const paths = target.storage.multipathPaths;
    // Array B's portals follow array A's, in the plan that has both arrays.
    const addressesB = (item.change.to === 'metro' ? target : before).storage.sharedAddresses;
    const portalB =
      addressesB[twoStorageNetworks(item.change.to === 'metro' ? target : before) ? 2 : 1] ||
      '<ARRAY-B-PORTAL-IP>';
    const perHost = (lines: string[]) => hosts.map((h) => [x.onHost(h), ...lines].join('\n'));
    const portals = (verb: string) =>
      Array.from(
        { length: paths },
        (_, i) =>
          `-t ${proto === 'nvme-roce' ? 'rdma' : 'tcp'} -a ${addressesB[paths + i] || `<ARRAY-B-PORTAL-IP-${i + 1}>`} -s 8009${verb}`,
      );
    if (item.change.to === 'metro') {
      const add: Record<string, string[]> = {
        iscsi: [
          `iscsiadm -m discovery -t sendtargets -p ${portalB}`,
          `iscsiadm -m node -p ${portalB} --login`,
          `multipath -ll   ${x.pathsBoth(paths)}`,
        ],
        fc: [
          `for h in /sys/class/scsi_host/host*/scan; do echo '- - -' > $h; done   ${x.rescan}`,
          `multipath -ll   ${x.pathsBoth(paths)}`,
        ],
        'nvme-tcp': [
          `cat >> /etc/nvme/discovery.conf <<'EOF'\n${portals('').join('\n')}\nEOF`,
          'nvme connect-all',
          `nvme list-subsys   ${x.pathsBoth(paths)}`,
        ],
        'nvme-fc': [
          `echo add > /sys/class/fc/fc_udev_device/nvme_discovery   ${x.rescan}`,
          `nvme list-subsys   ${x.pathsBoth(paths)}`,
        ],
      };
      add['nvme-roce'] = add['nvme-tcp']!;
      return [
        ...from('storage.metro-arrays', 'change.mirror.arrays', x.existing),
        step(
          'change.mirror.paths',
          'storage',
          x.pathsTitle,
          proto === 'fc' || proto === 'nvme-fc' ? `${x.pathsDetail} ${x.zoneFirst}` : x.pathsDetail,
          perHost(add[proto] ?? []),
        ),
        ...from(nvme ? 'storage.metro-ana' : 'storage.metro-alua', 'change.mirror.prefer'),
      ];
    }
    const drop: Record<string, string[]> = {
      iscsi: [
        `iscsiadm -m node -p ${portalB} --logout`,
        `iscsiadm -m node -p ${portalB} -o delete`,
      ],
      fc: [
        `multipath -ll   ${x.failedPaths}`,
        `echo 1 > /sys/block/<sdX>/device/delete   ${x.perPath}`,
      ],
      'nvme-tcp': [
        `nvme list-subsys   ${x.arrayB}`,
        `nvme disconnect -d <nvmeX>   ${x.perController}`,
        `sed -i '/ARRAY-B/d' /etc/nvme/discovery.conf   ${x.discovery}`,
      ],
      'nvme-fc': [
        `nvme list-subsys   ${x.arrayB}`,
        `nvme disconnect -d <nvmeX>   ${x.perController}`,
      ],
    };
    drop['nvme-roce'] = drop['nvme-tcp']!;
    return [
      step(
        'change.mirror.prefer-a',
        'storage',
        x.preferATitle,
        x.preferADetail,
        perHost([nvme ? `nvme list-subsys   ${x.optimizedA}` : `multipath -ll   ${x.activeA}`]),
      ),
      step('change.mirror.unpaths', 'storage', x.unpathsTitle, x.unpathsDetail, [
        ...perHost([
          ...(drop[proto] ?? []),
          ...(nvme ? [] : ['rm /etc/multipath/conf.d/metro.conf && multipathd reconfigure']),
          nvme ? `nvme list-subsys   ${x.pathsOne(paths)}` : `multipath -ll   ${x.pathsOne(paths)}`,
        ]),
      ]),
      step('change.mirror.split', 'storage', x.splitTitle, x.splitDetail),
    ];
  }

  /**
   * Servers moved between sites, one at a time (v1.12 item 6): the latency between the sites
   * first, the QDevice at the third site already in place (qdeviceOn runs before), then each
   * server in maintenance, moved, back and quorate; with a metro pair it then prefers the
   * array at its new site.
   */
  function siteSteps(): PlanStep[] {
    if (!sites) return [];
    const x = t.sites;
    const out: PlanStep[] = [];
    // Between two servers that stand in different rooms: only one that has moved can tell.
    const old = allNodes(before);
    const there = (n: NodeInfo) => siteOf(before, n.index);
    const across = old.find((n) => there(n) !== there(old[0]!));
    const latency = (a: NodeInfo, b: NodeInfo, room: 0 | 1, detail: string) =>
      step(
        'change.sites.latency',
        'cluster',
        MESSAGES[locale].engine.checklist['cluster.sites-latency'].title,
        detail,
        corosyncLinks(planNetwork(before), b).flatMap((ip) =>
          ip
            ? [`ping -c 100 -i 0.2 ${ip}   ${MESSAGES[locale].engine.checklist['cluster.sites-latency'].fromTo(a.hostname, b.hostname, siteName(target, room))}`] // prettier-ignore
            : [],
        ),
      );
    if (across && isTwoSites(target))
      out.push(latency(old[0]!, across, there(across), x.latencyFirst));
    const ha = target.cluster.haRequired && !lonelyAfter;
    for (const [i, m] of sites.moves.entries()) {
      const letter = siteName(target, m.to);
      out.push(
        step(
          `change.sites.move.${m.host}`,
          'cluster',
          x.moveTitle(m.host, letter),
          x.moveDetail(ha),
          [
            ...(ha
              ? [
                  `ha-manager crm-command node-maintenance enable ${m.host}   ${x.maintenance}`,
                  `ha-manager status   ${x.empty(m.host)}`,
                ]
              : []),
            // Without the names, as many commands as there are guests; containers restart.
            ...(real.guestsOf(m.host) ? movesOff(m.host, ha) : ha ? [] : [x.migrate(m.host)]),
            `shutdown -h now   ${x.shutdown(m.host, letter)}`,
            ...(lonelyAfter ? holdOn(m.host) : []),
            `pvecm status   ${x.back(m.host)}`,
            ...(ha ? [`ha-manager crm-command node-maintenance disable ${m.host}`] : []),
          ],
        ),
      );
      const moved = old.find((n) => n.index === m.index);
      const other = old.find((n) => n.index !== m.index && there(n) !== m.to);
      if (i === 0 && !across && moved && other)
        out.push(latency(other, moved, m.to, x.latencyMoved(m.host, sites.moves.length > 1)));
    }
    if (isMetro(target.storage) && isTwoSites(target))
      out.push(...from('storage.metro-arrays', 'change.sites.prefer'));
    return out;

    function from(id: string, key: string, detail?: string) {
      const s = generateChecklist(target, plan, locale).find((c) => c.id === id);
      return s
        ? [
            step(
              key,
              s.phase as PlanStep['phase'],
              s.title,
              detail ?? s.detail,
              s.commands ? [s.commands] : [],
            ),
          ]
        : [];
    }
  }

  /**
   * VLANs on the switch trunks to the servers that stay (v1.9 item 4): new ones before the
   * servers use them, old ones only after nothing uses them any more. One line per trunk:
   * the LACP port-channel when the port is in one, else the port.
   */
  /**
   * The cables a change brings and those nothing uses any more, with their ports at both ends: the
   * order list only says how many there are.
   */
  function cableSteps(): { add: PlanStep[]; move: PlanStep[]; remove: PlanStep[] } {
    const x = t.cables;
    const all = cableChange(planOf(before), { config: target, plan }, locale);
    // The step that prepares a new server lists its ports already.
    const listed = new Set(diff.items.flatMap((i) => (i.kind === 'add-server' ? [i.host] : [])));
    // What stays as long as the change itself is not planned: nothing has taken its place yet.
    const waits = (row: CableAt['row']) =>
      diff.unplanned.includes('pbsPlacement') && /^(oob\/bmc-)?pbs(\/|$)/.test(row.key);
    const added = all.added.filter(({ row }) => !listed.has(row.host));
    const removed = all.removed.filter(({ row }) => !waits(row));
    const line = ({ table, row }: CableAt, old = false) => {
      const text = x.line(table.title, row.at, [row.host, row.port].filter(Boolean).join(' '), old);
      // A server's ports are in the steps about its network; of a device nothing else says it.
      const vlan = row.node === 0 && row.to === undefined && typeof row.untagged === 'number';
      return vlan ? `${text} · ${x.access(row.untagged as number, row.mtu)}` : text;
    };
    // The port a server gets now knows nothing yet of its bond and its networks.
    const lineNew = (c: CableAt) => {
      const { row } = c;
      const says = row.node > 0 ? x.trunk(row.lag, row.untagged, row.tagged, row.mtu) : '';
      return says ? `${line(c)} · ${says}` : line(c);
    };
    const bundled = added.some(({ row }) => row.to !== undefined && row.lag);
    /** Ports of servers with a cable afterwards, by the names they have then. */
    const inUse = new Set(cableTables(target, plan, {}, locale).flatMap((s) => s.rows.map((r) => `${r.host} ${r.port}`))); // prettier-ignore
    return {
      add: added.length
        ? [
            step(
              'change.cables.add',
              'prep',
              x.addTitle,
              `${x.addDetail}${bundled ? ` ${x.lagFirst}` : ''}`,
              added.map(lineNew),
            ),
          ]
        : [],
      move: all.moved.length
        ? [
            step(
              'change.cables.move',
              'prep',
              x.moveTitle,
              x.moveDetail,
              all.moved.map(({ from, to }) => {
                const what = [to.row.host, to.row.port].filter(Boolean).join(' ');
                if (from.table.index === to.table.index) return x.moveLine(to.table.title, from.row.at, to.row.at, what); // prettier-ignore
                const place = ({ table, row }: CableAt) => x.place(table.title, row.at);
                const says = to.table.index < 0 ? '' : x.trunk(to.row.lag, to.row.untagged, to.row.tagged, to.row.mtu); // prettier-ignore
                return [x.moveAway(what, place(from), place(to)), says].filter(Boolean).join(' · ');
              }),
            ),
          ]
        : [],
      remove: removed.length
        ? [
            step(
              'change.cables.remove',
              'prep',
              x.removeTitle,
              x.removeDetail,
              removed.map((c) => {
                if (c.row.node === 0 || !c.row.port) return line(c, true);
                const now = all.added.find((y) => y.is !== undefined && y.is === c.is);
                const same = now?.row.speed === c.row.speed;
                const called = now && same && now.row.port !== c.row.port ? x.nowCalled(now.row.port) : ''; // prettier-ignore
                // A name that means another port, or another cable, once the change is done.
                const taken = !called && inUse.has(`${c.row.host} ${c.row.port}`);
                return [
                  line(c, true),
                  notRead(c.row.node, c.row.port) ? x.neverThere : x.oldCable(NIC_SPEED_LABEL[c.row.speed]), // prettier-ignore
                  called,
                  taken && x.notThat(c.row.port),
                ]
                  .filter(Boolean)
                  .join(' · ');
              }),
            ),
          ]
        : [],
    };
  }

  /** A port of the design that this server did not have when it was read. */
  function notRead(node: number, port: string): boolean {
    const nics = currentReads(reads)[String(node)]?.nics ?? [];
    return nics.length > 0 && !nics.some((n) => n.name === port);
  }

  /** VLANs of cables that are not those of the servers, and of free ports. */
  function portVlanLines(): string[] {
    const tables = cableTables(target, plan, {}, locale);
    const x = t.vlans;
    const says = (v: { untagged: number | 'native' | null; tagged: number[] } | undefined) =>
      (v && t.cables.trunk(null, v.untagged, v.tagged, 1500)) || x.portNone;
    return portVlansChanged(before, target).flatMap((key) => {
      const free = /^port\/(\w+)\/(\d+)$/.exec(key);
      if (free) {
        const face = switchFaces(target, plan, {}, locale, true).find((f) => f.id === free[1]);
        const port = face?.ports[Number(free[2]) - 1];
        return face && port ? [x.portLine(face.title, port.label, '', says(target.network.portVlans?.[key]))] : []; // prettier-ignore
      }
      return tables.flatMap(
        (table) =>
        table.rows
          .filter((r) => r.key === key)
          .map((r) => x.portLine(table.title, r.at, [r.host, r.port].filter(Boolean).join(' '), says(r))), // prettier-ignore
      );
    });
  }

  function missingCards(n: NodeInfo): string[] {
    const there = currentReads(reads)[String(n.index)]?.live.ifaces ?? [];
    if (there.length === 0 || hardwareChange(before, target, n.index)?.cards.length) return [];
    const names = new Set(there.map((i) => i.name));
    return planForNode(target, n.index, plan)
      .links.filter((l) => !(l.purposes.length === 1 && l.purposes[0] === 'unused'))
      .flatMap((l) => l.members.map((m) => m.name))
      .filter((name) => !names.has(name));
  }

  function trunkSteps(): { add: PlanStep[]; remove: PlanStep[] } {
    const x = t.vlans;
    const was = switchPortPlan(before, planNetwork(before), locale);
    const now = switchPortPlan(target, plan, locale);
    if (!was || !now) return { add: [], remove: [] };
    const keep = new Set(allNodes(before).map((n) => n.hostname));
    const trunk = (sw: string, r: SwitchPortRow) =>
      `${sw}|${r.host}|${r.lag ?? r.port}|${r.lag ? r.link : ''}`;
    const tagged = (p: SwitchPortPlan, c: ProjectConfig, p2: NetworkPlan) => {
      const m = new Map<string, Set<number>>();
      const all = [
        // A firewall needs a new network on its port too.
        ...p.switches.map((sw) => ({ letter: sw.letter, rows: allRows(sw) })),
        { letter: 'M', rows: p.management },
      ];
      for (const { letter, rows } of all)
        for (const r of rows) {
          if (r.node > 0 && !keep.has(r.host)) continue;
          const k = trunk(letter, r);
          m.set(k, new Set([...(m.get(k) ?? []), ...r.tagged]));
        }
      // The switches among themselves carry them as well, also where they do not act as one.
      const links = new Set(plainLinks(c).flatMap((l) => l.ends));
      for (const table of cableTables(c, p2, {}, locale))
        for (const r of table.rows.filter((x) => x.key.startsWith('peer/') || links.has(x.key))) {
          const k = trunk(letterOf(c, table.index), r);
          number(k, switchId(table.index), r.key);
          m.set(k, new Set([...(m.get(k) ?? []), ...r.tagged]));
        }
      return m;
    };
    /** Which numbers these ports have on the switch: whoever does it there knows no servers. */
    const numbers = new Map<string, string[]>();
    const seat = new Map<string, string>(
      [...switchFaces(before, planNetwork(before), reads, locale), ...switchFaces(target, plan, reads, locale)].flatMap((f) => f.ports.flatMap((p) => (p.cable ? [[`${f.id}|${p.cable.key}`, p.label] as const] : []))), // prettier-ignore
    );
    const number = (k: string, on: string, key: string) => {
      const label = seat.get(`${on}|${key}`);
      if (label && !numbers.get(k)?.includes(label)) numbers.set(k, [...(numbers.get(k) ?? []), label]); // prettier-ignore
    };
    for (const p of [was, now])
      for (const { letter, id, rows } of [
        ...p.switches.map((sw) => ({
          letter: sw.letter,
          id: switchId(sw.index),
          rows: allRows(sw),
        })),
        { letter: 'M', id: 'oob', rows: p.management },
      ])
        // prettier-ignore
        for (const r of rows) number(trunk(letter, r), id, r.key);
    const old = tagged(was, before, planNetwork(before));
    const neu = tagged(now, target, plan);
    /** One that is untagged on the other side only changes its tag: `switchSide` says it whole. */
    const plain = (p: SwitchPortPlan) =>
      new Set(
        [...p.switches.map((sw) => ({ letter: sw.letter, rows: allRows(sw) })), { letter: 'M', rows: p.management }] // prettier-ignore
          .flatMap(({ letter, rows }) => rows.map((r) => `${trunk(letter, r)}|${r.untagged}`)),
      );
    const [plainWas, plainNow] = [plain(was), plain(now)];
    /** VLANs that were there before without anybody having written down their number. */
    const only = [plainWas, plainNow].map((all) => new Map([...all].map((x) => [x.slice(0, x.lastIndexOf('|')), x.slice(x.lastIndexOf('|') + 1)]))); // prettier-ignore
    const named = new Set(
      [...only[0]!].flatMap(([k, a]) => {
        const b = only[1]!.get(k);
        return b === undefined || (a === 'native') === (b === 'native') || [a, b].includes('null') ? [] : [Number(a === 'native' ? b : a)]; // prettier-ignore
      }),
    );
    const lines = (from: Map<string, Set<number>>, to: Map<string, Set<number>>) =>
      [...to].flatMap(([k, tags]) => {
        const other = to === neu ? plainWas : plainNow;
        const more = [...tags].filter(
          (v) => !(from.get(k) ?? new Set()).has(v) && !other.has(`${k}|${v}`) && !named.has(v),
        );
        if (!more.length || !from.has(k)) return [];
        const [sw, host, port, bond] = k.split('|') as [string, string, string, string];
        return [x.trunkLine(sw, host, port, bond, more.join(', '), (numbers.get(k) ?? []).join(', '))]; // prettier-ignore
      });
    /** Where the router is plugged in, if the design knows it. */
    const routerAt = (): string => {
      const ports = switchFaces(target, plan, reads, locale).flatMap((f) => f.ports.flatMap((p) => (p.cable?.key.startsWith('router') ? [`${f.title}, ${p.label}`] : []))); // prettier-ignore
      return [...new Set(ports)].join('; ');
    };
    const adds = lines(old, neu);
    const removes = lines(neu, old);
    const ports = portVlanLines();
    const first = adds.length > 0 ? step('change.vlans.switch-add', 'prep', x.switchAddTitle, `${x.switchAddDetail} ${x.switchAddRouter(routerAt())}`, adds) : null; // prettier-ignore
    // The port plan under “Prepare” is that of the cluster as it runs: this one is of the target (round 30).
    first?.files.push({ name: x.targetPorts, code: cableTablesText(cableTables(target, plan, {}, locale), { ...MESSAGES[locale].engine.checklist['prep.switches'].ports, cable: MESSAGES[locale].engine.checklist['prep.switches'].cable }), download: 'switch-ports-target.txt' }); // prettier-ignore
    return {
      add: [
        ...(first ? [first] : []),
        ...(ports.length
          ? [step('change.vlans.ports', 'prep', x.portsTitle, x.portsDetail, ports)]
          : []),
      ],
      remove: removes.length
        ? [
            step(
              'change.vlans.switch-remove',
              'prep',
              x.switchRemoveTitle,
              x.switchRemoveDetail,
              removes,
            ),
          ]
        : [],
    };
  }

  /**
   * Jumbo frames on or off (v1.9 item 5). Raising: the switch ports first, since a switch
   * with a larger MTU than its servers harms nothing; the servers one at a time (item 3);
   * then every server pings every other on those networks with a full-size frame that must
   * not be fragmented. Lowering: the servers first; the switches may keep their MTU.
   */
  function mtuSteps(): { switch: PlanStep[]; check: PlanStep[] } {
    const x = t.mtu;
    const c = diff.items.find((i) => i.kind === 'network' && i.change.area === 'mtu');
    if (!c || c.kind !== 'network' || c.change.area !== 'mtu') return { switch: [], check: [] };
    const on = c.change.on;
    const mtuNow = on ? 9000 : 1500;
    const big = on ? target : before;
    const bigPlan = on ? plan : planNetwork(before);
    const roles = [
      ...new Set(
        bigPlan.assignments.filter((a) => a.hostAddressed && a.mtu === 9000).map((a) => a.role),
      ),
    ];
    const servers = nodes.filter((n) => allNodes(before).some((m) => m.index === n.index));

    const out: { switch: PlanStep[]; check: PlanStep[] } = { switch: [], check: [] };
    const ports = switchPortPlan(big, bigPlan);
    if (on && ports) {
      const keep = new Set(servers.map((n) => n.hostname));
      const lines = ports.switches.flatMap((sw) =>
        [
          ...new Map(
            sw.rows
              .filter((r) => r.mtu === 9000 && keep.has(r.host))
              .map((r) => [`${r.host}|${r.lag ?? r.port}`, r] as const),
          ).values(),
        ].map((r) =>
          x.switchLine(sw.name ?? sw.letter, r.lag ?? r.port, r.lag ? r.link : '', r.host),
        ),
      );
      if (lines.length)
        out.switch.push(step('change.mtu.switch', 'prep', x.switchTitle, x.switchDetail, lines));
    }

    const size = mtuNow - 28;
    const pings = servers.flatMap((n) => {
      const targets = servers
        .filter((m) => m.index !== n.index)
        .flatMap((m) => roles.map((r) => roleIp(plan, r, m)))
        .filter((ip): ip is string => ip !== null);
      return targets.length
        ? [
            t.cephAdd.onHost(n.hostname),
            ...[...new Set(targets)].map((ip) => `ping -M do -s ${size} -c 3 ${ip}`),
          ]
        : [];
    });
    if (pings.length)
      out.check.push(
        step(
          'change.mtu.check',
          'network',
          x.checkTitle(mtuNow),
          x.checkDetail(mtuNow, size),
          pings,
        ),
      );
    return out;
  }

  /**
   * Corosync links (v1.9 item 7): when a server's link addresses change, corosync.conf is
   * changed the documented way (a copy, config_version raised, moved into place). One link
   * always keeps its addresses (changeBlockers). New addresses exist on the servers before the
   * file uses them; a link that goes leaves the file first.
   */
  function corosyncSteps(): { conf: PlanStep[]; first: boolean } {
    const x = t.corosync;
    const c = linkChange(before, target);
    if (!c?.changed) return { conf: [], first: false };
    const { linksWas, linksNow } = c;
    return {
      conf: [
        step('change.corosync.conf', 'cluster', x.confTitle, x.confDetail, [
          'cp /etc/pve/corosync.conf /etc/pve/corosync.conf.bak',
          'cp /etc/pve/corosync.conf /etc/pve/corosync.conf.new',
          `nano /etc/pve/corosync.conf.new   ${x.edit}`,
          ...c.rows.map((r) => x.nodeLine(r.n.hostname, r.now[0] ?? '', r.now[1])),
          ...(linksNow > linksWas
            ? [x.addInterface]
            : linksNow < linksWas
              ? [x.removeInterface]
              : []),
          x.version,
          'mv /etc/pve/corosync.conf.new /etc/pve/corosync.conf',
          `corosync-cfgtool -s   ${x.links}`,
          `pvecm status   ${t.before.health.quorum}`,
        ]),
      ],
      first: linksNow < linksWas,
    };
  }

  /**
   * Guest networks (v1.9 item 4): VNets created, changed or removed once for the whole
   * cluster with SDN; without SDN the bridges carry every VLAN already, so only guests that
   * used a tag that goes away need another. Nothing is removed while a guest still uses it.
   */
  function vlanSteps(): PlanStep[] {
    const x = t.vlans;
    const net = diff.items.flatMap((i) => (i.kind === 'network' ? [i.change] : []));
    const out: PlanStep[] = [];
    // Where a server gets another file, its VMs follow in that same step (networkSteps).
    if (switched.length > 0 && !nodes.every((n) => stages.get(n.index)?.first))
      out.push(
        step('change.vlans.switched', 'network', x.switchedTitle, x.switchedDetail, [
          x.switchedWhere,
          ...switchedLines(),
        ]),
      );
    const sdn = planSdn(target, plan);
    const toSdn = net.some((c) => c.area === 'stack' && c.to === 'sdn');
    for (const c of net) {
      if (c.area !== 'guestVlan') continue;
      const v = guestVlans(target).find((w) => w.vlan === c.vlan);
      const name = c.name ? `${c.name} (VLAN ${c.vlan})` : `VLAN ${c.vlan}`;
      const bridge = mainBridge(target);
      if (c.op === 'add')
        out.push(
          step(
            `change.vlans.guest.${c.vlan}`,
            'network',
            x.guestAddTitle(name),
            x.guestAddDetail(c.vlan, v?.subnet ?? ''),
            [
              x.guestSet,
              `qm set <VMID> --net0 virtio,bridge=${bridge},tag=${c.vlan}   ${x.moveGuest}`,
              `pct set <CTID> --net0 name=eth0,bridge=${bridge},tag=${c.vlan},ip=dhcp   ${x.guestCt}`,
            ],
          ),
        );
      if (c.op === 'remove')
        out.push(
          step(
            `change.vlans.guest.${c.vlan}`,
            'network',
            x.guestRemoveTitle(name),
            x.guestRemoveDetail(c.vlan),
            [
              `grep -rl 'tag=${c.vlan}\\b' /etc/pve/nodes/*/qemu-server /etc/pve/nodes/*/lxc   ${x.guestFind}`,
              ...inNetwork(guestVlanId(before, c.vlan)),
            ],
          ),
        );
    }
    if (sdn && toSdn) {
      out.push(
        step('change.vnets', 'network', x.sdnTitle, x.sdnDetail, [
          ...(renderSdnCommands(target, plan, locale) ?? '').trimEnd().split('\n'),
          '',
          x.moveGuests,
          ...toVnets(),
        ]),
      );
    } else if (sdn && net.some((c) => c.area === 'vnet')) {
      const oldVnets = new Map(before.network.sdn.vnets.map((v) => [v.id, v]));
      const lines: string[] = [];
      for (const c of net) {
        if (c.area !== 'vnet') continue;
        const v = sdn.vnets.find((w) => w.id === c.id);
        if (c.op === 'add' && v) lines.push(x.vnetAdd(c.id), ...vnetCreate(sdn, v));
        if (c.op === 'change' && v) {
          const opts = [
            ...(sdn.type !== 'simple' ? [`--tag ${v.tag}`] : []),
            `--alias '${pveAlias(v.alias)}'`,
          ];
          lines.push(x.vnetChange(c.id), `pvesh set /cluster/sdn/vnets/${c.id} ${opts.join(' ')}`);
          const was = oldVnets.get(c.id);
          if ((was?.subnet ?? '') !== v.subnet || (was?.gateway ?? '') !== v.gateway)
            lines.push(x.subnetChange(c.id));
        }
        if (c.op === 'remove') {
          const was = oldVnets.get(c.id);
          lines.push(
            x.vnetRemove(c.id),
            `grep -lE "bridge=${c.id}(,|$)" /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.unused}`,
            ...(was?.subnet
              ? [
                  `pvesh delete /cluster/sdn/vnets/${c.id}/subnets/${subnetId(before.network.sdn.zoneId, was.subnet)}`,
                ]
              : []),
            `pvesh delete /cluster/sdn/vnets/${c.id}`,
          );
        }
      }
      out.push(
        step('change.vnets', 'network', x.vnetsTitle, x.vnetsDetail, [
          ...lines,
          '',
          `pvesh set /cluster/sdn   ${x.apply}`,
          'pvesh get /cluster/resources --type sdn',
        ]),
      );
    }

    // Back to bridges: the servers' files stay as they are, the guests and the SDN do not.
    if (net.some((c) => c.area === 'stack' && c.to === 'linux')) {
      const { zoneId, zoneType, vnets } = before.network.sdn;
      const tag = (v: (typeof vnets)[number]) =>
        zoneType === 'simple'
          ? ''
          : `,tag=${zoneType === 'vlan' ? v.tag : (guestNetwork(target).id ?? v.tag)}`;
      out.push(
        step('change.vnets', 'network', x.bridgesTitle, x.bridgesDetail, [
          ...vnets.flatMap((v) => [
            `grep -lE "bridge=${v.id}(,|$)" /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.onVnet(v.id)}`,
            `qm set <VMID> --net0 virtio,bridge=${mainBridge(target)}${tag(v)}   ${x.retag}`,
          ]),
          '',
          ...vnets.flatMap((v) => [
            ...(v.subnet
              ? [`pvesh delete /cluster/sdn/vnets/${v.id}/subnets/${subnetId(zoneId, v.subnet)}`]
              : []),
            `grep -lE "bridge=${v.id}(,|$)" /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.unused}`,
            `pvesh delete /cluster/sdn/vnets/${v.id}`,
          ]),
          `pvesh delete /cluster/sdn/zones/${zoneId}`,
          `pvesh set /cluster/sdn   ${x.apply}`,
        ]),
      );
    }

    // Without SDN: the guest VLAN of the plan gets another tag, or goes.
    const guest = net.find((c) => c.area === 'vlan' && c.role === 'vm' && c.op !== 'add');
    const oldTag = guestNetwork(before).id;
    if (target.network.stack === 'linux' && guest && oldTag) {
      const newTag = guestNetwork(target).id;
      out.push(
        step(
          'change.vlans.guests',
          'network',
          x.guestsTitle(oldTag),
          x.guestsDetail(oldTag, newTag ?? null),
          [
            `grep -lE "tag=${oldTag}([,]|$)" /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.onTag(oldTag)}`,
            ...inNetwork(mainBridge(before)),
            ...(newTag
              ? onMain().length > 0
                ? [
                    x.switchedWhere,
                    ...guestsToBridge(onMain(), { bridge: mainBridge(before), tag: oldTag }, { bridge: mainBridge(target), tag: newTag }), // prettier-ignore
                    ...(onMain().some((g) => g.address || g.kind === 'container')
                      ? [x.fixedToo]
                      : []),
                  ]
                : [
                    `qm set <VMID> --net0 virtio,bridge=${mainBridge(target)},tag=${newTag}   ${x.retag}`,
                    `pct set <CTID> --net0 name=eth0,bridge=${mainBridge(target)},tag=${newTag},ip=dhcp   ${x.guestCt}`,
                  ]
              : []),
          ],
        ),
      );
    }
    return out;
  }

  /** From the bridges to the VNets with the same number: each VM with everything its card has. */
  function toVnets(): string[] {
    const x = t.vlans;
    const { vnets } = target.network.sdn;
    const known = (change.guests ?? guests).filter((g) => !g.draft);
    const ready = vnets.flatMap((v) => {
      const from = nets[0]!.find((n) => n.bridge === mainBridge(before) && n.tag === v.tag);
      const here = from ? known.filter((g) => guestNetworkIds(g).includes(from.id)) : [];
      if (!from || here.length === 0) return [];
      return [
        x.switchedLine(here.map(named).join(', '), from.id, v.id),
        ...guestsToBridge(here, from, { bridge: v.id, tag: null }),
      ];
    });
    if (ready.length > 0) return [x.switchedWhere, ...ready];
    const id = vnets[0]?.id ?? '<VNET>';
    return [
      `qm set <VMID> --net0 virtio,bridge=${id}   ${x.moveGuest}`,
      `pct set <CTID> --net0 name=eth0,bridge=${id},ip=dhcp   ${x.guestCt}`,
    ];
  }

  /** The VMs in this network as the project knows them, for a comment. */
  function inNetwork(id: string): string[] {
    const here = (change.guests ?? guests).filter((g) => !g.draft && guestNetworkIds(g).includes(id)); // prettier-ignore
    return here.length > 0 ? [t.vlans.inDesign(here.map(named).join(', '))] : [];
  }

  /** Before anything else: who is cut off by it, by name. */
  function takenStep(): PlanStep[] {
    if (taken.length === 0) return [];
    const x = t.vlans;
    return [
      step(
        'change.vlans.taken',
        'prep',
        x.takenTitle,
        x.takenDetail,
        taken.map((m) => x.takenLine(named(m.guest), m.id, intoText(m.into, locale))),
      ),
    ];
  }

  /**
   * The switch side of one server (v1.9 item 6): its ports whose LAG, untagged VLAN or MTU
   * differ, as they must be after the change, and ports it no longer uses. Tagged VLANs alone
   * have steps of their own, before and after (trunkSteps).
   */
  function switchSide(host: string, stage: 'first' | 'last'): string[] {
    const portsBefore = switchPortPlan(before, planNetwork(before));
    const portsAfter = switchPortPlan(target, plan);
    if (!portsBefore || !portsAfter) return [];
    const rows = (p: SwitchPortPlan) =>
      new Map(
        [...p.switches, { letter: 'M', rows: p.management }].flatMap((sw) =>
          sw.rows.filter((r) => r.host === host).map((r) => [`${sw.letter}|${r.port}`, r] as const),
        ),
      );
    const called = (letter: string) =>
      [...portsAfter.switches, ...portsBefore.switches].find((x) => x.letter === letter)?.name ??
      letter;
    const was = rows(portsBefore);
    const now = rows(portsAfter);
    const mtuOnly = diff.items.some((i) => i.kind === 'network' && i.change.area === 'mtu');
    const shape = (r: SwitchPortRow) => JSON.stringify([r.lag, r.untagged, mtuOnly ? 0 : r.mtu]);
    const index = nodes.find((n) => n.hostname === host)?.index ?? 0;
    const { first: early, last: later } = stages.get(index) ?? {};
    const lines: string[] = [];
    if (stage === (early ? 'first' : 'last'))
      for (const [k, r] of now) {
        const old = was.get(k);
        // A number nobody had written down before is no work at the switch.
        const said = old && old.untagged !== null && r.untagged !== null && [old.untagged, r.untagged].includes('native'); // prettier-ignore
        if (old && shape(said ? { ...old, untagged: r.untagged } : old) === shape(r)) continue;
        const sw = k.split('|')[0]!;
        const tagged = [...new Set([...r.tagged, ...(early && later ? (old?.tagged ?? []) : [])])];
        lines.push(
          t.ports.line(
            called(sw),
            r.port,
            r.lag,
            r.untagged === null ? null : String(r.untagged),
            tagged.join(', '),
            r.mtu,
          ),
        );
      }
    if (stage === (later ? 'last' : 'first'))
      for (const [k, r] of was)
        if (!now.has(k)) lines.push(t.ports.unused(called(k.split('|')[0]!), r.port));
    return lines;
  }

  /**
   * The network of each server that stays, one server at a time (v1.9 item 3): a copy of the
   * file and a timer that puts it back unless the checks pass and it is stopped. `first`: what
   * the target needs, next to what is still in use. `last`: the final file, once nothing uses
   * the old networks any more (networkStages.ts).
   */
  function networkSteps(stage: 'first' | 'last'): PlanStep[] {
    const network = diff.items.flatMap((i) => (i.kind === 'network' ? [i.change] : []));
    const newAddresses = stage === 'first' && network.some((c) => c.area === 'addresses');
    const minutes = change.safetyMinutes ?? DEFAULT_SAFETY_MINUTES;
    const x = t.network;
    return nodes.flatMap((n) => {
      const h = n.hostname;
      const file = stages.get(n.index)?.[stage] ?? null;
      if (file === null) return [];
      const missing = missingCards(n);
      if (missing.length > 0)
        return [
          step(
            stage === 'first' ? `change.net.${h}` : `change.net-last.${h}`,
            'network',
            x.cardsTitle(h),
            (currentReads(reads)[String(n.index)]?.nics.length ?? 99) <
              namedNics(target, n.index).length
              ? x.cardsFew(h, missing.join(', '))
              : x.cards(h, missing.join(', ')),
            [`ip -br link   ${x.cardsList}`],
          ),
        ];
      const side = switchSide(h, stage);
      const away = stage === 'first' && hadHa && !lonely && emptied();
      const s = step(
        stage === 'first' ? `change.net.${h}` : `change.net-last.${h}`,
        'network',
        stage === 'first' ? x.stepTitle(h) : x.lastTitle(h),
        x.stepDetail(h, minutes),
        [
          x.console(h),
          ...(away
            ? [
                `ha-manager crm-command node-maintenance enable ${h}   ${t.removeServer.maintenance}`,
              ]
            : []),
          ...safetyNet(minutes, x),
          ...(newAddresses ? [t.addresses.hosts] : []),
          x.writeFile,
          ...(side.length ? [t.ports.together, ...side] : []),
          'ifreload -a',
          ...(side.length ? bondChecks(n) : []),
          `ping -c 3 ${target.network.addressing.gateway}   ${x.gateway}`,
          // The cluster and Ceph of the target may not be there yet.
          ...healthCommands(stage === 'first' ? before : target, t, undefined, !away),
          // In a block of its own: copied along with the checks it would stop the way back anyway.
          x.keep,
          `systemctl stop ${NETBACK}.timer`,
          ...(stage === 'first' && switched.length > 0 ? [x.vmsNow, ...switchedLines()] : []),
          ...(newAddresses
            ? [
                `systemctl restart pve-cluster && systemctl restart pvedaemon pveproxy   ${t.addresses.restart}`,
                `pvecm updatecerts   ${t.addresses.updatecerts}`,
              ]
            : []),
          ...(away ? [`ha-manager crm-command node-maintenance disable ${h}`] : []),
        ],
      );
      if (stage === 'last') s.detail = `${x.lastDetail} ${s.detail}`;
      else if (stages.get(n.index)?.last) s.detail += ` ${x.staysDetail}`;
      if (side.length) s.detail += ` ${t.ports.detail(h)}`;
      if (stage === 'first' && switched.length > 0) s.detail += ` ${x.vmsDetail(switched.flatMap((w) => w.guests.map(named)).join(', '))}`; // prettier-ignore
      if (newAddresses) s.detail += ` ${t.addresses.detail(h)}`;
      s.files = [
        { name: '/etc/network/interfaces', code: file, download: `interfaces.${h}` },
        ...(newAddresses
          ? [{ name: '/etc/hosts', code: renderHosts(target, plan, locale), download: 'hosts' }]
          : []),
      ];
      return [s];
    });

    /** Cards the new file names, but the server does not have as last read; new ones do not count. */

    /** After the reload: each bond of the server, with its mode and every member up. */
    function bondChecks(n: NodeInfo): string[] {
      const bonds = planForNode(target, n.index, plan).links.filter((l) => l.kind === 'bond');
      return bonds.map(
        (b) =>
          `cat /proc/net/bonding/${b.name}   ${t.ports.bondCheck(
            b.bondMode === '802.3ad' ? 'IEEE 802.3ad' : 'fault-tolerance (active-backup)',
            b.members.length,
          )}`,
      );
    }
  }

  /** A new server: prepared with its own switch ports, then joined (v1.8 item 5). */
  function addSteps(n: NodeInfo, via: NodeInfo): PlanStep[] {
    const a = t.addServer;
    const h = n.hostname;
    const viaIp = roleIp(plan, 'management', via) ?? via.fqdn;
    // What the design has and no server: the new one would be the only one with it.
    const planned = planNetwork(before);
    const lacking = before.meta.running ? [...notThere(before, planned, reads).bridges] : [];
    const ports = before.meta.running ? otherPorts(before, reads, locale) : '';
    const apart = [...(lacking.length > 0 ? [`- ${a.bridgesOnly(lacking.join(', '))}`] : []), ...(ports ? [`- ${a.portsOnly(ports)}`] : [])].join('\n'); // prettier-ignore
    const prepare = step(`change.add.${h}.prepare`, 'prep', a.prepareTitle(h), [apart, a.prepareDetail(h)].filter(Boolean).join('\n\n')); // prettier-ignore
    /** A server that is set up again under its name: its cables hang there, and its ports were read. */
    const again = change.repair?.kind === 'server' && change.repair.node === n.index;
    const cards = again ? dead?.own?.nics.map((c) => c.name) : undefined;
    const all = cablesOfHost(cableTables(target, plan, {}, locale), h);
    // The design can have cards that this server never had: there is nothing to plug a cable into.
    const absent = !cards?.length ? [] : all.flatMap((x) => x.rows.flatMap((r) => (/^(nic|en|eth)/.test(r.port) && !cards.includes(r.port) ? [r.port] : []))); // prettier-ignore
    const rows = all.map((x) => ({ ...x, rows: x.rows.filter((r) => !absent.includes(r.port)) })).filter((x) => x.rows.length > 0); // prettier-ignore
    // Security the cluster already has; what is new in this change has a step for every server.
    const was = before.security;
    const now = target.security;
    const secure = serverHardening(
      {
        ...now,
        sshKeysOnly: now.sshKeysOnly && was.sshKeysOnly,
        syslogServer: now.syslogServer === was.syslogServer ? now.syslogServer : '',
        certificate: now.certificate === was.certificate ? now.certificate : 'self-signed',
      },
      // The last one wins: `check` stands behind the check of SSH.
      { ...ct['security.syslog'], ...ct['security.certificate'], ...ct['security.ssh'] },
    );
    if (rows.length > 0) {
      prepare.commands = cableTablesText(rows, {
        ...ct['prep.switches'].ports,
        cable: ct['prep.switches'].cable,
      });
      if (rows.every((r) => r.rows.every((x) => x.at === '')))
        prepare.detail += ` ${again ? a.portsBack : a.portsFree}`;
      if (absent.length > 0) prepare.detail += ` ${a.portsAbsent(h, absent.join(', '))}`;
      prepare.listing = { title: a.portsTitle(h), download: `strataprox-ports-${h}.txt` };
    }
    // Of this server only: the pages for a new cluster are locked, as they would form one again.
    const setup = renderSetupScript(target, plan, n, locale);
    const answer = renderAnswerFile(target, n.index, plan, locale);
    prepare.files.push(
      { name: setup.filename, code: setup.code, download: setup.filename },
      { name: answer.filename, code: answer.text, download: answer.filename },
    );
    return [
      prepare,
      step(`change.add.${h}`, 'cluster', a.title(h), a.detail(h, via.hostname), [
        `pvecm add ${viaIp}${links(plan, n)}   ${a.join(via.hostname)}`,
      ]),
      ...(secure.length
        ? [step(`change.add.${h}.security`, 'security', a.secureTitle(h), a.secureDetail, secure)]
        : []),
    ];
  }

  /**
   * What failed, replaced (v1.8 item 8): an OSD (out, recovered, destroyed, swapped, created),
   * a disk of a ZFS boot mirror (zpool replace and the boot partition), or a dead server:
   * removed without its help, then installed again under its name and joined.
   */
  function repairSteps(r: Repair, qdeviceOut: PlanStep[]): PlanStep[] {
    const x = t.repair;
    const n = allNodes(before).find((m) => m.index === r.node);
    if (!n) return [];
    const h = n.hostname;
    const copies = before.storage.ceph.replicas;
    const cephHosts = cephNodes(before);
    const disks = real.disksOf(h);
    const rules = diskRulesOf(change, h, reads);
    const ruled = rules ? { diskRules: rules } : {};
    const known = disks.length > 0 ? [x.disksRead(h), ...disks.map((d) => `#   ${d}`)] : [];
    const its = reads[String(n.index)];
    const since = its && Date.parse(its.collectedAt) > Date.parse(change.startedAt) ? its : undefined; // prettier-ignore
    const was = rules?.was ?? [];
    const pulls = diskToPull(change, since, was);
    const swap = swapOf(change, since);
    /** By its serial number, as it is called on this server: nobody has to look it up. */
    const byId = (name: string, d: { serial: string; label: string } | undefined) =>
      d && d.serial.length > 3 && /^[\w-]+$/.test(d.serial) ? [`${name}=$(ls -d /dev/disk/by-id/* | grep -v -- -part | grep -m1 ${d.serial})   # ${d.label}`] : []; // prettier-ignore
    const came = swap?.in.length === 1 && swap.lost.length === 0 ? swap.in[0] : undefined;
    const [stayed, second] = was.filter((d) => d.what === 'system' && !swap?.out.some((o) => o.serial === d.serial)); // prettier-ignore
    const newLine = byId('NEW', came);
    const healthyLine = came && !second ? byId('HEALTHY', stayed) : [];
    const NEW = newLine.length > 0 ? '${NEW:?}' : `${BY_ID}<NEW-DISK>`;
    const HEALTHY = healthyLine.length > 0 ? '${HEALTHY:?}' : `${BY_ID}<HEALTHY-DISK>`;
    if (r.kind === 'osd') {
      // The only disk of its server, and no other server without a copy: nowhere to go.
      const heals = cephHosts.length > copies || osdLayout(before, n.index).osdsPerNode > 1;
      // Only when it is certain which one.
      const out = Object.values(reads).find((f) => f.cephCluster)?.cephCluster?.osds.filter((o) => o.host === h && !o.in) ?? []; // prettier-ignore
      const down = out.length === 1 ? out : (real.osdsOf(h)?.filter((o) => !o.up) ?? []);
      const id = down.length === 1 ? String(down[0]!.id) : '<ID>';
      // `<ID>` stands for one that has to be looked up: the read does not say which failed.
      // By the serial number only: the new one can get the short name of the old.
      const fresh = change.had?.length ? (rules?.now ?? []).filter((d) => d.what === 'free' && d.serial.length > 3 && !change.had!.includes(d.serial)) : []; // prettier-ignore
      const keep = (change.had ?? []).map((serial): KeptDisk => ({ name: '–', serial, label: serial })); // prettier-ignore
      const at = (part: string) => `change.repair.${h}.osd${part && `.${part}`}`;
      // Each of them leaves something a read can see: so the page says where the repair stands.
      return [
        {
          ...step(at('out'), 'storage', x.osdOutTitle(h), heals ? x.osdOutDetail : x.osdDetailStuck(h), [
            `ceph osd tree down   ${x.osdFind}`,
            `ceph device ls-by-host ${h}   ${x.osdSerial}`,
            ...known,
            // A number of another server would take a good disk out there.
            `ceph osd ls-tree ${h} | grep -qx ${id} && ceph osd out ${id}   ${x.osdOut}`,
            ...(heals
              ? [
                  `ceph -s   ${x.osdRecovered}`,
                  `ceph osd safe-to-destroy ${id}   ${t.removeServer.safeToDestroy}`,
                ]
              : [`ceph pg stat   ${x.allActive}`]),
          ]), // prettier-ignore
          ...ruled,
        },
        {
          ...step(at('destroy'), 'storage', x.osdDestroyTitle, x.osdDestroyDetail, [
            x.onHost(h),
            // One that still runs is in use: it has to be stopped first, and that harms no dead one.
            `ceph osd ls-tree ${h} | grep -qx ${id} && ${heals ? `ceph osd safe-to-destroy ${id} && ` : ''}${stopOsd(id)} && pveceph osd destroy ${id} --cleanup   ${x.osdDestroy}`,
          ]),
          ...ruled,
        },
        {
          ...step(
            at('swap'),
            'storage',
            x.swapTitle(h),
            `${pulls.length === 1 ? x.pullThis(pulls[0]!.label) : x.pullOneOf} ${x.swapDetail}`,
            [
              x.onHost(h),
              ...(pulls.length > 0 ? [pulls.length === 1 ? x.pull : x.pullList, ...pulls.map((d) => `#   ${d.label}`)] : known), // prettier-ignore
              x.swap,
              `lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE   ${x.newDisk}`,
            ],
          ),
          ...ruled,
        },
        {
          ...step(at(''), 'storage', x.osdCreateTitle, x.osdCreateDetail, [
            x.onHost(h),
            // Between “destroy” and the swap the old disk is the free one: only one that came since is new.
            fresh.length === 1
              ? `pveceph osd create /dev/${fresh[0]!.name}${osdFlags(target)}   # ${t.names.disk(fresh[0]!.label)}`
              : `pveceph osd create /dev/disk/by-id/<NEW-DISK>${osdFlags(target)}   ${x.osdCreate}`,
            `ceph -s   ${t.cephAdd.watch}`,
          ]),
          ...(keep.length > 0 && { keep }),
          ...ruled,
        },
      ];
    }
    if (r.kind === 'pool-disk')
      return poolSteps(failedPool(), locale).map(
        (s) =>
        ({ ...step(`change.repair.${h}.pool.${s.id}`, 'storage', s.title, s.detail, s.id === 'replace' && newLine.length > 0 ? s.commands.flatMap((x, i) => [...(i === 1 ? newLine : []), x.replace('/dev/disk/by-id/<NEW-DISK>', NEW)]) : s.commands), ...ruled }), // prettier-ignore
      );
    if (r.kind === 'boot-disk') {
      const at = (part: string) => `change.repair.${h}.boot${part && `.${part}`}`;
      return [
        {
          ...step(at('swap'), 'install', x.bootSwapTitle(h), x.bootSwapDetail(h), [
            x.onHost(h),
            `zpool status rpool   ${x.bootFind}`,
            `lsblk -o NAME,SIZE,MODEL,SERIAL   ${x.bootSerial}`,
            ...known,
            `${guardOf(h)}zpool offline rpool <OLD-PARTITION>   ${x.bootOffline}`,
            x.swapNow,
          ]),
          ...ruled,
        },
        {
          ...step(at('copy'), 'install', x.bootCopyTitle, x.bootCopyDetail, [
            x.onHost(h),
            // After the swap: in one block with what comes before it, it would run too early.
            ...(newLine.length + healthyLine.length < 2 ? [`ls -l /dev/disk/by-id/ | grep -v part   ${x.bootNames}`] : []), // prettier-ignore
            ...healthyLine,
            ...newLine,
            // Never a name somebody types: one that works cannot be taken out like this (round 31).
            // Pasted twice, it found the new disk in the mirror and wrote over it (round 32).
            `OLD=$(zpool status -LP rpool | grep -qE "$(readlink -f ${NEW})p?[0-9]" || ${FAILED_PART})   ${x.bootOld}`,
            `[ -n "$OLD" ] && sgdisk ${HEALTHY} -R ${NEW}   ${x.bootCopy}`,
            `[ -n "$OLD" ] && sgdisk -G ${NEW}   ${x.bootGuids}`,
            `zpool replace -f rpool "\${OLD:?${x.bootNoOld}}" ${NEW}-part3   ${x.bootReplace}`,
            `zpool status rpool   ${x.bootResilver}`,
          ]),
          ...ruled,
        },
        {
          // No read tells whether a server starts from a disk: this one is ticked by hand.
          ...step(at(''), 'install', x.bootEspTitle, x.bootEspDetail(h), [
            x.onHost(h),
            ...newLine,
            `proxmox-boot-tool format ${NEW}-part2   ${x.bootEsp}`,
            `proxmox-boot-tool init ${NEW}-part2   ${x.bootInit}`,
            `proxmox-boot-tool clean   ${x.bootClean}`,
            `proxmox-boot-tool status   ${x.bootStatus}`,
          ]),
          ...ruled,
        },
      ];
    }

    // A whole server.
    if (!isCluster(before))
      return [
        step(`change.repair.${h}.reinstall`, 'install', x.aloneTitle(h), x.aloneDetail(h), [
          x.aloneInstall,
          `pvesm status   ${x.aloneStorage}`,
          x.aloneRestore,
        ]),
      ];
    const stays = allNodes(before).find((m) => m.index !== r.node)!;
    const ha = before.cluster.haRequired;
    const cephBefore = cephHosts.includes(n.index);
    /** One of two: without the other, the one left has no majority. */
    const two = allNodes(before).length === 2;
    const alone = two && !hadQdevice;
    const where =
      before.storage.primary === 'local'
        ? 'local'
        : before.storage.primary !== 'zfs-replication'
          ? 'shared'
          : zfsReplication(before) !== 'no'
            ? 'replica'
            : real.guestsOf(h)?.some((g) => onItsDisks(g).length === 0)
              ? 'shared'
              : 'local';
    const own = ownStorages(n);
    const others = otherDisksOf(n);
    const never = neverErase(own, others);
    /** The disks Ceph had in it; one more that carries something of Ceph is from another cluster. */
    // Once the change is finished nobody knows any more how many there were: then as many as planned.
    const had = dead?.osds?.length || real.osdsOf(h)?.length || osdLayout(before, n.index).osdsPerNode; // prettier-ignore
    const odd = cephBefore && others.ceph.length > had;
    /** Ceph disks that run on it now: of the new server, some can be in already. */
    const running = (Object.values(currentReads(reads)).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)).find((f) => f.cephCluster)?.cephCluster?.osds ?? []).filter((o) => o.host === h && o.up && o.in).length; // prettier-ignore
    const foreign = odd ? [`# ${x.oneOdd}`, ...others.ceph.map((d) => `#   ${d}`)] : [];
    const config = keepConfigCommands(h, own, locale);
    /** The guests that are started elsewhere by hand; null = not read. */
    const moved = real.guestsOf(h)?.filter((g) => !(ha && g.check?.ha === true) && onItsDisks(g).length === 0 && !usesHardware(g)) ?? null; // prettier-ignore
    /** What the change that waits had done on this very server already. */
    const waits = change.paused?.change.name ?? '';
    const touched = doneOn(h);
    const of = (id: string, s: { title: string; detail: string; commands: string[] }) =>
      step(`change.repair.${h}.${id}`, 'storage', s.title, s.detail, s.commands);
    const boots = others.holds && others.boot.length > 0 ? others.boot.length : 0;
    const look = `${boots > 0 ? `${x.needsBoot(boots)} ` : ''}${touched && `${x.touched(waits, h, touched)} `}${x.deadDetail(h)}`;
    const out: PlanStep[] = [
      step(`change.repair.${h}.dead`, 'cluster', x.deadTitle(h), look, [
        `ping -c 3 ${roleIp(planNetwork(before), 'management', n) ?? h}   ${x.deadPing(h)}`,
        `pvecm nodes   ${x.deadNodes(h)}`,
      ]),
      step(`change.repair.${h}.off`, 'cluster', x.offTitle(h), x.offDetail(h, ha), [
        x.offPower(h),
        ...(alone ? [`pvecm expected 1   ${x.expected(h)}`] : []),
        `pvecm status   ${x.quorum}`,
        ...(ha ? [`ha-manager status   ${x.haRecovered}`] : []),
      ]),
      step(
        `change.repair.${h}.guests`,
        'cluster',
        x.guestsTitle(h),
        `${x.guestsDetail(h, where, ha)}${someLost(h) ? ` ${x.someLost(h)}` : ''}`,
        [
          `ls /etc/pve/nodes/${h}/qemu-server /etc/pve/nodes/${h}/lxc   ${x.guestsList}`,
          x.onHost(stays.hostname),
          ...takeOver(h, stays.hostname, where !== 'local', ha),
        ],
      ),
      backupStep(),
    ];
    // The copies are made again only where another server has none of them yet.
    const heals = cephHosts.length > copies;
    if (cephBefore)
      out.push(
        step(
          `change.repair.${h}.ceph`,
          'storage',
          x.cephTitle(h),
          heals ? x.cephDetail : x.cephDetailStuck(h, cephHosts.length - 1, copies),
          [
            x.onHost(stays.hostname),
            // Ceph knows its disks only until they are purged, and the step about the old disks asks (round 32).
            ...(odd ? [`ceph device ls-by-host ${h}   ${x.oddNow}`] : []),
            `ceph osd ls-tree ${h}   ${t.removeServer.osdList}`,
            `ceph osd out ${osdIds([h])}   ${heals ? t.removeServer.osdOut : x.osdOutStuck}`,
            heals ? `ceph -s   ${x.osdRecovered}` : `ceph pg stat   ${x.allActive}`,
            osdIds([h]).startsWith('<')
              ? `ceph osd purge <ID> --yes-i-really-mean-it   ${x.purge}`
              : `for i in ${osdIds([h])}; do ${heals ? 'ceph osd safe-to-destroy $i && ' : ''}ceph osd purge $i --yes-i-really-mean-it; done   ${x.purge}`,
            ...(hasMonitor(n) ? [`ceph mon remove ${h}   ${x.monRemove}`] : []),
            `ceph osd crush remove ${h}   ${t.removeServer.crushRemove}`,
            `ceph -s   ${heals ? t.before.health.ceph : x.stillWarn(h)}`,
            // An editor: what is pasted after it would end up in the file.
            ...(hasMonitor(n) ? [`nano /etc/pve/ceph.conf   ${x.monConf(h)}`] : []),
          ],
        ),
      );
    // Until the new server is in the cluster, the one that stays is alone.
    if (two && hadHa) out.push(pause('repair', t.corosync.whyLonely));
    out.push(...qdeviceOut);
    out.push(
      step(
        `change.repair.${h}.leave`,
        'cluster',
        x.leaveTitle(h),
        x.leaveDetail(h, stays.hostname),
        [
          x.onHost(stays.hostname),
          ...(two ? [`pvecm expected 1   ${x.expected(h)}`] : []),
          ...config.copy,
          `pvecm delnode ${h}   ${x.delnode}`,
          `pvecm status   ${t.removeServer.quorum}`,
          config.remove,
        ],
      ),
      ...(own.length + others.unknown.length + foreign.length > 0
        ? [of('disks', keepDisks(h, own, others.unknown, locale, foreign))]
        : []),
      ...addSteps(n, stays).map((s) =>
        s.id === `change.add.${h}`
          ? {
              ...s,
              commands: `${s.commands}\n${x.onHost(h)}\npvecm updatecerts   ${x.updatecerts}`,
            }
          : s.id === `change.add.${h}.prepare`
            ? {
                ...s,
                ...(touched && { detail: `${x.asBefore(waits, h, touched)} ${s.detail}` }),
                ...((never.length > 0 || others.boot.length > 0) && { detail: `${systemOn(others, never)} ${touched ? `${x.asBefore(waits, h, touched)} ` : ''}${s.detail}` }), // prettier-ignore
                ...(odd && { detail: `${systemOn(others, never)} ${x.oddToo(others.ceph.length, had, others.ceph.join('; '))} ${s.detail}` }), // prettier-ignore
                keep: never,
                files: s.files.map((f) => ({ ...f, code: withBootDisks(f.code, h, others, never, foreign) })), // prettier-ignore
              }
            : s,
      ),
      ...(two && hadHa ? [resume('repair')] : []),
      // Before Ceph: their disks need nothing of it, and new ones for it can take weeks to come.
      ...(own.length > 0
        ? [of('back', bringBack(h, stays.hostname, own, dead?.unsure === true, locale))]
        : []),
      ...(cephBefore
        ? [cephStep([n], n.index <= 3 ? 0 : 3)].map((s) => ({
            ...s,
            keep: others.ceph.length > 0 ? never : never.filter((d) => !others.unknown.includes(d.label)), // prettier-ignore
            // With more of them than Ceph had there, nobody can say from here which one is not its own.
            // Nor when some are in already: which ones, no read tells.
            ...(!odd && running === 0 && { disks: others.ceph.map((d) => d.split(',')[0]!) }),
            disksPlanned: Math.max(0, osdLayout(target, n.index).osdsPerNode - running),
            // Only what was in Ceph: the disks with the pools of this server are kept, and one of them
            // erased is the only copy of its guests gone.
            commands: s
              .commands!.replace(/^pveceph install .*$/m, (l) =>
                [
                  l,
                  `ceph-volume lvm list   ${x.zapList}`,
                  ...(others.ceph.length > 0 ? [WHOSE_OSD(x.ofThis, x.ofOther)] : []),
                  ...(others.guessed ? [`# ${x.zapGuess}`] : []),
                  ...(odd ? [`# ${x.zapOdd(others.ceph.length, had)}`] : []),
                  ...others.ceph.map((d) => `#   ${d}`),
                  ...(never.length > 0 ? [`# ${x.zapNever}`, ...never.map(keptLine)] : []),
                  // The names can be others after the installation: the server looks at the disk itself,
                  // at its serial number and at the cluster it says it belongs to.
                  eraseOwn(never),
                ].join('\n'),
              )
              .replaceAll('/dev/<disk>', '/dev/<CEPH-DISK>'),
          }))
        : []),
      ...(where !== 'local' && (moved?.length !== 0 || real.templatesOf(h).length > 0)
        ? [
            of(
              'home',
              goHome(
                h,
                stays.hostname,
                moved,
                real.templatesOf(h),
                where === 'replica',
                locale,
                real.guestsOf(h)?.filter((g) => ha && g.check?.ha === true) ?? [],
              ),
            ),
          ]
        : []),
      ...(others.unknown.length > 0 || odd
        ? [
            of('unknown', {
              // In the history only its title is left: then it has to say which disks.
              title: `${x.lastTitle(h)}: ${[...others.unknown.map((d) => byDisk(d)), ...(odd ? [x.oneOf(others.ceph.map((d) => byDisk(d)).join(', '))] : [])].join('; ')}`, // prettier-ignore
              detail: `${x.lastDetail}${odd ? ` ${x.notInUse}` : ''}`,
              commands: [...others.unknown.map((d) => `#   ${d}`), ...foreign, ...(odd ? [x.onHost(h), WHOSE_OSD(x.ofThis, x.ofOther)] : [])], // prettier-ignore
            }),
          ]
        : []),
    );
    return out;
  }

  /**
   * Proxmox VE 8 to 9 (v1.8 item 7), in the order of the official guides: every server ready
   * and checked, Ceph on Squid first, then one server at a time, then the cluster-wide checks,
   * and Proxmox Backup Server 3 to 4 on its own.
   */
  function upgradeSteps(): PlanStep[] {
    const u = t.upgrade;
    const cluster = isCluster(before);
    const ha = hadHa && !lonely;
    const cephBefore = hasCeph(before);
    const mesh = derive(before).isFullMesh ? planNetwork(before).mesh?.mode : undefined;
    const enterprise = repo === 'enterprise';
    const sources = (
      name: string,
      uri: string,
      component: string,
      fromEnterprise = enterprise,
    ) => ({
      name: `/etc/apt/sources.list.d/${name}`,
      code: [
        'Types: deb',
        `URIs: ${fromEnterprise ? 'https://enterprise.proxmox.com' : 'http://download.proxmox.com'}/debian/${uri}`,
        'Suites: trixie',
        `Components: ${component}`,
        'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg',
        '',
      ].join('\n'),
      download: name,
    });
    const pveFiles = [
      enterprise
        ? sources('pve-enterprise.sources', 'pve', 'pve-enterprise')
        : sources('proxmox.sources', 'pve', 'pve-no-subscription'),
      ...(cephBefore
        ? [sources('ceph.sources', 'ceph-squid', enterprise ? 'enterprise' : 'no-subscription')]
        : []),
    ];
    const out: PlanStep[] = [
      step('change.upgrade.ready', 'repos', u.readyTitle, u.readyDetail, [
        u.everyServer,
        'apt update && apt dist-upgrade',
        `pveversion   ${u.minVersion}`,
        ...(cephBefore ? [`ceph --version   ${u.cephVersion}`] : []),
        `df -h /   ${u.space}`,
        `pve8to9 --full   ${u.check}`,
      ]),
    ];
    if (cephBefore)
      out.push(
        step('change.upgrade.ceph', 'storage', u.cephTitle, u.cephDetail, [
          u.cephOnlyReef,
          `ceph osd set noout   ${u.once}`,
          u.everyServer,
          "sed -i 's/reef/squid/' /etc/apt/sources.list.d/ceph.list",
          'apt update && apt full-upgrade',
          u.monitors,
          'systemctl restart ceph-mon.target && ceph -s',
          `ceph mon dump | grep min_mon_release   ${u.monRelease}`,
          u.managers,
          'systemctl restart ceph-mgr.target',
          u.osds,
          'systemctl restart ceph-osd.target && ceph -s',
          `ceph osd require-osd-release squid   ${u.requireRelease}`,
          u.cephfs,
          'ceph osd unset noout',
        ]),
      );
    if (mesh === 'frr-openfabric' || mesh === 'frr-ospf')
      out.push(
        step('change.upgrade.mesh', 'network', u.meshTitle, u.meshDetail, [
          u.everyServer,
          `echo '${mesh === 'frr-ospf' ? 'ospfd' : 'fabricd'}=yes' >> /etc/default/frr   ${u.meshDaemon}`,
          `sed -i 's#post-up /usr/bin/systemctl restart frr.service$#post-up /usr/bin/systemctl is-active --quiet frr.service \\&\\& /usr/bin/systemctl restart frr.service || true#' /etc/network/interfaces   ${u.meshBoot}`,
          `grep -n 'frr' /etc/network/interfaces /etc/default/frr   ${u.meshCheck}`,
        ]),
      );
    allNodes(before).forEach((n, i) => {
      const h = n.hostname;
      const s = step(`change.upgrade.${h}`, 'repos', u.serverTitle(h), u.serverDetail(h, cluster), [
        ...(ha ? [`ha-manager crm-command node-maintenance enable ${h}   ${u.maintenance}`] : []),
        ...(cluster ? [u.migrate] : []),
        ...(cephBefore && i === 0 ? [`ceph osd set noout   ${u.noout}`] : []),
        "sed -i 's/bookworm/trixie/g' /etc/apt/sources.list",
        u.writeFiles,
        `rm -f /etc/apt/sources.list.d/pve-enterprise.list /etc/apt/sources.list.d/pve-no-subscription.list${cephBefore ? ' /etc/apt/sources.list.d/ceph.list' : ''}   ${u.oldLists}`,
        `apt update && apt policy   ${u.policy}`,
        ...(before.storage.bootDisk === 'zfs-mirror'
          ? []
          : [`[ -d /sys/firmware/efi ] && apt install grub-efi-amd64   ${u.grub}`]),
        `apt dist-upgrade   ${u.prompts}`,
        `pve8to9   ${u.recheck}`,
        `ip -br link > /root/links-before.txt   ${u.linksBefore}`,
        ...(lonely ? [`reboot   ${u.console}`, ...holdOn(h)] : [`reboot   ${u.console}`]),
        u.afterReboot,
        `ip -br link | diff /root/links-before.txt -   ${u.linksAfter}`,
        `pveversion   ${u.nine}`,
        ...healthCommands(before, t, { ...t.before.health, ceph: u.cephNoout }, lonely),
        ...(ha ? [`ha-manager crm-command node-maintenance disable ${h}`] : []),
      ]);
      s.files = pveFiles;
      out.push(s);
    });
    out.push(
      step('change.upgrade.after', 'repos', u.afterTitle, u.afterDetail(cephBefore, ha), [
        `pve8to9   ${u.everyServerClean}`,
        ...(cephBefore
          ? [`ceph osd unset noout   ${u.unsetNoout}`, `ceph -s   ${u.insecureKeys}`]
          : []),
        ...(ha ? [`journalctl -eu pve-ha-crm   ${u.haRules}`] : []),
        `apt modernize-sources   ${u.modernize}`,
      ]),
    );
    const pbs = target.backup.solution.includes('pbs') && target.backup.pbsPlacement !== 'remote';
    if (pbs) {
      const s = step('change.upgrade.pbs', 'backup', u.pbsTitle, u.pbsDetail, [
        `proxmox-backup-manager versions   ${u.pbsMin}`,
        `pbs3to4 --full   ${u.check}`,
        `tar czf "pbs3-etc-backup-$(date -I).tar.gz" -C "/etc" "proxmox-backup"   ${u.pbsConfig}`,
        `df -h /   ${u.pbsSpace}`,
        `proxmox-backup-manager datastore update ${pbsStore(target)} --maintenance-mode read-only   ${u.readOnly}`,
        "sed -i 's/bookworm/trixie/g' /etc/apt/sources.list",
        u.writeFilesPbs,
        `apt update && apt policy   ${u.policy}`,
        `apt dist-upgrade   ${u.prompts}`,
        'systemctl reboot',
        `systemctl status proxmox-backup-proxy.service proxmox-backup.service   ${u.running}`,
        `proxmox-backup-manager datastore update ${pbsStore(target)} --delete maintenance-mode`,
      ]);
      s.files = [
        target.backup.pbsSubscription !== 'none'
          ? sources('pbs-enterprise.sources', 'pbs', 'pbs-enterprise', true)
          : sources('proxmox.sources', 'pbs', 'pbs-no-subscription', false),
      ];
      out.push(s);
    }
    return out;
  }

  /**
   * Servers leaving (v1.8 item 6): guests off each, then their Ceph data moved and checked
   * safe before any OSD is destroyed, then each leaves the cluster, then its leftovers.
   */
  function removeSteps(hosts: NodeInfo[]): PlanStep[] {
    const r = t.removeServer;
    const ha = isCluster(before) && before.cluster.haRequired;
    const zfsRep = before.storage.primary === 'zfs-replication' && zfsReplication(before) !== 'no'; // prettier-ignore
    const out: PlanStep[] = hosts.map((h) =>
      step(
        `change.remove.${h.hostname}.guests`,
        'cluster',
        r.guestsTitle(h.hostname),
        r.guestsDetail(h.hostname, ha, zfsRep),
        [
          ...(ha
            ? [`ha-manager crm-command node-maintenance enable ${h.hostname}   ${r.maintenance}`]
            : []),
          ...movesOff(h.hostname, ha),
          ...(zfsRep ? [`pvesr list   ${r.replication(h.hostname)}`] : []),
          r.onHost(h.hostname),
          `qm list; pct list   ${r.empty}`,
        ],
      ),
    );

    // What lies on its own disks goes with it, and nobody but this step says so.
    for (const h of hosts) {
      const read = Object.values(currentReads(reads)).find((f) => f.host === h.hostname);
      // A storage that goes with it had a step of its own, before its pool was destroyed.
      const goes = planStorages(before)
        .filter((p) => leavesWith(p))
        .map((p) => p.id);
      const pools = read ? dataPools([read]).filter((p) => !p.storages.some((id) => goes.includes(id))).map((p) => p.name) : []; // prettier-ignore
      const folders = (read?.diskUse ?? []).filter((u) => u.kind === 'folder' || u.kind === 'volume').map((u) => u.name); // prettier-ignore
      const ids = onlyThere(before, h.index).filter(
        (id) => !pools.includes(id) && !goes.includes(id),
      );
      const told = new Set((read?.diskUse ?? []).flatMap((u) => u.disks));
      // Those of Ceph are emptied by a step of their own.
      const free = (read?.disks ?? []).filter((d) => d.used && !told.has(d.name));
      const osds = real.osdsOf(h.hostname)?.length ?? 0;
      const like = free.filter((d) => Math.abs(d.sizeBytes / 1e12 / osdLayout(before, h.index).osdSizeTb - 1) < 0.08); // prettier-ignore
      const odd = osds > 0 && like.length === osds ? free.filter((d) => !like.includes(d)) : free;
      const what = [...pools, ...ids, ...folders];
      if (what.length + odd.length === 0) continue;
      out.push(
        step(
          `change.remove.${h.hostname}.local`,
          'storage',
          r.localTitle(h.hostname),
          r.localDetail(h.hostname, [...what, ...odd.map((d) => d.name)].join(', ')),
          [
            r.onHost(h.hostname),
            ...pools.flatMap((p) => [`zfs list -r ${p}   ${r.localPool}`, `ls -la /${p}`]),
            ...ids.map((id) => `pvesm list ${id}   ${r.localStorage}`),
            ...folders.map((f) => (f.startsWith('/') ? `ls -la ${f}` : `lvs ${f}`)),
            ...odd.map(
              (d) => `lsblk -f /dev/${d.name}   # ${t.repair.keptUnknown}: ${diskLabel(d)}`,
            ),
          ],
        ),
      );
    }

    const osdHosts = hosts.filter((h) => cephNodes(before).includes(h.index));
    if (osdHosts.length > 0) {
      const names = osdHosts.map((h) => h.hostname);
      const raw = (c: ProjectConfig) =>
        cephNodes(c).reduce((sum, index) => {
          const l = osdLayout(c, index);
          return sum + l.osdsPerNode * l.osdSizeTb;
        }, 0);
      const keptRaw =
        raw(before) -
        osdHosts.reduce((sum, h) => {
          const l = osdLayout(before, h.index);
          return sum + l.osdsPerNode * l.osdSizeTb;
        }, 0);
      const factor = keptRaw > 0 ? raw(before) / keptRaw : Infinity;
      const mons = osdHosts.filter(hasMonitor);
      out.push(
        step(
          `change.remove.ceph.${names.join('-')}`,
          'storage',
          r.cephTitle(names.join(', ')),
          r.cephDetail,
          [
            ...(mons.length ? newMonitors(osdHosts) : []),
            `ceph osd df tree   ${r.fill(Number.isFinite(factor) ? factor.toFixed(2) : '∞')}`,
            ...names.map((n) => `ceph osd ls-tree ${n}   ${r.osdList}`),
            `ceph config set osd osd_mclock_profile high_client_ops   ${t.cephAdd.clientsFirst}`,
            `ceph osd out ${osdIds(names)}   ${r.osdOut}`,
            `ceph -s   ${r.waitHealthy}`,
            `ceph osd safe-to-destroy ${osdIds(names)}   ${r.safeToDestroy}`,
            ...osdHosts.flatMap((h) => [
              t.cephAdd.onHost(h.hostname),
              osdIds([h.hostname]).startsWith('<')
                ? `${destroyOsd('<ID>')}   ${r.osdDestroy}`
                : `for i in ${osdIds([h.hostname])}; do ${destroyOsd('$i')}; done   ${t.names.osdDestroy}`,
              ...(mons.includes(h) ? [`pveceph mon destroy ${h.hostname}   ${r.monDestroy}`] : []),
            ]),
            t.cephAdd.anyServer,
            ...names.map((n) => `ceph osd crush remove ${n}   ${r.crushRemove}`),
            t.cephAdd.reset,
            'ceph config rm osd osd_mclock_profile',
            `ceph -s   ${t.before.health.ceph}`,
          ],
        ),
      );
    }

    const stays = allNodes(target)[0]!.hostname;
    for (const [i, h] of hosts.entries()) {
      const two = allNodes(before).length - i === 2;
      if (two && ha) out.push(pause('alone', t.corosync.whyLonely));
      out.push(
        step(
          `change.remove.${h.hostname}`,
          'cluster',
          r.title(h.hostname),
          r.detail(h.hostname, stays),
          [
            r.shutdown(h.hostname, stays),
            ...(two ? [`pvecm expected 1   ${t.repair.expected(h.hostname)}`] : []),
            `pvecm delnode ${h.hostname}`,
            `pvecm status   ${r.quorum}`,
          ],
        ),
        step(
          `change.remove.${h.hostname}.cleanup`,
          'cluster',
          r.cleanupTitle(h.hostname),
          r.cleanupDetail(h.hostname),
          [
            `rm -r /etc/pve/nodes/${h.hostname}   ${r.cleanup}`,
            `grep -n ${h.hostname} /etc/pve/storage.cfg /etc/pve/priv/authorized_keys /etc/pve/ha/*.cfg   ${r.references}`,
          ],
        ),
      );
      if (two && ha) out.push(resume('alone'));
    }
    return out;
  }

  /** New servers into Ceph: every OSD first with rebalancing paused, then one move of data. */
  /**
   * The Ceph replica count (v1.10 item 3), after new OSDs joined and before old ones left
   * the space check counts. More copies: Ceph writes the new ones while the guests run, with
   * recovery throttled as in cephStep; fewer: Ceph only deletes. Refused when the data would
   * pass Ceph's full ratio, as Ceph would stop writing.
   */
  function replicaSteps(): PlanStep[] {
    const item = diff.items.find((i) => i.kind === 'storage' && i.change.area === 'replicas');
    if (!item || item.kind !== 'storage' || item.change.area !== 'replicas') return [];
    const { from, to } = item.change;
    const x = t.replicas;
    const space = item.space;
    if (space && space.state === 'over' && space.full)
      return [step('change.ceph.replicas', 'storage', x.refusedTitle(to), x.refused)];
    const more = to > from;
    const pool = cephPoolName(target) ?? CEPH_POOL;
    const s = step('change.ceph.replicas', 'storage', x.title(from, to), x.detail(more), [
      `ceph df   ${x.df(to)}`,
      `ceph osd pool ls detail   ${x.pools}`,
      ...(more
        ? [`ceph config set osd osd_mclock_profile high_client_ops   ${t.cephAdd.clientsFirst}`]
        : []),
      `ceph osd pool set ${pool} size ${to}`,
      `ceph osd pool set ${pool} min_size ${CEPH_MIN_SIZE}`,
      x.otherPools,
      `ceph -s   ${t.cephAdd.watch}`,
      ...(more ? [t.cephAdd.reset, 'ceph config rm osd osd_mclock_profile'] : []),
      `ceph osd pool get ${pool} size   ${x.check(to)}`,
    ]);
    if (space && space.state === 'over') s.detail += ` ${x.tight}`;
    return [s];
  }

  /**
   * Shared storage added or replaced (v1.10 item 4): the deployment plan's own steps for the
   * target's SAN or NAS, then a check on every server. A new protocol or storage type goes
   * in next to the old storage under its own name, so the guests can move (item 5) before
   * the old one is removed. Fewer or more SAN paths: only the paths are checked again.
   */
  function sharedSteps(): PlanStep[] {
    const items = diff.items.flatMap((i) => (i.kind === 'storage' ? [i.change] : []));
    const x = t.shared;
    const st = target.storage;
    const added = items.some(
      (c) =>
        (c.area === 'primary' && (c.to === 'shared-block' || c.to === 'shared-file')) ||
        c.area === 'blockProtocol' ||
        c.area === 'fileProtocol',
    );
    const hosts = allNodes(target).map((n) => n.hostname);
    if (!added) {
      const paths = items.find((c) => c.area === 'multipath');
      if (!paths || paths.area !== 'multipath') return [];
      return [
        step('change.shared.paths', 'storage', x.pathsTitle(paths.from, paths.to), x.pathsDetail, [
          ...hosts.map((h) => `${x.onHost(h)}\nmultipath -ll   ${x.paths(paths.to)}`),
        ]),
      ];
    }
    // Next to a storage of the same kind: a name of its own.
    const replacing = items.some((c) => c.area === 'blockProtocol' || c.area === 'fileProtocol');
    const suffix = st.primary === 'shared-block' ? st.sharedBlockProtocol : st.sharedFileProtocol;
    const mainId = mainStorageId(target);
    const rename = (s: string) =>
      replacing
        ? s
            .replaceAll(`${mainId} `, `${mainId}-${suffix} `)
            .replaceAll(sanVolumeGroup(mainId), `${sanVolumeGroup(mainId)}-${suffix}`)
        : s;
    const ids =
      st.primary === 'shared-block'
        ? isNvme(st.sharedBlockProtocol)
          ? [
              ...(isMetro(st) ? ['storage.metro-arrays'] : []),
              'storage.nvme-host',
              `storage.${st.sharedBlockProtocol}`,
              'storage.nvme-connect',
              'storage.nvme-multipath',
              ...(isMetro(st) ? ['storage.metro-ana'] : []),
              'storage.nvme-lvm',
            ]
          : [
              ...(isMetro(st) ? ['storage.metro-arrays'] : []),
              `storage.${st.sharedBlockProtocol}`,
              'storage.multipath',
              ...(isMetro(st) ? ['storage.metro-alua'] : []),
              'storage.shared-lvm',
            ]
        : ['storage.nas'];
    const source = generateChecklist(target, plan, locale);
    const steps = ids.flatMap((id) => {
      const s = source.find((c) => c.id === id);
      if (!s) return [];
      const out = step(
        `change.shared.${id.replace('storage.', '')}`,
        'storage',
        s.title,
        s.detail,
        s.commands ? [rename(s.commands)] : [],
      );
      return [out];
    });
    if (steps[0]) steps[0].detail += ` ${replacing ? x.nextTo : x.newStorage}`;
    const name = storageId(target, replacing ? suffix : null);
    steps.push(
      step('change.shared.check', 'storage', x.checkTitle(name), x.checkDetail, [
        `pvesm status --storage ${name}   ${x.active}`,
        ...hosts.map((h) => `${x.onHost(h)}\npvesm status --storage ${name}`),
      ]),
    );
    return steps;
  }

  /**
   * A new primary storage set up before the first guest moves (v1.10 item 6): for Ceph or
   * ZFS the deployment plan's own steps for the target, on new disks only (decision (a)).
   * A SAN or NAS comes from sharedSteps.
   */
  function setupSteps(): PlanStep[] {
    const primary = diff.items.find((i) => i.kind === 'storage' && i.change.area === 'primary');
    if (!primary || primary.kind !== 'storage' || primary.change.area !== 'primary') return [];
    const to = primary.change.to;
    const ids =
      to === 'ceph'
        ? ['storage.ceph-install', 'storage.ceph-init', 'storage.ceph-osd']
        : to === 'zfs-replication'
          ? ['storage.zfs-pools', 'storage.zfs-ram', 'storage.ssd-care']
          : to === 'local'
            ? ['storage.local']
            : [];
    const source = generateChecklist(target, plan, locale);
    const steps = ids.flatMap((id) => {
      const s = source.find((c) => c.id === id);
      return s
        ? [
            step(
              `change.setup.${id.replace('storage.', '')}`,
              'storage',
              s.title,
              s.detail,
              s.commands ? [s.commands] : [],
            ),
          ]
        : [];
    });
    if (steps.length === 0) return [];
    // The installer's own pool needs no new disks.
    if (to === 'ceph' || target.storage[to === 'local' ? 'local' : 'zfs'].place === 'own')
      steps[0]!.detail += ` ${t.retire.newDisks}`;
    const id = storageId(target, null);
    steps.push(
      step('change.setup.check', 'storage', t.shared.checkTitle(id), t.shared.checkDetail, [
        ...(to === 'ceph' ? [`ceph -s   ${t.cephAdd.watch}`] : []),
        ...allNodes(target).map(
          (n) => `${t.shared.onHost(n.hostname)}\npvesm status --storage ${id}`,
        ),
      ]),
    );
    return steps;
  }

  /**
   * The old storage taken out of use once the last guest has left it (v1.10 item 6). What
   * stays on purpose: the boot pool behind local-zfs, Ceph's daemons, the data on the SAN
   * or NAS itself; each step says so.
   */
  function retireSteps(): PlanStep[] {
    if (mainStays(before, target)) return [];
    const moves = diff.items.flatMap((i) =>
      i.kind === 'storage' && i.class === 'move' && i.change.area !== 'extra' ? [i.change] : [],
    );
    if (moves.length === 0) return [];
    const x = t.retire;
    const from = storageId(before, null);
    const empty = `pvesm list ${from}   ${x.empty}`;
    const b = before.storage;
    const commands =
      b.primary === 'ceph'
        ? [
            empty,
            `ceph df   ${x.cephDf(cephPoolName(before) ?? from)}`,
            `pveceph pool destroy ${cephPoolName(before) ?? from} --remove_storages`,
          ]
        : b.primary === 'zfs-replication'
          ? [
              empty,
              `pvesr list   ${x.noJobs}`,
              b.zfs.place === 'own'
                ? `pvesm remove ${from}   ${x.zfsOwnKeep}`
                : `pvesm set ${from} --disable 1   ${x.zfsKeep}`,
            ]
          : b.primary === 'local'
            ? [
                empty,
                from === 'local'
                  ? `pvesm set local --content iso,vztmpl,backup   ${x.zfsKeep}`
                  : b.local.place === 'own'
                    ? `pvesm remove ${from}   ${x.zfsOwnKeep}`
                    : `pvesm set ${from} --disable 1   ${x.zfsKeep}`,
              ]
            : b.primary === 'shared-block'
              ? [
                  empty,
                  `pvesm remove ${from}`,
                  `vgremove ${sanVolumeGroup(from)}   ${x.vg}`,
                  ...(b.sharedBlockProtocol === 'iscsi' ? [`pvesm remove ${iscsiId(from)}`] : []),
                  ...(isNvme(b.sharedBlockProtocol)
                    ? [
                        `nvme disconnect -n <SUBSYSTEM-NQN>   ${x.nvmeDisconnect}`,
                        `nvme list-subsys   ${x.nvmeGone}`,
                      ]
                    : [`multipath -ll   ${x.lun}`]),
                ]
              : [empty, `pvesm remove ${from}   ${x.nas}`];
    return [
      step(
        'change.retire',
        'storage',
        x.title(from),
        x.detail[
          b.primary === 'ceph'
            ? 'ceph'
            : b.primary === 'local'
              ? 'local'
              : b.primary !== 'zfs-replication'
                ? 'shared'
                : b.zfs.place === 'own'
                  ? 'zfsOwn'
                  : 'zfs'
        ],
        commands,
      ),
    ];
  }

  /**
   * Guests moved to the new storage (v1.10 item 5). StrataProx does not know the guests by
   * ID, so the plan lists them on the old storage and gives the move for one guest, to repeat
   * one guest at a time. VMs move while running; containers stop for their move. The old copy
   * stays (`--delete 0`, decision (b)) until the guest is checked; a clean-up step at the end
   * frees the old volumes.
   */
  function moveSteps(): PlanStep[] {
    const moves = diff.items.flatMap((i) =>
      i.kind === 'storage' && i.class === 'move' && i.change.area !== 'extra' ? [i.change] : [],
    );
    if (moves.length === 0) return [];
    const x = t.moves;
    const replacing = moves.some((c) => c.area === 'blockProtocol' || c.area === 'fileProtocol');
    const from = storageId(before, null);
    const to = storageId(target, replacing ? protocolOf(target) : null);
    const fromZfs = before.storage.primary === 'zfs-replication';
    const toZfs = target.storage.primary === 'zfs-replication';
    const other = nodes[1]?.hostname ?? '<server>';
    const known = guestsOn(from);
    return [
      step(
        'change.moves.list',
        'storage',
        x.listTitle(from),
        known.length > 0 ? x.listKnown : x.listDetail,
        [
          ...known.map((g) => `# ${g.name}: ${formatTb(g.gb / 1000)}`),
          `pvesm list ${from}   ${x.volumes}`,
          `pvesh get /cluster/resources --type vm   ${x.which}`,
        ],
      ),
      step('change.moves.guest', 'storage', x.guestTitle(from, to), x.guestDetail, [
        ...(fromZfs ? [`pvesr list   ${x.jobs}`, `pvesr delete <VMID>-0   ${x.jobDelete}`] : []),
        x.vm,
        `qm config <VMID> | grep '${from}:'   ${x.disks}`,
        `qm disk move <VMID> <DISK> ${to} --delete 0   ${x.perDisk}`,
        `qm config <VMID> | grep '${to}:'   ${x.check}`,
        x.ct,
        `pct shutdown <CTID>`,
        `pct move-volume <CTID> <VOLUME> ${to} --delete 0   ${x.perVolume}`,
        `pct start <CTID>`,
        `pct config <CTID> | grep '${to}:'   ${x.check}`,
        ...(toZfs
          ? [`pvesr create-local-job <VMID>-0 ${other} --schedule "*/15"   ${x.jobCreate}`]
          : []),
      ]),
      step('change.moves.cleanup', 'storage', x.cleanupTitle(from), x.cleanupDetail, [
        `pvesm list ${from}   ${x.left}`,
        `qm disk unlink <VMID> --idlist unused0   ${x.unlink}`,
        `pct set <CTID> --delete unused0   ${x.unlink}`,
        `pvesm list ${from}   ${x.empty}`,
      ]),
    ];
  }

  /**
   * Extra storages (v1.13 item 6). Added: its setup step from the deployment plan (for an
   * extra Ceph the Ceph steps, unless Ceph runs already), then a check on every server;
   * nothing moves. Changed: its content or SAN paths, checked. Removed: what still uses it,
   * its guests, files and backups moved away, then it leaves Proxmox VE and the servers,
   * with a check at every step.
   */
  function extraSteps(): Record<'add' | 'settings' | 'remove' | 'leaving' | 'spread', PlanStep[]> {
    const x = t.extra;
    const items = diff.items.flatMap((i) => (i.kind === 'storage' ? [i.change] : []));
    const hosts = allNodes(target).map((n) => n.hostname);
    const onEvery = (cmd: string) => hosts.map((h) => `${t.shared.onHost(h)}\n${cmd}`);
    const source = generateChecklist(target, plan, locale);
    const add: PlanStep[] = [];
    const settings: PlanStep[] = [];
    /** On more servers: before any guest goes there. */
    const spread: PlanStep[] = [];
    const remove: PlanStep[] = [];
    /** On servers that leave only: emptied before the first of them is switched off. */
    const leaving: PlanStep[] = [];
    const after = planStorages(target);
    const was = planStorages(before);
    const added = new Set(
      items.flatMap((c) => (c.area === 'extra' && c.op === 'add' ? [c.id] : [])),
    );
    // Where content goes when its storage leaves: a storage added for it, else one kept.
    const home = (content: PlanStorage['content'][number], gone: string) =>
      [...after]
        .sort((a, b) => Number(added.has(b.id)) - Number(added.has(a.id)))
        .find((p) => p.id !== gone && p.content.includes(content))?.id;

    for (const c of items) {
      if (c.area === 'extra' && c.op === 'add') {
        const ids =
          c.kind === 'ceph'
            ? hasCeph(before)
              ? []
              : ['storage.ceph-install', 'storage.ceph-init', 'storage.ceph-osd']
            : [`storage.extra.${c.id}`];
        const steps = ids.flatMap((id) => {
          const s = source.find((y) => y.id === id);
          return s
            ? [
                step(
                  `change.extra.${c.id}.${id.startsWith('storage.extra.') ? 'setup' : id.replace('storage.', '')}`,
                  'storage',
                  s.title,
                  s.detail,
                  s.commands ? [s.commands] : [],
                ),
              ]
            : [];
        });
        if (steps[0])
          steps[0].detail += ` ${c.kind === 'ceph' || c.kind.startsWith('local') ? t.retire.newDisks : t.shared.newStorage}`;
        add.push(
          ...steps,
          step(`change.extra.${c.id}.check`, 'storage', t.shared.checkTitle(c.id), x.checkDetail, [
            ...(c.kind === 'ceph' ? [`ceph -s   ${t.cephAdd.watch}`] : []),
            `pvesm status --storage ${c.id}   ${t.shared.active}`,
            ...onEvery(`pvesm status --storage ${c.id}`),
          ]),
        );
      } else if (c.area === 'extraContent') {
        const dropped = c.from.filter((k) => !c.to.includes(k));
        settings.push(
          step(
            `change.extra.${c.id}.content`,
            'storage',
            x.contentTitle(c.id),
            dropped.length ? x.contentDetailDropped : x.contentDetail,
            [
              ...(dropped.length
                ? [`pvesm list ${c.id} --content ${dropped.join(',')}   ${x.nothingLeft}`]
                : []),
              `pvesm set ${c.id} --content ${c.to.join(',')}`,
              `pvesm status --storage ${c.id}   ${t.shared.active}`,
            ],
          ),
        );
      } else if (c.area === 'copies') {
        const s = source.find((y) => y.id === 'storage.zfs-replication');
        settings.push(
          c.on && s
            ? step('change.copies', 'storage', s.title, s.detail, s.commands ? [s.commands] : [])
            : step('change.copies', 'storage', x.copiesOffTitle, x.copiesOffDetail, [
                `pvesr list   ${t.moves.jobs}`,
                `pvesr delete <VMID>-0   ${t.moves.jobDelete}`,
              ]),
        );
      } else if (c.area === 'mark') {
        settings.push(
          step('change.mark', 'storage', x.markTitle(c.to), x.markDetail(c.from), [
            `pvesm status --storage ${c.to}   ${t.shared.active}`,
          ]),
        );
      } else if (c.area === 'extraPaths') {
        const p = after.find((y) => y.id === c.id);
        const nvme = p !== undefined && isNvme(p.blockProtocol);
        settings.push(
          step(
            `change.extra.${c.id}.paths`,
            'storage',
            x.pathsTitle(c.id, c.from, c.to),
            t.shared.pathsDetail,
            onEvery(
              nvme
                ? `nvme list-subsys   ${t.shared.paths(c.to)}`
                : `multipath -ll   ${t.shared.paths(c.to)}`,
            ),
          ),
        );
      } else if (c.area === 'spread') {
        const p = after.find((y) => y.id === c.id)!;
        for (const n of allNodes(target).filter((m) => c.nodes.includes(m.index)))
          spread.push(
            step(
              `change.extra.${c.id}.on.${n.hostname}`,
              'storage',
              x.spreadTitle(c.id, n.hostname),
              x.spreadDetail(c.id, n.hostname),
              [
                t.shared.onHost(n.hostname),
                `ls -l /dev/disk/by-id/ | grep -v part   ${x.growNames}`,
                ...ownDisks(p, n.index),
                `pvesm set ${c.id} --nodes ${storageNodes(target, p)
                  .map((i) => nodeInfo(target, i).hostname)
                  .join(',')}   ${x.spreadList(c.id)}`,
                `pvesm status --storage ${c.id}   ${x.spreadLook}`,
              ],
            ),
          );
      } else if (c.area === 'grow') {
        const pools = dataPools(Object.values(currentReads(reads)));
        for (const n of allNodes(target).filter((m) => c.nodes.includes(m.index))) {
          const h = n.hostname;
          const pool = pools.find((p) => p.host === h && p.storages.includes(c.id));
          const name = pool?.name ?? c.id;
          const f = currentReads(reads)[String(n.index)];
          const inIt = f?.diskUse?.find((u) => u.kind === 'zfs' && u.name === name)?.disks ?? [];
          const sizes = (f?.disks ?? []).filter((d) => inIt.includes(d.name));
          const least = Math.min(...sizes.map((d) => d.sizeBytes));
          const mixed = sizes.some((d) => d.sizeBytes > least * 1.05);
          /** Which ones are still to be swapped: whoever goes on tomorrow has to know it. */
          /** They are others than the design had before this change: nobody has read them since the last. */
          const old = diskSetOf(n.index, c.id)?.sizeTb;
          const outdated = old !== undefined && sizes.length > 0 && sizes.every((d) => Math.abs(d.sizeBytes / 1e12 / old - 1) > 0.04); // prettier-ignore
          const labels = outdated ? [x.growOutdated(formatTb(sizes[0]!.sizeBytes / 1e12), formatTb(old))] : sizes.map((d) => `${diskLabel(d)}${mixed && d.sizeBytes > least * 1.05 ? `   (${x.growAlready})` : ''}`); // prettier-ignore
          const cover = guestCover(before, reads, Date.now());
          const unsaved = (change.guests ?? [])
            .filter((g) => guestStorageIds(g).includes(c.id))
            .filter((g) => cover?.some((k) => k.guest.id === g.id && wouldBeLost(k)));
          settings.push(
            step(
              `change.extra.${c.id}.grow.${h}`,
              'storage',
              x.growTitle(name, h),
              `${pool?.well === false && !outdated ? `${x.growBroken} ` : ''}${x.growDetail(c.disks)}${unsaved.length > 0 ? ` ${x.growUnsaved(unsaved.map(named).join(', '))}` : ''}`,
              [
                t.shared.onHost(h),
                `zpool status -v ${name}   ${pool?.well === false ? x.growLookSick : x.growLook}`,
                `zpool set autoexpand=on ${name}   ${x.growExpand}`,
                `ls -l /dev/disk/by-id/ | grep -v part   ${x.growNames}`,
                ...labels.map((l) => `#   ${l}`),
                // One tick for all of them: how far it is, a read tells.
                ...(mixed && !outdated ? [`# ${x.growCount(sizes.filter((d) => d.sizeBytes > least * 1.05).length, sizes.length)}`] : []), // prettier-ignore
                `# ${x.growEach(c.disks)}`,
                `zpool offline ${name} <OLD-DISK>`,
                `# ${x.growSwap}`,
                `zpool replace ${name} <OLD-DISK> /dev/disk/by-id/<NEW-DISK>`,
                `zpool status ${name}   ${x.growWait}`,
                `# ${x.growLast}`,
                `zpool list ${name}   ${x.growDone}`,
              ],
            ),
          );
        }
      } else if (c.area === 'extra' && c.op === 'remove') {
        const p = was.find((y) => y.id === c.id);
        if (p) (leavesWith(p) ? leaving : remove).push(...removeExtra(p, home));
      }
    }
    return { add, settings, remove, leaving, spread };
  }

  /** The disks of one server for a storage that others have already; the storage itself is there. */
  function ownDisks(p: PlanStorage, node: number): string[] {
    if (p.kind === 'local-zfs') {
      const set = disksOn(target, p, node);
      return [zpoolCreate(storageDetails(target, p).layout, set?.disks ?? 2, p.id)];
    }
    return p.kind === 'local-dir'
      ? [`pvesh create /nodes/$(hostname)/disks/directory --name ${p.id} --device /dev/<DISK> --filesystem ext4`] // prettier-ignore
      : [`pvcreate /dev/disk/by-id/<DISK>`, `vgcreate vg-${p.id} /dev/disk/by-id/<DISK>`, `lvcreate -l 95%FREE --thinpool data vg-${p.id}`]; // prettier-ignore
  }

  /** The disks of a storage on a server, as the design had them before the change. */
  function diskSetOf(node: number, id: string) {
    const p = planStorages(before).find((y) => y.id === id);
    return p && disksOn(before, p, node);
  }

  /** The guests with disks on a storage, as they were when the change began, and how much it is. */
  function guestsOn(id: string): { name: string; gb: number }[] {
    return (change.guests ?? []).flatMap((g) => {
      const gb = [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks].reduce(
        (sum, d) => sum + (d.storage === id ? d.sizeGb : 0),
        0,
      );
      return gb > 0 ? [{ name: `${g.name} (${g.id})`.trim(), gb }] : [];
    });
  }

  /** An extra storage taken away: what uses it, moved away, then removed and checked. */
  function removeExtra(
    p: PlanStorage,
    home: (content: PlanStorage['content'][number], gone: string) => string | undefined,
  ): PlanStep[] {
    const x = t.extra;
    const m = t.moves;
    const id = p.id;
    const there = storageNodes(before, p);
    const hosts = allNodes(leavesWith(p) ? before : target)
      .filter((n) => there.includes(n.index))
      .map((n) => n.hostname);
    const onEvery = (cmd: string) => hosts.map((h) => `${t.shared.onHost(h)}\n${cmd}`);
    const out: PlanStep[] = [
      step(`change.extra.${id}.uses`, 'storage', x.usesTitle(id), x.usesDetail, [
        `pvesm list ${id}   ${x.everything}`,
        `grep -l '${id}:' /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.guests}`,
        `grep -n 'storage ${id}$' /etc/pve/jobs.cfg   ${x.jobs}`,
      ]),
    ];
    if (holdsDisks(p)) {
      const to = home('images', id) ?? home('rootdir', id) ?? '<STORAGE>';
      const inIt = guestsOn(id);
      out.push(
        step(`change.extra.${id}.guests`, 'storage', m.guestTitle(id, to), m.guestDetail, [
          ...inIt.map((g) => `# ${g.name}: ${formatTb(g.gb / 1000)}`),
          ...(inIt.length > 0
            ? [`pvesm status --storage ${to}   ${x.room(formatTb(inIt.reduce((sum, g) => sum + g.gb, 0) / 1000))}`] // prettier-ignore
            : []),
          m.vm,
          `qm config <VMID> | grep '${id}:'   ${m.disks}`,
          `qm disk move <VMID> <DISK> ${to} --delete 0   ${m.perDisk}`,
          `qm config <VMID> | grep '${to}:'   ${m.check}`,
          `qm disk unlink <VMID> --idlist unused0   ${m.unlink}`,
          m.ct,
          'pct shutdown <CTID>',
          `pct move-volume <CTID> <VOLUME> ${to} --delete 0   ${m.perVolume}`,
          'pct start <CTID>',
          `pct config <CTID> | grep '${to}:'   ${m.check}`,
          `pct set <CTID> --delete unused0   ${m.unlink}`,
          `pvesm list ${id} --content images,rootdir   ${x.nothingLeft}`,
        ]),
      );
    }
    const files = p.content.filter((k) => k === 'iso' || k === 'vztmpl' || k === 'snippets');
    if (files.length) {
      const to = home(files[0]!, id);
      out.push(
        step(`change.extra.${id}.files`, 'storage', x.filesTitle(id), x.filesDetail(to ?? null), [
          `pvesm list ${id} --content ${files.join(',')}   ${x.fileList}`,
          ...(files.includes('iso') ? [`qm set <VMID> --ide2 none,media=cdrom   ${x.eject}`] : []),
          ...(to ? [`pvesm path ${to}:iso/<FILE>   ${x.target}`] : []),
          `grep -l '${id}:' /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf   ${x.noneLeft}`,
        ]),
      );
    }
    if (p.content.includes('backup')) {
      const to =
        home('backup', id) ?? (usesPbs(target) ? pbsStorageId(target) : '<BACKUP-STORAGE>');
      out.push(
        step(`change.extra.${id}.backups`, 'storage', x.backupsTitle(id, to), x.backupsDetail, [
          `grep -B1 -A9 'storage ${id}$' /etc/pve/jobs.cfg   ${x.jobs}`,
          `pvesh set /cluster/backup/<JOB-ID> --storage ${to}   ${x.perJob}`,
          `grep -n 'storage ${id}$' /etc/pve/jobs.cfg   ${x.nothingLeft}`,
          `pvesm list ${id} --content backup   ${x.oldBackups}`,
        ]),
      );
    }
    // Proxmox VE lists its own volumes only: what somebody put beside them goes with the pool. So it
    // is looked at before anything is destroyed (round 25: three steps later it was gone).
    if (isLocal(p)) {
      const look = p.kind === 'local-zfs' ? [`zfs list -r ${poolOf(id)}   ${t.removeServer.localPool}`, `ls -la /${poolOf(id)}`] : p.kind === 'local-dir' ? [`ls -la /mnt/pve/${id}`] : [`lvs ${sanVolumeGroup(id)}`]; // prettier-ignore
      out.push(step(`change.extra.${id}.save`, 'storage', x.saveTitle(id), x.saveDetail(hosts.join(', ')), onEvery(look.join('\n')))); // prettier-ignore
    }
    const vg = sanVolumeGroup(id);
    const commands =
      p.kind === 'ceph'
        ? [
            `ceph df   ${x.cephDf(cephPoolName(before) ?? id)}`,
            `pveceph pool destroy ${cephPoolName(before) ?? id} --remove_storages   ${x.cephStays}`,
          ]
        : p.kind === 'shared-file'
          ? [`pvesm remove ${id}   ${t.retire.nas}`]
          : p.kind === 'shared-block'
            ? [
                `pvesm remove ${id}`,
                `vgremove ${vg}   ${t.retire.vg}`,
                ...(p.blockProtocol === 'iscsi' ? [`pvesm remove ${iscsiId(id)}`] : []),
                ...(isNvme(p.blockProtocol)
                  ? onEvery(`nvme disconnect -n <SUBSYSTEM-NQN>   ${t.retire.nvmeDisconnect}`)
                  : onEvery(`multipath -f <${id}-mpath>   ${x.unmap}`)),
              ]
            : p.kind === 'local-zfs'
              ? [
                  `pvesm remove ${id}`,
                  ...onEvery(
                    `${unlessUsed(`zfs list -Hro name ${poolOf(id)}`, x.stillUsed)} || zpool destroy ${poolOf(id)}   ${x.freesDisks}`,
                  ),
                ]
              : p.kind === 'local-dir'
                ? [
                    `pvesm remove ${id}`,
                    ...onEvery(
                      `systemctl disable --now "$(systemd-escape -p --suffix=mount /mnt/pve/${id})"   ${x.unmounts}`,
                    ),
                  ]
                : [
                    `pvesm remove ${id}`,
                    ...onEvery(
                      `${unlessUsed(`lvs --noheadings -o lv_name ${vg}`, x.stillUsed)} || { lvremove -y ${vg}/data && vgremove ${vg}; }   ${x.freesDisks}`,
                    ),
                  ];
    out.push(
      step(
        `change.extra.${id}.remove`,
        'storage',
        t.retire.title(id),
        x.removeDetail[
          p.kind === 'ceph' ? 'ceph' : p.kind.startsWith('local') ? 'local' : 'shared'
        ],
        [`pvesm list ${id}   ${t.retire.empty}`, ...commands],
      ),
      step(`change.extra.${id}.gone`, 'storage', x.goneTitle(id), x.goneDetail, [
        ...onEvery(`pvesm status | grep -w ${id}   ${x.nothing}`),
      ]),
    );
    return out;
  }

  /** `sdc (WD-WXEX001)`: a disk in a title. */
  function byDisk(label: string): string {
    const d = Object.values(currentReads(reads)).concat(dead?.own ?? []).flatMap((f) => f.disks).find((x) => diskLabel(x) === label); // prettier-ignore
    return d ? `${d.name}${d.serial ? ` (${d.serial})` : ''}` : label;
  }
  /** The pool under a storage, as read: it can have another name. */
  function poolOf(id: string): string {
    return dataPools(Object.values(currentReads(reads))).find((x) => x.storages.includes(id))?.name ?? id; // prettier-ignore
  }

  /** The Ceph disks of these servers by ID, or the placeholder for them. */
  function osdIds(hosts: string[]): string {
    const ids = hosts.map((h) => real.osdsOf(h));
    return ids.every((x) => x !== null && x.length > 0)
      ? ids.flatMap((x) => x!.map((o) => o.id)).join(' ')
      : '<ID> …';
  }

  /** The disks to give to Ceph on a server: the free ones that fit, else the placeholder. */
  function newDisks(index: number, count: number): { path: string; what: string }[] | null {
    const free = real.freeDisks(index, count, osdLayout(target, index));
    return free.length > 0 ? free : null;
  }
  function createOsds(index: number, count: number, otherwise: string): string[] {
    const flags = osdFlags(target);
    return (
      newDisks(index, count)?.map(
        (d) => `pveceph osd create ${d.path}${flags}   # ${t.names.disk(d.what)}`,
      ) ?? [`pveceph osd create /dev/<disk>${flags}   ${otherwise}`]
    );
  }

  /**
   * The guests of a server that leaves it: one command each when they were read. HA moves its
   * own by itself.
   */
  function movesOff(host: string, ha: boolean): string[] {
    const guests = real.guestsOf(host)?.filter((g) => !ha || g.check?.ha !== true) ?? null;
    const stays = nodes
      .filter((n) => n.hostname !== host && allNodes(before).some((m) => m.hostname === n.hostname))
      .map((n) => ({
        host: n.hostname,
        ramGb: nodeCompute(target, n.index).ramPerNodeGb,
        usedGb: (real.guestsOf(n.hostname) ?? []).reduce((sum, g) => sum + g.memoryGb, 0),
      }));
    const primary = before.storage.primary;
    const lines = guestMoves(guests, stays, {
      localDisks: primary === 'local' || primary === 'zfs-replication',
      onlyHere: onlyOn,
      // What its disks leave before the server goes is no reason any more.
      reaches: (g, to) => localOf(g).filter((p) => !leavesWith(p)).every((p) => storageNodes(target, p).some((i) => nodeInfo(target, i).hostname === to)), // prettier-ignore
      takesDisks: (g) => localOf(g).some((p) => !leavesWith(p)),
      locale,
    });
    if (!lines) return [t.removeServer.migrate];
    const templates = real
      .templatesOf(host)
      .map((x) => `qm migrate ${x.id} ${stays[0]!.host}   # ${t.names.template(x.name)}`);
    const out = [...lines, ...templates];
    return out.length > 0 ? out : [`# ${t.names.noOthers(ha)}`];
  }
  /** Titles of the steps of the waiting change that are done on this server already; '' = none. */
  function doneOn(host: string): string {
    const { paused } = change;
    if (!paused) return '';
    const p = buildChangePlan(paused.config, paused.change, locale, reads, backupServer, paused.guests); // prettier-ignore
    return p.change
      .filter((s) => paused.ticks[s.key] === true && s.id.split('.').includes(host))
      .map((s) => t.repair.quoted(s.title))
      .join(', ');
  }
  /**
   * The disks of the dead server that no storage and no pool explains: those of Ceph, as read or else
   * as many of their size as it had OSDs, and those nobody knows the purpose of.
   */
  function otherDisksOf(n: NodeInfo): {
    ceph: string[];
    guessed: boolean;
    unknown: string[];
    /** Those the system was on. */
    boot: KeptDisk[];
    /** Guests are on them, or nobody can say that none are: the system goes onto others. */
    holds: boolean;
  } {
    const f = dead?.own ?? Object.values(currentReads(reads)).find((x) => x.host === n.hostname);
    if (!f?.diskUse) return { ceph: [], guessed: false, unknown: [], boot: [], holds: true };
    const told = new Set(f.diskUse.flatMap((u) => u.disks));
    const read = new Set(f.diskUse.filter((u) => u.kind === 'ceph').flatMap((u) => u.disks));
    const rest = f.disks.filter((d) => d.used && !told.has(d.name));
    const { osdSizeTb } = osdLayout(before, n.index);
    const fits = rest.filter((d) => Math.abs(d.sizeBytes / 1e12 / osdSizeTb - 1) < 0.08);
    const guessed = hasCeph(before) && read.size === 0 && fits.length > 0 && fits.length === dead?.osds?.length; // prettier-ignore
    const ceph = guessed ? fits : f.disks.filter((d) => read.has(d.name));
    const unknown = rest.filter((d) => !ceph.includes(d));
    const system = new Set(f.diskUse.filter((u) => u.kind === 'system').flatMap((u) => u.disks));
    const guests = real.guestsOf(n.hostname);
    const planned = new Set(planStorages(before).map((s) => s.id));
    /** Its disks are all on storages the design knows. */
    const placed = (g: LiveGuest) => {
      const known = change.guests?.find((x) => x.id === g.id);
      return known !== undefined && guestStorageIds(known).every((id) => planned.has(id));
    };
    return {
      ceph: ceph.map(diskLabel),
      guessed,
      unknown: unknown.map(diskLabel),
      boot: f.disks.filter((d) => system.has(d.name)).map(keptOf),
      holds: !guests || guests.some((g) => !placed(g)) || ownStorages(n).some((s) => s.system), // prettier-ignore
    };
  }
  /**
   * The disks of a dead server that nothing may erase, each with the reason: one list for the
   * installer, for Ceph and for the machine that is installed from here.
   */
  function neverErase(own: OwnStorage[], others: ReturnType<typeof otherDisksOf>): KeptDisk[] {
    const out = new Map<string, KeptDisk>();
    const add = (d: KeptDisk, why: string) => {
      const was = out.get(d.label);
      out.set(d.label, { ...d, why: was?.why ? `${was.why}, ${why}` : why });
    };
    const f = dead?.own;
    const byLabel = new Map(
      [...(f?.disks ?? []), ...Object.values(currentReads(reads)).flatMap((r) => r.disks)].map((d) => [diskLabel(d), keptOf(d)]), // prettier-ignore
    );
    for (const s of own) {
      const guests = (s.guests ?? []).map((g) => `${g.name} (${g.id})`.trim()).join(', ');
      for (const d of s.disks)
        add(byLabel.get(d) ?? { name: d.split(',')[0]!, serial: '', label: d }, [s.id, guests].filter(Boolean).join(': ')); // prettier-ignore
    }
    if (others.holds)
      for (const d of others.boot) if (!out.has(d.label)) add(d, t.repair.keptMaybe);
    for (const d of others.unknown)
      add(byLabel.get(d) ?? { name: d.split(',')[0]!, serial: '', label: d }, t.repair.keptUnknown);
    return [...out.values()];
  }
  /**
   * Erases a disk only when it says itself that it belongs to this Ceph, and never one to keep. An
   * empty one needs no erasing; whatever else is on it, nobody has a copy of.
   */
  function eraseOwn(never: KeptDisk[]): string {
    const x = t.repair;
    const disk = '/dev/<CEPH-DISK>';
    const serials = never.flatMap((d) => (/^[\w-]{5,}$/.test(d.serial) ? [d.serial] : []));
    const keep = serials.length > 0 ? `if lsblk -dno SERIAL ${disk} | grep -qE '${serials.join('|')}'; then echo "${x.zapStop}"; elif` : 'if'; // prettier-ignore
    // A disk that is in use by this Ceph belongs to it as well, and must not be wiped.
    const inUse = `ceph osd dump 2>/dev/null | grep -qF "$(ceph-volume lvm list ${disk} 2>/dev/null | awk '/osd fsid/{print $3; exit}' | grep . || echo none)"; then echo "${x.zapInUse}"; elif`;
    return `${keep} ${inUse} ceph-volume lvm list ${disk} 2>/dev/null | grep -qF "$(ceph fsid || echo none)"; then ceph-volume lvm zap ${disk} --destroy; else echo "${x.zapOther}"; fi   ${x.zap}`; // prettier-ignore
  }
  /** Which disks the system goes onto, in the step itself: whoever has only the file open, or only the step. */
  function systemOn({ boot, holds }: ReturnType<typeof otherDisksOf>, never: KeptDisk[]): string {
    // Once the old ones are out, the new ones can get their names.
    // Eight disks of one pool have one reason: said once, with all of them behind it.
    const why = new Map<string, string[]>();
    for (const d of never) why.set(d.why ?? '', [...(why.get(d.why ?? '') ?? []), `${d.name}${d.serial ? ` ${d.serial}` : ''}`]); // prettier-ignore
    const called = [...why].map(([w, disks]) => `${disks.join(', ')} (${w})`).join('; ') + (never.some((d) => d.serial) ? `. ${t.repair.bySerial}` : ''); // prettier-ignore
    return holds ? t.repair.systemNew(called) : t.repair.systemAsBefore(boot.map((d) => d.name).join(', '), called); // prettier-ignore
  }
  /** The answers for the installer, with the disks as they were instead of an example. */
  function withBootDisks(
    code: string,
    host: string,
    { boot, holds }: { boot: KeptDisk[]; holds: boolean },
    never: KeptDisk[],
    /** Lines about a disk of another Ceph: which one it is, only the server can tell. */
    foreign: string[] = [],
  ): string {
    const x = t.repair;
    if (boot.length + never.length + foreign.length === 0) return code;
    const list = [
      ...(holds
        ? [`# ${x.bootNew(host)}`]
        : [`# ${x.bootWere(host)}`, ...boot.map((d) => `#   ${d.label}`)]),
      ...(never.length > 0 ? [`# ${x.bootNot}`, ...never.map(keptLine)] : []),
      ...foreign,
    ];
    return code.replace(/^# filter\.ID_SERIAL = .*$/m, list.join('\n'));
  }
  /** The storages on disks of a dead server that hold guests; all of them where nothing was read. */
  function ownStorages(n: NodeInfo): OwnStorage[] {
    const guests = real.guestsOf(n.hostname) ?? null;
    const own = dead?.own ? [dead.own] : Object.values(currentReads(reads));
    const pools = dataPools(own).filter((p) => p.host === n.hostname);
    /** With their serial numbers: a wrong grip here costs all of it. */
    const disksOf = (pool: string | undefined) => {
      const f = own.find((x) => x.host === n.hostname);
      const use = f?.diskUse?.find((u) => (pool === 'rpool' ? u.kind === 'system' : u.kind === 'zfs' && u.name === pool)); // prettier-ignore
      return f && use ? f.disks.filter((d) => use.disks.includes(d.name)).map(diskLabel) : [];
    };
    const known = planStorages(before)
      .filter((p) => afterLoss(before, p) === 'gone' && (p.nodes ?? [n.index]).includes(n.index))
      .map((p) => {
        const place = p.main
          ? before.storage[p.kind === 'zfs-replication' ? 'zfs' : 'local'].place
          : before.storage.extra[p.index!]?.place;
        const system = place === 'system';
        const zfs = p.kind === 'local-zfs' || p.kind === 'zfs-replication';
        const pool = pools.find((x) => x.storages.includes(p.id))?.name;
        return {
          id: p.id,
          pool: !zfs ? null : system ? 'rpool' : (pool ?? p.id),
          disks: disksOf(system ? 'rpool' : pool),
          system,
          guests: guests && guests.filter((g) => onItsDisks(g).includes(p.id)),
        };
      })
      // Of the boot disks only what guests have on them is worth keeping.
      .filter((s) => !s.system || s.guests === null || s.guests.length > 0);
    /** Pools nobody planned, or without a storage on them: they are there, and would be missed. */
    const bare = pools
      .filter((p) => !known.some((s) => s.pool === p.name))
      .map((p) => ({ id: p.name, bare: true as const, pool: p.name, disks: disksOf(p.name), system: false, guests: [] })); // prettier-ignore
    return [...known, ...bare];
  }
  function someLost(host: string): boolean {
    return (real.guestsOf(host) ?? []).some((g) => onItsDisks(g).length > 0);
  }
  /** The guests of a dead server, started on another one that reaches their disks. */
  function takeOver(host: string, to: string, disksThere: boolean, ha: boolean): string[] {
    const x = t.repair;
    const guests = real.guestsOf(host)?.filter((g) => !ha || g.check?.ha !== true);
    // Their configuration stays where it is: without the disks it is of no use elsewhere.
    if (!disksThere && !guests) return [`# ${x.restoreEach}`];
    const dir = (type: string) => (type === 'vm' ? 'qemu-server' : 'lxc');
    if (!guests || guests.length > 40)
      return [
        `mv /etc/pve/nodes/${host}/qemu-server/<VMID>.conf /etc/pve/nodes/${to}/qemu-server/   ${x.guestsMove}`,
        `mv /etc/pve/nodes/${host}/lxc/<CTID>.conf /etc/pve/nodes/${to}/lxc/`,
        `qm start <VMID>; pct start <CTID>   ${x.guestsStart(to)}`,
      ];
    // A template runs nowhere, so nobody misses it until its folder is gone.
    const templates = disksThere
      ? real.templatesOf(host).map((x) => `mv /etc/pve/nodes/${host}/qemu-server/${x.id}.conf /etc/pve/nodes/${to}/qemu-server/   # ${t.names.template(x.name)}`) // prettier-ignore
      : [];
    if (guests.length === 0) return templates.length > 0 ? templates : [`# ${t.names.noOthers(ha)}`]; // prettier-ignore
    const lost = guests.filter((g) => onItsDisks(g).length > 0);
    const reach = guests.filter((g) => !lost.includes(g));
    const named = (g: LiveGuest) => `${g.name} (${g.id})`.trim();
    const cover = guestCover(before, reads, Date.now());
    const onlyBackup = lost.map((g) => {
      const none = dead ? dead.unsaved.includes(g.id) : cover?.find((c) => c.guest.id === g.id)?.worth === 'none'; // prettier-ignore
      return `# ${none ? x.noBackup(named(g), onItsDisks(g).join(', ')) : x.fromBackup(named(g), onItsDisks(g).join(', '), sizeWords(g.diskGb))}`;
    });
    if (reach.length === 0) return [...onlyBackup, ...templates];
    return [
      ...onlyBackup,
      ...reach.map(
        (g) =>
          `mv /etc/pve/nodes/${host}/${dir(g.type)}/${g.id}.conf /etc/pve/nodes/${to}/${dir(g.type)}/${g.name ? `   # ${g.name}` : ''}`,
      ),
      ...templates,
      ...reach.map((g) =>
        usesHardware(g)
          ? `# ${t.names.lostHardware(named(g))}`
          : !g.running
            ? dead?.unsure
              ? `${g.type === 'vm' ? 'qm' : 'pct'} start ${g.id}   # ${x.ranUnknown}`
              : `# ${x.wasOff(named(g))}`
            : `${g.type === 'vm' ? 'qm' : 'pct'} start ${g.id}`,
      ),
    ];
  }
  /** Storages on the disks of its own server: with it, they are gone. */
  function onItsDisks(g: LiveGuest): string[] {
    const known = change.guests?.find((x) => x.id === g.id);
    const ids = known ? guestStorageIds(known) : [];
    const own = planStorages(before).filter((p) => afterLoss(before, p) === 'gone');
    const on = own.filter((p) => ids.includes(p.id));
    // Without a word about it, a VM is on the main storage.
    return (on.length === 0 && ids.length === 0 ? own.filter((p) => p.main) : on).map((p) => p.id);
  }
  /** Storages that no other server has and that hold disks of this guest: it cannot go anywhere. */
  function onlyOn(g: LiveGuest): string[] {
    return (
      localOf(g)
        // Emptied by a step before its server goes.
        .filter((p) => storageNodes(before, p).length === 1 && !leavesWith(p))
        .map((p) => p.id)
    );
  }
  /** The storages of the servers themselves that hold disks of this guest. */
  function localOf(g: LiveGuest): PlanStorage[] {
    const known = change.guests?.find((x) => x.id === g.id);
    const ids = known ? guestStorageIds(known) : [];
    return planStorages(before).filter((p) => afterLoss(before, p) === 'gone' && ids.includes(p.id)); // prettier-ignore
  }
  /** A storage only on servers that leave the cluster: it goes with them. */
  function leavesWith(p: PlanStorage): boolean {
    return (
      afterLoss(before, p) === 'gone' &&
      storageNodes(before, p).every((n) => gone.some((g) => g.index === n))
    );
  }

  /** The guests that go elsewhere for a while and come back, and those that have to wait: by name. */
  function awayMeanwhile(host: string): string[] {
    const running = real.guestsOf(host)?.filter((g) => g.running) ?? null;
    if (!running) return [t.removeServer.migrate];
    const wait = running.filter((g) => usesHardware(g) || onlyOn(g).length > 0);
    const names = guestNames(running.filter((g) => !wait.includes(g)));
    return [
      ...(names ? [`# ${t.names.running(names)}`] : []),
      ...(wait.length > 0 ? [`# ${t.names.waits(guestNames(wait))}`] : []),
      ...(running.length === 0 ? [t.removeServer.migrate] : []),
    ];
  }

  /** As planned, the first three servers have one; a cluster that was read may differ. */
  function hasMonitor(n: NodeInfo): boolean {
    if (real.mons) return real.mons.includes(n.hostname);
    // Moved to the end, its number no longer tells.
    return n.index <= 3 || before.meta.running === true || change.moved !== undefined;
  }

  /**
   * Another monitor and manager for each one that leaves: with two monitors left, the next
   * failure of either stops all of Ceph.
   */
  function newMonitors(leaving: NodeInfo[]): string[] {
    const r = t.removeServer;
    const gone = new Set(leaving.map((h) => h.hostname));
    const stay = allNodes(before).filter(
      (n) => cephNodes(before).includes(n.index) && !gone.has(n.hostname),
    );
    const certain =
      real.mons ??
      (before.meta.running === true || change.moved !== undefined
        ? null
        : allNodes(before)
            .slice(0, 3)
            .map((n) => n.hostname));
    if (stay.length === 0) return [];
    if (!certain) return [`ceph mon stat   ${r.monsNow}`, `pveceph mon create   ${r.monAdd}`];
    const have = stay.filter((n) => certain.includes(n.hostname)).length;
    return stay
      .filter((n) => !certain.includes(n.hostname))
      .slice(0, Math.max(0, Math.min(3, stay.length) - have))
      .flatMap((n) => [
        t.cephAdd.onHost(n.hostname),
        `pveceph mon create   ${r.monNew}`,
        `pveceph mgr create   ${t.cephAdd.mgr}`,
      ]);
  }

  function cephStep(
    hosts: NodeInfo[],
    monsBefore = Math.min(allNodes(before).length, 3),
  ): PlanStep {
    const c = t.cephAdd;
    const names = hosts.map((h) => h.hostname);
    return step(`change.ceph.${names.join('-')}`, 'storage', c.title(names.join(', ')), c.detail, [
      c.anyFirst,
      `ceph versions   ${c.release(cephRelease(target))}`,
      `ceph osd set norebalance   ${c.pause}`,
      ...hosts.flatMap((h) => {
        const layout = osdLayout(target, h.index);
        return [
          c.onHost(h.hostname),
          `pveceph install --version ${cephRelease(target)} --repository ${repo}`,
          ...(h.index <= 3 && monsBefore < h.index
            ? [`pveceph mon create   ${c.mon}`, `pveceph mgr create   ${c.mgr}`]
            : []),
          ...createOsds(
            h.index,
            layout.osdsPerNode,
            c.osd(
              layout.osdsPerNode,
              `${MESSAGES[locale].common.num(String(layout.osdSizeTb))} TB`,
            ),
          ),
        ];
      }),
      c.anyServer,
      `ceph config set osd osd_mclock_profile high_client_ops   ${c.clientsFirst}`,
      `ceph osd unset norebalance   ${c.resume}`,
      `ceph -s   ${c.watch}`,
      c.reset,
      'ceph config rm osd osd_mclock_profile',
    ]);
  }

  const afterSteps = [
    step(
      'change.after.health',
      'validate',
      t.after.health.title,
      t.after.health.detail(nodes.length),
      [
        ...healthCommands(target, t),
        ...poolCheck(),
        // Whether a server starts from its new disk no read can see (round 30).
        ...(change.repair?.kind === 'boot-disk'
          ? [
              t.repair.onHost(nodeInfo(before, change.repair.node).hostname),
              `proxmox-boot-tool status   ${t.repair.bootStatus}`,
            ]
          : []),
        ...(isCluster(target) ? [`pvecm nodes   ${t.after.health.nodes}`] : []),
      ],
    ),
    step('change.after.verify', 'validate', t.after.verify.title, t.after.verify.detail),
    step('change.after.finish', 'validate', t.after.finish.title, t.after.finish.detail),
  ];

  const key = (f: Finding) => `${f.ruleId}|${f.fingerprint}`;
  const was = evaluate(before, {}, undefined, locale).findings;
  const is = evaluate(target, {}, undefined, locale).findings;
  const wasKeys = new Set(was.map(key));
  const isKeys = new Set(is.map(key));
  const rules = {
    added: is.filter((f) => !wasKeys.has(key(f)) && isWorse(f, was, before, target)),
    // One that only names something else now is no longer reported by nobody: it stands above.
    // Nor is one that was only not asked any more: HA is as off as it was (round 31).
    resolved: was.filter((f) => !isKeys.has(key(f)) && !is.some((x) => x.ruleId === f.ruleId) && (f.ruleId !== 'cluster.ha-off' || target.cluster.haRequired)), // prettier-ignore
  };

  const failedNode = change.repair?.kind === 'server' ? allNodes(before).find((n) => n.index === change.repair!.node) : undefined; // prettier-ignore
  const old = failedNode && otherDisksOf(failedNode);
  const order = [
    // Guests are on the old ones, and those are kept.
    ...(old?.holds && old.boot.length > 0 ? [{ id: 'boot-new', count: old.boot.length, item: t.repair.newBoot(old.boot[0]!.label.split(', ')[1] ?? '') }] : []), // prettier-ignore
    ...changeOrder(withBootRead(before, reads), withBootRead(target, reads), locale).map(({ id, count, item }) => ({ id, count, item })), // prettier-ignore
  ];

  return {
    ...diff,
    blockers,
    namesFrom: real.readAt,
    onlyDesign:
      diff.items.length === 0 &&
      diff.unplanned.length === 0 &&
      !same(designOf(before), designOf(target)),
    vms: blockers.length ? [] : [...new Set([...taken.map((m) => m.guest), ...switched.flatMap((s) => s.guests), ...(retagged ? onMain() : [])].map((g) => g.name || String(g.id)))], // prettier-ignore
    // No steps that lead nowhere.
    before: blockers.length ? [] : beforeSteps,
    change: blockers.length ? [] : changeSteps,
    after: blockers.length ? [] : afterSteps,
    rules,
    order,
  };
}

/**
 * With the size of the boot disks as read, where nobody has entered it: a server that is added gets
 * the same.
 */
export function withBootRead(
  config: ProjectConfig,
  reads: Record<string, ServerFacts>,
): ProjectConfig {
  if (config.storage.bootDiskGb !== 0) return config;
  const sizes = Object.values(currentReads(reads)).map((f) => {
    const names = f.diskUse?.find((u) => u.kind === 'system')?.disks ?? [];
    const sizes = f.disks.filter((d) => names.includes(d.name)).map((d) => d.sizeBytes);
    return sizes.length > 0 ? Math.round(Math.min(...sizes) / 1e9) : 0;
  });
  // One that does not tell is no reason to ask for what the others have said.
  const told = sizes.filter((s) => s > 0);
  const [gb] = told;
  if (!gb || told.some((s) => s !== gb)) return config;
  return { ...config, storage: { ...config.storage, bootDiskGb: gb } };
}

/** What the servers that run have in common: '' where they differ or nobody has read it. */
function likeTheOthers(before: ProjectConfig, reads: Record<string, ServerFacts>, locale: Locale) {
  const all = Object.values(currentReads(reads));
  const common = (of: (f: ServerFacts) => string): string => {
    const [first = '', ...rest] = all.map((f) => of(f).trim());
    return rest.every((x) => x === first) ? first : '';
  };
  const ports = common((f) => nicSummary(f.nics.flatMap((n) => nicSpeed(n) ?? []).map((speed) => ({ count: 1, speed })), locale)); // prettier-ignore
  const planned = nicSummary(before.network.nicGroups, locale);
  return {
    model: common((f) => [f.hardware.vendor.replace(/,? Inc\.?$/, ''), f.hardware.product].filter(Boolean).join(' ')) || undefined, // prettier-ignore
    cpu: common((f) => f.cpu?.model.replace(/\((R|TM)\)/g, '').replace(/ +/g, ' ') ?? '') || undefined, // prettier-ignore
    ports: ports !== planned ? ports : '',
    /** The disks of Ceph, where all of them are of one model. */
    osd: common((f) => {
      const own = f.diskUse?.find((u) => u.kind === 'ceph')?.disks;
      const other = new Set(f.diskUse?.flatMap((u) => u.disks));
      // A read of before December 2026 does not name them: as large as planned, and in use for nothing else.
      const tb = hasCeph(before) ? osdLayout(before, 1).osdSizeTb : 0;
      const mine = f.disks.filter((d) => own?.includes(d.name) ?? (d.used && !other.has(d.name) && tb > 0 && Math.abs(d.sizeBytes / 1e12 / tb - 1) < 0.05)); // prettier-ignore
      const models = new Set(mine.map((d) => d.model));
      return models.size === 1 ? [...models][0]! : '';
    }) || undefined, // prettier-ignore
  };
}

/** What the target needs more of than the cluster has. */
export function changeOrder(
  before: ProjectConfig,
  target: ProjectConfig,
  locale: Locale = 'en',
  forSales = false,
  /** The servers as read: a new one is to be like them. */
  reads: Record<string, ServerFacts> = {},
): BomLine[] {
  const like = likeTheOthers(before, reads, locale);
  const lines = (c: ProjectConfig) =>
    billOfMaterials(c, planNetwork(c), locale, { forSales, prices: !forSales });
  const had = new Map(lines(before).map((l) => [l.id, l]));
  const t = MESSAGES[locale].engine.bom;
  const { num } = MESSAGES[locale].common;
  // More RAM in a server that is there comes on top of what it has.
  const there = new Set(allNodes(before).map((n) => n.index));
  const more = new Map<string, { from: number; to: number; count: number }>();
  const grown = new Set<number>();
  for (const { index } of allNodes(target)) {
    const [from, to] = [before, target].map((c) => nodeCompute(c, index).ramPerNodeGb) as [number, number]; // prettier-ignore
    if (!there.has(index) || from === 0 || to <= from) continue;
    grown.add(index);
    const key = `${from}-${to}`;
    more.set(key, { from, to, count: (more.get(key)?.count ?? 0) + 1 });
  }
  const order = allNodes(target).map((n) => n.index);
  const extra = (group: BomLine['group'], id: string, count: number, item: string, reason: string): BomLine => ({ id, group, count, item, reason, there: false }); // prettier-ignore
  const ram = [...more].map(
    ([key, m]) =>
    extra('servers', `ram-more-${key}`, m.count, t.ramMore(num(String(m.to - m.from)), num(String(m.from)), num(String(m.to))), t.ramMoreReason), // prettier-ignore
  );
  const known = new Map(portsBeyond(before, planNetwork(before), locale).map((s) => [s.id, s.ports])); // prettier-ignore
  const switches = portsBeyond(target, planNetwork(target), locale).flatMap((s) =>
    s.ports.flatMap(({ speed, plug, count }): BomLine[] => {
      const had = known.get(s.id)?.find((p) => p.speed === speed && p.plug === plug)?.count ?? 0;
      if (count <= had) return [];
      const item = t.switchPort(NIC_SPEED_LABEL[speed], plugName(plug, speed), s.title);
      return [{ ...extra('network', `switch-port-${s.id}-${speed}-${plug}`, count - had, item, t.switchPortReason), open: { step: 'network', field: 'network.switch.cables' } }]; // prettier-ignore
    }),
  );
  const parts = lines(target).flatMap((l): BomLine[] => {
    // A line of one's own is to be bought until somebody takes it out.
    if (l.group === 'own') return l.there ? [] : [l];
    const old = had.get(l.id);
    // The same line with other disks in it: all of them are new.
    const other = old?.is !== undefined && l.is !== undefined && old.is !== l.is;
    // Their RAM stands in a line of its own.
    const its = /^ram-\d+$/.test(l.id) ? order.filter((n, i) => grown.has(n) && l.perServer?.[i]).length : 0; // prettier-ignore
    // A licence the cluster should have, and nobody has said that it has, is still to be bought.
    const owed = /^windows-/.test(l.id) && old !== undefined && !old.there;
    const machine = isMachine(l.id);
    // All of it goes into new servers: then it is said how many are in each, as for a new cluster.
    const into = l.perServer?.filter((_, i) => !there.has(order[i]!)) ?? (machine ? order.filter((n) => !there.has(n)).map(() => 1) : []); // prettier-ignore
    // Before any other server gives one away the new one has to have its own (round 31).
    const first = into.reduce((a, b) => a + b, 0);
    const count = l.there && owed ? 0 : Math.max(first, l.count - its - (other || owed ? 0 : (old?.count ?? 0))); // prettier-ignore
    if (count <= 0) return [];
    const { id, group, item, open, needs, key, as, is } = l;
    // The model that is in the servers is none of a larger one (round 30).
    const changed = old !== undefined && (other || old.item !== l.item);
    const model = (changed && l.model === old.model ? undefined : l.model) ?? (machine ? like.model : /^cpu-/.test(id) ? like.cpu : /^osd-/.test(id) && !changed ? like.osd : undefined); // prettier-ignore
    const perServer = into.length > 0 && first === count ? into : undefined;
    // A reason that counts is about all of them; what it has to be is true of each.
    const about = machine ? [isHomelab(target) ? '' : t.serverNeeds] : [count === l.count && !l.perServer ? l.reason : '', /^boot$/.test(id) ? l.reason : '', needs ?? '']; // prettier-ignore
    const noClass = group === 'disks' && /^osd-(?!hdd)/.test(id) && !model && !ssdClasses(target).data; // prettier-ignore
    // Somebody has given the new one ports of its own: then it is said what it is to have. Who sells it
    // does not know what the others have.
    const fresh = allNodes(target).filter((n) => !there.has(n.index));
    const openPorts = machine && !forSales && like.ports !== '' && !fresh.every((n) => target.network.nodePorts?.[String(n.index)]); // prettier-ignore
    const ask = [l.ask, openPorts && t.askLikeOthers(like.ports), noClass && t.askClass].filter(Boolean).join(' '); // prettier-ignore
    const at = open ?? (openPorts ? ({ step: 'network', field: 'network.nicGroups', server: fresh[0]?.index } as const) : undefined); // prettier-ignore
    return [
      {
        ...{ id, group, count, item, there: false },
        reason: [...new Set(about.filter(Boolean))].join('; '),
        ...(key && { key }),
        ...(l.paid && { paid: l.paid }),
        ...(as !== undefined && { as }),
        ...(is !== undefined && { is }),
        ...(perServer && { perServer, ...(perServer.every((c) => c === perServer[0]) && { each: perServer[0]! }) }), // prettier-ignore
        ...(model ? { model } : {}),
        ...(ask && { ask }),
        ...(at ? { open: at } : {}),
      },
    ];
  });
  return [...ram, ...parts, ...switches];
}
