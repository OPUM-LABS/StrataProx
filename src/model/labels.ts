// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { storageTargets } from './backupTargets.ts';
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
  storage2: 'Storage, second path',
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
  other: 'Another backup solution',
  'pbs+other': 'PBS + another solution',
};

/** What makes the backups, by its own name where the design tells it. */
export const backupLabel = (
  config: ProjectConfig,
  labels: Record<BackupSolution | 'storage', string>,
): string => {
  const { solution, product } = config.backup;
  const to = storageTargets(config)
    .map((p) => p.id)
    .join(', ');
  // Backups of Proxmox VE itself, straight to a storage.
  if (solution === 'none') return to ? `${labels.storage} (${to})` : labels.none;
  const made =
    product && solution === 'other'
      ? product
      : product && solution === 'pbs+other'
        ? `PBS + ${product}`
        : labels[solution];
  return to ? `${made} + ${to}` : made;
};

export const PBS_PLACEMENT_LABEL: Record<ProjectConfig['backup']['pbsPlacement'], string> = {
  dedicated: 'Dedicated physical server',
  vm: 'VM inside this cluster',
  remote: 'Remote / offsite',
};
