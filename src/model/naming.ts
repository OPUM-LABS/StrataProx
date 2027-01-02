// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  extraRoom,
  isMetro,
  isTwoSites,
  managerRoom,
  qdeviceRoom,
  roomName,
  siteOf,
  siteRoom,
  storageRoom,
  switchRoom,
  type Room,
} from './derive.ts';
import { hasBackup } from './backupTargets.ts';
import { upsRooms } from './ups.ts';
import { onHba, planStorages } from './extraStorage.ts';
import { isRouterDevice, isRouterPair, routerOf } from './router.ts';
import type { DeviceType, ProjectConfig } from './schema.ts';
import {
  allSwitches,
  letterOf,
  networkSwitches,
  onlyForMaintenance,
  switchKey,
} from './switches.ts';

/**
 * Names from one pattern (v1.23): `abc-pve-###` → abc-pve-001, abc-pve-002, …
 * `#` is the number, one per digit (more digits are used when needed); `{type}` the kind of
 * device and `{room}` its room. Servers are numbered across all rooms, so a number is never
 * used twice. The other devices have a pattern for themselves, or none, and each server and
 * device can have a name of its own. The switch, SAN or NAS keeps its label (Switch A) beside it.
 */

/** The pattern in use; before v1.23 a prefix and the plain number. */
export const namePattern = (config: ProjectConfig): string =>
  config.network.naming.pattern || `${config.network.addressing.nodeNamePrefix}#`;

/** The network settings with another pattern; a plain prefix is stored as before v1.23. */
export function withPattern(
  network: ProjectConfig['network'],
  pattern: string,
): Pick<ProjectConfig['network'], 'addressing' | 'naming'> {
  const prefix = /^([a-z][a-z0-9-]{0,30})#$/.exec(pattern)?.[1];
  return {
    addressing: prefix ? { ...network.addressing, nodeNamePrefix: prefix } : network.addressing,
    naming: {
      ...network.naming,
      pattern: prefix ? '' : pattern,
      // The devices went by the old one: they keep it.
      ...(network.naming.devicePattern === undefined && network.naming.pattern.includes('{type}')
        ? { devicePattern: network.naming.pattern }
        : {}),
    },
  };
}

/** A room's name as part of a host name: “Zürich DC 1” → zuerich-dc-1. */
export function roomSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, (m) => (/^\p{M}+$/u.test(m) ? '' : '-'))
    .slice(0, 12)
    .replace(/^-+|-+$/g, '');
}

const slugOf = (config: ProjectConfig, room: Room) =>
  roomSlug(roomName(config, room)) || (room === 'offsite' ? 'd' : room);

/** The pattern with type and room filled in; the hashes stay. */
const filled = (config: ProjectConfig, type: DeviceType, room: Room) =>
  filledIn(config, namePattern(config), type, room);
const filledIn = (config: ProjectConfig, pattern: string, type: DeviceType, room: Room) =>
  pattern
    .replace('{type}', config.network.naming.types[type])
    .replace('{room}', slugOf(config, room));

const numbered = (pattern: string, n: number) =>
  pattern.replace(/#+/, (h) => String(n).padStart(h.length, '0'));

/** The name the pattern gives server `node` (1-based). */
export const patternName = (config: ProjectConfig, node: number): string =>
  numbered(
    filled(config, 'pve', siteRoom(siteOf(config, node))),
    config.network.naming.start + node - 1,
  );

/** The name the pattern gives with the number of server `n`, in the room of server `node`. */
export const numberedName = (config: ProjectConfig, node: number, n: number): string =>
  numbered(
    filled(config, 'pve', siteRoom(siteOf(config, node))),
    config.network.naming.start + n - 1,
  );

/** The host name of server `node`: its own, else the pattern's. */
export const hostName = (config: ProjectConfig, node: number): string =>
  config.network.naming.own[String(node)] ?? patternName(config, node);

/** The number in `host` when it is a name the pattern gives a server in `node`'s room. */
export function patternNumber(config: ProjectConfig, node: number, host: string): number | null {
  const [before, after] = filled(config, 'pve', siteRoom(siteOf(config, node))).split(/#+/);
  if (!host.startsWith(before!) || !host.endsWith(after!)) return null;
  const digits = host.slice(before!.length, host.length - after!.length);
  if (!/^\d{1,4}$/.test(digits)) return null;
  const hashes = /#+/.exec(namePattern(config))![0].length;
  return String(Number(digits)).padStart(hashes, '0') === digits ? Number(digits) : null;
}

const nodeCountOf = (config: ProjectConfig) =>
  config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;

/** Every server in a few words: `pve1 … pve3`; all of them when one has a name of its own. */
export function serverNames(config: ProjectConfig): string {
  const n = nodeCountOf(config);
  const names = Array.from({ length: n }, (_, i) => hostName(config, i + 1));
  const own = names.some((_, i) => config.network.naming.own[String(i + 1)] !== undefined);
  return own || n === 1 ? names.join(', ') : `${names[0]} … ${names.at(-1)}`;
}

/** A name cut to `max` characters at the front: the number at the end tells servers apart. */
export const shortName = (name: string, max: number): string =>
  name.length > max ? `…${name.slice(1 - max)}` : name;

export interface DeviceName {
  /**
   * `switch-0`, `oob`, `fc-<id>-0`, `nas-<id>`, `san-<id>` (+ A or B for a pair), `witness`, `pbs`,
   * `veeam`, `offsite`, `qdevice`, `pdm`, `router` (+ `router-2` for a pair), `ups1` or `ups-a1`; the racks use the same.
   */
  key: string;
  type: DeviceType;
  name: string;
}

/** Machines with an operating system: their name is a host name, used in commands. */
export const HOST_DEVICES: ReadonlySet<string> = new Set(['pbs', 'veeam', 'qdevice', 'pdm']);

/** The pattern for the devices beside the servers; '' = they have no names by themselves. */
export function devicePattern({ network }: ProjectConfig): string {
  const { naming } = network;
  return naming.devicePattern ?? (naming.pattern.includes('{type}') ? naming.pattern : '');
}

/** Every device beside the servers, with its room: all of them can have a name. */
export function nameableDevices(
  config: ProjectConfig,
): { key: string; type: DeviceType; room: Room }[] {
  const { backup, cluster, storage } = config;
  const out: { key: string; type: DeviceType; room: Room }[] = [];
  const add = (key: string, type: DeviceType, room: Room) => out.push({ key, type, room });
  // The one for remote maintenance only is counted by itself, as it is another kind.
  for (const i of networkSwitches(config)) add(switchKey(i), 'sw', switchRoom(config, i));
  const router = routerOf(config);
  const direct = [config.network, ...Object.values(config.network.nodePorts ?? {})].some((x) => x.portLayout?.some((l) => l.to === 'router')); // prettier-ignore
  if (direct || (router && isRouterDevice(router))) {
    const room = config.rooms.router ?? 'a';
    add('router', 'fw', room);
    // A pair stands apart where there are two rooms.
    if (router && isRouterDevice(router) && isRouterPair(router)) add('router-2', 'fw', isTwoSites(config) ? (room === 'a' ? 'b' : 'a') : room); // prettier-ignore
  }
  if (onlyForMaintenance(config)) add('oob', 'oob', config.rooms.oob);
  for (const p of planStorages(config)) {
    const room = p.index === undefined ? storageRoom(config) : extraRoom(config, p.index);
    if (p.kind === 'shared-file') add(`nas-${p.id}`, 'nas', room);
    if (p.kind !== 'shared-block') continue;
    if (p.main && isMetro(storage)) {
      add(`san-${p.id}A`, 'san', 'a');
      add(`san-${p.id}B`, 'san', 'b');
      if (storage.sanMirror.witness) add('witness', 'witness', 'c');
    } else add(`san-${p.id}`, 'san', room);
    if (onHba(p) && p.blockProtocol !== 'sas')
      for (let i = 0; i < (p.paths > 1 ? 2 : 1); i++)
        add(`fc-${p.id}-${i}`, 'fc', switchRoom(config, i));
  }
  if (backup.solution.includes('pbs'))
    add('pbs', 'pbs', backup.pbsPlacement === 'remote' ? 'offsite' : config.rooms.backup);
  if (backup.solution.includes('veeam')) add('veeam', 'veeam', config.rooms.backup);
  if (hasBackup(config) && backup.offsiteCopy) add('offsite', 'offsite', 'offsite');
  if (cluster.deployment === 'cluster' && cluster.qdevice === 'available')
    add('qdevice', 'qdevice', qdeviceRoom(config));
  if (config.manager) add('pdm', 'pdm', managerRoom(config) ?? (config.manager.place === 'vm' ? 'a' : 'offsite')); // prettier-ignore
  for (const r of upsRooms(config)) for (const name of r.names) add(name, 'ups', r.room);
  return out;
}

/** The names a pattern gives, by key; each kind of device is counted by itself. */
export function namesByPattern(config: ProjectConfig, pattern: string): Map<string, string> {
  // Two kinds with one short name are counted together: no two get the same name.
  const counts = new Map<string, number>();
  return new Map(
    nameableDevices(config).map(({ key, type, room }) => {
      const word = config.network.naming.types[type];
      const n = (counts.get(word) ?? 0) + 1;
      counts.set(word, n);
      return [key, numbered(filledIn(config, pattern, type, room), n)];
    }),
  );
}

export const patternDeviceName = (config: ProjectConfig, key: string): string | null => {
  const pattern = devicePattern(config);
  return pattern ? (namesByPattern(config, pattern).get(key) ?? null) : null;
};

/** The devices that have a name: their own, else the pattern's. */
export function deviceNames(config: ProjectConfig): DeviceName[] {
  const pattern = devicePattern(config);
  const given = pattern ? namesByPattern(config, pattern) : new Map<string, string>();
  return nameableDevices(config).flatMap(({ key, type }) => {
    const name = config.network.naming.devices?.[key] ?? given.get(key);
    return name ? [{ key, type, name }] : [];
  });
}

export const deviceName = (config: ProjectConfig, key: string): string | null =>
  deviceNames(config).find((d) => d.key === key)?.name ?? null;

/** Server (`server-1`) or device with another name; '' = as the pattern says. */
export function withDeviceName(config: ProjectConfig, key: string, name: string): ProjectConfig {
  const naming = { ...config.network.naming };
  const node = /^server-(\d+)$/.exec(key)?.[1];
  if (node) {
    naming.own = { ...naming.own };
    if (!name || name === patternName(config, Number(node))) delete naming.own[node];
    else naming.own[node] = name;
  } else {
    const devices = { ...naming.devices };
    if (!name || name === patternDeviceName(config, key)) delete devices[key];
    else devices[key] = name;
    if (Object.keys(devices).length > 0) naming.devices = devices;
    else delete naming.devices;
  }
  return { ...config, network: { ...config.network, naming } };
}

/** A device's label with its name: `Switch A · abc-sw-001`. */
export function withName(config: ProjectConfig, label: string, key: string): string {
  const name = deviceName(config, key);
  return name ? `${label} · ${name}` : label;
}

/** Names more than one server or device has. */
export function duplicateNames(config: ProjectConfig): string[] {
  const all = [
    ...Array.from({ length: nodeCountOf(config) }, (_, i) => hostName(config, i + 1)),
    ...deviceNames(config).map((d) => d.name),
  ];
  // A switch without a name is called by its letter: another one must not be called that.
  const letters = allSwitches(config).flatMap((i) =>
    config.network.naming.devices?.[switchKey(i)] ? [] : [letterOf(config, i).toLowerCase()],
  );
  const taken = all.filter((n) => letters.includes(n.toLowerCase().replace(/^switch\s+/, '')));
  // DNS knows no capitals.
  const plain = all.map((n) => n.toLowerCase());
  return [...new Set([...all.filter((_, i) => plain.indexOf(plain[i]!) !== i), ...taken])];
}
