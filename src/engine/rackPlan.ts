// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { passthroughServers } from '../model/hardware.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  isHomelab,
  isMetro,
  managerRoom,
  roomName,
  storageRoom,
  switchRoom,
} from '../model/derive.ts';
import { disksOn, isLocal, planStorages } from '../model/extraStorage.ts';
import { nameableDevices, withName } from '../model/naming.ts';
import type {
  ProjectConfig,
  RackItem,
  RackPlace,
  RacksConfig,
  ServerRoom,
} from '../model/schema.ts';
import { upsRooms } from '../model/ups.ts';
import { fibreChannel } from './cables.ts';
import { allNodes } from './networkRenderer.ts';
import { deviceLabel } from './deviceList.ts';
import { powerPlan } from './power.ts';
import { backupHosts } from './switchFailure.ts';
import {
  allSwitches,
  indexOfKey,
  letterOf,
  onlyForMaintenance,
  switchIndex,
  switchKey,
  THIRD_SWITCH,
} from '../model/switches.ts';

/**
 * The racks: which devices of the design stand in which room, how high they are, and where each
 * one goes. Heights and power supplies are suggestions until the user says otherwise; StrataProx
 * arranges the devices until the user moves one. Pure.
 */

export const RACK_UNITS = 42;
export const ROOMS: readonly ServerRoom[] = ['a', 'b'];

/** `taken`: room that belongs to something outside of the project. */
export type RackKind = 'server' | 'storage' | 'backup' | 'switch' | 'ups' | 'other' | 'taken';

export interface RackDevice {
  /** `server-1`, `switch-0`, `san-<id>`, `ups-a1`, `rack.1` …; key of what the user says about it. */
  key: string;
  name: string;
  kind: RackKind;
  room: ServerRoom;
  units: number;
  /** Power supplies, each with a cable to a power strip. */
  feeds: number;
}

export interface PlacedDevice extends RackDevice {
  /** Its lowest unit, counted from the bottom. */
  at: number;
}

export interface Rack {
  /** `a0`: the room and the number in it. */
  id: string;
  room: ServerRoom;
  index: number;
  name: string;
  units: number;
  /** From top to bottom. */
  devices: PlacedDevice[];
}

export interface RackPlan {
  racks: Rack[];
  /** What no rack of its room has room for. */
  homeless: RackDevice[];
}

export const racksPlanned = (config: ProjectConfig): boolean =>
  config.racks !== undefined && config.racks.use !== 'none';

/** 3.5-inch disks and extension cards need the height; small disks fit at the front of one unit. */
export function suggestedServerUnits(config: ProjectConfig, node: number): number {
  const { storage } = config;
  let small = storage.bootDisk === 'single' ? 1 : 2;
  let large = 0;
  const add = (count: number, media: 'nvme' | 'ssd' | 'hdd') => {
    if (media === 'hdd') large += count;
    else small += count;
  };
  for (const p of planStorages(config)) {
    // The disk of LVM-thin or a directory counts once somebody has said what it is.
    if (p.main && isLocal(p) && !storage.local.media) continue;
    const set = disksOn(config, p, node);
    if (set) add(set.disks, set.media);
  }
  if (large > 12 || small > 24) return 4;
  return large > 0 || small > 10 || passthroughServers(config).includes(node) ? 2 : 1;
}

/** Everything of the design that stands in room A or B, with what the user added. */
export function rackDevices(config: ProjectConfig, locale: Locale = 'en'): RackDevice[] {
  const M = MESSAGES[locale];
  const { racks } = config;
  const ups = (powerPlan(config)?.rooms ?? []).flatMap((r) =>
    r.units.map(({ name: key, va }, k): RackDevice => ({
      key,
      name: withName(config, M.engine.racks.ups(k + 1, r.ups.length === 1), key),
      kind: 'ups',
      room: r.room,
      units: racks?.units?.[key] ?? ((va ?? r.need ?? 0) > 3000 ? 4 : 2),
      feeds: 0,
    })),
  );
  const own = (racks?.own ?? []).map((o): RackDevice => ({
    ...{ key: o.id, name: rackItemName(o, locale), kind: o.placeholder ? 'taken' : 'other' },
    ...{ room: o.room, units: o.units, feeds: o.placeholder ? 0 : o.feeds },
  }));
  return [...designDevices(config, locale), ...ups, ...own];
}

/** The same without the UPSs, which are as large as what hangs on them, and without own items. */
export function designDevices(config: ProjectConfig, locale: Locale = 'en'): RackDevice[] {
  const M = MESSAGES[locale];
  const names = M.engine.network.oob;
  const t = M.engine.racks;
  const { racks, storage } = config;
  const out: RackDevice[] = [];
  // At home, devices have one power supply.
  const two = isHomelab(config) ? 1 : 2;
  const add = (
    key: string,
    name: string,
    kind: RackKind,
    room: ServerRoom,
    units: number,
    feeds: number,
  ) =>
    out.push({
      ...{ key, name, kind, room },
      units: racks?.units?.[key] ?? units,
      feeds: racks?.feeds?.[key] ?? feeds,
    });

  // One for remote maintenance only is a small one, with one power supply.
  for (const i of allSwitches(config))
    add(switchKey(i), withName(config, deviceLabel(config, switchKey(i), locale), switchKey(i)), 'switch', switchRoom(config, i), 1, i === THIRD_SWITCH && onlyForMaintenance(config) ? 1 : two); // prettier-ignore
  for (const f of fibreChannel(config))
    for (let i = 0; i < f.switches; i++)
      add(
        `fc-${f.id}-${i}`,
        withName(config, t.fcSwitch(i + 1), `fc-${f.id}-${i}`),
        'switch',
        switchRoom(config, i),
        1,
        two,
      );

  // The router of the internet line hangs where the line comes in.
  if (config.network.router?.kind === 'firewall')
    for (const d of nameableDevices(config).filter((x) => x.type === 'fw'))
      add(d.key, withName(config, deviceLabel(config, d.key, locale), d.key), 'switch', d.room === 'b' ? 'b' : 'a', 1, two); // prettier-ignore

  for (const n of allNodes(config))
    add(`server-${n.index}`, n.hostname, 'server', config.rooms.servers[n.index - 1] ?? 'a', suggestedServerUnits(config, n.index), two); // prettier-ignore

  for (const p of planStorages(config)) {
    const room = p.main ? storageRoom(config) : (storage.extra[p.index!]?.room ?? 'a');
    if (p.kind === 'shared-file')
      add(`nas-${p.id}`, withName(config, names.nas(p.id), `nas-${p.id}`), 'storage', room, 2, two);
    if (p.kind !== 'shared-block') continue;
    if (p.main && isMetro(storage))
      for (const [r, array] of [['a', 'A'], ['b', 'B']] as const) // prettier-ignore
        add(`san-${p.id}${array}`, withName(config, names.san(p.id, array), `san-${p.id}${array}`), 'storage', r, 2, two); // prettier-ignore
    else
      add(`san-${p.id}`, withName(config, names.san(p.id, ''), `san-${p.id}`), 'storage', room, 2, two); // prettier-ignore
  }

  for (const h of backupHosts(config))
    if (!(h === 'pbs' && config.backup.pbsPlacement !== 'dedicated'))
      add(h, withName(config, names.backupHost[h], h), 'backup', config.rooms.backup, 2, two);
  const manager = managerRoom(config);
  if (manager) add('pdm', withName(config, t.manager, 'pdm'), 'other', manager, 1, two);
  // A small machine on a shelf; in room C it needs no rack.
  if (hasQdevice(config) && config.rooms.qdevice !== 'c')
    add('qdevice', withName(config, t.qdevice, 'qdevice'), 'other', config.rooms.qdevice, 1, 1);

  return out;
}

/** What stands there besides the design: its name, or what it is as long as it has none. */
export function rackItemName({ name, placeholder }: RackItem, locale: Locale): string {
  const { newTaken, newOwn } = MESSAGES[locale].wizard.racks;
  return name || (placeholder ? newTaken : newOwn);
}

const hasQdevice = ({ cluster }: ProjectConfig) =>
  cluster.deployment === 'cluster' && cluster.qdevice === 'available';

/** The racks of a room as entered; one of the usual height where nothing was. */
export const racksOf = (config: ProjectConfig, room: ServerRoom) =>
  config.racks?.rooms?.[room] ?? [{ units: RACK_UNITS, name: '' }];

const overlaps = (a: { at: number; units: number }, b: { at: number; units: number }) =>
  a.at < b.at + b.units && b.at < a.at + a.units;

/** Whether `units` from `at` on are free in the rack, without `key` itself. */
export const isFree = (rack: Rack, at: number, units: number, key = ''): boolean =>
  at >= 1 &&
  at + units - 1 <= rack.units &&
  rack.devices.every((d) => d.key === key || !overlaps(d, { at, units }));

/** The next free place above or below; null when there is none. */
export function nextFree(rack: Rack, device: PlacedDevice, up: boolean): number | null {
  for (let at = device.at + (up ? 1 : -1); at >= 1 && at <= rack.units; at += up ? 1 : -1)
    if (isFree(rack, at, device.units, device.key)) return at;
  return null;
}

/** The lowest free place, or the highest one. */
const findFree = (rack: Rack, units: number, fromTop: boolean): number | null => {
  const last = rack.units - units + 1;
  for (let i = 0; i < last; i++) {
    const at = fromTop ? last - i : i + 1;
    if (isFree(rack, at, units)) return at;
  }
  return null;
};

/** Heavy things below, switches on top where the cables come together. */
const ORDER: readonly RackKind[] = [
  'ups',
  'storage',
  'server',
  'backup',
  'switch',
  'other',
  'taken',
];

/** Null when the racks are not planned. */
export function rackPlan(config: ProjectConfig, locale: Locale = 'en'): RackPlan | null {
  if (!racksPlanned(config)) return null;
  const t = MESSAGES[locale].engine.racks;
  const devices = rackDevices(config, locale);
  const racks: Rack[] = [];
  const homeless: RackDevice[] = [];
  // A rack somebody put into an empty room is there as well.
  const used = ROOMS.filter((r) => config.racks?.rooms?.[r] || devices.some((d) => d.room === r));
  for (const room of used) {
    const here = racksOf(config, room).map((r, index): Rack => ({
      ...{ id: `${room}${index}`, room, index, units: r.units, devices: [] },
      name: r.name || t.rack(used.length > 1 ? room.toUpperCase() : '', index + 1),
    }));
    const own = devices.filter((d) => d.room === room);
    // What the user placed comes first; where it no longer fits, it is arranged like the rest.
    const rest = own.filter((d) => {
      const place = config.racks?.place?.[d.key] ?? config.racks?.kept?.[d.key];
      const rack = place && here[place.rack];
      if (!rack || !isFree(rack, place.at, d.units)) return true;
      rack.devices.push({ ...d, at: place.at });
      return false;
    });
    for (const kind of ORDER)
      for (const d of rest.filter((x) => x.kind === kind)) {
        const top = kind === 'switch' || kind === 'other' || kind === 'taken';
        const spot = here.flatMap((rack) => {
          const at = findFree(rack, d.units, top);
          return at === null ? [] : [{ rack, at }];
        })[0];
        if (spot) spot.rack.devices.push({ ...d, at: spot.at });
        else homeless.push(d);
      }
    for (const r of here) r.devices.sort((a, b) => b.at - a.at);
    racks.push(...here);
  }
  return { racks, homeless };
}

/** Where everything is now: written down once the user moves something, so that nothing else goes. */
export const placesOf = (plan: RackPlan): Record<string, RackPlace> =>
  Object.fromEntries(
    plan.racks.flatMap((r) => r.devices.map((d) => [d.key, { rack: r.index, at: d.at }])),
  );

/** `device` in another place, and all others where they are. */
export function movedTo(
  config: ProjectConfig,
  plan: RackPlan,
  key: string,
  to: RackPlace,
): RacksConfig {
  const racks = { ...config.racks!, place: { ...placesOf(plan), [key]: to } };
  delete racks.kept;
  return racks;
}

export const usedUnits = (rack: Rack): number => rack.devices.reduce((n, d) => n + d.units, 0);

/** What is left in a rack: all of it, and the most in one piece. */
export function freeUnits(rack: Rack): { all: number; largest: number } {
  const gaps = rackRows(rack).flatMap((r) => (r.device ? [] : [r.to - r.from + 1]));
  return { all: gaps.reduce((a, b) => a + b, 0), largest: Math.max(0, ...gaps) };
}

/** Two strips where devices have two power supplies, one plug on each; `outlets` of the fuller. */
export function powerStrips(rack: Rack): { count: number; outlets: number } {
  const both = rack.devices.filter((d) => d.feeds > 1).length;
  const single = rack.devices.filter((d) => d.feeds === 1).length;
  if (both + single === 0) return { count: 0, outlets: 0 };
  return both > 0
    ? { count: 2, outlets: both + Math.ceil(single / 2) }
    : { count: 1, outlets: single };
}

/** The units of a rack from the top, free ones together: for a table. */
export function rackRows(rack: Rack): { from: number; to: number; device: PlacedDevice | null }[] {
  const rows: { from: number; to: number; device: PlacedDevice | null }[] = [];
  let top = rack.units;
  for (const d of rack.devices) {
    const upper = d.at + d.units - 1;
    if (upper < top) rows.push({ from: upper + 1, to: top, device: null });
    rows.push({ from: d.at, to: upper, device: d });
    top = d.at - 1;
  }
  if (top > 0) rows.push({ from: 1, to: top, device: null });
  return rows;
}

/** The room as a heading; nothing to say with a single one. */
export const rackRoom = (config: ProjectConfig, room: ServerRoom, locale: Locale): string =>
  MESSAGES[locale].wizard.cluster.sites.roomOption(roomName(config, room));

/** Where a switch stands in its rack: the unit at its top. */
export interface SwitchPlace {
  rack: string;
  unit: number;
}

/**
 * The switches from top to bottom, one rack after the other, by number. While no rack is planned
 * they stand as somebody put them, else by their letters.
 */
export function switchesInOrder(
  config: ProjectConfig,
  locale: Locale = 'en',
): { index: number; place: SwitchPlace | null }[] {
  const there = allSwitches(config);
  const plan = rackPlan(config, locale);
  if (plan) {
    const placed = plan.racks.flatMap((r) =>
      r.devices.flatMap((d) => {
        const index = indexOfKey(d.key);
        return index !== null && there.includes(index)
          ? [{ index, place: { rack: r.name, unit: d.at + d.units - 1 } }]
          : [];
      }),
    );
    const rest = there.filter((i) => !placed.some((p) => p.index === i));
    return [...placed, ...rest.map((index) => ({ index, place: null }))];
  }
  const given = (config.network.switch.order ?? []).map(switchIndex).filter((i) => there.includes(i)); // prettier-ignore
  return [...new Set([...given, ...there])].map((index) => ({ index, place: null }));
}

/** The same device before and after an edit, whatever its number is now. */
const whoIs = (config: ProjectConfig, key: string): string => {
  const server = /^server-(\d+)$/.exec(key);
  if (server) return `server ${allNodes(config)[Number(server[1]) - 1]?.hostname ?? key}`;
  // The name of a UPS says its room only while both have servers.
  for (const { room, names } of upsRooms(config))
    if (names.includes(key)) return `ups ${room}${names.indexOf(key)}`;
  const index = indexOfKey(key);
  return index === null ? key : `switch ${letterOf(config, index)}`;
};

/** Racks StrataProx arranged stay as they are when something comes or goes: the new one finds a gap. */
export function withRacksKept(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  if (!racksPlanned(before) || !racksPlanned(after) || after.racks!.place) return after;
  const racks = { ...after.racks! };
  delete racks.kept;
  const plain = { ...after, racks };
  // Somebody asked to have them arranged anew.
  if ((before.racks!.place || before.racks!.kept) && !after.racks!.kept) return plain;
  const placed = (c: ProjectConfig) =>
    new Map(
      (rackPlan(c)?.racks ?? []).flatMap((r) =>
        r.devices.map((d) => [whoIs(c, d.key), { d, at: { rack: r.index, at: d.at } }] as const),
      ),
    );
  const was = placed(before);
  const stays = [...placed(plain)].flatMap(([who, now]) => {
    const old = was.get(who);
    // In another room, or of another height, it is mounted anew.
    return old && old.d.room === now.d.room && old.d.units === now.d.units ? [{ now, old }] : [];
  });
  if (stays.every(({ now, old }) => now.at.rack === old.at.rack && now.at.at === old.at.at))
    return plain;
  const kept = Object.fromEntries(stays.map(({ now, old }) => [now.d.key, old.at]));
  return { ...plain, racks: { ...racks, kept } };
}
