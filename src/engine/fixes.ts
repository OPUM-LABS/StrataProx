// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withSlowerPorts } from './slowerPorts.ts';
import { switchLoop } from './switchLoop.ts';
import { checkOf } from './designCheck.ts';
import { linkedPairs } from './peerFailure.ts';
import { peerPairs, plainLinks } from './cables.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import { withEvenLink, withSecondLink } from './plugIn.ts';
import { budget } from './budget.ts';
import { withSwitchJack } from '../model/jacks.ts';
import { withoutCable } from '../model/noCable.ts';
import {
  type SwitchFace,
  slowSlots,
  type Plugged,
  switchFaces,
  withoutItems,
} from './switchFaces.ts';
import { withUsualPorts } from './devicePorts.ts';
import { reachesBoth } from './switchFailure.ts';
import { isTwoSites } from '../model/derive.ts';
import { qdeviceVotesLost } from './switchNet.ts';
import { leastRuntime, withRuntime } from '../model/ups.ts';
import { isInUse } from '../lib/inUse.ts';
import { channelsOf, withChannels } from './notifications.ts';
import {
  type Currency,
  type SwitchId,
  DEFAULT_RETENTION,
  MAX_OSDS_PER_NODE,
  ProjectConfigSchema,
} from '../model/schema.ts';
import type { NicSpeed, ProjectConfig, ProjectData } from '../model/schema.ts';
import type { Locale } from '../i18n/types.ts';
import { licensing } from '../model/licensing.ts';
import { withFreeServers } from '../model/serverOrder.ts';
import { withQdeviceRoom } from '../model/rooms.ts';
import { withAbility, withMaintenance, withOneMore } from '../model/switchEdit.ts';
import { withGuestLoad } from './guestLoad.ts';
import { ownsSwitch, withDeviceCable, withPortCables, withSwitchOwned } from '../model/order.ts';
import { allSwitches, canVlan, networkSwitches, switchIndex } from '../model/switches.ts';
import { backupSize } from './backupSize.ts';
import { toOrder, billOfMaterials } from './billOfMaterials.ts';
import { withFibreForLong, withRackLengths } from './cables.ts';
import { diffProjects } from './changePlan.ts';
import { networkCollisions, sharedWith, withoutNetwork } from './networks.ts';
import { withOwnVlan } from './plainVlans.ts';
import { planNetwork } from './networkGenerator.ts';
import { withSwitchesLinked } from './plugIn.ts';
import { managementOnBoth, managementOnFast, withAutoPorts, withFastStorage } from './portPlan.ts';
import { wayNow, withNetworkWay } from './networkWays.ts';
import { type Evaluation, type Finding } from './rulesEngine.ts';

/**
 * Solving a finding of the health check where it is shown (health check, round 2): the settings
 * that solve it, and what else changes with them. A solution is offered only when a look at the
 * result shows that the finding is gone or milder and that nothing critical is new. Pure.
 */

type Config = ProjectConfig;

/** Their ports as StrataProx plans them: a cable to each switch, working together. */
const withUsualDevices = (c: ProjectConfig, of: string): ProjectConfig =>
  Object.keys(c.network.devicePorts ?? {}).reduce(
    (x, key) => (key.startsWith(of) && !reachesBoth(x, key) ? withUsualPorts(x, key) : x),
    c,
  );

export const FIX_IDS = [
  ...(['pve9', 'haOff', 'threeServers', 'fourthServer', 'qdevice', 'noQdevice'] as const),
  ...([
    'qdeviceRoomC',
    'qdeviceBoth',
    'moreRam',
    'corosyncPorts',
    'fasterPorts',
    'storagePorts',
  ] as const),
  ...(['rdma', 'secondSwitch', 'oobSwitch', 'vlans', 'lacp', 'sdn', 'threeCopies'] as const),
  ...(['moreOsds', 'moreDisks', 'enterpriseSsd', 'enterpriseBoot', 'ssdMedia'] as const),
  ...(['bootMirror', 'ownDisks', 'replication', 'twoPaths', 'witness', 'frr'] as const),
  ...([
    'storageBoth',
    'pbs',
    'otherBackup',
    'pbsOwn',
    'firewallBoth',
    'offsite',
    'offsiteOutside',
    'backupBoth',
    'fastManagement',
    'managementBoth',
  ] as const),
  ...(['retention', 'datastore', 'encrypt', 'mail', 'sshKeys', 'ups', 'battery'] as const),
  ...(['subscription', 'adActivation', 'adminNetwork'] as const),
  ...([
    'freeVlans',
    'shareNetworks',
    'autoPorts',
    'switchLink',
    'fastStorage',
    'twoNetworks',
    'pairCables',
    'pairSlower',
    'oneWay',
    'rackLengths',
    'fibre',
    'oneNetwork',
    'directStorage',
    'oneCable',
    'slowerPorts',
    'cablesBack',
    'maintenanceHere',
    'countGuests',
    'switchSockets',
    'serverModules',
    'modulesAndOut',
  ] as const),
] as const;
export type FixId = (typeof FIX_IDS)[number];

/** Solutions that are a larger number: what counts, before and after. */
const COUNTS = {
  moreRam: (c: ProjectConfig) => c.cluster.compute.ramPerNodeGb,
  storagePorts: (c: ProjectConfig) =>
    c.network.nicGroups.filter((g) => g.speed === '25G').reduce((n, g) => n + g.count, 0),
  moreOsds: (c: ProjectConfig) => c.storage.ceph.osdsPerNode,
  moreDisks: (c: ProjectConfig) => c.storage.zfs.disksPerNode,
  datastore: (c: ProjectConfig) => c.backup.pbsDiskTb,
  battery: (c: ProjectConfig) => leastRuntime(c),
} satisfies Partial<Record<FixId, (c: ProjectConfig) => number>>;
export type CountedFix = keyof typeof COUNTS;
export const isCounted = (id: FixId): id is CountedFix => Object.hasOwn(COUNTS, id);

const withCluster = (c: Config, patch: Partial<Config['cluster']>): Config => ({
  ...c,
  cluster: { ...c.cluster, ...patch },
});
const withStorage = (c: Config, patch: Partial<Config['storage']>): Config => ({
  ...c,
  storage: { ...c.storage, ...patch },
});
const withBackup = (c: Config, patch: Partial<Config['backup']>): Config => ({
  ...c,
  backup: { ...c.backup, ...patch },
});
const withNetwork = (c: Config, patch: Partial<Config['network']>): Config => ({
  ...c,
  network: { ...c.network, ...patch },
});
const withSwitch = (c: Config, patch: Partial<Config['network']['switch']>): Config =>
  withNetwork(c, { switch: { ...c.network.switch, ...patch } });
const withRooms = (c: Config, patch: Partial<Config['rooms']>): Config => ({
  ...c,
  rooms: { ...c.rooms, ...patch },
});

/** One that is there and cannot do it does not learn it: another one is bought. */
const withoutOwnedSwitches = (c: Config): Config =>
  allSwitches(c)
    .filter((i) => !canVlan(c, i))
    .reduce((x, i) => withSwitchOwned(x, i, false), c);

/** In two rooms its vote only helps when the servers of either reach it without the other. */
const withWay = (c: Config): Config => {
  const plan = planNetwork(c);
  const far = isTwoSites(c) && ([0, 1] as const).some((s) => qdeviceVotesLost(c, plan, s) > 0);
  return (far && !c.meta.running && managementOnBoth(c)) || c;
};

/** With a manual port layout or servers of their own kind, nobody but the user knows where to. */
const ports = (c: Config, speed: NicSpeed, count = 2, rdma = false): Config | null =>
  c.network.portLayout || c.network.nodePorts
    ? null
    : withNetwork(c, {
        // The new ones are for the storage.
        storageFirst: true,
        nicGroups: [...c.network.nicGroups, { count, speed, ...(rdma ? { rdma } : {}) }],
      });

function servers(c: Config, count: number): Config {
  const from = c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;
  const next = withCluster(c, { deployment: 'cluster', nodeCount: count });
  return count > from ? withFreeServers(next, from) : next;
}

/** The first of these that `good` likes. */
const first = <T>(values: readonly T[], good: (v: T) => boolean): T | undefined =>
  values.find(good);

const RAM = [64, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096];

/** A module at the server's end of each of these cables. */
function withModules(c: Config, cables: readonly Plugged[]): Config {
  return cables.reduce((x, k) => {
    // Between the switches the module goes into the one with the slot.
    if (k.of === 'device')
      return withDeviceCable(x, k.order!.key, { kind: 'copper', module: true });
    if (k.of !== 'server') return withDeviceCable(x, 'peer', { kind: 'copper' });
    const ref = k.key.split('/')[1]!;
    const node = k.row!.node;
    const own = x.network.nodePorts?.[String(node)] !== undefined;
    return withPortCables(x, [ref], { kind: 'copper', module: true }, own ? node : undefined);
  }, c);
}

/** These ports have their cable again, with a module where the switch has the other socket. */
export function pluggedIn(c: Config, ports: readonly { n: number; ref: string }[]): Config {
  const next = ports.reduce((x, { n, ref }) => withoutCable(x, n, ref, false), c);
  const mine = (k: Plugged) => k.of === 'server' && k.plug === 'sfp' && k.speed === '10G' && ports.some((p) => p.n === k.row?.node && k.key.split('/')[1] === p.ref); // prettier-ignore
  const unfit = switchFaces(next, planNetwork(next)).flatMap((f) => f.unfit.filter(mine));
  return unfit.length > 0 ? withModules(next, unfit) : next;
}

/** What each solution does to the design; null = not possible in this one. */
const APPLY: Record<FixId, (c: Config, solved: (next: Config) => boolean) => Config | null> = {
  pve9: (c) => ({ ...c, meta: { ...c.meta, pveVersion: 9 } }),
  haOff: (c) => withCluster(c, { haRequired: false }),
  // An odd number needs none.
  threeServers: (c) =>
    c.cluster.nodeCount < 3 ? withCluster(servers(c, 3), { qdevice: 'none' }) : null,
  // An even number needs the tie-breaker.
  fourthServer: (c) => withCluster(withQdeviceRoom(servers(c, 4)), { qdevice: 'available' }),
  // One that is there already only gets another room: that is the next solution.
  qdevice: (c) => (c.cluster.qdevice === 'available' ? null : withWay(withCluster(withQdeviceRoom(c), { qdevice: 'available' }))), // prettier-ignore
  noQdevice: (c) => withCluster(c, { qdevice: 'none' }),
  qdeviceRoomC: (c) => withWay(withRooms(c, { qdevice: 'c' })),
  qdeviceBoth: (c) => withCluster(c, { qdeviceDualUplink: true }),
  moreRam: (c, solved) => {
    const { compute } = c.cluster;
    if (compute.nodes || compute.ramPerNodeGb === 0) return null;
    const next = (ramPerNodeGb: number) =>
      withCluster(c, { compute: { ...compute, ramPerNodeGb } });
    const gb = first(RAM, (r) => r > compute.ramPerNodeGb && solved(next(r)));
    return gb ? next(gb) : null;
  },
  corosyncPorts: (c) => ports(c, '1G'),
  fasterPorts: (c) =>
    c.network.portLayout || c.network.nodePorts || !c.network.nicGroups.some((g) => g.speed === '10G') // prettier-ignore
      ? null
      : withNetwork(c, {
          nicGroups: c.network.nicGroups.map((g) =>
            g.speed === '10G' ? { ...g, speed: '25G' } : g,
          ),
        }),
  // The fastest ports go to the VMs: with two the storage may only get their old ones.
  storagePorts: (c, solved) => {
    const roce = c.storage.sharedBlockProtocol === 'nvme-roce' && c.storage.primary === 'shared-block'; // prettier-ignore
    const next = (count: number) => {
      const more = ports(c, '25G', count, roce);
      return more && withStorage(more, { dedicatedStorageNetwork: true });
    };
    const n = first([2, 4], (x) => {
      const more = next(x);
      return more !== null && solved(more);
    });
    return n ? next(n) : null;
  },
  rdma: (c) =>
    withNetwork(c, {
      nicGroups: c.network.nicGroups.map((g) =>
        ['25G', '40G', '50G', '100G', '200G'].includes(g.speed) ? { ...g, rdma: true } : g,
      ),
    }),
  secondSwitch: (c) => withSwitch(c, { redundantSwitches: true }),
  // On the third switch, or a further one where that has work already.
  oobSwitch: (c) => {
    const there = c.network.switch.third ? withOneMore(c) : c;
    return c.network.switch.third
      ? withMaintenance(there, allSwitches(there).at(-1)!)
      : withNetwork(c, { oob: { ...c.network.oob, placement: 'separate' } });
  },
  vlans: (c) => {
    const bought = withoutOwnedSwitches(c);
    const next = withSwitch(bought, { vlan8021q: true });
    // Also those that differ from the rule.
    const own = c.network.switch.own;
    if (!own) return next;
    return allSwitches(c).reduce((x, i) => withAbility(x, i, { vlan: true }), bought);
  },
  freeVlans: (c) => networkCollisions(c).reduce((next, p) => withOwnVlan(next, p.role), c),
  autoPorts: (c) => {
    if (!c.network.portLayout) return null;
    return withAutoPorts(c);
  },
  shareNetworks: (c) => {
    let next = c;
    for (const { role } of networkCollisions(c)) {
      // Solved along with another one.
      const p = networkCollisions(next).find((x) => x.role === role);
      if (p) next = withoutNetwork(next, role, sharedWith(next, p));
    }
    return next;
  },
  switchLink: (c) => {
    const next = withSwitchesLinked(c);
    return next === c ? null : next;
  },
  fastStorage: withFastStorage,
  // Switches that are there and cannot do it are not bought anew for that.
  lacp: (c) =>
    networkSwitches(c).some((i) => ownsSwitch(c, i)) ? null : withSwitch(c, { lacp8023ad: true }),
  sdn: (c) => withNetwork(c, { stack: 'sdn' }),
  threeCopies: (c) => withStorage(c, { ceph: { ...c.storage.ceph, replicas: 3 } }),
  moreOsds: (c, solved) => {
    const { ceph } = c.storage;
    if (ceph.nodes) return null;
    const next = (osdsPerNode: number) => withStorage(c, { ceph: { ...ceph, osdsPerNode } });
    const more = Array.from({ length: MAX_OSDS_PER_NODE }, (_, i) => i + 1);
    const n = first(more, (x) => x > ceph.osdsPerNode && solved(next(x)));
    return n ? next(n) : null;
  },
  moreDisks: (c, solved) => {
    const { zfs, primary } = c.storage;
    if (primary !== 'zfs-replication' || zfs.place !== 'own') return null;
    const next = (disksPerNode: number) => withStorage(c, { zfs: { ...zfs, disksPerNode } });
    // Mirrors grow by two disks.
    const step = zfs.layout === 'mirror' ? 2 : 1;
    const more = Array.from({ length: MAX_OSDS_PER_NODE }, (_, i) => zfs.disksPerNode + step * (i + 1)); // prettier-ignore
    const n = first(more, (x) => x <= MAX_OSDS_PER_NODE && solved(next(x)));
    return n ? next(n) : null;
  },
  enterpriseSsd: (c) =>
    withStorage(c, {
      dataSsd: 'enterprise',
      extra: c.storage.extra.map((e) => (e.ssd ? { ...e, ssd: 'enterprise' as const } : e)),
    }),
  enterpriseBoot: (c) => withStorage(c, { bootSsd: 'enterprise' }),
  ssdMedia: (c) =>
    c.storage.ceph.nodes
      ? null
      : withStorage(c, {
          ceph: { ...c.storage.ceph, media: 'ssd' },
          zfs: { ...c.storage.zfs, media: 'ssd' },
        }),
  bootMirror: (c) => withStorage(c, { bootDisk: 'zfs-mirror' }),
  ownDisks: (c) => withStorage(c, { zfs: { ...c.storage.zfs, place: 'own' } }),
  replication: (c) =>
    withStorage(c, {
      // What the VMs need stays the same.
      ...(c.storage.primary === 'ceph' &&
        c.storage.ceph.plannedDataTb > 0 && { plannedDataTb: c.storage.ceph.plannedDataTb }),
      primary: 'zfs-replication',
      zfs: { ...c.storage.zfs, place: 'own' },
    }),
  twoPaths: (c) => withStorage(c, { multipathPaths: 2 }),
  witness: (c) => withStorage(c, { sanMirror: { ...c.storage.sanMirror, witness: true } }),
  frr: (c) => withStorage(c, { meshMode: 'frr-openfabric' }),
  storageBoth: (c) =>
    withStorage(withUsualDevices(c, 'nas-'), {
      sharedDualUplink: true,
      extra: c.storage.extra.map((e) =>
        e.uplink ? { ...e, uplink: { ...e.uplink, dual: true } } : e,
      ),
    }),
  pbs: (c) => withBackup(c, { solution: 'pbs', pbsPlacement: 'dedicated' }),
  // On running servers it is there already or not: the design is corrected, nothing is built.
  otherBackup: (c) => (c.meta.running ? null : withBackup(c, { solution: 'other' })),
  firewallBoth: (c) =>
    c.network.router?.kind === 'firewall'
      ? withNetwork(c, { router: { ...c.network.router, bothSwitches: true, on: undefined } })
      : null,
  pbsOwn: (c) => withBackup(c, { pbsPlacement: 'dedicated' }),
  offsite: (c) => withBackup(c, { offsiteCopy: true }),
  offsiteOutside: (c) => withRooms(c, { offsite: 'external' }),
  fastManagement: managementOnFast,
  managementBoth: managementOnBoth,
  backupBoth: (c) =>
    withBackup(withUsualDevices(withUsualDevices(c, 'pbs'), 'veeam'), { dualUplink: true }),
  // At least as much as a new project keeps; what reaches further stays.
  retention: (c) => {
    const { retention: r } = c.backup;
    const D = DEFAULT_RETENTION;
    return withBackup(c, {
      retention: {
        last: r.last,
        daily: Math.max(r.daily, D.daily),
        weekly: Math.max(r.weekly, D.weekly),
        monthly: Math.max(r.monthly, D.monthly),
        yearly: Math.max(r.yearly, D.yearly),
      },
    });
  },
  datastore: (c, solved) => {
    const size = backupSize(c);
    if (!size) return null;
    const next = (pbsDiskTb: number): Config => withBackup(c, { pbsDiskTb });
    // The guests in the jobs can hold more than the data somebody has entered.
    const tb = first([1, 1.5, 2, 3, 4, 6, 8, 12, 20, 40].map((x) => Math.ceil(size.diskTb * x)), (n) => solved(next(n))); // prettier-ignore
    return tb ? next(tb) : null;
  },
  encrypt: (c) => withBackup(c, { encrypt: true }),
  mail: (c) => ({
    ...c,
    notifications: withChannels(c.notifications, [...channelsOf(c), 'smtp']),
  }),
  sshKeys: (c) => ({ ...c, security: { ...c.security, sshKeysOnly: true } }),
  ups: (c) => ({ ...c, power: { ...c.power, ups: 'one' } }),
  battery: (c, solved) => {
    const next = (runtimeMin: number): Config => withRuntime(c, runtimeMin);
    const min = first([10, 15, 20, 30, 45, 60], (m) => m > leastRuntime(c) && solved(next(m)));
    return min ? next(min) : null;
  },
  subscription: (c) => withBackup(c, { repository: 'enterprise' }),
  adActivation: (c) => ({ ...c, windows: { ...c.windows, activation: 'ad' } }),
  // None named = the management network.
  twoNetworks: (c) => withStorage(c, { twoNetworks: true }),
  oneNetwork: (c) => {
    const storage = { ...c.storage };
    delete storage.twoNetworks;
    return { ...c, storage };
  },
  // Ports somebody arranged are theirs: then it is chosen on the page, which says what goes.
  directStorage: (c) =>
    c.storage.storageTopology === 'full-mesh' || (c.network.portLayout && !wayNow(c))
      ? null
      : withNetworkWay(c, 'direct'),
  /**
   * Each server has a cable of the pair on a switch already: its second one stays away. Not where only
   * the socket is wrong, and not where every server would then hang on the same switch.
   */
  oneCable: (c) => {
    const single = !c.network.switch.redundantSwitches;
    const faces = switchFaces(c, planNetwork(c));
    if (faces.some((f) => f.unfit.some((k) => k.of !== 'server' || k.speed === '10G'))) return null; // prettier-ignore
    const seated = faces.flatMap((f) => f.ports.flatMap((p) => p.cable?.row ?? []));
    const left = faces.flatMap((f) => f.homeless);
    const spare = left.every((k) => k.of === 'server' && k.row && seated.some((r) => r.node === k.row!.node && r.link === k.row!.link)); // prettier-ignore
    if (left.length === 0 || !spare) return null;
    const next = left.reduce((x, k) => withoutCable(x, k.row!.node, k.key.split('/')[1]!, true), c); // prettier-ignore
    const full = new Set(left.map((k) => k.row!.link));
    const reached = new Set(
      switchFaces(next, planNetwork(next)).flatMap((f) =>
        f.cables.some((k) => k.of === 'server' && k.row && full.has(k.row.link)) ? [f.id] : [],
      ),
    );
    return single || reached.size > 1 ? next : null;
  },
  slowerPorts: (c) => withSlowerPorts(c),
  // The sum itself is written by whoever knows the list (engine/guestLoad.ts).
  countGuests: (c) => withCluster(c, { compute: { ...c.cluster.compute, loadFrom: 'guests' } }),
  /** A switch nothing is plugged into is a good one for remote maintenance. */
  maintenanceHere: (c) => {
    const alone = switchFaces(c, planNetwork(c), {}, 'en', true).filter(
      (f) => f.cables.length === 0,
    );
    return alone.length === 1 ? withMaintenance(c, switchIndex(alone[0]!.id)) : null;
  },
  /** A switch nobody has yet comes with the sockets of the servers. */
  switchSockets: (c) => {
    // A card with 25 GbE goes into a slot with 10 GbE, and into no RJ45 port of any speed.
    const lost = (f: SwitchFace) => (f.unfit.length > 0 ? f.unfit : f.homeless);
    const faces = switchFaces(c, planNetwork(c)).filter((f) => lost(f).length > 0 && (f.unfit.length > 0 || slowSlots(f))); // prettier-ignore
    const plugs = new Set(faces.flatMap((f) => lost(f).flatMap((k) => (k.of === 'server' ? (k.plug ?? []) : [])))); // prettier-ignore
    const [plug] = plugs;
    if (!plug || plugs.size > 1 || c.meta.running || faces.some((f) => ownsSwitch(c, switchIndex(f.id)))) return null; // prettier-ignore
    return withSwitchJack(c, faces.map((f) => f.id as SwitchId), plug); // prettier-ignore
  },
  /** SFP+ at the servers, RJ45 at a switch: a module at the server's end of each such cable. */
  serverModules: (c) => {
    const unfit = switchFaces(c, planNetwork(c)).flatMap((f) => f.unfit);
    const fits = unfit.filter((k) => (k.of === 'server' || k.key.startsWith('peer/') || (k.of === 'device' && k.order)) && k.plug === 'sfp' && k.speed === '10G'); // prettier-ignore
    if (fits.length === 0) return null;
    const next = withModules(c, fits);
    return fits.length === unfit.length ? next : null;
  },
  /** One server whose cards take no such module is no reason to give up the way for the others. */
  modulesAndOut: (c, clean) => {
    const next = APPLY.serverModules(c, clean);
    if (!next) return null;
    const faces = switchFaces(next, planNetwork(next));
    const left = faces.flatMap((f) => f.homeless);
    const seated = faces.flatMap((f) => f.ports.flatMap((p) => p.cable?.row ?? []));
    const spare = left.every((k) => k.of === 'server' && k.row && seated.some((r) => r.node === k.row!.node && r.link === k.row!.link)); // prettier-ignore
    if (left.length === 0 || !spare) return null;
    return left.reduce((x, k) => withoutCable(x, k.row!.node, k.key.split('/')[1]!, true), next);
  },
  /** The cables that were left out, where the switches have a port for them by now. */
  cablesBack: (c) => {
    const { noCable } = c.network;
    if (!noCable) return null;
    const homeless = (x: Config) => switchFaces(x, planNetwork(x)).flatMap((f) => f.homeless).length; // prettier-ignore
    const next = withNetwork(c, {});
    Reflect.deleteProperty(next.network, 'noCable');
    return homeless(next) <= homeless(c) ? next : null;
  },
  pairCables: (c) => {
    // Two that cannot act as one have a plain cable: they get another one.
    const plain = linkedPairs(c).find((x) => x.cables === 1 && x.pair.every((i) => i < 2) && !peerPairs(c).some((p) => p.toSorted().join() === x.pair.toSorted().join())); // prettier-ignore
    if (plain) {
      const loops = (x: ProjectConfig) => switchLoop(x, planNetwork(x)) !== null;
      const second = withSecondLink(c, plain.pair);
      return loops(second) ? null : second;
    }
    const rest = { ...c.network.switch };
    delete rest.pairCables;
    return withNetwork(c, { switch: rest });
  },
  /** No port of that speed is left: two slower ones are a bundle, one of each would be a loop. */
  pairSlower: (c) => {
    const plain = linkedPairs(c).find((x) => x.cables === 1 && x.pair.every((i) => i < 2) && !peerPairs(c).some((p) => p.toSorted().join() === x.pair.toSorted().join())); // prettier-ignore
    const loops = (x: ProjectConfig) => switchLoop(x, planNetwork(x)) !== null;
    if (!plain || !loops(withSecondLink(c, plain.pair))) return null;
    const even = withEvenLink(c, plain.pair);
    return even && !loops(even) ? even : null;
  },
  /** Takes out cables between two switches until there is one way, the slowest and the last ones first. */
  oneWay: (c) => {
    const isLoop = (x: ProjectConfig) => switchLoop(x, planNetwork(x)) !== null;
    let next = c;
    while (isLoop(next)) {
      const faces = switchFaces(next, planNetwork(next), {}, 'en', true);
      const speed = (id: string) => NIC_SPEED_GBPS[faces.flatMap((f) => f.cables).find((k) => k.key === id)?.speed ?? '1G']; // prettier-ignore
      const link = plainLinks(next).toReversed().sort((a, b) => speed(a.ends[0]) - speed(b.ends[0]))[0]; // prettier-ignore
      if (!link || !next.switchFaces) return null;
      next = { ...next, switchFaces: withoutItems(next.switchFaces, link.ends) };
    }
    return next === c ? null : next;
  },
  rackLengths: withRackLengths,
  fibre: withFibreForLong,
  adminNetwork: (c) => ({ ...c, security: { ...c.security, adminSources: [] } }),
};

/** The solutions of a check, the usual one first. */
const FIXES: Record<string, readonly FixId[]> = {
  'network.vm-cut-off': ['fastManagement'],
  'storage.san-one-network': ['twoNetworks'],
  'storage.paths-one-bond': ['oneNetwork'],
  'network.pair-one-cable': ['pairCables', 'pairSlower'],
  'network.switch-loop': ['oneWay'],
  'network.cable-too-long': ['fibre', 'rackLengths'],
  'cluster.pve-eol': ['pve9'],
  'quorum.site-loss': ['qdevice', 'qdeviceRoomC', 'managementBoth'],
  'quorum.ha-single-node': ['threeServers', 'haOff'],
  'quorum.two-node-no-qdevice': ['qdevice', 'threeServers'],
  'quorum.even-no-qdevice': ['qdevice'],
  'quorum.qdevice-odd': ['noQdevice'],
  'quorum.qdevice-room': ['qdeviceRoomC'],
  'quorum.qdevice-single-uplink': ['qdeviceBoth'],
  'compute.ram-fit': ['moreRam'],
  'compute.load-list': ['countGuests'],
  'compute.ha-headroom': ['moreRam'],
  'windows.kms-count': ['adActivation'],
  'spof.single-nic': ['corosyncPorts'],
  'corosync.no-dedicated-link': ['autoPorts', 'corosyncPorts'],
  'network.port-layout': ['autoPorts'],
  'network.switch-alone': ['maintenanceHere'],
  'spof.single-uplink': ['cablesBack', 'autoPorts'],
  'corosync.single-link': ['corosyncPorts'],
  'spof.single-switch': ['secondSwitch'],
  'network.oob-none': ['oobSwitch'],
  'network.oob-shared': ['oobSwitch'],
  'network.no-vlan': ['vlans'],
  'network.switches-apart': ['switchLink'],
  'network.vlan-mixed': ['vlans'],
  'network.storage-behind': ['fastStorage'],
  'corosync.busy-link': ['autoPorts'],
  'network.collision': ['freeVlans', 'shareNetworks'],
  'network.dedicated-storage-ports': ['storagePorts', 'directStorage'],
  'network.switch-ports': [
    'switchSockets',
    'serverModules',
    'modulesAndOut',
    'directStorage',
    'slowerPorts',
    'oneCable',
  ],
  'network.slow-links': ['fasterPorts', 'storagePorts'],
  'network.lacp-unsupported': ['lacp'],
  'network.mlag-without-lacp': ['lacp'],
  'network.sdn-for-cluster': ['sdn'],
  'sdn.vlan-switch': ['vlans'],
  'network.vlan-aware-without-8021q': ['vlans'],
  'ceph.min-nodes': ['threeServers', 'fourthServer', 'replication'],
  'ceph.network-speed': ['fasterPorts', 'storagePorts'],
  'ceph.dedicated-network': ['storagePorts', 'directStorage'],
  'ceph.replicas': ['threeCopies'],
  'ceph.capacity': ['moreOsds'],
  'ceph.osd-count': ['moreOsds'],
  'ceph.media': ['ssdMedia'],
  'ceph.consumer-ssd': ['enterpriseSsd', 'replication'],
  'storage.zfs-hdd': ['ssdMedia'],
  'storage.consumer-zfs': ['enterpriseSsd'],
  'storage.consumer-boot': ['enterpriseBoot'],
  'storage.zfs-hw-raid': ['ownDisks', 'bootMirror'],
  'storage.local-ha': ['replication', 'haOff'],
  'storage.local-single': ['replication'],
  'storage.capacity': ['moreDisks'],
  'storage.multipath': ['twoPaths'],
  'storage.metro-witness': ['witness'],
  'storage.metro-paths': ['twoPaths'],
  'storage.nvme-speed': ['fasterPorts', 'storagePorts'],
  'storage.roce-shared-link': ['storagePorts'],
  'storage.roce-rdma': ['rdma'],
  'storage.shared-storage-link': ['storagePorts'],
  'storage.shared-single-uplink': ['storageBoth'],
  'spof.boot-disk': ['bootMirror'],
  'spof.router-one-switch': ['firewallBoth'],
  'storage.sites-ceph': ['replication'],
  'mesh.routing-mode': ['frr'],
  'backup.none': ['pbs', 'otherBackup'],
  'backup.pbs-in-cluster': ['pbsOwn'],
  'backup.no-offsite': ['offsite'],
  'backup.offsite-building': ['offsiteOutside'],
  'backup.single-uplink': ['backupBoth'],
  'backup.slow-line': ['fastManagement'],
  'backup.short-retention': ['retention'],
  'backup.datastore-size': ['datastore'],
  'backup.unencrypted': ['encrypt'],
  'operations.no-alerts': ['mail'],
  'operations.ceph-alerts': ['mail'],
  'operations.no-subscription': ['subscription'],
  'security.wide-sources': ['adminNetwork'],
  'security.ssh-passwords': ['sshKeys'],
  'power.no-ups': ['ups'],
  'power.short-runtime': ['battery'],
};
export const fixableRules = (): string[] => Object.keys(FIXES);

export interface Fix {
  id: FixId;
  config: ProjectConfig;
  /** From and to, for one that is a larger number. */
  count: [number, number] | null;
  score: { from: number; to: number };
  /** What is left of the finding: a milder one, or nothing. */
  left: Finding['severity'] | null;
  /** Other findings that go too, and what is new; the worst first. */
  solved: Finding[];
  added: Finding[];
  /** Parts to buy, and those no longer needed. */
  buy: { count: number; item: string }[];
  spare: { count: number; item: string }[];
  /** Proxmox subscriptions, EUR a year. */
  perYear: { from: number; to: number };
  /** With the prices that are entered, and how many of the lines then have none; null = no prices. */
  once: {
    from: number;
    to: number;
    missing: number;
    /** Lines without a price as it is now. */ before: number;
    currency: Currency;
  } | null;
  /** On a cluster that runs, it is work on the servers: a change is planned. */
  asChange: boolean;
}

const RANK = { critical: 2, warning: 1, info: 0 } as const;

function onceOf(before: Config, after: Config, locale: Locale): Fix['once'] {
  if (before.meta.running || !before.order?.prices) return null;
  const [a, b] = [before, after].map((c) =>
    budget(c, billOfMaterials(c, planNetwork(c), locale, { prices: false })),
  );
  return {
    from: a!.onceTotal,
    to: b!.onceTotal,
    missing: b!.missing.length,
    before: a!.missing.length,
    currency: b!.currency,
  };
}

/** What solves a finding in this project, with everything that comes of it. */
export function fixesFor(project: ProjectData, finding: Finding, locale: Locale = 'en'): Fix[] {
  const ids = finding.live ? undefined : FIXES[finding.ruleId];
  if (!ids) return [];
  const { config } = project;
  const check = (c: Config): Evaluation => checkOf({ ...project, config: c }, locale);
  const still = (e: Evaluation) => e.findings.find((f) => f.ruleId === finding.ruleId);
  const better = (e: Evaluation) => {
    const left = still(e);
    return !left || RANK[left.severity] < RANK[finding.severity];
  };
  const was = check(config);
  const had = new Map(was.findings.map((f) => [f.ruleId, f]));
  /** By what it is: the same switch on another line of the list is not one more and one less. */
  const parts = (c: Config) => {
    const out = new Map<string, { count: number; item: string }>();
    const lines = billOfMaterials(c, planNetwork(c), locale, { prices: false });
    for (const { count, item: name, ports } of c.meta.running ? lines : toOrder(lines)) {
      // A switch with other sockets is another one.
      const item = ports ? `${name} (${ports})` : name;
      out.set(item, { item, count: count + (out.get(item)?.count ?? 0) });
    }
    return out;
  };

  const newOnes = (e: Evaluation) =>
    e.findings.filter(
      (f) =>
        f.ruleId !== finding.ruleId &&
        (!had.has(f.ruleId) || RANK[f.severity] > RANK[had.get(f.ruleId)!.severity]),
    );
  /** Solved without another problem in its place. */
  const clean = (c: Config) => {
    const e = check(c);
    return better(e) && newOnes(e).every((f) => f.severity === 'info');
  };

  return ids.flatMap((id): Fix[] => {
    // Ceph on three servers works: another storage is no answer to what it cannot do.
    if (finding.ruleId === 'ceph.min-nodes' && id === 'replication' && config.cluster.nodeCount > 2)
      return [];
    const made = APPLY[id](config, clean) ?? APPLY[id](config, (c) => better(check(c)));
    const next = made && withGuestLoad(made, project.guests, project.servers, project.moves);
    if (!next || !ProjectConfigSchema.safeParse(next).success) return [];
    const now = check(next);
    const added = newOnes(now);
    if (!better(now) || added.some((f) => f.severity === 'critical')) return [];
    let asChange = false;
    if (isInUse(project)) {
      // Work without steps in StrataProx, or none at all: then it would only say that it is so.
      const { items, unplanned } = diffProjects(config, next);
      if (items.length === 0 || unplanned.length > 0) return [];
      asChange = true;
    }
    const [before, after] = [parts(config), parts(next)];
    const more = (a: typeof before, b: typeof before) =>
      [...b].flatMap(([key, l]) => {
        const count = l.count - (a.get(key)?.count ?? 0);
        return count > 0 ? [{ count, item: l.item }] : [];
      });
    const left = new Set(now.findings.map((f) => f.ruleId));
    return [
      {
        id,
        config: next,
        count: isCounted(id) ? [COUNTS[id](config), COUNTS[id](next)] : null,
        score: { from: was.score, to: now.score },
        left: still(now)?.severity ?? null,
        solved: was.findings.filter((f) => f.ruleId !== finding.ruleId && !left.has(f.ruleId)),
        added,
        buy: more(before, after),
        spare: more(after, before),
        perYear: { from: licensing(config).perYear, to: licensing(next).perYear },
        once: onceOf(config, next, locale),
        asChange,
      },
    ];
  });
}

/** Whether a check has solutions at all, before looking whether one fits. */
export const mayHaveFix = (f: Pick<Finding, 'ruleId' | 'live'>): boolean =>
  !f.live && FIXES[f.ruleId] !== undefined;
