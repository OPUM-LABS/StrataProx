import {
  extraRoom,
  isMetro,
  qdeviceRoom,
  roomName,
  siteOf,
  siteRoom,
  storageRoom,
  switchRoom,
  type Room,
} from './derive.ts';
import { planStorages } from './extraStorage.ts';
import type { DeviceType, ProjectConfig } from './schema.ts';

/**
 * Names from one pattern (v1.23): `abc-pve-###` → abc-pve-001, abc-pve-002, …
 * `#` is the number, one per digit (more digits are used when needed); `{type}` the kind of
 * device and `{room}` its room. Servers are numbered across all rooms, so a number is never
 * used twice. Devices are named only with `{type}` in the pattern: without it they would get
 * the servers' names. The switch, SAN or NAS keeps its label (Switch A) beside the name.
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
    naming: { ...network.naming, pattern: prefix ? '' : pattern },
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
  namePattern(config)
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
  /** `pbs`, `veeam`, `qdevice`, `switch-0`, `nas-<id>`, `san-<id>` (+ A or B for a pair). */
  key: string;
  type: DeviceType;
  name: string;
}

/** Names of the devices beside the servers; none without `{type}` in the pattern. */
export function deviceNames(config: ProjectConfig): DeviceName[] {
  if (!namePattern(config).includes('{type}')) return [];
  const { backup, cluster, network } = config;
  const out: DeviceName[] = [];
  const counts = new Map<DeviceType, number>();
  const add = (key: string, type: DeviceType, room: Room) => {
    const n = (counts.get(type) ?? 0) + 1;
    counts.set(type, n);
    out.push({ key, type, name: numbered(filled(config, type, room), n) });
  };
  for (let i = 0; i < (network.switch.redundantSwitches ? 2 : 1); i++)
    add(`switch-${i}`, 'sw', switchRoom(config, i));
  for (const p of planStorages(config)) {
    const room = p.index === undefined ? storageRoom(config) : extraRoom(config, p.index);
    if (p.kind === 'shared-file') add(`nas-${p.id}`, 'nas', room);
    if (p.kind !== 'shared-block') continue;
    if (p.main && isMetro(config.storage)) {
      add(`san-${p.id}A`, 'san', 'a');
      add(`san-${p.id}B`, 'san', 'b');
    } else add(`san-${p.id}`, 'san', room);
  }
  if (backup.solution.includes('pbs'))
    add('pbs', 'pbs', backup.pbsPlacement === 'remote' ? 'offsite' : config.rooms.backup);
  if (backup.solution.includes('veeam')) add('veeam', 'veeam', config.rooms.backup);
  if (cluster.deployment === 'cluster' && cluster.qdevice === 'available')
    add('qdevice', 'qdevice', qdeviceRoom(config));
  return out;
}

export const deviceName = (config: ProjectConfig, key: string): string | null =>
  deviceNames(config).find((d) => d.key === key)?.name ?? null;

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
  return [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
}
