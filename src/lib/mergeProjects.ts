// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { sameWork } from './withoutReads.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import { peopleOf, withPeople } from '../model/people.ts';
import type { ProjectData } from '../model/schema.ts';

/**
 * Two people changed the same project at the same time: their changes together, from what both
 * started with. What only one of them touched counts. Where both changed the same value, the one
 * that was saved first stays, and the other is told, so that nobody loses anything unseen. Pure.
 */

/** Two made a VM in the same moment, both with the next free number: mine gets another one. */
export interface Renumbered {
  name: string;
  from: number;
  to: number;
}

export interface Clash {
  /** Keys down to the value. */
  path: (string | number)[];
  mine: unknown;
  theirs: unknown;
}

type Json = unknown;
type Obj = Record<string, Json>;
const text = (v: Json) => JSON.stringify(v) ?? 'undefined';
const same = (a: Json, b: Json) => a === b || stable(a) === stable(b);
const isObj = (v: Json): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
/** The same text whatever the order of the keys. */
export function stable(v: Json): string {
  if (Array.isArray(v)) return `[${v.map(stable).join()}]`;
  if (isObj(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join()}}`;
  return text(v);
}

/** What names an entry of a list; undefined = they have no names. */
function keyOf(list: Json[]): ((v: Json) => string) | undefined {
  for (const key of ['id', 'vlan', 'name', 'connection'] as const) {
    if (!list.every((v) => isObj(v) && (typeof v[key] === 'string' || typeof v[key] === 'number')))
      continue;
    return (v) => String((v as Obj)[key]);
  }
  return undefined;
}
const unique = (list: string[]) => new Set(list).size === list.length;

/** Entries both of them made, with numbers StrataProx gave: two things, not one changed twice. */
function apart(base: Json[], mine: Json[], theirs: Json[], renumbered: Renumbered[]): Json[] {
  const id = (v: Json) => (v as Obj).id as number;
  const old = new Set(base.map(id));
  const others = new Map(theirs.map((v) => [id(v), v]));
  const used = new Set([...base, ...mine, ...theirs].map(id));
  return mine.map((v) => {
    const other = others.get(id(v));
    if (old.has(id(v)) || !other || same(v, other)) return v;
    let to = id(v);
    while (used.has(to)) to++;
    used.add(to);
    renumbered.push({ name: String((v as Obj).name ?? ''), from: id(v), to });
    return { ...(v as Obj), id: to };
  });
}

function lists(
  base: Json[],
  mine: Json[],
  theirs: Json[],
  path: Clash['path'],
  out: Clash[],
): Json[] {
  const key = keyOf([...base, ...mine, ...theirs]);
  if (key && [base, mine, theirs].every((l) => unique(l.map(key)))) {
    const of = (l: Json[]) => new Map(l.map((v) => [key(v), v]));
    const [b, m, t] = [of(base), of(mine), of(theirs)];
    const order = [...theirs.map(key), ...mine.map(key).filter((k) => !t.has(k))];
    return order.flatMap((k) => {
      const merged = value(b.get(k), m.get(k), t.get(k), [...path, k], out);
      return merged === undefined ? [] : [merged];
    });
  }
  // By place, such as the room of each server.
  if (base.length === mine.length && base.length === theirs.length)
    return base.map((b, i) => value(b, mine[i], theirs[i], [...path, i], out));
  // What was added and taken away here, done to theirs.
  const left = (from: Json[], minus: Json[]) => {
    const gone = minus.map(stable);
    return from.filter((v) => {
      const at = gone.indexOf(stable(v));
      if (at >= 0) gone.splice(at, 1);
      return at < 0;
    });
  };
  return [...left(theirs, left(base, mine)), ...left(mine, base)];
}

function value(base: Json, mine: Json, theirs: Json, path: Clash['path'], out: Clash[]): Json {
  if (same(mine, theirs) || same(base, mine)) return theirs;
  if (same(base, theirs)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {};
    return Object.fromEntries(
      [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].flatMap((k) => {
        const merged = value(b[k], mine[k], theirs[k], [...path, k], out);
        return merged === undefined ? [] : [[k, merged]];
      }),
    );
  }
  if (Array.isArray(mine) && Array.isArray(theirs))
    return lists(Array.isArray(base) ? base : [], mine, theirs, path, out);
  out.push({ path, mine, theirs });
  return theirs;
}

/** Any two values that both began as `base`; where both changed the same, `theirs` stays. */
export function mergeValues<T>(base: T, mine: T, theirs: T): { value: T; clashes: Clash[] } {
  const clashes: Clash[] = [];
  const merged = value(base, mine, theirs, [], clashes) as T;
  return { value: merged, clashes };
}

/** Without the prepared changes and the time of the last edit. */
const withoutDrafts = (p: ProjectData) =>
  stable({
    ...p,
    prepared: undefined,
    config: { ...p.config, meta: { ...p.config.meta, updatedAt: '' } },
  });

/** Nothing differs but what is prepared: that is in nobody's way, and no news to anybody. */
export const onlyPrepared = (a: ProjectData, b: ProjectData): boolean =>
  withoutDrafts(a) === withoutDrafts(b);

/** A project with what the other copy has read later of the same servers. */
function withReads(work: ProjectData, read: ProjectData): ProjectData {
  const later = (a?: { collectedAt: string }, b?: { collectedAt: string }) => (b?.collectedAt ?? '') > (a?.collectedAt ?? ''); // prettier-ignore
  const servers = Object.entries(work.servers).map(([n, f]) => {
    const other = Object.values(read.servers).find((x) => x.host === f.host);
    return [n, later(f, other) ? other! : f] as const;
  });
  return {
    ...work,
    servers: Object.fromEntries(servers),
    ...(read.backupServer && later(work.backupServer, read.backupServer) && { backupServer: read.backupServer }), // prettier-ignore
  };
}

/** null = they cannot be put together: one of them is another project now, or nothing valid. */
export function mergeProjects(
  base: ProjectData,
  mine: ProjectData,
  theirs: ProjectData,
): { project: ProjectData; clashes: Clash[]; renumbered?: Renumbered[]; lost?: string[] } | null {
  const made = new Set([base, mine, theirs].map((p) => p.config.meta.createdAt));
  // Reset, imported anew, or a change was finished: its state is one whole.
  if (made.size > 1) return null;
  // Whoever only prepared a change is in nobody's way, whatever happened to the project meanwhile.
  const plain = withoutDrafts(base);
  const mineOnly = withoutDrafts(mine) === plain;
  if (mineOnly || withoutDrafts(theirs) === plain) {
    const { value: prepared, clashes } = mergeValues(base.prepared ?? [], mine.prepared ?? [], theirs.prepared ?? []); // prettier-ignore
    const rest = { ...(mineOnly ? theirs : mine) };
    delete rest.prepared;
    const read = parseProjectFile(
      serializeProject({ ...rest, ...(prepared.length > 0 ? { prepared } : {}) }, new Date()),
    );
    return read.ok
      ? { project: read.project, clashes: clashes.filter((c) => c.path.at(-1) !== 'updatedAt').map((c) => ({ ...c, path: ['prepared', ...c.path] })) } // prettier-ignore
      : null;
  }
  const count = (p: ProjectData) =>
    `${p.history?.length ?? 0} ${p.change ? p.change.startedAt : ''}`;
  if (new Set([base, mine, theirs].map(count)).size > 1) {
    // StrataProx only read the servers while somebody finished a change, or the other way round: that
    // is no other person's work, and nobody has to be told of one (round 26).
    const whole = sameWork(base, theirs) ? withReads(mine, theirs) : sameWork(base, mine) ? withReads(theirs, mine) : null; // prettier-ignore
    return whole && { project: whole, clashes: [] };
  }
  const clashes: Clash[] = [];
  const renumbered: Renumbered[] = [];
  mine = { ...mine, guests: apart(base.guests, mine.guests, theirs.guests, renumbered) as ProjectData['guests'] }; // prettier-ignore
  const merged = value(base, mine, theirs, [], clashes) as ProjectData;
  const at = [mine, theirs]
    .map((p) => p.config.meta.updatedAt)
    .sort()
    .at(-1)!;
  merged.config.meta.updatedAt = at;
  // Of somebody who was removed, what was set for them goes as well; whoever set it is told.
  const now = new Set(merged.config.security.admins);
  const were = new Map(peopleOf(base.config).map((p) => [p.name, stable(p)]));
  const lost = peopleOf(mine.config).filter((p) => !now.has(p.name) && were.has(p.name) && were.get(p.name) !== stable(p)); // prettier-ignore
  merged.config = withPeople(merged.config, peopleOf(merged.config));
  const read = parseProjectFile(serializeProject(merged, new Date(at)));
  return read.ok
    ? {
        project: read.project,
        clashes: clashes.filter((c) => !['updatedAt', 'touched'].includes(String(c.path.at(-1)))),
        ...(renumbered.length > 0 && { renumbered }),
        ...(lost.length > 0 && { lost: lost.map((p) => p.name) }),
      }
    : null;
}

/** The project with my value after all; null = it does not fit any more. */
export function withMine(project: ProjectData, { path, mine }: Clash): ProjectData | null {
  const next = structuredClone(project) as unknown as Obj;
  let at: Json = next;
  for (const [i, k] of path.entries()) {
    if (Array.isArray(at)) {
      const list = at as Json[];
      const key = keyOf(list);
      const n = typeof k === 'number' ? k : key ? list.findIndex((v) => key(v) === k) : -1;
      // Somebody took it away meanwhile: mine brings it back.
      if (n < 0 && i === path.length - 1 && mine !== undefined) list.push(mine);
      else if (n < 0) return null;
      else if (i === path.length - 1) list[n] = mine;
      else at = list[n];
    } else if (isObj(at)) {
      if (i === path.length - 1) {
        if (mine === undefined) Reflect.deleteProperty(at, String(k));
        else at[k] = mine;
      } else at = at[k];
    } else return null;
  }
  const read = parseProjectFile(serializeProject(next as unknown as ProjectData, new Date()));
  return read.ok ? read.project : null;
}
