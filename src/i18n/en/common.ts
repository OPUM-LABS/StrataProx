import type {
  BackupSolution,
  MeshMode,
  PrimaryStorage,
  ProjectConfig,
  TrafficRole,
} from '../../model/schema.ts';

/** Words and labels used across the app. */
export const common = {
  language: 'Language',
  none: 'none',
  yes: 'Yes',
  no: 'No',
  /**
   * Translates a validation message produced by the schema or a parser (those stay English,
   * because they also validate imported files). English shows it unchanged.
   */
  /** Localises the decimal point of an already formatted number such as `1.92 TB`. */
  num: (formatted: string): string => formatted,
  validationError: (message: string): string => message,
  steps: {
    cluster: { title: 'Cluster & Compute', summary: 'Nodes, HA and quorum' },
    network: { title: 'Networking', summary: 'NICs, switches and VLANs' },
    storage: { title: 'Storage', summary: 'Primary storage and boot disks' },
    backup: { title: 'Backup & Operations', summary: 'Backups, repos and features' },
  },
  stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
  viewDeploymentPlan: 'View deployment plan',
  /** Labels for enum values (mirrors src/model/labels.ts, which the exports keep in English). */
  labels: {
    trafficRole: {
      management: 'Management',
      corosync0: 'Corosync link0',
      corosync1: 'Corosync link1',
      vm: 'VM traffic',
      storage: 'Storage',
      cephPublic: 'Ceph public',
      cephCluster: 'Ceph cluster',
      migration: 'Migration',
      backup: 'Backup',
    } satisfies Record<TrafficRole, string>,
    primaryStorage: {
      'zfs-replication': 'Local ZFS + Replication',
      ceph: 'Ceph (hyper-converged)',
      'shared-block': 'Shared block storage (SAN)',
      'shared-file': 'Shared file storage (NAS)',
    } satisfies Record<PrimaryStorage, string>,
    meshMode: {
      'frr-openfabric': 'FRR OpenFabric',
      'frr-ospf': 'FRR OSPF',
      'routed-simple': 'Routed (simple)',
      'broadcast-bond': 'Broadcast bond',
    } satisfies Record<MeshMode, string>,
    backupSolution: {
      none: 'None',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam Backup & Replication',
      'pbs+veeam': 'PBS + Veeam',
    } satisfies Record<BackupSolution, string>,
    pbsPlacement: {
      dedicated: 'Dedicated physical server',
      vm: 'VM inside this cluster',
      remote: 'Remote / offsite',
    } satisfies Record<ProjectConfig['backup']['pbsPlacement'], string>,
    cephMedia: { nvme: 'NVMe', ssd: 'SATA/SAS SSD', hdd: 'HDD' },
    severity: { critical: 'Critical', warning: 'Warning', info: 'Recommendation' },
  },
};
