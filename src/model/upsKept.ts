// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, ServerRoom } from './schema.ts';
import { POWER_ROOMS, serversIn, upsKind, upsRooms, withoutUps, withUpsRoom } from './ups.ts';

/**
 * A UPS stands where it stands, also when the last server leaves its room: what somebody said about
 * it must not go without a word. One that is only there because every room with servers gets one
 * goes with them. Pure.
 */

/** Its names by place: they say the room only while both have servers. */
const namesOf = (c: ProjectConfig) =>
  new Map(upsRooms(c).flatMap((r) => r.names.map((name, i) => [`${r.room}${i}`, name] as const)));

export function withUpsKept(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  const left = POWER_ROOMS.filter(
    (r) => serversIn(before, r).length > 0 && serversIn(after, r).length === 0,
  );
  const came = POWER_ROOMS.filter(
    (r) => serversIn(before, r).length === 0 && serversIn(after, r).length > 0,
  );
  if (left.length === 0 && came.length === 0) return after;
  const rooms = { ...after.power.rooms };
  for (const room of left) {
    const kind = upsKind(before, room);
    // Somebody took it away in the same edit, or said that there is another number of them.
    if (kind === 'none' || rooms[room]?.ups || after.power.ups !== before.power.ups) continue;
    if (isTold(before, room)) rooms[room] = { ...rooms[room], ups: kind };
  }
  const next =
    Object.keys(rooms).length > 0 ? { ...after, power: { ...after.power, rooms } } : after;
  return renamed(next, sameplace(namesOf(before), namesOf(next)));
}

/** By place: the old name of each UPS that has another one now. */
const sameplace = (was: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>) =>
  new Map([...was].flatMap(([place, name]) => (now.has(place) ? [[name, now.get(place)!]] : [])));

/**
 * One UPS goes. Its name, its place in the rack and its cable go with it, and the other one of the
 * room keeps its own, although it is the first one now.
 */
export function withUpsRemoved(c: ProjectConfig, room: ServerRoom, at: number): ProjectConfig {
  return followed(c, withoutUps(c, room, at), (r, i) =>
    r !== room || i < at ? [r, i] : i === at ? null : [r, i - 1],
  );
}

/** The same UPS in the other room, with its name; it has no place in a rack there yet. */
export function withUpsMoved(
  c: ProjectConfig,
  room: ServerRoom,
  at: number,
  to: ServerRoom,
): ProjectConfig {
  const next = withUpsRoom(c, room, at, to);
  if (next === c) return c;
  const count = upsRooms(c).find((r) => r.room === to)?.names.length ?? 0;
  return followed(c, next, (r, i) =>
    r !== room || i < at ? [r, i] : i === at ? [to, count] : [r, i - 1],
  );
}

/** `goes`: where the one that was the `i`th of a room is now; null = it is gone. */
function followed(
  before: ProjectConfig,
  after: ProjectConfig,
  goes: (room: ServerRoom, i: number) => [ServerRoom, number] | null,
): ProjectConfig {
  const now = namesOf(after);
  const newName = (place: [ServerRoom, number] | null) =>
    (place && now.get(`${place[0]}${place[1]}`)) ?? null;
  const names = upsRooms(before).flatMap((r) =>
    r.names.map((name, i): [string, string | null] => [name, newName(goes(r.room, i))]),
  );
  return renamed(after, new Map(names));
}

/** Whether anything is known about one of its UPSs, or they are there: the cluster runs. */
const isTold = (c: ProjectConfig, room: ServerRoom): boolean =>
  c.meta.running === true ||
  (c.power.rooms?.[room]?.units ?? []).some((u) => Object.keys(u).length > 0) ||
  (upsRooms(c).find((r) => r.room === room)?.names ?? []).some(
    (name) => !!c.network.naming.devices?.[name],
  );

/** What is said about a UPS under its old name goes along to the new one; null = it goes. */
function renamed(c: ProjectConfig, names: ReadonlyMap<string, string | null>): ProjectConfig {
  const to = new Map([...names].filter(([name, other]) => other !== name));
  if (to.size === 0) return c;
  const isGone = (text: string) => to.get(text.split('/')[0]!) === null;
  /** Also of a cable: `ups1/1`. */
  const called = (text: string) => {
    const [name, ...rest] = text.split('/');
    return [to.get(name!) ?? name, ...rest].join('/');
  };
  const keys = <T extends object>(map: T): T =>
    Object.fromEntries(
      Object.entries(map).flatMap(([k, v]) => (isGone(k) ? [] : [[called(k), v]])),
    ) as T;
  const { naming, devices, switch: sw } = c.network;
  /** The ports of a switch by cable. */
  const faces = <F extends Partial<Record<string, { place?: Record<string, number> | undefined }>>>(
    all: F,
  ): F =>
    Object.fromEntries(
      Object.entries(all).map(([id, f]) => [id, f?.place ? { ...f, place: keys(f.place) } : f]),
    ) as F;
  return {
    ...c,
    network: {
      ...c.network,
      ...(sw.drawn ? { switch: { ...sw, drawn: faces(sw.drawn) } } : {}),
      ...(naming.devices ? { naming: { ...naming, devices: keys(naming.devices) } } : {}),
      ...(devices ? { devices: devices.map((d) => d.device && !isGone(d.device) ? { ...d, device: called(d.device) } : d) } : {}), // prettier-ignore
    },
    ...(c.racks ? { racks: racksWith(c.racks, keys) } : {}),
    ...(c.switchFaces && {
      switchFaces: {
        ...c.switchFaces,
        faces: faces(c.switchFaces.faces),
        ...(c.switchFaces.own && {
          own: c.switchFaces.own.map((o) =>
            o.device && !isGone(o.device) ? { ...o, device: called(o.device) } : o,
          ),
        }),
      },
    }),
    ...(c.order?.cables ? { order: { ...c.order, cables: keys(c.order.cables) } } : {}),
    ...(c.power.watts ? { power: { ...c.power, watts: keys(c.power.watts) } } : {}),
  };
}

function racksWith(
  racks: NonNullable<ProjectConfig['racks']>,
  keys: <T extends object>(map: T) => T,
): NonNullable<ProjectConfig['racks']> {
  const { units, feeds, place, kept } = racks;
  return {
    ...racks,
    ...(units && { units: keys(units) }),
    ...(feeds && { feeds: keys(feeds) }),
    ...(place && { place: keys(place) }),
    ...(kept && { kept: keys(kept) }),
  };
}
