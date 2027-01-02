// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { DiskUse, ServerDisk } from '../model/serverFacts.ts';
import { arr, num, obj, str, type Json } from './json.ts';
import { parseSections, type Section } from './pveConfig.ts';

/**
 * What the disks of a server are used for: the system, a volume group or a folder with a storage
 * of Proxmox VE, a ZFS pool Proxmox VE knows nothing of. Everything comes from one read of the
 * server; what nobody can tell for sure is left out. Pure.
 */

interface Node {
  name: string;
  path: string;
  type: string;
  fstype: string;
  label: string;
  mount: string;
  children: Node[];
}
const node = (v: Json): Node => {
  const o = obj(v);
  return {
    ...{ name: str(o.name), path: str(o.path), type: str(o.type) },
    ...{ fstype: str(o.fstype), label: str(o.label) },
    mount: str(o.mountpoint) || str(arr(o.mountpoints).find((m) => m)),
    children: arr(o.children).map(node),
  };
};
/** Everything below, but not what is inside the disk of a guest. */
const inside = (n: Node): Node[] => [n, ...n.children.flatMap(inside)];
/** The disk and its partitions: a pool in a volume belongs to a guest. */
const parts = (n: Node): Node[] => [
  n,
  ...n.children.filter((c) => c.type !== 'lvm' && !c.type.startsWith('raid')).flatMap(parts),
];

type Layout = NonNullable<DiskUse['layout']>;
export interface ReadPool {
  name: string;
  layout: Layout;
  /** Disks that hold data, and the groups they are in. */
  disks: number;
  groups: number;
  /** As `zpool status` calls its disks. */
  members: string[];
}
/** `zpool status`: every pool with its layout; spares, logs and caches hold no data. */
export function readPoolLayouts(status: string): ReadPool[] {
  return status
    .split(/^\s*pool:\s*/m)
    .slice(1)
    .map((text) => {
      const name = /^\S+/.exec(text)?.[0] ?? '';
      const config = (text.split(/^config:/m)[1] ?? '').split(/^\s*errors:/m)[0]!;
      const names = (part: string) =>
        part
          .split('\n')
          .map((l) => l.trim().split(/\s+/)[0] ?? '')
          .filter((n) => n && n !== 'NAME' && n !== name);
      const group = /^(mirror|raidz[123]?|draid\S*|spare|replacing)-\d+$/;
      const data = names(config.split(/^\s*(?:logs|cache|spares|special|dedup)\s*$/m)[0]!);
      const groups = data.filter((n) => /^(mirror|raidz[123]?|draid\S*)-\d+$/.test(n));
      const members = data.filter((n) => !group.test(n));
      const kinds = new Set(groups.map((g) => g.replace(/-\d+$/, '').replace(/^raidz$/, 'raidz1')));
      const kind = [...kinds][0] ?? '';
      const known = ['mirror', 'raidz1', 'raidz2', 'raidz3'] as const;
      const layout: Layout =
        kinds.size === 0
          ? members.length > 1
            ? 'stripe'
            : 'single'
          : kinds.size === 1
            ? (known.find((k) => k === kind) ?? 'other')
            : 'other';
      const section = /^(logs|cache|spares|special|dedup)$/;
      const all = names(config).filter((n) => !group.test(n) && !section.test(n));
      return { name, layout, disks: members.length, groups: groups.length || 1, members: all };
    });
}

/** Whether a disk is the one a pool calls so: by partition, serial number or WWN. */
function isMember(member: string, d: Node, disk: ServerDisk | undefined, raw: string[]): boolean {
  const name = member.replace(/^\/dev\/(disk\/by-[\w-]+\/)?/, '');
  if (parts(d).some((p) => p.name === name) || raw.includes(name)) return true;
  const plain = name.replace(/-part\d+$/, '');
  return !!disk?.serial && disk.serial.length > 4 && plain.endsWith(disk.serial);
}

interface Size {
  sizeBytes: number;
  usedBytes: number;
}
const isUnder = (path: string, folder: string) =>
  folder === '/' || path === folder || path.startsWith(`${folder}/`);

export function readDiskUse(
  root: Record<string, Json>,
  disks: ServerDisk[],
): DiskUse[] | undefined {
  const storage = obj(root.storage);
  const devices = arr(obj(storage.disks).blockdevices)
    .map(node)
    .filter((d) => d.type === 'disk' && disks.some((x) => x.name === d.name));
  if (devices.length === 0) return undefined;
  const uuids = new Map(
    arr(obj(storage.disks).blockdevices)
      .map(obj)
      .map((d) => [str(d.name), arr(d.children).map((c) => str(obj(c).partuuid))]),
  );
  const storages = parseSections(str(storage.storageCfg));
  const status = new Map(
    arr(obj(root.checks).storageStatus)
      .map(obj)
      .map((s) => [str(s.storage), s] as const),
  );
  /** Of a storage that is there on this server. */
  const sizeOf = (id: string): Size | null => {
    const s = status.get(id);
    const [total, used] = [num(s?.total), num(s?.used)];
    return total && used !== null && used >= 0 ? { sizeBytes: total, usedBytes: used } : null;
  };
  const here = (s: Section) => {
    const nodes = (s.props.nodes ?? '').split(',').map((n) => n.trim()).filter(Boolean); // prettier-ignore
    return nodes.length === 0 || nodes.includes(str(obj(root.system).hostname));
  };
  const local = storages.filter(here);
  const folders = local.filter((s) => s.type === 'dir' && s.props.path?.startsWith('/'));
  const mounts = devices.flatMap((d) => inside(d).map((n) => n.mount).filter((m) => m.startsWith('/'))); // prettier-ignore
  const pools = readPoolLayouts(str(storage.zpoolStatus));
  const lists = new Map(
    str(storage.zfsList)
      .split('\n')
      .map((l) => l.trim().split(/\t|\s+/))
      .map(([name = '', used, avail, at]) => [name, { used: num(used), avail: num(avail), at }]),
  );
  const raw = new Map(
    str(storage.zpoolList)
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .map(([name = '', size, alloc]) => [name, { size: num(size), alloc: num(alloc) }]),
  );
  const poolPath = (name: string) => {
    const at = lists.get(name)?.at;
    return at?.startsWith('/') ? at : `/${name}`;
  };
  /** The deepest of the mounted places a folder lies in. */
  const placeOf = (path: string) =>
    [...mounts, ...pools.filter((p) => p.name !== 'rpool').map((p) => poolPath(p.name))]
      .filter((m) => isUnder(path, m))
      .sort((a, b) => b.length - a.length)[0] ?? '';
  const foldersAt = (mount: string) => folders.filter((s) => placeOf(s.props.path!) === mount);
  const names = (list: Section[]) => list.map((s) => s.id);
  const sum = (sizes: (Size | null | undefined)[]): Partial<Size> => {
    const told = sizes.filter((s): s is Size => !!s);
    return told.length === 0
      ? {}
      : {
          sizeBytes: told.reduce((n, s) => n + s.sizeBytes, 0),
          usedBytes: told.reduce((n, s) => n + s.usedBytes, 0),
        };
  };
  const out: DiskUse[] = [];
  const taken = new Set<string>();
  const add = (use: DiskUse) => {
    // A pool is there, also when nobody can tell its disks.
    if (use.disks.length === 0 && use.kind !== 'zfs') return;
    out.push(use);
    use.disks.forEach((d) => taken.add(d));
  };

  // ------------------------------------------------------------------- ZFS
  for (const p of pools) {
    const mine = devices.filter(
      (d) =>
        parts(d).some((n) => n.fstype === 'zfs_member' && n.label === p.name) ||
        p.members.some((m) => isMember(m, d, disks.find((x) => x.name === d.name), uuids.get(d.name) ?? [])), // prettier-ignore
    );
    const list = lists.get(p.name);
    const rough = raw.get(p.name);
    // RAID-Z reports the room of all disks there; a part of each group is only for its safety.
    const parity = { raidz1: 1, raidz2: 2, raidz3: 3 }[p.layout as 'raidz1'] ?? 0;
    const net = p.disks > 0 ? Math.max(0, 1 - (parity * p.groups) / p.disks) : 1;
    const size =
      list && list.used !== null && list.avail !== null
        ? { sizeBytes: list.used + list.avail, usedBytes: list.used }
        : rough?.size && rough.alloc !== null
          ? { sizeBytes: Math.round(rough.size * net), usedBytes: Math.round(rough.alloc * net) }
          : null;
    const system = p.name === 'rpool';
    const path = poolPath(p.name);
    const known = [
      ...local.filter((s) => s.type === 'zfspool' && (s.props.pool ?? '').split('/')[0] === p.name),
      ...(system ? folders.filter((s) => placeOf(s.props.path!) === '') : foldersAt(path)),
    ];
    add({
      ...{ kind: system ? 'system' : 'zfs', name: p.name, storages: names(known) },
      disks: mine.map((d) => d.name),
      ...{ layout: p.layout, ...(system ? {} : { path }), ...size },
    });
  }

  // ------------------------------------------------------------------- volume groups
  const groupOf = new Map(
    arr(obj(storage.pvs).report)
      .flatMap((r) => arr(obj(r).pv))
      .map(obj)
      .map((p) => [str(p.pv_name), str(p.vg_name)]),
  );
  const groups = new Set([...groupOf.values()].filter(Boolean));
  for (const vg of groups) {
    const mine = devices.filter((d) => inside(d).some((n) => groupOf.get(n.path) === vg));
    // As the device mapper writes it.
    const prefix = `${vg.replace(/-/g, '--')}-`;
    if (vg.startsWith('ceph-')) {
      // Each of its disks is a group of its own.
      const there = out.find((u) => u.kind === 'ceph');
      if (there) {
        there.disks = [...new Set([...there.disks, ...mine.map((d) => d.name)])];
        mine.forEach((d) => taken.add(d.name));
      } else add({ kind: 'ceph', name: 'Ceph', storages: [], disks: mine.map((d) => d.name) });
      continue;
    }
    const inGroup = mine
      .flatMap(inside)
      .filter((n) => n.type === 'lvm' && n.name.startsWith(prefix) && n.mount.startsWith('/'));
    const at = [...new Set(inGroup.map((n) => n.mount))];
    const system = at.includes('/');
    const volumes = local.filter(
      (s) => (s.type === 'lvmthin' || s.type === 'lvm') && s.props.vgname === vg,
    );
    const dirs = at.map((m) => foldersAt(m));
    const known = [...volumes, ...dirs.flat()];
    const [path] = at.filter((m) => !m.startsWith('/boot'));
    add({
      ...{ kind: system ? 'system' : at.length > 0 && volumes.length === 0 ? 'folder' : 'volume' },
      ...{ name: system ? 'system' : vg, storages: names(known) },
      disks: mine.map((d) => d.name),
      ...(!system && path ? { path } : {}),
      // Several folders in one place share its room.
      ...sum([...volumes.map((s) => sizeOf(s.id)), ...dirs.map((d) => d[0] && sizeOf(d[0].id))]),
    });
  }

  // Without the volume groups, the name of what is on them still says that they are Ceph's.
  const ofCeph = devices.filter(
    (d) => !taken.has(d.name) && inside(d).some((n) => n.type === 'lvm' && n.name.startsWith('ceph-')),
  ); // prettier-ignore
  if (ofCeph.length > 0) {
    const there = out.find((u) => u.kind === 'ceph');
    const names = ofCeph.map((d) => d.name);
    if (there) there.disks = [...there.disks, ...names];
    else out.push({ kind: 'ceph', name: 'Ceph', storages: [], disks: names });
    names.forEach((n) => taken.add(n));
  }

  // ------------------------------------------------------------------- file systems on a disk
  for (const mount of new Set(mounts)) {
    if (mount.startsWith('/boot')) continue;
    const mine = devices.filter(
      (d) => !taken.has(d.name) && inside(d).some((n) => n.mount === mount && n.type !== 'lvm'),
    );
    const raid = mine.some((d) => inside(d).some((n) => n.mount === mount && n.type === 'raid1'));
    const known = foldersAt(mount);
    add({
      ...{ kind: mount === '/' ? 'system' : 'folder', name: mount === '/' ? 'system' : mount },
      ...{ storages: names(known), disks: mine.map((d) => d.name) },
      ...(mount === '/' ? {} : { path: mount }),
      ...(raid ? { layout: 'mirror' as const } : {}),
      ...sum([known[0] && sizeOf(known[0].id)]),
    });
  }
  const order: DiskUse['kind'][] = ['system', 'ceph', 'volume', 'folder', 'zfs'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, 64);
}
