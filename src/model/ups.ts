// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, RoomUps, ServerRoom, UpsUnit } from './schema.ts';

/**
 * The UPSs, room by room. `power.ups` says it for every room with servers; `power.rooms` keeps
 * only what is different in one of them: another number of them, a UPS in a room without servers,
 * and what is known about each one. Pure.
 */

type Config = ProjectConfig;
export type UpsKind = Config['power']['ups'];
export const POWER_ROOMS: readonly ServerRoom[] = ['a', 'b'];
const COUNT: Record<UpsKind, 0 | 1 | 2> = { none: 0, one: 1, two: 2 };

/** The servers (1-based) of a room, also of a single one without a cluster. */
export const serversIn = ({ cluster, rooms }: Config, room: ServerRoom): number[] =>
  Array.from({ length: cluster.deployment === 'cluster' ? cluster.nodeCount : 1 }, (_, i) => i + 1)
    // prettier-ignore
    .filter((n) => (rooms.servers[n - 1] ?? 'a') === room);

/** What a room has when nobody said anything about it alone. */
const usual = (c: Config, room: ServerRoom): UpsKind =>
  serversIn(c, room).length > 0 ? c.power.ups : 'none';

export const upsKind = (c: Config, room: ServerRoom): UpsKind =>
  c.power.rooms?.[room]?.ups ?? usual(c, room);

/** One UPS with everything that is known about it. */
export interface Ups {
  /** Its name in NUT, among the devices and in the racks. */
  name: string;
  /** Size as entered; null = StrataProx reckons it. */
  va: number | null;
  runtimeMin: number;
  /** '' = not decided. */
  address: string;
  /** null = not known. */
  outlets: number | null;
}

export interface UpsRoom {
  room: ServerRoom;
  names: string[];
  units: Ups[];
  servers: number[];
}

/** At most one behind each of the two power supplies. */
export const MAX_ROOM_UPS = 2;

/** What was said about the UPSs of a room, one entry for each that is there. */
const unitsIn = (c: Config, room: ServerRoom): UpsUnit[] =>
  Array.from(
    { length: COUNT[upsKind(c, room)] },
    (_, i) => c.power.rooms?.[room]?.units?.[i] ?? {},
  );

/** The rooms with a UPS. */
export function upsRooms(c: Config): UpsRoom[] {
  const two = POWER_ROOMS.every((r) => serversIn(c, r).length > 0);
  return POWER_ROOMS.flatMap((room) => {
    const servers = serversIn(c, room);
    const prefix = two || servers.length === 0 ? `ups-${room}` : 'ups';
    const units = unitsIn(c, room).map((u, i): Ups => ({
      name: `${prefix}${i + 1}`,
      va: u.va ?? null,
      runtimeMin: u.runtimeMin ?? c.power.runtimeMin,
      address: u.address ?? '',
      outlets: u.outlets ?? null,
    }));
    return units.length > 0 ? [{ room, servers, units, names: units.map((u) => u.name) }] : [];
  });
}

/** Those whose servers shut down in time. */
export const upsForServers = (c: Config): UpsRoom[] =>
  upsRooms(c).filter((r) => r.servers.length > 0);

/** The least time a battery gives the servers, or any battery where no servers hang on one. */
export const leastRuntime = (c: Config): number => {
  const rooms = upsForServers(c).length > 0 ? upsForServers(c) : upsRooms(c);
  return rooms.length > 0
    ? Math.min(...rooms.flatMap((r) => r.units.map((u) => u.runtimeMin)))
    : c.power.runtimeMin;
};

type Units = Record<ServerRoom, UpsUnit[]>;
const allUnits = (c: Config): Units => ({ a: unitsIn(c, 'a'), b: unitsIn(c, 'b') });

/** The design with exactly these; it keeps no more than what is not the same everywhere. */
function withUnits(c: Config, all: Units): Config {
  const kindOf = (r: ServerRoom): UpsKind => (['none', 'one', 'two'] as const)[all[r].length] ?? 'two'; // prettier-ignore
  const kinds = POWER_ROOMS.map(kindOf);
  // Everything that only asks whether there is a UPS reads this one.
  const ups: UpsKind = kinds.includes('two') ? 'two' : kinds.includes('one') ? 'one' : 'none';
  const times = POWER_ROOMS.flatMap((r) => all[r].map((u) => u.runtimeMin ?? c.power.runtimeMin));
  const same = times.length > 0 && times.every((m) => m === times[0]);
  const runtimeMin = same ? times[0]! : c.power.runtimeMin;
  const power = { ...c.power, ups, runtimeMin };
  const next = { ...c, power };
  const rooms: NonNullable<Config['power']['rooms']> = {};
  for (const r of POWER_ROOMS) {
    const units = all[r].map((u): UpsUnit => {
      const time = u.runtimeMin ?? c.power.runtimeMin;
      return {
        ...(u.va ? { va: u.va } : {}),
        ...(time === runtimeMin ? {} : { runtimeMin: time }),
        ...(u.address ? { address: u.address } : {}),
        ...(u.outlets ? { outlets: u.outlets } : {}),
      };
    });
    const entry: RoomUps = {
      ...(kindOf(r) === usual(next, r) ? {} : { ups: kindOf(r) }),
      ...(units.some((u) => Object.keys(u).length > 0) ? { units } : {}),
    };
    if (Object.keys(entry).length > 0) rooms[r] = entry;
  }
  delete (power as Partial<Config['power']>).rooms;
  if (Object.keys(rooms).length > 0) power.rooms = rooms;
  return next;
}

export const canAddUps = (c: Config, room: ServerRoom): boolean =>
  unitsIn(c, room).length < MAX_ROOM_UPS;

/** One more in this room. */
export function withNewUps(c: Config, room: ServerRoom, unit: UpsUnit = {}): Config {
  if (!canAddUps(c, room)) return c;
  const all = allUnits(c);
  return withUnits(c, { ...all, [room]: [...all[room], unit] });
}

export function withoutUps(c: Config, room: ServerRoom, at: number): Config {
  const all = allUnits(c);
  return withUnits(c, { ...all, [room]: all[room].filter((_, i) => i !== at) });
}

/** One of them changed; the others keep what they have. */
export function withUps(
  c: Config,
  room: ServerRoom,
  at: number,
  patch: { [K in keyof UpsUnit]?: UpsUnit[K] | undefined },
): Config {
  // prettier-ignore
  const all = allUnits(c);
  const next = all[room].map((u, i) => (i === at ? ({ ...u, ...patch } as UpsUnit) : u));
  return withUnits(c, { ...all, [room]: next });
}

/** The same UPS in the other room, with all that is known about it. */
export function withUpsRoom(c: Config, room: ServerRoom, at: number, to: ServerRoom): Config {
  const all = allUnits(c);
  const unit = all[room][at];
  if (!unit || room === to || !canAddUps(c, to)) return c;
  return withUnits(c, {
    ...all,
    [room]: all[room].filter((_, i) => i !== at),
    [to]: [...all[to], unit],
  });
}

/** The same time for every UPS. */
export function withRuntime(c: Config, runtimeMin: number): Config {
  const all = allUnits(c);
  const same = (list: UpsUnit[]) => list.map((u): UpsUnit => ({ ...u, runtimeMin }));
  return withUnits({ ...c, power: { ...c.power, runtimeMin } }, { a: same(all.a), b: same(all.b) });
}

/** The watts of one device; 0 = not known, then the numbers for all of its kind count. */
export function withWatts(c: Config, key: string, watts: number): Config {
  const all = { ...c.power.watts };
  if (watts > 0) all[key] = watts;
  else delete all[key];
  const power = { ...c.power, watts: all };
  if (Object.keys(all).length === 0) delete (power as Partial<Config['power']>).watts;
  return { ...c, power };
}

/** One number for every server. */
export function withServerWatts(c: Config, serverWatts: number): Config {
  let next: Config = { ...c, power: { ...c.power, serverWatts } };
  for (const key of Object.keys(c.power.watts ?? {}))
    if (/^server-\d+$/.test(key)) next = withWatts(next, key, 0);
  return next;
}
