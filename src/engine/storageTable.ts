// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerDisk, type ServerFacts } from '../model/serverFacts.ts';
import { diskState, yearsLeft, type WearState } from './measuredWear.ts';
import { allNodes } from './networkRenderer.ts';
import { isBeside, placeName, realUses, type RealUse } from './realStorage.ts';
import { fullAt, shareOf, STORE_FULL, storageFills } from './storageFill.ts';

/**
 * The storages of a running cluster as one table: a row for each of them, a column for each
 * server, and what in it needs a look. Every fact stands in it once. Pure.
 */

type Servers = Record<string, ServerFacts>;

export interface TableRow {
  key: string;
  /** `shared` is there for all servers: it has no cells. */
  kind: 'system' | 'storage' | 'beside' | 'ceph' | 'shared';
  /** Its name; of the system '', which has a word in each language. */
  name: string;
  /** Storages of Proxmox VE on it. */
  storages: string[];
  /** New VMs go here. */
  main: boolean;
  /** By column: the same on every server of it. Empty = not there. */
  cells: RealUse[][];
  /** Room of all servers together, for Ceph and what is shared; null = not told. */
  all: { usedBytes: number; sizeBytes: number } | null;
}
export interface TableColumn {
  servers: { node: number; host: string }[];
  /** No read tells what is in it. */
  unread: boolean;
}
export type Look = {
  row: string;
  /** null = it is not one of a server. */
  node: number | null;
  host: string;
  /** Not only something to keep an eye on. */
  bad: boolean;
} & (
  | { what: 'full'; percent: number }
  /** A pool with errors, or without one of its disks. */
  | { what: 'pool' }
  /** More disks carry something of Ceph than it uses there: one is left from another cluster. */
  | { what: 'odd'; carry: number; used: number }
  | { what: 'disk'; disk: ServerDisk; state: WearState; years: number | null }
);
export interface StorageTable {
  rows: TableRow[];
  columns: TableColumn[];
  looks: Look[];
}

/** Up to this many servers, each has a column of its own. */
const ALONE = 4;

const keyOf = (u: RealUse): string =>
  u.kind === 'system' || u.kind === 'ceph'
    ? u.kind
    : isBeside(u)
      ? `${u.kind} ${placeName(u)}`
      : u.storages.join(', ');

const BAD: readonly WearState[] = ['failing', 'worn', 'soon', 'errors'];

/** What needs somebody, the worst first. */
function looksOf(uses: ReadonlyMap<number, RealUse[]>, servers: Servers): Look[] {
  const reads = currentReads(servers);
  const out: Look[] = [];
  const osds = Object.values(reads).find((f) => f.cephCluster)?.cephCluster?.osds ?? [];
  for (const [node, list] of uses) {
    const f = reads[String(node)]!;
    for (const u of list) {
      const at = { row: keyOf(u), node, host: u.host };
      const mine = osds.filter((o) => o.host === u.host).length;
      if (u.kind === 'ceph' && mine > 0 && u.disks.length > mine)
        out.push({ ...at, bad: true, what: 'odd', carry: u.disks.length, used: mine });
      const share = shareOf(u);
      if (share !== null && share >= fullAt(u.kind))
        out.push({ ...at, bad: true, what: 'full', percent: Math.round(share * 100) });
      if (u.layout && f.zfs?.some((z) => z.name === u.name && !z.well))
        out.push({ ...at, bad: true, what: 'pool' });
      for (const disk of f.disks.filter((d) => u.disks.includes(d.name))) {
        const state = diskState(disk);
        if (!BAD.includes(state) && state !== 'watch') continue;
        const years = disk.wear && !disk.rotational ? yearsLeft(disk.wear) : null;
        out.push({ ...at, bad: BAD.includes(state), what: 'disk', disk, state, years });
      }
    }
  }
  const order = (l: Look) => (l.bad ? 0 : 2) + (l.what === 'disk' ? 1 : 0);
  return out.sort((a, b) => order(a) - order(b));
}

/** null = nothing was read that could be shown. */
export function storageTable(config: ProjectConfig, servers: Servers): StorageTable | null {
  const nodes = allNodes(config);
  const uses = new Map<number, RealUse[]>();
  for (const { index } of nodes) {
    const found = realUses(servers, index);
    if (found) uses.set(index, found);
  }
  if (uses.size === 0) return null;

  // ---- Columns: with many servers, those that are alike share one
  const columns: TableColumn[] = [];
  const known = new Map<string, TableColumn>();
  for (const { index: node, hostname: host } of nodes) {
    const mine = uses.get(node);
    const like = JSON.stringify(mine?.map((u) => [keyOf(u), u.set, u.layout]) ?? null);
    const there = nodes.length > ALONE ? known.get(like) : undefined;
    if (there) there.servers.push({ node, host });
    else {
      const column = { servers: [{ node, host }], unread: !mine };
      known.set(like, column);
      columns.push(column);
    }
  }

  // ---- Rows
  const plan = planStorages(config);
  const main = plan.find((p) => p.main)?.id ?? '';
  const fills = storageFills(servers);
  const roomOf = (id: string) => {
    const f = fills.find((x) => x.id === id && x.host === '');
    return f ? { usedBytes: f.usedBytes, sizeBytes: f.totalBytes } : null;
  };
  const rows = new Map<string, TableRow>();
  for (const u of [...uses.values()].flat()) {
    const key = keyOf(u);
    if (!rows.has(key))
      rows.set(key, {
        key,
        kind: u.kind === 'system' || u.kind === 'ceph' ? u.kind : isBeside(u) ? 'beside' : 'storage', // prettier-ignore
        name: u.kind === 'system' ? '' : u.kind === 'ceph' ? 'Ceph' : isBeside(u) ? placeName(u) : key, // prettier-ignore
        ...{ storages: [], main: false, all: null },
        cells: columns.map((c) =>
          c.servers.flatMap((s) => uses.get(s.node)?.filter((x) => keyOf(x) === key) ?? []),
        ),
      });
    const row = rows.get(key)!;
    row.storages = [...new Set([...row.storages, ...u.storages])];
  }
  // Which disks it has no read tells; it is the storage of most VMs all the same.
  if (!rows.has('ceph') && plan.some((p) => p.kind === 'ceph'))
    rows.set('ceph', { key: 'ceph', kind: 'ceph', name: 'Ceph', storages: [], main: false, all: null, cells: columns.map(() => []) }); // prettier-ignore
  const ceph = rows.get('ceph');
  if (ceph) {
    ceph.storages = plan.filter((p) => p.kind === 'ceph').map((p) => p.id);
    ceph.all = ceph.storages.map(roomOf).find((x) => x !== null) ?? null;
  }
  for (const p of plan.filter((x) => x.kind === 'shared-file' || x.kind === 'shared-block'))
    rows.set(`shared ${p.id}`, {
      ...{ key: `shared ${p.id}`, kind: 'shared', name: p.id, storages: [p.id], main: false },
      ...{ cells: [], all: roomOf(p.id) },
    });
  for (const row of rows.values()) row.main = row.storages.includes(main);
  const order: TableRow['kind'][] = ['system', 'ceph', 'storage', 'shared', 'beside'];
  const place = (r: TableRow) => {
    const at = plan.findIndex((p) => r.storages.includes(p.id));
    return at < 0 ? plan.length : at;
  };
  /** What containers use comes before a disk nobody needs. */
  const used = (r: TableRow) => r.cells.flat().reduce((n, u) => n + u.guests.length, 0);
  const list = [...rows.values()].sort(
    (a, b) =>
      order.indexOf(a.kind) - order.indexOf(b.kind) ||
      place(a) - place(b) ||
      used(b) - used(a) ||
      a.name.localeCompare(b.name),
  );
  const looks = looksOf(uses, servers);
  for (const r of list) {
    if (!r.all || r.kind !== 'shared') continue;
    const share = shareOf(r.all) ?? 0;
    if (share >= STORE_FULL)
      looks.unshift({ row: r.key, node: null, host: '', bad: true, what: 'full', percent: Math.round(share * 100) }); // prettier-ignore
  }
  return { rows: list, columns, looks };
}
