// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { onEthernet, planStorages } from './extraStorage.ts';
import type { ProjectConfig } from './schema.ts';

/**
 * Options that do nothing with the chosen storage and network (PLAN.md v1.13 item 1). The
 * wizard greys them out with the reason; the plan, rules, summary and change diff read their
 * effective value, so a saved value that does nothing has no effect anywhere.
 */
export type InactiveReason =
  'noStorageTraffic' | 'hbaOnly' | 'fullMesh' | 'meshNeedsCephOrZfs' | 'standalone' | 'sasOneArray';

export type InactiveOption =
  | 'storage.dedicatedStorageNetwork'
  | 'storage.storageTopology'
  | 'storage.meshMode'
  | 'network.jumboFramesStorage'
  | 'storage.sanMirror';

const isCluster = (c: ProjectConfig) => c.cluster.deployment === 'cluster';
const HBA = new Set(['fc', 'sas', 'nvme-fc']);

/** Storage traffic on Ethernet, between the servers or to a storage (any of them, v1.13). */
function ethernetStorage(c: ProjectConfig): boolean {
  if (c.storage.primary === 'zfs-replication' && isCluster(c)) return true;
  return planStorages(c).some((p) => p.kind === 'ceph' || onEthernet(p));
}

/** A full mesh can carry the storage: Ceph or ZFS replication between the servers. */
const meshFits = (c: ProjectConfig) =>
  c.storage.primary === 'ceph' || c.storage.primary === 'zfs-replication';

/** Whether the full mesh is in effect: chosen, on a cluster, for storage a mesh can carry. */
export const fullMeshInEffect = (c: ProjectConfig): boolean =>
  isCluster(c) && c.storage.storageTopology === 'full-mesh' && meshFits(c);

/** Why an option does nothing, or null when it takes effect. */
export function inactiveReason(c: ProjectConfig, option: InactiveOption): InactiveReason | null {
  const hbaSan = c.storage.primary === 'shared-block' && HBA.has(c.storage.sharedBlockProtocol);
  switch (option) {
    case 'storage.dedicatedStorageNetwork':
      if (fullMeshInEffect(c)) return 'fullMesh';
      if (ethernetStorage(c)) return null;
      return hbaSan ? 'hbaOnly' : 'noStorageTraffic';
    case 'storage.storageTopology':
      if (!isCluster(c)) return 'standalone';
      return meshFits(c) ? null : 'meshNeedsCephOrZfs';
    case 'storage.meshMode':
      return inactiveReason(c, 'storage.storageTopology');
    case 'network.jumboFramesStorage':
      // Migration between servers also runs on the storage network.
      if (isCluster(c) || ethernetStorage(c)) return null;
      return hbaSan ? 'hbaOnly' : 'noStorageTraffic';
    case 'storage.sanMirror':
      return c.storage.primary === 'shared-block' && c.storage.sharedBlockProtocol === 'sas'
        ? 'sasOneArray'
        : null;
  }
}

/** The dedicated storage network as it takes effect. */
export const dedicatedStorageInEffect = (c: ProjectConfig): boolean =>
  c.storage.dedicatedStorageNetwork &&
  inactiveReason(c, 'storage.dedicatedStorageNetwork') === null;

/** Jumbo frames on the storage network as they take effect. */
export const jumboInEffect = (c: ProjectConfig): boolean =>
  c.network.jumboFramesStorage && inactiveReason(c, 'network.jumboFramesStorage') === null;

/**
 * An option changed between two projects while it takes effect in both. A value that starts
 * or stops mattering because something else changed (e.g. a single server becoming a cluster)
 * is no change of its own.
 */
export function changedWhereActive(
  before: ProjectConfig,
  after: ProjectConfig,
  option:
    'storage.dedicatedStorageNetwork' | 'storage.storageTopology' | 'network.jumboFramesStorage',
): boolean {
  if (inactiveReason(before, option) !== null || inactiveReason(after, option) !== null)
    return false;
  const value = (c: ProjectConfig) =>
    option === 'storage.dedicatedStorageNetwork'
      ? c.storage.dedicatedStorageNetwork
      : option === 'storage.storageTopology'
        ? c.storage.storageTopology
        : c.network.jumboFramesStorage;
  return value(before) !== value(after);
}

/** SANs over Ethernet with more than one path: each path can have a network of its own. */
export const pathedSans = (c: ProjectConfig) =>
  planStorages(c).filter((p) => p.kind === 'shared-block' && onEthernet(p) && p.paths >= 2);

/** Two storage networks as they take effect. */
export const twoStorageNetworks = (c: ProjectConfig): boolean =>
  c.storage.twoNetworks === true && pathedSans(c).length > 0;
