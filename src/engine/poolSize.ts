// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { spaceOf, zfsEfficiency } from './storageCapacity.ts';
import { poolRead } from './storageFill.ts';

/**
 * How large a pool of one server is: as the server says. With other disks in the design it grows or
 * shrinks in the same measure. The one place that says so, for every page and every paper. Pure.
 */

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
/** Disks of the same size differ by so much. */
const SAME = 0.02;

/** What the disks that were read would give by reckoning; null = not told. */
function reckonedAsRead(servers: Record<string, ServerFacts>, id: string): number | null {
  for (const f of Object.values(currentReads(servers))) {
    const use = f.diskUse?.find((u) => u.kind !== 'system' && u.kind !== 'ceph' && u.storages.includes(id)); // prettier-ignore
    if (!use) continue;
    const sizes = f.disks.filter((d) => use.disks.includes(d.name)).map((d) => d.sizeBytes / 1e12);
    // A disk that is gone is not in the list any more, but the pool is as large as before.
    if (sizes.length === 0 || sizes.length < use.disks.length) return null;
    if (use.kind !== 'zfs') return sum(sizes);
    const { layout } = use;
    if (layout !== 'mirror' && layout !== 'raidz1' && layout !== 'raidz2') return null;
    return sum(sizes) * zfsEfficiency(layout, sizes.length);
  }
  return null;
}

export interface PoolSize {
  sizeTb: number;
  usedTb: number;
  /** Other disks are planned than the server has. */
  other: boolean;
}

/** `before`: the design the servers were read with, for a pool whose disks they do not tell. */
export function poolSize(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  id: string,
  before?: ProjectConfig,
): PoolSize | null {
  const read = poolRead(servers, id);
  if (!read) return null;
  const spaceIn = (c: ProjectConfig) => {
    const p = planStorages(c).find((x) => x.id === id);
    return (p && spaceOf(c, p)?.usableTb) ?? 0;
  };
  const is = spaceIn(config);
  const was = reckonedAsRead(servers, id) ?? (before ? spaceIn(before) : is);
  const factor = is > 0 && was > 0 ? is / was : 1;
  const other = Math.abs(factor - 1) > SAME;
  return { sizeTb: other ? read.sizeTb * factor : read.sizeTb, usedTb: read.usedTb, other };
}
