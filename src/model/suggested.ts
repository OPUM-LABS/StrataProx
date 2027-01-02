// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { DEFAULT_CEPH, DEFAULT_ZFS, type ProjectConfig } from './schema.ts';

/**
 * What suits a number of servers as long as nobody chose otherwise: one server has nobody to take
 * over from it, two copy their guests to each other and need a tie-breaker, and Ceph starts at
 * three.
 */
const suggested = (count: number) =>
  ({
    haRequired: count > 1,
    qdevice: count === 2 ? 'available' : 'none',
    primary: count < 3 ? 'zfs-replication' : 'ceph',
    stack: count > 1 ? 'sdn' : 'linux',
  }) as const;

const countOf = ({ cluster }: ProjectConfig) =>
  cluster.deployment === 'cluster' ? cluster.nodeCount : 1;

/** Nobody has worked on the storage: its disks and its data are still the examples. */
function storageUntouched({ storage: s }: ProjectConfig): boolean {
  const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
  return (
    same(s.ceph, DEFAULT_CEPH) &&
    same(s.zfs, DEFAULT_ZFS) &&
    s.extra.length === 0 &&
    s.plannedDataTb === 0 &&
    s.storageTopology === 'switched'
  );
}

/** Whether HA, the tie-breaker, the storage and the networks still are what the count suggests. */
export function followsCount(config: ProjectConfig): boolean {
  const s = suggested(countOf(config));
  return (
    !config.meta.running &&
    config.cluster.haRequired === s.haRequired &&
    config.cluster.qdevice === s.qdevice &&
    config.storage.primary === s.primary &&
    config.network.stack === s.stack &&
    storageUntouched(config)
  );
}

/**
 * The design with another number of servers: what still was the suggestion for the old number
 * becomes the one for the new number. What somebody chose stays.
 */
export function withSuggestions(config: ProjectConfig, before: ProjectConfig): ProjectConfig {
  const [was, now] = [suggested(countOf(before)), suggested(countOf(config))];
  if (config.meta.running || was === now || countOf(before) === countOf(config)) return config;
  const { cluster, storage, network } = config;
  const follow = <T>(value: T, old: T, next: T) => (value === old ? next : value);
  return {
    ...config,
    cluster: {
      ...cluster,
      haRequired: follow<boolean>(cluster.haRequired, was.haRequired, now.haRequired),
      qdevice: follow<typeof cluster.qdevice>(cluster.qdevice, was.qdevice, now.qdevice),
    },
    storage: storageUntouched(config)
      ? {
          ...storage,
          primary: follow<typeof storage.primary>(storage.primary, was.primary, now.primary),
        }
      : storage,
    network: {
      ...network,
      stack: follow<typeof network.stack>(network.stack, was.stack, now.stack),
    },
  };
}
