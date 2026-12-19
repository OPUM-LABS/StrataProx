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
      // Samples show good practice: named admins rather than root alone.
      config.security.admins = ['alice', 'bob'];
      patch(config);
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
      return { config, riskAcceptances, checklistState: {}, servers: {} };
    },
  };
}

export const SAMPLES: Sample[] = [
  sample(
    'ceph-3-node',
    '3-node Ceph cluster',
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
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
  ),
  sample(
    'homelab-2-node',
    '2-node homelab + QDevice',
    'Two small hosts with ZFS replication and mirrored boot disks, HA thanks to a QDevice on the backup server, a separate Corosync link, two switches and an offsite backup copy.',
    ['ZFS', 'QDevice', 'Homelab'],
    (c) => {
      c.cluster.nodeCount = 2;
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
      c.backup.offsiteCopy = true;
      c.backup.repository = 'no-subscription';
    },
  ),
  sample(
    'mesh-3-node',
    '3-node Ceph full mesh (FRR)',
    'Switchless 25 GbE full mesh for Ceph with FRR OpenFabric; only the 1 GbE ports go to a switch.',
    ['Ceph', 'Full mesh', 'FRR'],
    (c) => {
      c.cluster.clusterName = 'pve-mesh';
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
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
        plannedDataTb: 0,
      };
      c.backup.offsiteCopy = true;
    },
  ),
  sample(
    'san-4-node',
    '4-node cluster with iSCSI SAN',
    'Existing dual-controller SAN via iSCSI multipath with shared LVM, QDevice for the even node count, PBS plus Veeam.',
    ['SAN', 'iSCSI', 'Veeam'],
    (c) => {
      c.cluster.nodeCount = 4;
      c.cluster.clusterName = 'pve-san';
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
      c.backup.repository = 'enterprise';
      c.backup.pbsSubscription = 'community';
    },
    {
      'spof.nas':
        'Dual-controller SAN with redundant power, connected over two independent fabrics.',
    },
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
      c.backup.pbsPlacement = 'remote';
      c.backup.repository = 'no-subscription';
    },
  ),
];
