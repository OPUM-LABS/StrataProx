// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { managementOnBoth } from '../engine/portPlan.ts';
import { evaluate } from '../engine/rulesEngine.ts';
import { createDefaultConfig } from './defaults.ts';
import type { ProjectConfig, ProjectData, RiskAcceptance } from './schema.ts';

/**
 * Sample projects: realistic starting points that show what the planner does. Each one
 * is built from the defaults, so new schema fields are picked up automatically.
 *
 * Samples follow the recommendations: they raise no warnings or critical findings. A
 * deliberate deviation is recorded as an accepted risk with its reason (`accept`).
 */

export interface Sample {
  id: string;
  title: string;
  description: string;
  tags: string[];
  build: (now?: Date) => ProjectData;
}

type Patch = (c: ProjectConfig) => void;

/** A sample shows the usual ports; whoever has much data decides this for themselves. */
const SLOW_RESTORE =
  'The nightly backup copies only what has changed. After a total loss, the most important VMs come back first.';

function sample(
  id: string,
  title: string,
  description: string,
  tags: string[],
  patch: Patch,
  /** Rule id → reason, for findings the sample deliberately accepts. */
  accept: Record<string, string> = {},
): Sample {
  return {
    id,
    title,
    description,
    tags,
    build: (now = new Date()) => {
      const config = createDefaultConfig(now);
      config.meta.name = title;
      // All answered, unlike a new project, so it is rated from the start (lib/untouched.ts).
      config.meta.updatedAt = new Date(now.getTime() + 1000).toISOString();
      // Samples show good practice: named admins rather than root alone.
      config.security.admins = ['alice', 'bob'];
      // Ceph and ZFS need them, and a supplier has to read it.
      config.storage.dataSsd = 'enterprise';
      config.storage.bootSsd = 'enterprise';
      config.security.sshKeysOnly = true;
      config.notifications.mailto = 'admin@example.com';
      // A finished sample asks nothing: its addresses are meant to be so.
      config.meta.confirmed = ['addresses', 'rack'];
      config.network.jacks = { servers: 'sfp' };
      config.meta.confirmed.push('asOne');
      config.backup.pbsAddress = '10.10.10.9';
      patch(config);
      if (config.backup.repository === 'no-subscription')
        config.meta.confirmed.push('subscription');
      const riskAcceptances: Record<string, RiskAcceptance> = {};
      for (const f of evaluate(config).findings) {
        const reason = accept[f.ruleId];
        if (reason)
          riskAcceptances[f.ruleId] = {
            reason,
            acceptedAt: now.toISOString(),
            fingerprint: f.fingerprint,
          };
      }
      return { config, riskAcceptances, checklistState: {}, servers: {}, guests: [] };
    },
  };
}

export const SAMPLES: Sample[] = [
  sample(
    'ceph-3-node',
    '3-server Ceph cluster',
    'Hyper-converged HA cluster with 12 NVMe OSDs, redundant switches, LACP bonds and separate Ceph public and cluster networks.',
    ['Ceph', 'HA', 'MLAG'],
    (c) => {
      c.cluster.clusterName = 'pve-ceph';
      c.cluster.compute = {
        coresPerSocket: 32,
        socketsPerNode: 1,
        ramPerNodeGb: 384,
        plannedVcpu: 192,
        plannedRamGb: 500,
      };
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '25G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.dedicatedStorageNetwork = true;
      c.storage.ceph = {
        osdsPerNode: 4,
        osdSizeTb: 3.84,
        media: 'nvme',
        replicas: 3,
        plannedDataTb: 8,
      };
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 30;
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
  ),
  sample(
    'zfs-3-node',
    '3-server cluster with ZFS replication',
    'HA without shared storage: every server keeps its VMs on mirrored SSDs and replicates them to another one over a 10 GbE network of its own. A failover loses the changes since the last replication.',
    ['ZFS', 'Replication', 'HA'],
    (c) => {
      c.cluster.clusterName = 'pve-zfs';
      c.cluster.compute = {
        coresPerSocket: 16,
        socketsPerNode: 1,
        ramPerNodeGb: 256,
        plannedVcpu: 80,
        plannedRamGb: 300,
      };
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '10G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.primary = 'zfs-replication';
      c.storage.zfs = { ...c.storage.zfs, disksPerNode: 6, diskSizeTb: 3.84, layout: 'mirror' };
      c.storage.plannedDataTb = 6;
      c.storage.dedicatedStorageNetwork = true;
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 24;
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
  ),
  sample(
    'homelab-2-node',
    '2-server homelab + QDevice',
    'Two small hosts with ZFS replication and mirrored boot disks, HA thanks to a QDevice on the backup server, a separate Corosync link, two switches and an offsite backup copy.',
    ['ZFS', 'QDevice', 'Homelab'],
    (c) => {
      c.cluster.nodeCount = 2;
      c.meta.purpose = 'homelab';
      c.cluster.clusterName = 'homelab';
      c.cluster.compute = {
        coresPerSocket: 8,
        socketsPerNode: 1,
        ramPerNodeGb: 64,
        plannedVcpu: 24,
        plannedRamGb: 40,
      };
      c.cluster.qdevice = 'available';
      c.cluster.qdeviceAddress = '10.10.10.5';
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '2.5G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.network.jumboFramesStorage = false;
      c.storage.primary = 'zfs-replication';
      c.storage.zfs = { ...c.storage.zfs, disksPerNode: 2, media: 'nvme' };
      c.storage.plannedDataTb = 1;
      c.storage.bootDisk = 'zfs-mirror';
      c.storage.dataSsd = 'consumer';
      c.storage.bootSsd = 'consumer';
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 4;
      c.backup.repository = 'no-subscription';
    },
    {
      'storage.consumer-zfs': 'Few writes; wear checked monthly.',
    },
  ),
  sample(
    'mesh-3-node',
    '3-server Ceph full mesh (FRR)',
    'Switchless 25 GbE full mesh for Ceph with FRR OpenFabric; only the 1 GbE ports go to a switch.',
    ['Ceph', 'Full mesh', 'FRR'],
    (c) => {
      c.cluster.clusterName = 'pve-mesh';
      c.cluster.compute = {
        coresPerSocket: 16,
        socketsPerNode: 1,
        ramPerNodeGb: 256,
        plannedVcpu: 80,
        plannedRamGb: 300,
      };
      c.network.nicGroups = [
        // Two of them keep Corosync away from the guests.
        { count: 4, speed: '1G' },
        { count: 2, speed: '25G' },
      ];
      c.storage.storageTopology = 'full-mesh';
      c.storage.meshMode = 'frr-openfabric';
      c.storage.dedicatedStorageNetwork = true;
      c.storage.ceph = {
        osdsPerNode: 4,
        osdSizeTb: 1.92,
        media: 'ssd',
        replicas: 3,
        plannedDataTb: 4,
      };
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 16;
    },
  ),
  sample(
    'san-4-node',
    '4-server cluster with iSCSI SAN',
    'Existing dual-controller SAN via iSCSI multipath with shared LVM, QDevice for the even node count, PBS plus Veeam.',
    ['SAN', 'iSCSI', 'Veeam'],
    (c) => {
      c.cluster.nodeCount = 4;
      c.cluster.clusterName = 'pve-san';
      c.cluster.compute = {
        coresPerSocket: 24,
        socketsPerNode: 1,
        ramPerNodeGb: 512,
        plannedVcpu: 160,
        plannedRamGb: 700,
      };
      c.cluster.qdevice = 'available';
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '10G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.primary = 'shared-block';
      c.storage.sharedCapacityTb = 20;
      c.storage.plannedDataTb = 12;
      c.storage.sharedBlockProtocol = 'iscsi';
      c.storage.multipathPaths = 2;
      c.storage.dedicatedStorageNetwork = true;
      c.backup.solution = 'pbs+veeam';
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 40;
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
    {
      'backup.slow-line': SLOW_RESTORE,
      'spof.nas':
        'Dual-controller SAN with redundant power, connected over two independent fabrics.',
    },
  ),
  sample(
    'nas-3-node',
    '3-server cluster with NFS NAS',
    'HA with the VMs on a NAS with two controllers, reached over a 10 GbE storage network of its own on two switches. Simple to run; the NAS is the one part everything depends on.',
    ['NAS', 'NFS', 'HA'],
    (c) => {
      c.cluster.clusterName = 'pve-nas';
      c.cluster.compute = {
        coresPerSocket: 16,
        socketsPerNode: 1,
        ramPerNodeGb: 256,
        plannedVcpu: 80,
        plannedRamGb: 300,
      };
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '10G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.primary = 'shared-file';
      c.storage.sharedFileProtocol = 'nfs';
      c.storage.sharedCapacityTb = 20;
      c.storage.plannedDataTb = 10;
      c.storage.dedicatedStorageNetwork = true;
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 36;
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
    {
      'backup.slow-line': SLOW_RESTORE,
      'spof.nas':
        'NAS with two controllers and redundant power, connected to both switches; backups are on a separate server.',
    },
  ),
  sample(
    'metro-4-node',
    '4-server cluster across two rooms',
    'Two servers, a switch and a SAN array in each room; the arrays mirror each other and the QDevice stands in a third room. If either room fails, the other one carries on.',
    ['Two rooms', 'SAN', 'QDevice'],
    (c) => {
      c.cluster.nodeCount = 4;
      c.cluster.clusterName = 'pve-metro';
      c.cluster.qdevice = 'available';
      c.cluster.compute = {
        coresPerSocket: 24,
        socketsPerNode: 1,
        ramPerNodeGb: 512,
        plannedVcpu: 160,
        plannedRamGb: 700,
      };
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '25G' },
      ];
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.primary = 'shared-block';
      c.storage.sharedBlockProtocol = 'iscsi';
      c.storage.sanMirror = { mode: 'metro', vendor: 'other', witness: true };
      c.storage.multipathPaths = 2;
      c.storage.sharedCapacityTb = 30;
      c.storage.plannedDataTb = 15;
      c.storage.dedicatedStorageNetwork = true;
      c.rooms = {
        ...c.rooms,
        servers: ['a', 'a', 'b', 'b'],
        switches: ['a', 'b'],
        storage: 'a',
        backup: 'b',
        qdevice: 'c',
        between: { way: 'direct', fibres: 0 },
        distanceM: 60,
      };
      c.order = { cables: { qdevice: { lengthM: 80 } } };
      c.security.syslogServer = '10.10.10.8';
      c.security.certificate = 'custom';
      c.backup.offsiteCopy = true;
      c.backup.pbsDiskTb = 50;
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
      // Else the QDevice would be out of reach when room B fails.
      Object.assign(c, managementOnBoth(c));
    },
    { 'backup.slow-line': SLOW_RESTORE },
  ),
  sample(
    'standalone',
    'Single host',
    'One Proxmox VE host with a ZFS mirror and backups to a remote Proxmox Backup Server.',
    ['Standalone', 'ZFS'],
    (c) => {
      c.cluster.deployment = 'standalone';
      c.cluster.nodeCount = 1;
      c.cluster.haRequired = false;
      c.cluster.compute = {
        coresPerSocket: 8,
        socketsPerNode: 1,
        ramPerNodeGb: 64,
        plannedVcpu: 16,
        plannedRamGb: 40,
      };
      c.network.nicGroups = [{ count: 2, speed: '1G' }];
      c.network.stack = 'linux';
      c.network.switch = {
        ...c.network.switch,
        vlan8021q: true,
        lacp8023ad: true,
        redundantSwitches: true,
      };
      c.storage.primary = 'zfs-replication';
      c.storage.zfs = { ...c.storage.zfs, place: 'system', systemDiskTb: 1.92 };
      c.storage.plannedDataTb = 1;
      c.backup.pbsPlacement = 'remote';
      c.backup.pbsDiskTb = 4;
      c.backup.pbsAddress = '192.0.2.9';
      c.backup.repository = 'no-subscription';
    },
  ),
];
