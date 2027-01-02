// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterLoss, holdsDisks, planStorages, storageNodes } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** Storages on disks that only this server has: when it leaves, they go with it. */
export const onlyThere = (config: ProjectConfig, node: number): string[] =>
  planStorages(config)
    .filter((p) => afterLoss(config, p) === 'gone')
    .filter((p) => storageNodes(config, p).join() === String(node))
    .map((p) => p.id);

export interface OnlyThereSpace {
  /** What lies on them, in TB. */
  dataTb: number;
  /** The storage with the most room that the others have as well; null = none was read. */
  most: { id: string; freeTb: number } | null;
}
/** Whether it would fit somewhere else; null = no read tells how full they are. */
export function spaceForThem(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): OnlyThereSpace | null {
  const ids = onlyThere(config, node);
  const reads = currentReads(servers);
  const mine = (reads[String(node)]?.live.storageStatus ?? []).filter((s) => ids.includes(s.id));
  if (mine.length === 0 || mine.some((s) => s.usedBytes === undefined)) return null;
  const others = Object.entries(reads).filter(([n]) => n !== String(node));
  const holds = new Set(
    planStorages(config)
      .filter((p) => holdsDisks(p))
      .map((p) => p.id),
  );
  const free = others.flatMap(([, f]) => (f.live.storageStatus ?? []).flatMap((s) => (s.active && s.totalBytes !== undefined && holds.has(s.id) && !ids.includes(s.id) ? [{ id: s.id, freeTb: (s.totalBytes - (s.usedBytes ?? 0)) / 1e12 }] : []))); // prettier-ignore
  return {
    dataTb: mine.reduce((sum, s) => sum + s.usedBytes!, 0) / 1e12,
    most: free.toSorted((a, b) => b.freeTb - a.freeTb)[0] ?? null,
  };
}
