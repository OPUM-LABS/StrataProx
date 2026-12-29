import type { ProjectConfig, ServerRoom } from '../model/schema.ts';
import { POWER_ROOMS, serversIn, upsKind, upsRooms } from '../model/ups.ts';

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
  return renamed(next, namesOf(before), namesOf(next));
}

/** Whether anything is known about one of its UPSs, or they are there: the cluster runs. */
const isTold = (c: ProjectConfig, room: ServerRoom): boolean =>
  c.meta.running === true ||
  (c.power.rooms?.[room]?.units ?? []).some((u) => Object.keys(u).length > 0) ||
  (upsRooms(c).find((r) => r.room === room)?.names ?? []).some(
    (name) => !!c.network.naming.devices?.[name],
  );

/** What is said about a UPS under its old name goes along to the new one. */
function renamed(
  c: ProjectConfig,
  was: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
): ProjectConfig {
  const to = new Map(
    [...was].flatMap(([place, name]) => {
      const other = now.get(place);
      return other && other !== name ? [[name, other] as const] : [];
    }),
  );
  if (to.size === 0) return c;
  /** Also of a cable: `ups1/1`. */
  const called = (text: string) => {
    const [name, ...rest] = text.split('/');
    return [to.get(name!) ?? name, ...rest].join('/');
  };
  const keys = <T extends object>(map: T): T =>
    Object.fromEntries(Object.entries(map).map(([k, v]) => [called(k), v])) as T;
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
      ...(devices ? { devices: devices.map((d) => d.device ? { ...d, device: called(d.device) } : d) } : {}), // prettier-ignore
    },
    ...(c.racks ? { racks: racksWith(c.racks, keys) } : {}),
    ...(c.switchFaces && {
      switchFaces: {
        ...c.switchFaces,
        faces: faces(c.switchFaces.faces),
        ...(c.switchFaces.own && {
          own: c.switchFaces.own.map((o) => (o.device ? { ...o, device: called(o.device) } : o)),
        }),
      },
    }),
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
