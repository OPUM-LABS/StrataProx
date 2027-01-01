import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/**
 * Servers of which a newer read of another one says that they are not online. What they said
 * themselves is from before: nothing of it is how they are now, and it differs from nothing. Pure.
 */
export function offNow(servers: Record<string, ServerFacts>): ReadonlySet<string> {
  const reads = Object.values(currentReads(servers));
  const at = (f: ServerFacts) => Date.parse(f.collectedAt) || 0;
  const told = reads.filter((f) => (f.live as ServerFacts['live'] | undefined)?.online != null);
  const newest = told.toSorted((a, b) => at(b) - at(a))[0];
  if (!newest) return new Set();
  // One that was taken out while it was off stands in no list any more: its old read names the cluster.
  const mine = reads.filter((f) => f.cluster && newest.cluster && f.cluster.name === newest.cluster.name).map((f) => f.host); // prettier-ignore
  return new Set(
    [...new Set([...(newest.cluster?.nodes ?? []), ...mine])].filter((host) => {
      if (newest.live.online!.includes(host)) return false;
      const own = reads.find((f) => f.host === host);
      return !own || at(own) < at(newest);
    }),
  );
}
