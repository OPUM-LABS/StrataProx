import { lastFinished, type ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

/**
 * The change that was finished after the servers were read, by its name: what they told is from
 * before it. Null = the read is newer, or there is none of either. Pure.
 */
export function readBeforeChange({
  history,
  servers,
}: Pick<ProjectData, 'history' | 'servers'>): string | null {
  const last = lastFinished(history);
  const reads = Object.values(currentReads(servers)).map((f) => Date.parse(f.collectedAt) || 0);
  if (!last || reads.length === 0) return null;
  return Date.parse(last.finishedAt) > Math.max(...reads) ? last.name : null;
}
