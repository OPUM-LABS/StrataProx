// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { lastFinished, type ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

/**
 * The change that was finished after the servers were read, by its name: what they told is from
 * before it. Null = the read is newer, or there is none of either. Pure.
 */
const JUST_NOW_MS = 30 * 60_000;
export function readBeforeChange({
  history,
  servers,
}: Pick<ProjectData, 'history'> & Partial<Pick<ProjectData, 'servers'>>): string | null {
  const last = lastFinished(history);
  const reads = Object.values(currentReads(servers ?? {})).map(
    (f) => Date.parse(f.collectedAt) || 0,
  );
  if (!last || reads.length === 0) return null;
  // Every step was done, and the read that showed it was made a moment before the end.
  const read = Math.max(...reads);
  const during = read > Date.parse(last.startedAt);
  if (last.open === 0 && during && Date.parse(last.finishedAt) - read < JUST_NOW_MS) return null;
  return Date.parse(last.finishedAt) > Math.max(...reads) ? last.name : null;
}
