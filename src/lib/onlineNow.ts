import { allNodes } from '../engine/networkRenderer.ts';
import { currentServer, goneSince, serverUpdates } from '../engine/updateRound.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

/** The newest read that names those online. */
const lastOf = (servers: ProjectData['servers']) =>
  Object.values(currentReads(servers))
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))
    .find((f) => f.live.online !== null);

/**
 * Servers that came with a change finished after that read: it cannot know them, so they are neither
 * online nor down. Pure.
 */
export function unreadNodes({
  config,
  servers,
  history,
}: Pick<ProjectData, 'config' | 'servers' | 'history'>): number[] {
  // prettier-ignore
  const read = lastOf(servers);
  const at = read ? Date.parse(read.collectedAt) : NaN;
  if (!read || !(history ?? []).some((h) => Date.parse(h.finishedAt) > at)) return [];
  const reads = currentReads(servers);
  return allNodes(config).filter((n) => !reads[n.index] && !read.live.online!.includes(n.hostname)).map((n) => n.index); // prettier-ignore
}
/** How many of them there are. */
export const unreadYet = (p: Pick<ProjectData, 'config' | 'servers' | 'history'>): number =>
  unreadNodes(p).length;

/**
 * How many servers are online: as last read, without the one that was switched off here since
 * then. Null = no read tells. Pure.
 */
export function onlineNow(
  config: ProjectConfig,
  servers: ProjectData['servers'],
  round?: ProjectData['updateRound'],
): number | null {
  const read = lastOf(servers);
  if (!read) return null;
  // One that has left the cluster since is none of these, and its successor is not read yet.
  const mine = new Set(allNodes(config).map((n) => n.hostname));
  const some = read.live.online!.filter((h) => mine.has(h));
  const list = some.length > 0 ? some : read.live.online!;
  if (!round?.away || Date.parse(read.collectedAt) > Date.parse(goneSince(round))) return list.length; // prettier-ignore
  const node = currentServer(round);
  const host = serverUpdates(config, servers).find((s) => s.node === node)?.host;
  return list.filter((h) => h !== host).length;
}
