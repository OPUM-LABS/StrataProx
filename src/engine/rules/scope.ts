// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { linkedPairs } from '../peerFailure.ts';
import { isRouterDevice, routerOf } from '../../model/router.ts';
import { upsForServers, upsRooms } from '../../model/ups.ts';
import { planNetwork } from '../networkGenerator.ts';
import { roomWatts } from '../power.ts';
import { designDevices } from '../rackPlan.ts';
import { storageTargets } from '../../model/backupTargets.ts';
import { roomForBackups } from '../storageBackups.ts';
import { passthroughServers } from '../../model/hardware.ts';
import { hasCeph, planStorages } from '../../model/extraStorage.ts';
import { isMetro, isNvme, isTwoSites, qdeviceRoom, type Derived } from '../../model/derive.ts';
import { dedicatedStorageInEffect, pathedSans, twoStorageNetworks } from '../../model/inactive.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { backupDataTb } from '../backupSize.ts';
import { channelsOf } from '../notifications.ts';
import { storageCapacity } from '../storageCapacity.ts';
import { switchCount } from '../switchFailure.ts';
import { networkSwitches } from '../../model/switches.ts';

/**
 * What a check that found nothing is worth: it only counts as passed where it applies and had
 * what it needs. A plan without a SAN has no well-connected SAN, and guests nobody gave any RAM
 * do not fit anywhere yet. Pure.
 */

type Applies = (c: ProjectConfig, d: Derived) => boolean;

const cluster: Applies = (_, d) => d.isCluster;
const ha: Applies = (c, d) => d.isCluster && c.cluster.haRequired;
const qdevice: Applies = (_, d) => d.hasQDevice;
const ceph: Applies = (c) => hasCeph(c);
const mesh: Applies = (_, d) => d.isFullMesh;
const pbs: Applies = (_, d) => d.usesPbs;
const sdn: Applies = (c) => c.network.stack === 'sdn';
const twoRooms: Applies = (c) => isTwoSites(c);
const san: Applies = (c) => planStorages(c).some((p) => p.kind === 'shared-block');
const shared: Applies = (c) =>
  planStorages(c).some((p) => p.kind === 'shared-block' || p.kind === 'shared-file');
const zfs: Applies = (c) => planStorages(c).some((p) => p.kind === 'local-zfs');
const replicated: Applies = (c, d) => d.isCluster && c.storage.primary === 'zfs-replication';
const metro: Applies = (c) => isMetro(c.storage);
const nvme: Applies = (c) =>
  c.storage.primary === 'shared-block' && isNvme(c.storage.sharedBlockProtocol);
const extras: Applies = (c) => c.storage.extra.length > 0;
const twoSwitches: Applies = (c) => switchCount(c) > 1;
const windows: Applies = (c) => c.windows.vms > 0;
const both =
  (...all: Applies[]): Applies =>
  (c, d) =>
    all.every((f) => f(c, d));

const vmRouter = (c: ProjectConfig): boolean => {
  const router = routerOf(c);
  return router !== null && !isRouterDevice(router);
};

/** By rule; one that is not named always applies. */
const APPLIES: Record<string, Applies> = {
  'quorum.site-loss': twoRooms,
  'quorum.ha-single-node': (c) => c.cluster.haRequired,
  'quorum.two-node-no-qdevice': (_, d) => d.isCluster && d.nodeCount === 2,
  'quorum.even-no-qdevice': (_, d) => d.isCluster && d.nodeCount > 2 && d.nodeCount % 2 === 0,
  'quorum.qdevice-odd': qdevice,
  'quorum.qdevice-room': (c, d) => d.hasQDevice && isTwoSites(c) && Boolean(qdeviceRoom(c)),
  'quorum.qdevice-placement': qdevice,
  'quorum.qdevice-single-uplink': both(qdevice, twoSwitches),
  'quorum.large-cluster': cluster,
  'compute.ha-headroom': ha,
  'compute.room-headroom': both(ha, twoRooms),
  'windows.kms-count': windows,
  'windows.edition': windows,
  'windows.after-failure': both(windows, cluster),
  'corosync.no-dedicated-link': cluster,
  'corosync.single-link': cluster,
  'spof.single-uplink': twoSwitches,
  'network.management-one-switch': twoSwitches,
  'network.switch-more-ports': (c) => c.network.switch.drawn !== undefined,
  'network.vm-cut-off': (c, d) => (d.usesPbs && c.backup.pbsPlacement === 'vm') || vmRouter(c),
  'backup.vm-space': (c, d) =>
    d.usesPbs && c.backup.pbsPlacement === 'vm' && c.backup.pbsDiskTb > 0,
  'network.switch-vlan': (c) => c.network.switch.own !== undefined,
  'network.slow-switch-ports': (c) => c.switchFaces !== undefined,
  'network.switches-apart': (c) => networkSwitches(c).length > 1,
  'network.plugged-nowhere': (c) => (c.switchFaces?.own ?? []).length > 0,
  'network.vlan-mixed': (c) => c.network.switch.own !== undefined,
  'network.bridge-port': (c) => (c.network.bridges ?? []).length > 0,
  'corosync.busy-link': cluster,
  'network.router-port': (c) => planNetwork(c).links.some((l) => l.to),
  'network.router-many': (c) => c.network.router?.kind === 'router',
  'network.plain-together': (c) => c.network.switch.vlan8021q,
  'network.slow-migration': cluster,
  'network.switch-alone': (c) => networkSwitches(c).length > 2,
  'network.dedicated-storage-ports': (c) => dedicatedStorageInEffect(c),
  'network.lacp-unsupported': twoSwitches,
  'network.mlag-without-lacp': twoSwitches,
  'network.sdn': sdn,
  'network.sdn-for-cluster': cluster,
  'sdn.config': sdn,
  'sdn.overlap': sdn,
  'sdn.vlan-switch': sdn,
  'sdn.slow-tunnels': sdn,
  'network.nic-names': (c) => c.network.nicGroups.some((g) => (g.names ?? []).some(Boolean)),
  'ceph.min-nodes': ceph,
  'ceph.network-speed': ceph,
  'ceph.dedicated-network': ceph,
  'ceph.replicas': ceph,
  'ceph.capacity': ceph,
  'ceph.osd-count': ceph,
  'ceph.uneven': ceph,
  'ceph.media': ceph,
  'ceph.hardware': ceph,
  'ceph.consumer-ssd': ceph,
  'storage.zfs-hdd': zfs,
  'storage.consumer-zfs': zfs,
  'storage.zfs-replication-standalone': (c) => c.storage.primary === 'zfs-replication',
  'storage.zfs-replication-rpo': replicated,
  'storage.zfs-replication-scale': replicated,
  'storage.zfs-hw-raid': zfs,
  'storage.local-ha': ha,
  // With HA, storage.local-ha says it.
  'storage.local-single': (c, d) => d.isCluster && !c.cluster.haRequired,
  'storage.local-zfs-boot': zfs,
  'storage.guest-data': (c) => c.meta.running !== true,
  'storage.capacity': (c) =>
    c.storage.primary !== 'ceph' || c.storage.extra.some((e) => e.kind !== 'ceph' && e.dataTb),
  'storage.multipath': san,
  'storage.san-one-network': (c) => pathedSans(c).length > 0,
  'storage.paths-one-bond': (c) => twoStorageNetworks(c),
  'network.pair-one-cable': (c) => linkedPairs(c).length > 0,
  'network.switch-loop': (c) => networkSwitches(c).length > 1,
  'network.time-server-here': (c) => (c.network.addressing.timeServers ?? []).length > 0,
  'network.storage-beside': (c) =>
    planStorages(c).some((p) => p.kind === 'shared-file' || p.kind === 'shared-block'),
  'storage.shared-lvm': san,
  'spof.nas': shared,
  'mesh.port-count': mesh,
  'mesh.unlike-ports': mesh,
  'mesh.node-count': mesh,
  'mesh.routing-mode': mesh,
  'mesh.corosync': mesh,
  'storage.roce-rdma': nvme,
  'storage.sites-single-array': both(twoRooms, (c) => c.storage.primary.startsWith('shared-')),
  'storage.sites-sas': both(twoRooms, san),
  'storage.sites-ceph': both(twoRooms, ceph),
  'storage.extra-id': extras,
  'storage.extra-ceph': extras,
  'storage.extra-local-ha': both(ha, extras),
  'storage.shared-storage-link': both(shared, (c) => !c.network.storageApart),
  // Without any there is no switch for it to have.
  'network.oob-shared': (c) => c.network.oob.placement !== 'none',
  'storage.shared-single-uplink': both(shared, twoSwitches),
  'storage.metro-witness': metro,
  'storage.metro-paths': metro,
  'storage.nvme-speed': nvme,
  'storage.roce-shared-link': nvme,
  'backup.same-storage': (_, d) => d.hasBackup,
  'backup.pbs-in-cluster': pbs,
  'backup.no-offsite': (_, d) => d.hasBackup,
  'backup.offsite-building': (c, d) => d.hasBackup && c.backup.offsiteCopy,
  'backup.slow-line': (c, d) => d.hasBackup && !d.onlyStorage && c.backup.pbsPlacement !== 'remote',
  'backup.single-uplink': (c, d) => (d.usesPbs || d.usesVeeam) && switchCount(c) > 1,
  'backup.veeam': (_, d) => d.usesVeeam,
  'backup.short-retention': pbs,
  'backup.datastore-size': pbs,
  'backup.unencrypted': pbs,
  'backup.storage-size': (c, d) =>
    storageTargets(c).length > 0 ||
    // Without a size of its own the copy is as large as the first one.
    (d.usesPbs && c.backup.offsiteCopy && (c.backup.offsiteDiskTb ?? 0) > 0),
  'backup.night': pbs,
  'operations.gpu-ha': (c) => passthroughServers(c).length > 0,
  'operations.gpu-iommu': (c) => passthroughServers(c).length > 0,
  'operations.nested-virt': (c) => c.backup.features.nestedVirt,
  'operations.ceph-alerts': (c) => hasCeph(c) && channelsOf(c).length > 0,
  'security.wide-sources': (c) => c.security.adminSources.length > 0,
  'security.acme-domain': (c) => c.security.certificate === 'acme',
  'migration.vsan': (c) => c.migration.source === 'vmware',
  'rooms.rack-full': (c) => c.racks !== undefined && c.racks.use !== 'none',
  'power.short-runtime': (c) => c.power.ups !== 'none',
  // Without a size of its own it is always as large as it has to be.
  'power.ups-small': (c) => upsRooms(c).some((r) => r.units.some((u) => u.va !== null)),
  'power.ups-idle': (c) => upsRooms(c).length > 0,
  'power.room-without-ups': (c) =>
    c.power.ups !== 'none' && new Set(designDevices(c).map((d) => d.room)).size > 1,
};

type Missing = (c: ProjectConfig) => string | null;
const ram: Missing = ({ cluster: { compute: c } }) =>
  c.ramPerNodeGb === 0
    ? 'cluster.compute.ramPerNodeGb'
    : c.plannedRamGb === 0
      ? 'cluster.compute.plannedRamGb'
      : null;

const mailTo: Missing = (c) =>
  channelsOf(c).includes('smtp') && !c.notifications.mailto ? 'notifications.mailto' : null;

/** The field a check would need and nobody has filled in; null = it had all it needs. */
const NEEDS: Record<string, Missing> = {
  // A way that leads nowhere reports nothing.
  'operations.no-alerts': mailTo,
  'operations.ceph-alerts': mailTo,
  'compute.ram-fit': ram,
  'compute.ha-headroom': ram,
  'compute.room-headroom': ram,
  'compute.vcpu-ratio': ({ cluster: { compute: c } }) =>
    c.coresPerSocket === 0
      ? 'cluster.compute.coresPerSocket'
      : c.plannedVcpu === 0
        ? 'cluster.compute.plannedVcpu'
        : null,
  'ceph.capacity': (c) =>
    c.storage.ceph.plannedDataTb === 0 ? 'storage.ceph.plannedDataTb' : null,
  'storage.capacity': (c) =>
    c.storage.primary === 'ceph'
      ? null
      : c.storage.plannedDataTb === 0
        ? 'storage.plannedDataTb'
        : storageCapacity(c) === null
          ? c.storage.primary === 'local'
            ? 'storage.local.sizeTb'
            : c.storage.primary === 'zfs-replication'
              ? 'storage.zfs.systemDiskTb'
              : 'storage.sharedCapacityTb'
          : null,
  'backup.datastore-size': (c) =>
    c.backup.pbsDiskTb === 0
      ? 'backup.pbsDiskTb'
      : backupDataTb(c) === null
        ? 'backup.dataTb'
        : null,
  // Without a size there is nothing to compare; the card of the target asks for it.
  'backup.storage-size': (c) =>
    storageTargets(c).some((p) => roomForBackups(c, p.id) === 0) ? 'backup.solution' : null,
  'power.short-runtime': (c) =>
    upsForServers(c).some((r) => roomWatts(c, r.room) === null) ? 'power.serverWatts' : null,
  'power.ups-small': (c) =>
    upsRooms(c).some((r) => roomWatts(c, r.room) === null) ? 'power.serverWatts' : null,
  'network.switch-ports': (c) =>
    !c.switchFaces && c.network.switch.portsPerSwitch === 0
      ? 'network.switch.portsPerSwitch'
      : null,
};

/** What a check that found nothing means: `fine`, `off` = not for this plan, else what it lacks. */
export function worthOf(
  id: string,
  config: ProjectConfig,
  d: Derived,
): 'fine' | 'off' | { field: string } {
  if (APPLIES[id]?.(config, d) === false) return 'off';
  const field = NEEDS[id]?.(config);
  return field ? { field } : 'fine';
}

/** For the tests: each has to be a rule. */
export const SCOPED_RULES = [...new Set([...Object.keys(APPLIES), ...Object.keys(NEEDS)])];
