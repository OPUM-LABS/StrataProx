// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { worstServer } from '../engine/failures.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

const HOUR = 3_600_000;

/**
 * The server of the test “a server fails” that, by a read made after it, has been running since long
 * before: then it was not off, and the tick is wrong. Its disks tell since when they count, which is
 * its last start. Null = nothing speaks against it. Pure.
 */
export function neverOff(
  key: string,
  /** When somebody said that it passed. */
  at: string,
  config: ProjectConfig,
  servers: ProjectData['servers'],
): { host: string; days: number } | null {
  if (!key.endsWith('validate.fail-server')) return null;
  const node = worstServer(config);
  const f = currentReads(servers)[String(node)];
  if (!f || !(Date.parse(f.collectedAt) > Date.parse(at))) return null;
  const hours = Math.max(0, ...f.disks.map((d) => d.wear?.recent?.hours ?? 0));
  // The day of the test counts: people often tick it in the evening.
  if (hours * HOUR <= Date.parse(f.collectedAt) - Date.parse(at) + 24 * HOUR) return null;
  return {
    host: f.host || (allNodes(config)[node - 1]?.hostname ?? ''),
    days: Math.round(hours / 24),
  };
}
