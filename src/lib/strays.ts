// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { currentServer, serverUpdates } from '../engine/updateRound.ts';
import type { ProjectData, UpdateRound } from '../model/schema.ts';
import { powers } from '../engine/serverState.ts';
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

const hostOf = ({ config, servers }: Pick<Of, 'config' | 'servers'>, node: number) =>
  serverUpdates(config, servers).find((s) => s.node === node)?.host ?? '';

/** The part of a round that is about one server. */
const partOf = (p: Pick<Of, 'config' | 'servers'>, r: UpdateRound, node: number): UpdateRound => {
  const host = hostOf(p, node);
  return { ...r, order: [node], done: {}, skipped: [], guests: r.guests.filter((g) => g.node === host) }; // prettier-ignore
};

/**
 * What of a round has to be remembered when it is given up; undefined = nothing was moved. Another
 * server can still have guests elsewhere from a round before: both are kept (round 28).
 */
export function leftRoundOf(
  s: Pick<ProjectData, 'config' | 'servers' | 'updateRound' | 'leftRound'>,
): UpdateRound | undefined {
  const r = s.updateRound;
  // All its parts are ticked, and it was not finished: its guests may still be elsewhere.
  const node = r && (currentServer(r) ?? (r.for === 'maintenance' ? r.order[0] : null));
  if (!r || node === null || node === undefined) return s.leftRound;
  const now = partOf(s, r, node);
  const before = allStrays(s).filter((x) => x.node !== node);
  // Before the first move nothing has left the server; what a read shows decides the rest.
  if (now.guests.length === 0) return s.leftRound;
  // One that had been moved already belongs to the server it came from.
  const old = before.flatMap((x) => partOf(s, s.leftRound!, x.node).guests);
  const guests = [...now.guests.filter((g) => !old.some((o) => o.id === g.id)), ...old];
  return { ...now, order: [node, ...before.map((x) => x.node)], guests };
}

/** What is left of it once one of its servers is taken up again, or its guests stay where they are. */
export function withoutLeft(
  s: Pick<ProjectData, 'config' | 'servers' | 'leftRound'>,
  node: number,
): UpdateRound | undefined {
  const r = s.leftRound;
  const order = r?.order.filter((n) => n !== node) ?? [];
  const host = hostOf(s, node);
  return r && order.length > 0 ? { ...r, order, guests: r.guests.filter((g) => g.node !== host) } : undefined; // prettier-ignore
}
/** The round to go on with for this server. */
export const leftPart = (
  s: Pick<ProjectData, 'config' | 'servers' | 'leftRound'>,
  node: number,
): UpdateRound | undefined => s.leftRound && partOf(s, s.leftRound, node);

/** Those that are not back, as last read, by the server they belong to. */
export const allStrays = (p: Of): Strays[] =>
  (p.leftRound?.order ?? []).flatMap((node) => straysFrom(p, node) ?? []);
/** Of the first of them; null = all of them are back, or none was moved. */
export const straysOf = (p: Of): Strays | null => allStrays(p)[0] ?? null;

function straysFrom(p: Of, node: number): Strays | null {
  const home = { host: hostOf(p, node), ...(p.leftRound && { guests: partOf(p, p.leftRound, node).guests }) }; // prettier-ignore
  if (!home.host || !home.guests) return null;
  const live = new Map<number, { node: string; running: boolean; at: string }>();
  for (const f of Object.values(currentReads(p.servers)))
    for (const g of f.guests.list ?? []) {
      const was = live.get(g.id);
      if (!was || was.at < f.collectedAt) live.set(g.id, { node: g.node, running: g.running, at: f.collectedAt }); // prettier-ignore
    }
  // They are where they belong, and off with their server: that one is what is said.
  const down = powers(p.servers).of(home.host).is === 'off';
  const guests = home.guests.flatMap((g) => {
    const now = live.get(g.id);
    // Gone since: that is told elsewhere.
    if (!now || (now.node === home.host && (now.running || down))) return [];
    return [{ id: g.id, name: g.name, at: now.running ? now.node : '' }];
  });
  return guests.length > 0 ? { node, host: home.host, guests } : null;
}
