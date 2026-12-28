import {
  disksOn,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../model/extraStorage.ts';
import type { DiskSet, ProjectConfig } from '../model/schema.ts';
import { currentReads, type DiskUse, type ServerDisk, type ServerFacts } from '../model/serverFacts.ts'; // prettier-ignore
import { fewestDisks, oneDisk, withDisks, withDisksOn, withLayout } from '../model/storageEdit.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * The storages as the servers really have them: each server with its own disks, and the pools and
 * folders Proxmox VE knows nothing of. A cluster that grew over the years is seldom the same on
 * every server. Pure.
 */

type Servers = Record<string, ServerFacts>;

export interface RealDisk {
  sizeTb: number;
  media: DiskSet['media'];
  /** `nvme`, `sata`, `sas`, `usb`; '' = not told. */
  bus: string;
}
export interface RealUse extends DiskUse {
  node: number;
  host: string;
  /** Its disks, the largest first. */
  set: RealDisk[];
  /** Containers with a folder on it; empty for what holds disks of guests. */
  guests: { id: number; name: string }[];
}

/** As printed on it, in decimal TB. */
const nominal = (bytes: number): number =>
  (bytes < 1e12 ? Math.round(bytes / 1e9) / 1000 : Math.round(bytes / 1e10) / 100) || 0.001;
const diskOf = (d: ServerDisk): RealDisk => ({
  sizeTb: nominal(d.sizeBytes),
  media: d.transport === 'nvme' ? 'nvme' : d.rotational ? 'hdd' : 'ssd',
  bus: d.transport,
});
const isUnder = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** What the disks of a server are for; null = no read tells. */
export function realUses(servers: Servers, node: number): RealUse[] | null {
  const f = currentReads(servers)[String(node)];
  return f ? usesOf(f, node) : null;
}
export function usesOf(f: ServerFacts, node = 0): RealUse[] | null {
  if (!f.diskUse) return null;
  const by = new Map(f.disks.map((d) => [d.name, d]));
  // The deepest place counts: a disk mounted inside a pool is not the pool.
  const places = f.diskUse.flatMap((u) => (u.path ? [u.path] : []));
  const placeOf = (host: string) =>
    places.filter((p) => isUnder(host, p)).sort((a, b) => b.length - a.length)[0];
  const here = (f.guests.list ?? []).filter((g) => g.type === 'container' && g.node === f.host);
  return f.diskUse.map((u) => ({
    ...u,
    ...{ node, host: f.host },
    set: u.disks
      .flatMap((n) => by.get(n) ?? [])
      .map(diskOf)
      .sort((a, b) => b.sizeTb - a.sizeTb),
    guests: u.path
      ? here
          .filter((g) => (g.check?.folders ?? []).some((x) => placeOf(x.host) === u.path))
          .map((g) => ({ id: g.id, name: g.name }))
      : [],
  }));
}

/** Disks that no server tells a use of, such as a new one. */
export function unusedDisks(servers: Servers, node: number): RealDisk[] {
  const f = currentReads(servers)[String(node)];
  const taken = new Set(f?.diskUse?.flatMap((u) => u.disks));
  return f?.diskUse ? f.disks.filter((d) => !taken.has(d.name)).map(diskOf) : [];
}

/** Files of others: no storage of Proxmox VE lies on it. */
export const isBeside = (u: DiskUse): u is DiskUse & { kind: 'zfs' | 'folder' | 'volume' } =>
  u.kind !== 'system' && u.kind !== 'ceph' && u.storages.length === 0;
/** Of a folder where it is mounted: its volume group says little. */
export const placeName = (u: DiskUse): string => (u.kind === 'folder' && u.path) || u.name;

export interface SharedPlace {
  /** The name it has on every server. */
  name: string;
  kind: 'zfs' | 'folder' | 'volume';
  on: RealUse[];
}
/** Pools and folders with files that are no storage of Proxmox VE, by name, with all servers. */
export function besideProxmox(servers: Servers): SharedPlace[] {
  const out = new Map<string, SharedPlace>();
  for (const node of Object.keys(currentReads(servers))
    .map(Number)
    .sort((a, b) => a - b))
    for (const u of realUses(servers, node) ?? []) {
      if (!isBeside(u)) continue;
      const name = placeName(u);
      const key = `${u.kind} ${name}`;
      const there = out.get(key);
      if (there) there.on.push(u);
      else out.set(key, { name, kind: u.kind, on: [u] });
    }
  // What containers use comes before a disk nobody needs.
  const used = (p: SharedPlace) => p.on.reduce((n, u) => n + u.guests.length, 0);
  return [...out.values()].sort((a, b) => used(b) - used(a) || a.name.localeCompare(b.name));
}

/** The entry of a server that holds this storage. */
export const realUseOf = (servers: Servers, node: number, id: string): RealUse | undefined =>
  realUses(servers, node)?.find((u) => u.storages.includes(id));

/** What the design would say about disks that are there; null = it cannot. */
function setOf(c: ProjectConfig, p: PlanStorage, u: RealUse): DiskSet | null {
  const [first] = u.set;
  if (!first) return null;
  if (oneDisk(p)) {
    const sizeTb = Math.round(u.set.reduce((n, d) => n + d.sizeTb, 0) * 100) / 100;
    return sizeTb >= 0.1 ? { disks: 1, sizeTb, media: first.media } : null;
  }
  if (u.set.length < fewestDisks(c, p)) return null;
  // The smallest one says what all of a group can hold.
  const { sizeTb, media } = u.set.at(-1)!;
  return sizeTb >= 0.1 ? { disks: u.set.length, sizeTb, media } : null;
}
/** The room of a volume is a little less than its disk: that is no other disk. */
const same = (a: DiskSet, b: DiskSet) =>
  a.disks === b.disks && a.media === b.media && Math.abs(a.sizeTb - b.sizeTb) <= b.sizeTb * 0.04;

export interface DiskDifference {
  id: string;
  node: number;
  host: string;
  /** null = the design does not say. */
  design: DiskSet | null;
  real: DiskSet;
}

const onDisks = (c: ProjectConfig) =>
  planStorages(c).filter(
    (p) => (isLocal(p) || p.kind === 'zfs-replication') && storageDetails(c, p).place === 'own',
  );

/** Storages on disks of the servers where the design says something else than is there. */
export function diskDifferences(c: ProjectConfig, servers: Servers): DiskDifference[] {
  const hosts = new Map(allNodes(c).map((n) => [n.index, n.hostname]));
  return onDisks(c).flatMap((p) =>
    storageNodes(c, p).flatMap((node) => {
      const use = realUseOf(servers, node, p.id);
      const real = use && setOf(c, p, use);
      const design = disksOn(c, p, node);
      return real && !(design && same(design, real))
        ? [{ id: p.id, node, host: hosts.get(node) ?? use.host, design, real }]
        : [];
    }),
  );
}

/** The design with the disks that are there. What no server tells stays as it is. */
export function withRealDisks(config: ProjectConfig, servers: Servers): ProjectConfig {
  const differ = diskDifferences(config, servers);
  return onDisks(config)
    .filter((p) => differ.some((d) => d.id === p.id))
    .reduce((c, p) => {
      const found = storageNodes(c, p).flatMap((node) => {
        const use = realUseOf(servers, node, p.id);
        const set = use && setOf(c, p, use);
        return set ? [{ node, set, layout: use.layout }] : [];
      });
      const told = new Set(found.map((f) => f.node));
      const before = new Map(storageNodes(c, p).map((n) => [n, disksOn(c, p, n)]));
      // What most of them have stands for all; the others are named.
      const alike = (s: DiskSet) => found.filter((f) => same(f.set, s)).length;
      const usual = found.reduce((a, b) => (alike(b.set) > alike(a.set) ? b : a));
      const layout = (['mirror', 'raidz1', 'raidz2'] as const).find((l) => l === usual.layout);
      const zfs = p.kind === 'local-zfs' || p.kind === 'zfs-replication';
      let next = zfs && layout ? withLayout(c, p, layout) : c;
      next = withDisks(next, p, usual.set);
      for (const node of storageNodes(next, p)) {
        const set = told.has(node)
          ? found.find((f) => f.node === node)!.set
          : (before.get(node) ?? null);
        next = withDisksOn(next, p, node, set && !same(set, usual.set) ? set : null);
      }
      return next;
    }, config);
}

/** What one disk of a server is for, in few words; '' = nobody tells. */
export function diskPurpose(f: ServerFacts, disk: string, system: string): string {
  const u = f.diskUse?.find((x) => x.disks.includes(disk));
  if (!u) return '';
  if (u.kind === 'system') return system;
  return u.storages.join(', ') || placeName(u);
}
