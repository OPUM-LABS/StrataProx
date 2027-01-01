import { allNodes } from '../engine/networkRenderer.ts';
import { currentServer, goneSince, serverUpdates } from '../engine/updateRound.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

/**
 * How many servers are online: as last read, without the one that was switched off here since
 * then. Null = no read tells. Pure.
 */
export function onlineNow(
  config: ProjectConfig,
  servers: ProjectData['servers'],
  round?: ProjectData['updateRound'],
): number | null {
  const read = Object.values(currentReads(servers))
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))
    .find((f) => f.live.online !== null);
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
