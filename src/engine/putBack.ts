import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { ChangeLog } from '../model/schema.ts';

/**
 * A disk of Ceph was taken out for a change that was cancelled: a read from after it that shows as many
 * disks on that server as before, all of them up and in, says that it was put back. Then nobody has to
 * say so by hand, and it stays open as long as it is not so (round 29). Null = no read tells.
 */
export function putBack(
  h: Pick<ChangeLog, 'left' | 'replaced' | 'osdsWere' | 'finishedAt'>,
  servers: Record<string, ServerFacts> | undefined,
): boolean | null {
  if (!h.left || h.replaced?.kind !== 'osd' || !h.osdsWere?.length) return null;
  const { host } = h.replaced;
  const since = Date.parse(h.finishedAt);
  const read = Object.values(currentReads(servers ?? {}))
    .filter((f) => f.cephCluster && Date.parse(f.collectedAt) > since)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0];
  if (!read) return null;
  const mine = read.cephCluster!.osds.filter((o) => o.host === host);
  return mine.length >= h.osdsWere.length && mine.every((o) => o.up && o.in);
}
