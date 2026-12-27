import type { ProjectConfig, RoomUps, ServerRoom } from './schema.ts';

/**
 * The UPSs, room by room. `power.ups` says it for every room with servers; `power.rooms` keeps
 * only what is different in one of them, or a UPS in a room without servers. Pure.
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

export interface UpsRoom {
  room: ServerRoom;
  /** Their names in NUT, among the devices and in the racks. */
  names: string[];
  servers: number[];
  /** Size of each one as entered; null = StrataProx reckons it. */
  va: number | null;
  runtimeMin: number;
  /** By UPS; '' = not decided. */
  addresses: string[];
}

/** The rooms with a UPS. */
export function upsRooms(c: Config): UpsRoom[] {
  const two = POWER_ROOMS.every((r) => serversIn(c, r).length > 0);
  return POWER_ROOMS.flatMap((room) => {
    const count = COUNT[upsKind(c, room)];
    if (count === 0) return [];
    const servers = serversIn(c, room);
    const own = c.power.rooms?.[room];
    const prefix = two || servers.length === 0 ? `ups-${room}` : 'ups';
    return [
      {
        ...{ room, servers },
        names: Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`),
        va: own?.va ?? null,
        runtimeMin: own?.runtimeMin ?? c.power.runtimeMin,
        addresses: Array.from({ length: count }, (_, i) => own?.addresses?.[i] ?? ''),
      },
    ];
  });
}

/** Those whose servers shut down in time. */
export const upsForServers = (c: Config): UpsRoom[] =>
  upsRooms(c).filter((r) => r.servers.length > 0);

/** The least time a battery gives the servers, or any battery where no servers hang on one. */
export const leastRuntime = (c: Config): number => {
  const rooms = upsForServers(c).length > 0 ? upsForServers(c) : upsRooms(c);
  return rooms.length > 0 ? Math.min(...rooms.map((r) => r.runtimeMin)) : c.power.runtimeMin;
};

/** One room's UPS, changed; the other room keeps what it has. */
export function withRoomUps(c: Config, room: ServerRoom, patch: Partial<RoomUps>): Config {
  const all = Object.fromEntries(
    POWER_ROOMS.map((r) => [
      r,
      { ...c.power.rooms?.[r], ups: upsKind(c, r), ...(r === room ? patch : {}) },
    ]),
  ) as Record<ServerRoom, RoomUps & { ups: UpsKind }>;
  const kinds = POWER_ROOMS.map((r) => all[r].ups);
  // Everything that only asks whether there is a UPS reads this one.
  const ups: UpsKind = kinds.includes('two') ? 'two' : kinds.includes('one') ? 'one' : 'none';
  const power = { ...c.power, ups };
  // With a UPS in one room only, its time is the one of the design.
  const single = kinds.filter((k) => k !== 'none').length === 1;
  const own = all[room].runtimeMin;
  if (single && all[room].ups !== 'none' && own !== undefined) power.runtimeMin = own;
  const next = { ...c, power };
  const rooms: NonNullable<Config['power']['rooms']> = {};
  for (const r of POWER_ROOMS) {
    const { ups: kind, va, runtimeMin, addresses } = all[r];
    const entry: RoomUps = {
      ...(kind === usual(next, r) ? {} : { ups: kind }),
      ...(va && kind !== 'none' ? { va } : {}),
      ...(runtimeMin !== undefined && runtimeMin !== power.runtimeMin && kind !== 'none'
        ? { runtimeMin }
        : {}),
      ...(addresses?.some(Boolean) && kind !== 'none' ? { addresses } : {}),
    };
    if (Object.keys(entry).length > 0) rooms[r] = entry;
  }
  delete (power as Partial<Config['power']>).rooms;
  if (Object.keys(rooms).length > 0) power.rooms = rooms;
  return next;
}

/** The same time for every UPS. */
export function withRuntime(c: Config, runtimeMin: number): Config {
  let next: Config = { ...c, power: { ...c.power, runtimeMin } };
  for (const r of POWER_ROOMS)
    if (next.power.rooms?.[r]?.runtimeMin !== undefined)
      next = withRoomUps(next, r, { runtimeMin });
  return next;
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
