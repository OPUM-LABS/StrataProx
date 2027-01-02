// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, QdeviceRoom, ServerRoom } from './schema.ts';
import { isMetro } from './derive.ts';
import { planStorages } from './extraStorage.ts';
import { withSwitchRoom } from './switchEdit.ts';
import { indexOfKey } from './switches.ts';
import { nameableDevices } from './naming.ts';
import { canAddUps, serversIn, upsRooms } from './ups.ts';
import { withUpsMoved } from './upsKept.ts';

/**
 * Which room a device stands in, by its key among the devices (`server-1`, `nas-nas`, `pbs` …):
 * the racks, the room cards and the names use the same. Pure.
 */

type Config = ProjectConfig;

const storageOf = (c: Config, key: string) =>
  planStorages(c).find((p) => key === `nas-${p.id}` || key === `san-${p.id}`);

const upsAt = (c: Config, key: string) => {
  const r = upsRooms(c).find((x) => x.names.includes(key));
  return r && { room: r.room, at: r.names.indexOf(key) };
};

/** The second room, still empty. */
export const withSecondRoom = (c: Config): Config => ({ ...c, rooms: { ...c.rooms, both: true } });

/** Without an empty room: its name and its racks go with it. */
export function withoutRoom(c: Config, room: ServerRoom): Config {
  const rooms = { ...c.rooms };
  delete rooms.both;
  const names: typeof rooms.names = [...rooms.names];
  names[room === 'a' ? 0 : 1] = '';
  const next: Config = { ...c, rooms: { ...rooms, names } };
  if (!c.racks?.rooms?.[room]) return next;
  const { rooms: racked, ...racks } = c.racks;
  const left = { ...racked };
  delete left[room];
  return { ...next, racks: { ...racks, ...(Object.keys(left).length > 0 ? { rooms: left } : {}) } };
}

/** Why a device cannot go to the other room, or null. */
export function roomFixed(c: Config, key: string): 'ups' | 'fc' | 'pair' | 'mirror' | null {
  const ups = upsAt(c, key);
  if (ups) return canAddUps(c, ups.room === 'a' ? 'b' : 'a') ? null : 'ups';
  // They stand with the switches they were planned with, one for each path.
  if (/^fc-/.test(key)) return 'fc';
  // The second one of a pair goes where the first one is not.
  if (key === 'router-2') return 'pair';
  if (isMetro(c.storage) && /^san-.+[AB]$/.test(key) && !storageOf(c, key)) return 'mirror';
  return null;
}

/** The device in another room; its place in a rack is free again. */
export function withDeviceRoom(c: Config, key: string, room: QdeviceRoom): Config {
  if (roomFixed(c, key)) return c;
  const next = placedIn(c, key, room);
  if (next === c || !next.racks?.place?.[key]) return next;
  const place = { ...next.racks.place };
  delete place[key];
  return { ...next, racks: { ...next.racks, place } };
}

function placedIn(c: Config, key: string, to: QdeviceRoom): Config {
  const rooms = (patch: Partial<Config['rooms']>): Config => ({
    ...c,
    rooms: { ...c.rooms, ...patch },
  });
  if (key === 'qdevice') return rooms({ qdevice: to });
  if (to === 'c') return c;
  const room: ServerRoom = to;
  const ups = upsAt(c, key);
  if (ups) return withUpsMoved(c, ups.room, ups.at, room);
  const server = /^server-(\d+)$/.exec(key);
  if (server) {
    const count = c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;
    const servers = Array.from({ length: count }, (_, i) => c.rooms.servers[i] ?? 'a');
    servers[Number(server[1]) - 1] = room;
    return rooms({ servers });
  }
  const sw = indexOfKey(key);
  if (sw !== null) return withSwitchRoom(c, sw, room);
  if (key === 'router') return rooms({ router: room });
  if (key === 'pdm') return c.manager ? { ...c, manager: { ...c.manager, room } } : c;
  if (key === 'pbs' || key === 'veeam') return rooms({ backup: room });
  if (c.racks?.own?.some((o) => o.id === key))
    return {
      ...c,
      racks: { ...c.racks, own: c.racks.own.map((o) => (o.id === key ? { ...o, room } : o)) },
    };
  const p = storageOf(c, key);
  if (!p) return c;
  if (p.index === undefined) return rooms({ storage: room });
  return {
    ...c,
    storage: {
      ...c.storage,
      extra: c.storage.extra.map((e, i) => (i === p.index ? { ...e, room } : e)),
    },
  };
}

/** Everything of room B goes to room A, and the plan has one room. */
export function withOneRoom(c: Config): Config {
  const keys = [
    ...serversIn(c, 'b').map((n) => `server-${n}`),
    ...nameableDevices(c).flatMap((d) => (d.room === 'b' ? [d.key] : [])),
  ];
  const next = keys.reduce((x, key) => withDeviceRoom(x, key, 'a'), c);
  return withoutRoom(next, 'b');
}
