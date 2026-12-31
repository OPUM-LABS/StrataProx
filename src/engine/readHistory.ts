import { keepKnown } from './measuredPower.ts';
import type { ProjectData } from '../model/schema.ts';
import { collectorRoots, factsOf, readCollectorFile } from './collector.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { slowOsds } from './lookNow.ts';
import { matchNode } from './serverImport.ts';

/**
 * The history of the servers a self-hosted service reads every night (PLAN.md v2.0 item 4).
 * A read is kept whole for each day; next to it, this summary of what changes slowly, so the
 * trends of many days need no more than one small file.
 */

export interface DiskDay {
  host: string;
  /** The SSD's own serial, which stays when it moves to another slot. */
  serial: string;
  model: string;
  name: string;
  /** Used part of its rated life in percent. */
  used: number | null;
  /** Bytes the server has written to it since it was made. */
  written: number | null;
  /** Times it could not read data back, since it was made. */
  errors: number | null;
}

export interface StorageDay {
  host: string;
  id: string;
  type: string;
  usedBytes: number;
  totalBytes: number;
}

export interface GuestDay {
  id: number;
  name: string;
  type: 'vm' | 'container';
  node: string;
}

export interface HostDay {
  host: string;
  pve: string;
  kernel: string;
}

/** Short, as there can be hundreds of disks and nights: percent and milliseconds. */
export interface CephDay {
  /** Of the room of all disks. */
  used: number | null;
  /** Number, used part and time for a write of each disk. */
  osds: [id: number, used: number | null, ms: number | null][];
  hosts: [id: number, host: string][];
  /** Those that took many times as long as the others. */
  slow: number[];
}

export interface DaySummary {
  /** The day of the read, in the time of the service. */
  day: string;
  at: string;
  hosts: HostDay[];
  disks: DiskDay[];
  storages: StorageDay[];
  guests: GuestDay[];
  /** Missing = no Ceph, or a read from before StrataProx asked for it. */
  ceph?: CephDay;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The local day of a moment, as YYYY-MM-DD. */
export function dayOf(at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

const tenth = (x: number) => Math.round(x * 10) / 10;

function cephDay({ cephCluster: c }: Pick<ServerFacts, 'cephCluster'>): CephDay | null {
  const told = c?.osds.filter((o) => o.used !== undefined || o.ms !== undefined) ?? [];
  if (!c || told.length === 0) return null;
  return {
    used: c.usedRatio === undefined ? null : tenth(c.usedRatio * 100),
    osds: told.map((o) => [o.id, o.used === undefined ? null : tenth(o.used * 100), o.ms === undefined ? null : tenth(o.ms)]), // prettier-ignore
    hosts: told.map((o) => [o.id, o.host]),
    slow: slowOsds(told.flatMap((o) => (o.ms === undefined || !o.up ? [] : [{ id: o.id, host: o.host, ms: o.ms, hdd: o.kind === 'hdd' }]))).map((o) => o.id), // prettier-ignore
  };
}

/** What a read tells that the history follows. */
export function summarize(text: string, at: Date): DaySummary {
  const out: DaySummary = {
    day: dayOf(at),
    at: at.toISOString(),
    hosts: [],
    disks: [],
    storages: [],
    guests: [],
  };
  const seen = new Set<number>();
  for (const root of collectorRoots(text)) {
    const facts = factsOf(root);
    // Every server sees the same Ceph.
    if (!out.ceph) {
      const ceph = cephDay(facts);
      if (ceph) out.ceph = ceph;
    }
    const system = obj(root.system);
    out.hosts.push({
      host: facts.host,
      pve: facts.pveVersion,
      kernel: str(system.kernel).trim(),
    });
    for (const d of facts.disks) {
      if (d.rotational || !d.wear) continue;
      out.disks.push({
        host: facts.host,
        serial: d.serial,
        model: d.model,
        name: d.name,
        used: d.wear.used,
        written: d.wear.written,
        errors: d.wear.errors,
      });
    }
    const status = obj(root.checks).storageStatus;
    for (const s of Array.isArray(status) ? status.map(obj) : []) {
      const total = num(s.total);
      const used = num(s.used);
      if (!str(s.storage) || total === null || used === null || total <= 0) continue;
      out.storages.push({
        host: facts.host,
        id: str(s.storage),
        type: str(s.type),
        usedBytes: used,
        totalBytes: total,
      });
    }
    // Pools and folders Proxmox VE knows nothing of fill up as well.
    for (const u of facts.diskUse ?? []) {
      const told = out.storages.some((x) => x.host === facts.host && u.storages.includes(x.id));
      if (u.kind === 'system' || u.kind === 'ceph' || told || !u.sizeBytes) continue;
      out.storages.push({ host: facts.host, id: u.name, type: u.kind === 'zfs' ? 'zfspool' : u.kind, usedBytes: u.usedBytes ?? 0, totalBytes: u.sizeBytes }); // prettier-ignore
    }
    for (const g of facts.guests.list ?? []) {
      // Every server of a cluster lists all guests.
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      out.guests.push({ id: g.id, name: g.name, type: g.type, node: g.node });
    }
  }
  out.guests.sort((a, b) => a.id - b.id);
  return out;
}

/** Equal as data, whatever the order of the keys. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return (
    ka.length === kb.length &&
    ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

/**
 * Puts what a read found into a project: the facts of each server it knows. The plan stays as
 * it is; a server the project has no place for is left out. Null when nothing changed.
 */
export function applyRead(project: ProjectData, text: string): ProjectData | null {
  const servers = { ...project.servers };
  let changed = false;
  let { backupServer } = project;
  for (const { parse, backup } of readCollectorFile(text)) {
    if (backup && !same(backup, backupServer)) {
      backupServer = backup;
      changed = true;
    }
    if (!parse.ok) continue;
    const node = matchNode(project.config, parse.value);
    if (node === null) continue;
    const before = servers[String(node)];
    const read = keepKnown(before, parse.value);
    if (before && same(before, read)) continue;
    servers[String(node)] = read;
    changed = true;
  }
  return changed ? { ...project, servers, ...(backupServer && { backupServer }) } : null;
}

export interface TrendPoint {
  day: string;
  value: number;
}

/** One line of the history: an SSD or a storage over the kept days. */
export interface Trend {
  key: string;
  host: string;
  name: string;
  /** Model for an SSD, type for a storage. */
  kind: string;
  points: TrendPoint[];
}

export interface SsdTrend extends Trend {
  /** GB written per day between two reads, over the days that have one. */
  perDay: TrendPoint[];
  /** Read errors at the first and the latest day, when it tells them. */
  errors: { first: number; last: number } | null;
}

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** Wear and writes of every SSD, found by its serial (or its slot when it has none). */
export function ssdTrends(days: DaySummary[]): SsdTrend[] {
  const by = new Map<string, { trend: SsdTrend; written: TrendPoint[]; errors: number[] }>();
  for (const day of days)
    for (const d of day.disks) {
      const key = d.serial ? `${d.host}/${d.serial}` : `${d.host}/${d.name}`;
      let entry = by.get(key);
      if (!entry) {
        entry = {
          trend: {
            key,
            host: d.host,
            name: d.name,
            kind: d.model,
            points: [],
            perDay: [],
            errors: null,
          },
          written: [],
          errors: [],
        };
        by.set(key, entry);
      }
      entry.trend.name = d.name;
      if (d.used !== null) entry.trend.points.push({ day: day.day, value: d.used });
      if (d.written !== null) entry.written.push({ day: day.day, value: d.written });
      if (d.errors !== null) entry.errors.push(d.errors);
    }
  return [...by.values()].map(({ trend, written, errors }) => {
    for (let i = 1; i < written.length; i++) {
      const gap = daysBetween(written[i - 1]!.day, written[i]!.day);
      const grew = written[i]!.value - written[i - 1]!.value;
      // A new SSD in the slot, or a counter that went back: no rate for that day.
      if (gap > 0 && grew >= 0)
        trend.perDay.push({ day: written[i]!.day, value: grew / gap / 1e9 });
    }
    if (errors.length > 0) trend.errors = { first: errors[0]!, last: errors.at(-1)! };
    return trend;
  });
}

/** Storage types that every server of a cluster reports the same. */
const SHARED = new Set(['rbd', 'cephfs', 'nfs', 'cifs', 'pbs', 'glusterfs', 'iscsi', 'zfs']);

/**
 * The used space of every storage in percent. A shared one (Ceph, NFS, a backup server) is
 * reported by every server and shown once.
 */
export function storageTrends(days: DaySummary[]): Trend[] {
  const by = new Map<string, Trend>();
  for (const day of days) {
    const seen = new Set<string>();
    for (const s of day.storages) {
      const shared = SHARED.has(s.type);
      const key = shared ? s.id : `${s.host}/${s.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let trend = by.get(key);
      if (!trend) {
        trend = { key, host: shared ? '' : s.host, name: s.id, kind: s.type, points: [] };
        by.set(key, trend);
      }
      trend.points.push({ day: day.day, value: (s.usedBytes / s.totalBytes) * 100 });
    }
  }
  // What all servers share first, Ceph at the top; then one server after the other.
  const rank = (t: Trend) => (t.host ? 2 : storageRole(t) === 'ceph' ? 0 : 1);
  return [...by.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.host.localeCompare(b.host, 'en', { numeric: true }) ||
      a.name.localeCompare(b.name, 'en'),
  );
}

/** What a storage is, for whoever does not know the names Proxmox VE gives them; null = its type says it. */
export type StorageRole = 'ceph' | 'backup' | 'nas' | 'system' | 'systemFiles';
export function storageRole({ kind, name }: Pick<Trend, 'kind' | 'name'>): StorageRole | null {
  if (kind === 'rbd' || kind === 'cephfs') return 'ceph';
  if (kind === 'pbs') return 'backup';
  if (kind === 'nfs' || kind === 'cifs') return 'nas';
  // The installer makes these on the disks it is installed on, also in a cluster with Ceph.
  if (name === 'local-zfs' || name === 'local-lvm') return 'system';
  return name === 'local' && kind === 'dir' ? 'systemFiles' : null;
}

export interface DayChanges {
  added: GuestDay[];
  removed: GuestDay[];
  /** Guests that moved to another server. */
  moved: { guest: GuestDay; from: string }[];
  versions: { host: string; what: 'pve' | 'kernel'; from: string; to: string }[];
  /** Servers that were read then and are not now, or the other way. */
  serversGone: string[];
  serversNew: string[];
}

/** What changed between two reads: guests, servers and versions. */
export function changesBetween(then: DaySummary, now: DaySummary): DayChanges {
  const before = new Map(then.guests.map((g) => [g.id, g]));
  const after = new Map(now.guests.map((g) => [g.id, g]));
  const hostsThen = new Map(then.hosts.map((h) => [h.host, h]));
  const hostsNow = new Set(now.hosts.map((h) => h.host));
  const versions: DayChanges['versions'] = [];
  for (const h of now.hosts) {
    const old = hostsThen.get(h.host);
    if (!old) continue;
    if (old.pve && h.pve && old.pve !== h.pve)
      versions.push({ host: h.host, what: 'pve', from: old.pve, to: h.pve });
    if (old.kernel && h.kernel && old.kernel !== h.kernel)
      versions.push({ host: h.host, what: 'kernel', from: old.kernel, to: h.kernel });
  }
  return {
    added: now.guests.filter((g) => !before.has(g.id)),
    removed: then.guests.filter((g) => !after.has(g.id)),
    moved: now.guests
      .filter((g) => before.has(g.id) && before.get(g.id)!.node !== g.node)
      .map((g) => ({ guest: g, from: before.get(g.id)!.node })),
    versions,
    serversGone: [...hostsThen.keys()].filter((h) => !hostsNow.has(h)),
    serversNew: [...hostsNow].filter((h) => !hostsThen.has(h)),
  };
}
