import { currentServer, serverUpdates } from '../engine/updateRound.ts';
import type { ProjectData, UpdateRound } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';

/**
 * Guests that StrataProx has moved off a server for the work on it, and that are still elsewhere
 * after the round was given up: nobody else remembers where they belong. Pure.
 */

type Of = Pick<ProjectData, 'config' | 'servers' | 'leftRound'>;

export interface Strays {
  node: number;
  host: string;
  /** With where they are now; '' = not told, or nowhere on. */
  guests: { id: number; name: string; at: string }[];
}

const homeOf = ({ config, servers }: Pick<Of, 'config' | 'servers'>, r: UpdateRound) => {
  const node = currentServer(r);
  const host = node === null ? undefined : serverUpdates(config, servers).find((s) => s.node === node)?.host; // prettier-ignore
  return node === null || !host ? null : { node, host, guests: r.guests.filter((g) => g.node === host) }; // prettier-ignore
};

/** What of a round has to be remembered when it is given up; undefined = nothing was moved. */
export function leftRoundOf(
  s: Pick<ProjectData, 'config' | 'servers' | 'updateRound' | 'leftRound'>,
): UpdateRound | undefined {
  // prettier-ignore
  const r = s.updateRound;
  if (!r) return s.leftRound;
  const home = homeOf(s, r);
  // Before the first move nothing has left the server; what a read shows decides the rest.
  return home && home.guests.length > 0 ? r : s.leftRound;
}

/** Those that are not back, as last read; null = all of them are, or none was moved. */
export function straysOf(p: Of): Strays | null {
  const home = p.leftRound && homeOf(p, p.leftRound);
  if (!home) return null;
  const live = new Map<number, { node: string; running: boolean; at: string }>();
  for (const f of Object.values(currentReads(p.servers)))
    for (const g of f.guests.list ?? []) {
      const was = live.get(g.id);
      if (!was || was.at < f.collectedAt) live.set(g.id, { node: g.node, running: g.running, at: f.collectedAt }); // prettier-ignore
    }
  const guests = home.guests.flatMap((g) => {
    const now = live.get(g.id);
    // Gone since: that is told elsewhere.
    if (!now || (now.node === home.host && now.running)) return [];
    return [{ id: g.id, name: g.name, at: now.running ? now.node : '' }];
  });
  return guests.length > 0 ? { node: home.node, host: home.host, guests } : null;
}
