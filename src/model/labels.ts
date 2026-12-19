import type {
  BackupSolution,
  MeshMode,
  PrimaryStorage,
  ProjectConfig,
  TrafficRole,
} from './schema.ts';

/** Human-readable labels shared by the wizard, the output dashboard and the exporters. */

export const TRAFFIC_ROLE_LABEL: Record<TrafficRole, string> = {
  management: 'Management',
  corosync0: 'Corosync link0',
  corosync1: 'Corosync link1',
  vm: 'VM traffic',
  storage: 'Storage',
  cephPublic: 'Ceph public',
  cephCluster: 'Ceph cluster',
  migration: 'Migration',
  backup: 'Backup',
};

export const PRIMARY_STORAGE_LABEL: Record<PrimaryStorage, string> = {
  'zfs-replication': 'Local ZFS + Replication',
  local: 'Local disks',
  ceph: 'Ceph (hyper-converged)',
  'shared-block': 'Shared block storage (SAN)',
  'shared-file': 'Shared file storage (NAS)',
};

export const MESH_MODE_LABEL: Record<MeshMode, string> = {
  'frr-openfabric': 'FRR OpenFabric',
  'frr-ospf': 'FRR OSPF',
  'routed-simple': 'Routed (simple)',
  'broadcast-bond': 'Broadcast bond',
};

export const BACKUP_SOLUTION_LABEL: Record<BackupSolution, string> = {
  none: 'None',
  pbs: 'Proxmox Backup Server',
  veeam: 'Veeam Backup & Replication',
  'pbs+veeam': 'PBS + Veeam',
};

export const PBS_PLACEMENT_LABEL: Record<ProjectConfig['backup']['pbsPlacement'], string> = {
  dedicated: 'Dedicated physical server',
  vm: 'VM inside this cluster',
  remote: 'Remote / offsite',
};
