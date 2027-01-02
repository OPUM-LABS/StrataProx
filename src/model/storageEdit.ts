// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { maintenanceNet } from './maintenance.ts';
import { omit } from '../lib/omit.ts';
import { bothHavePorts } from './nasControllers.ts';
import { overlaps } from '../lib/ipv4.ts';
import { DEFAULT_VLANS } from './defaults.ts';
import { pbsStorageId, usesPbs, withoutLostJobs } from './backupTargets.ts';
import { sanPortSpeed, usesHba } from './derive.ts';
import {
  CONTENT_BY_KIND,
  changeBlockProtocol,
  changeKind,
  contentOf,
  idProblem,
  isLocal,
  kindBlocked,
  mainContent,
  mainStorageId,
  newExtraStorage,
  onEthernet,
  planStorages,
  storageDetails,
  SYSTEM_ID,
  type PlanStorage,
} from './extraStorage.ts';
import {
  DEFAULT_SAN_MIRROR,
  DEFAULT_ZFS,
  type DiskSet,
  type ExtraKind,
  type ExtraStorage,
  type PrimaryStorage,
  type ProjectConfig,
  type SanProtocol,
  type SsdClass,
  type StorageContent,
  type StorageUplink,
  type ZfsConfig,
} from './schema.ts';

/**
 * Edits of the storages as they are shown: a list of equal ones, of which one is where new VMs
 * go. The project file keeps that one apart (`storage.primary` and what belongs to it) from the
 * others (`storage.extra`); nobody has to know that but this module. Pure.
 */
type Config = ProjectConfig;
type Storage = Config['storage'];

const withStorage = (c: Config, patch: Partial<Storage>): Config => ({
  ...c,
  storage: { ...c.storage, ...patch },
});
const without = <T extends object, K extends keyof T>(o: T, ...keys: K[]): T => {
  const next = { ...o };
  for (const k of keys) delete next[k];
  return next;
};
const withExtra = (c: Config, index: number, entry: ExtraStorage): Config =>
  withStorage(c, { extra: c.storage.extra.map((e, i) => (i === index ? entry : e)) });

/** The kind as the list shows it: ZFS is ZFS, copied to another server or not. */
export const kindOf = (p: Pick<PlanStorage, 'kind'>): ExtraKind =>
  p.kind === 'zfs-replication' ? 'local-zfs' : p.kind;
export const PRIMARY_OF: Record<ExtraKind, PrimaryStorage> = {
  'shared-file': 'shared-file',
  'shared-block': 'shared-block',
  ceph: 'ceph',
  'local-zfs': 'zfs-replication',
  'local-lvm': 'local',
  'local-dir': 'local',
};

/** The same storage in the plan again after an edit: by its place, as its name may be new. */
export const sameStorage = (c: Config, p: PlanStorage): PlanStorage | undefined =>
  planStorages(c).find((x) => x.index === p.index);

// ---------------------------------------------------------------- the storage of new VMs

/** The storage of new VMs as one of the others, with everything the design says about it. */
export function mainAsExtra(c: Config): ExtraStorage {
  const p = planStorages(c)[0]!;
  const d = storageDetails(c, p);
  const s = c.storage;
  const zfs = p.kind === 'zfs-replication';
  return {
    id: p.id,
    kind: kindOf(p),
    fileProtocol: p.fileProtocol,
    blockProtocol: p.blockProtocol,
    sanPortSpeed: p.sanPortSpeed,
    multipathPaths: p.paths,
    content: mainContent(c),
    room: d.room,
    addresses: p.addresses,
    ...(s.mainNodes ? { nodes: s.mainNodes } : {}),
    ...(d.place === 'system' ? { place: 'system' as const } : {}),
    ...(zfs ? { layout: d.layout, replicated: s.zfs.replicated ?? true } : {}),
    ...(d.disks && p.kind !== 'ceph' ? { disks: d.disks } : {}),
    ...(p.kind !== 'ceph' && Object.keys(d.diskNodes).length ? { diskNodes: d.diskNodes } : {}),
    ...(d.sizeTb && !d.disks ? { sizeTb: d.sizeTb } : {}),
    ...(d.arrayDisks ? { arrayDisks: d.arrayDisks } : {}),
    ...(p.kind !== 'ceph' && d.dataTb ? { dataTb: d.dataTb } : {}),
    ...(onEthernet(p) ? { uplink: d.uplink } : {}),
    ...(s.dataSsd ? { ssd: s.dataSsd } : {}),
  };
}

/** Why storage `index` cannot be the one of new VMs, or null. */
export function mainBlocked(c: Config, index: number): 'impossible' | 'metro' | null {
  // One that is not in the plan, such as a second Ceph.
  if (!planStorages(c).some((x) => x.index === index)) return 'impossible';
  // Two mirrored SANs are only planned for the storage of new VMs.
  if (c.storage.primary === 'shared-block' && c.storage.sanMirror.mode === 'metro') return 'metro';
  return null;
}
/** Those that hold disks of VMs already can take over when the one of new VMs goes. */
const successor = (c: Config): number =>
  c.storage.extra.findIndex(
    (e, i) => mainBlocked(c, i) === null && contentOf(e).includes('images'),
  );

/** The storages that hang on the setting for all get it as their own, before that changes. */
function eachItsOwnUplink(c: Config, but?: number): Config {
  const shared: StorageUplink = { dual: c.storage.sharedDualUplink, pick: c.storage.sharedUplink };
  return withStorage(c, {
    extra: c.storage.extra.map((e, i) =>
      i === but || e.uplink || (e.kind !== 'shared-file' && e.kind !== 'shared-block')
        ? e
        : { ...e, uplink: shared },
    ),
  });
}
/** The same for the class of SSDs. */
const eachItsOwnSsd = (c: Config, but?: number): Config =>
  c.storage.dataSsd
    ? withStorage(c, {
        extra: c.storage.extra.map((e, i) =>
          i === but || e.ssd || e.kind === 'shared-file' || e.kind === 'shared-block'
            ? e
            : { ...e, ssd: c.storage.dataSsd },
        ),
      })
    : c;

/** What stands in a design at the place of the storage of new VMs, from one of the others. */
function asMain(c: Config, e: ExtraStorage): Config {
  const s = c.storage;
  const place = e.place ?? 'own';
  const patch: Partial<Storage> = {
    primary: PRIMARY_OF[e.kind],
    ...(e.kind === 'ceph' ? {} : { plannedDataTb: e.dataTb ?? 0 }),
  };
  if (e.kind === 'shared-file' || e.kind === 'shared-block')
    Object.assign(patch, {
      sharedAddresses: e.addresses,
      sharedCapacityTb: e.sizeTb ?? 0,
      ...(e.uplink ? { sharedDualUplink: e.uplink.dual, sharedUplink: e.uplink.pick } : {}),
    } satisfies Partial<Storage>);
  if (e.kind === 'shared-file') patch.sharedFileProtocol = e.fileProtocol;
  if (e.kind === 'shared-block')
    Object.assign(patch, {
      sharedBlockProtocol: e.blockProtocol,
      sanPortSpeed: e.sanPortSpeed,
      multipathPaths: e.multipathPaths,
      sanMirror: { ...s.sanMirror, mode: 'single' },
    } satisfies Partial<Storage>);
  if (e.kind === 'local-zfs') {
    const { disks } = e;
    const zfs: ZfsConfig = {
      ...DEFAULT_ZFS,
      place,
      layout: e.layout ?? 'mirror',
      ...(disks
        ? { disksPerNode: Math.max(2, disks.disks), diskSizeTb: disks.sizeTb, media: disks.media }
        : { disksPerNode: 2 }),
      systemDiskTb: place === 'system' ? Math.min(100, e.sizeTb ?? 0) : 0,
      ...(e.diskNodes ? { nodes: e.diskNodes } : {}),
      ...(e.replicated === false ? { replicated: false } : {}),
    };
    patch.zfs = zfs;
  }
  if (e.kind === 'local-lvm' || e.kind === 'local-dir')
    patch.local = {
      type: e.kind === 'local-dir' ? 'dir' : 'lvm-thin',
      place,
      sizeTb: Math.min(10_000, e.disks ? e.disks.disks * e.disks.sizeTb : (e.sizeTb ?? 0)),
      ...(e.disks ? { media: e.disks.media } : {}),
      ...(e.diskNodes ? { nodes: e.diskNodes } : {}),
    };
  let next = withStorage(c, patch);
  next.storage = without(next.storage, 'mainName', 'mainNodes', 'mainContent', 'dataSsd', 'arrayDisks'); // prettier-ignore
  if (e.arrayDisks) next.storage.arrayDisks = e.arrayDisks;
  if (e.nodes && isLocal(e)) next.storage.mainNodes = e.nodes;
  if (e.ssd ?? s.dataSsd) next.storage.dataSsd = e.ssd ?? s.dataSsd;
  if (e.content.join() !== 'images,rootdir') next.storage.mainContent = e.content;
  if (mainStorageId(next) !== e.id)
    next.storage.mainName = { primary: next.storage.primary, id: e.id };
  next = { ...next, rooms: { ...next.rooms, storage: e.room } };
  return next;
}

/** Another storage becomes the one of new VMs; the one it was stays as one of the others. */
export function withMain(
  c: Config,
  index: number,
  {
    force = false,
    inUse = false,
  }: {
    /** Also where the design does not offer it, to compare two of them. */
    force?: boolean;
    /** The servers run already: nothing is copied there that was not until now. */
    inUse?: boolean;
  } = {},
): Config {
  const e = c.storage.extra[index];
  if (!e || (!force && mainBlocked(c, index))) return c;
  const was = mainAsExtra(c);
  const base = eachItsOwnSsd(eachItsOwnUplink(c));
  const there = base.storage.extra[index]!;
  // One that held only ISO images, for one, now also holds the disks of VMs and containers.
  const holds = contentOf(there);
  const own = {
    ...there,
    content:
      force || holds.includes('images')
        ? holds
        : CONTENT_BY_KIND[there.kind].filter((x) => x === 'images' || x === 'rootdir' || holds.includes(x)), // prettier-ignore
  };
  const next = asMain(withStorage(base, { extra: [] }), { ...own, ssd: own.ssd ?? c.storage.dataSsd, ...(own.kind === 'local-zfs' ? { replicated: own.replicated ?? !inUse } : {}) }); // prettier-ignore
  return renamedParts(
    withStorage(next, { extra: base.storage.extra.map((x, i) => (i === index ? was : x)) }),
    { [`san-${e.id}`]: 'san', [`nas-${e.id}`]: 'nas', san: `san-${was.id}`, nas: `nas-${was.id}` },
    'order',
  );
}

/** The same by its name, as an open change keeps a design before it, where it stands elsewhere. */
export const withMainNamed = (c: Config, id: string, inUse: boolean): Config => {
  const index = c.storage.extra.findIndex((e) => e.id === id);
  return index < 0 ? c : withMain(c, index, { inUse });
};

// ---------------------------------------------------------------- adding, changing, removing

/** Disks a new storage starts with: an example to change, as with the first one. */
const STARTING: DiskSet = { disks: 2, sizeTb: 1.92, media: 'ssd' };

/** One more storage of a kind, with a free name; its index is the last one. */
export function withNewStorage(given: Config, kind: ExtraKind): Config {
  const c = kind.startsWith('shared-') ? withStorageNetworkHere(given) : given;
  const e = newExtraStorage(c, kind);
  const disks = kind === 'local-zfs' ? STARTING : { ...STARTING, disks: 1 };
  return withStorage(c, {
    extra: [...c.storage.extra, isLocal(e) ? { ...e, disks } : e],
  });
}

/**
 * The network of the storage as StrataProx suggests it is in a range of its own examples. Whoever
 * has moved the network of the servers elsewhere wants the new one there too.
 */
function withStorageNetworkHere(c: Config): Config {
  const { vlans } = c.network.addressing;
  const { storage, management } = vlans;
  const usual = DEFAULT_VLANS.storage.subnet;
  if (planStorages(c).some(onEthernet) || storage.subnet !== usual) return c;
  const range = (subnet: string) => subnet.split('.').slice(0, 2).join('.');
  if (range(management.subnet) === range(usual) || !/^(10|172|192)\./.test(management.subnet))
    return c;
  const others = [
    ...Object.entries(vlans).flatMap(([role, v]) => (role === 'storage' ? [] : [v.subnet])),
    ...c.network.sdn.vnets.map((v) => v.subnet),
    ...(c.network.guestVlans ?? []).map((v) => v.subnet),
    maintenanceNet(c).subnet,
  ].filter(Boolean);
  const third = [32, 33, 34, 35, 36].find(
    (n) => !others.some((o) => overlaps(o, `${range(management.subnet)}.${n}.0/24`)),
  );
  if (third === undefined) return c;
  const subnet = `${range(management.subnet)}.${third}.0/24`;
  const addressing = { ...c.network.addressing, vlans: { ...vlans, storage: { ...storage, subnet } } }; // prettier-ignore
  return { ...c, network: { ...c.network, addressing } };
}

/** Why the storage at this place cannot be of a kind, or null. */
export const kindBlockedAt = (
  c: Config,
  p: PlanStorage | null,
  kind: ExtraKind,
): ReturnType<typeof kindBlocked> => {
  if (p?.main !== true) return kindBlocked(c, kind, p?.index);
  if (kind !== 'ceph' || c.storage.primary === 'ceph') return null;
  return c.storage.extra.some((e) => e.kind === 'ceph') ? 'oneCeph' : null;
};

/** Ceph that comes later is another one: the pool that was read goes with its storage. */
const withoutPool = (c: Config): Config =>
  c.storage.ceph.pool ? withStorage(c, { ceph: without(c.storage.ceph, 'pool') }) : c;

/** The same storage as another kind. */
export const withKind = (c: Config, p: PlanStorage, kind: ExtraKind): Config =>
  withoutLostJobs(c, otherKind(c, p, kind));
function otherKind(given: Config, p: PlanStorage, kind: ExtraKind): Config {
  if (kindOf(p) === kind || kindBlockedAt(given, p, kind)) return given;
  const c = p.kind === 'ceph' ? withoutPool(given) : given;
  if (p.index !== undefined) {
    const e = changeKind(c, p.index, kind);
    const local = isLocal(e);
    const next = without(e, 'place', 'sizeTb', 'arrayDisks', 'diskNodes', 'layout', 'replicated');
    if (!local) delete next.disks;
    else if (kind === 'local-zfs')
      next.disks = { ...(e.disks ?? STARTING), disks: Math.max(2, e.disks?.disks ?? 2) };
    else next.disks = { ...(e.disks ?? STARTING), disks: 1 };
    // Its fixed name was the installer's.
    if (p.id === SYSTEM_ID['local-zfs'] || p.id === SYSTEM_ID['local-lvm'] || p.id === SYSTEM_ID['local-dir']) next.id = newExtraStorage(c, kind).id; // prettier-ignore
    return withExtra(c, p.index, next);
  }
  const s = c.storage;
  const primary = PRIMARY_OF[kind];
  const patch: Partial<Storage> = { primary };
  if (kind === 'local-lvm' || kind === 'local-dir')
    patch.local = { ...s.local, type: kind === 'local-dir' ? 'dir' : 'lvm-thin' };
  // The planned data belongs to the guests: it follows them to another kind.
  const data = storageDetails(c, p).dataTb;
  if (data > 0) {
    if (kind === 'ceph') patch.ceph = { ...s.ceph, plannedDataTb: data };
    else patch.plannedDataTb = data;
  }
  const next = withStorage(c, patch);
  next.storage = without(next.storage, 'mainContent');
  // A name somebody gave stays; one of the design's own follows the kind.
  if (s.mainName?.primary === s.primary && s.primary !== primary && !c.meta.running)
    next.storage.mainName = { primary, id: s.mainName.id };
  return next;
}

/** Why it cannot be taken away, or null: the VMs need one storage that is left. */
export function removeBlocked(c: Config, p: PlanStorage): 'last' | 'metro' | null {
  if (!p.main) return null;
  if (successor(c) >= 0) return null;
  return c.storage.extra.some((e, i) => contentOf(e).includes('images') && mainBlocked(c, i) === 'metro') // prettier-ignore
    ? 'metro'
    : 'last';
}

/** Without this storage; when new VMs went there, they go to the next one that can hold them. */
export const withoutStorage = (c: Config, p: PlanStorage): Config => {
  const next = withoutLostJobs(c, storageGone(c, p));
  return planStorages(next).some((x) => x.id === p.id) ? next : withoutParts(next, p.id);
};

/** Its place in the rack, its ports, its name and its watts go with it. */
function withoutParts(c: Config, id: string): Config {
  const name = id.replace(/[.]/g, '\\.');
  const mine = new RegExp(
    `^(?:oob/)?(?:nas|san|fc)-${name}(?:[AB])?(?:-(?:[AB]|\\d+))?(?:/\\d+)?$`,
  );
  const left = <T>(r: Record<string, T>) =>
    Object.fromEntries(Object.entries(r).filter(([k]) => !mine.test(k)));
  const next = { ...c };
  if (c.network.naming.devices)
    next.network = {
      ...c.network,
      naming: { ...c.network.naming, devices: left(c.network.naming.devices) },
    };
  if (c.power.watts) next.power = { ...c.power, watts: left(c.power.watts) };
  if (c.racks) {
    const { units, feeds, place } = c.racks;
    next.racks = {
      ...c.racks,
      ...(units ? { units: left(units) } : {}),
      ...(feeds ? { feeds: left(feeds) } : {}),
      ...(place ? { place: left(place) } : {}),
    };
  }
  if (c.switchFaces)
    next.switchFaces = {
      ...c.switchFaces,
      faces: Object.fromEntries(
        Object.entries(c.switchFaces.faces).map(([k, f]) => [
          k,
          f?.place ? { ...f, place: left(f.place) } : f,
        ]),
      ),
    };
  return next;
}
function storageGone(given: Config, p: PlanStorage): Config {
  const c = p.kind === 'ceph' ? withoutPool(given) : given;
  if (p.index !== undefined)
    return withStorage(c, { extra: c.storage.extra.filter((_, i) => i !== p.index) });
  const index = successor(c);
  if (index < 0) return c;
  const next = withMain(c, index);
  return withStorage(next, { extra: next.storage.extra.filter((_, i) => i !== index) });
}

// ---------------------------------------------------------------- one thing about one storage

const NAMED = ['nas-', 'san-', 'fc-'] as const;

/** What people noted down by the name of a device goes on under its new one. */
function renamedParts(
  c: Config,
  keys: Record<string, string>,
  only?: 'order',
  prefix = false,
): Config {
  const to = (k: string) => {
    if (keys[k] !== undefined) return keys[k];
    if (prefix)
      for (const [from, next] of Object.entries(keys))
        if (new RegExp(`^${from.replace(/[.]/g, '\\.')}(A|B|-\\d+)$`).test(k))
          return next + k.slice(from.length);
    return k;
  };
  const turn = <T>(r: Record<string, T> | undefined) =>
    r && Object.fromEntries(Object.entries(r).map(([k, v]) => [to(k), v]));
  const next = { ...c };
  if (c.order) {
    const { models, prices, there, exact, cables } = c.order;
    next.order = {
      ...c.order,
      ...(models ? { models: turn(models) } : {}),
      ...(prices ? { prices: turn(prices) } : {}),
      ...(there ? { there: turn(there) } : {}),
      ...(exact ? { exact: turn(exact) } : {}),
      ...(cables && !only ? { cables: turn(cables) } : {}),
    };
  }
  if (only) return next;
  if (c.network.naming.devices)
    next.network = {
      ...c.network,
      naming: { ...c.network.naming, devices: turn(c.network.naming.devices)! },
    };
  if (c.power.watts) next.power = { ...c.power, watts: turn(c.power.watts)! };
  if (c.racks) {
    const { units, feeds, place } = c.racks;
    next.racks = {
      ...c.racks,
      ...(units ? { units: turn(units) } : {}),
      ...(feeds ? { feeds: turn(feeds) } : {}),
      ...(place ? { place: turn(place) } : {}),
    };
  }
  return next;
}

/** Another name in Proxmox VE; what refers to the old one follows. */
export function withStorageId(c: Config, p: PlanStorage, id: string): Config {
  if (id === p.id) return c;
  const s = c.storage;
  let next =
    p.index !== undefined
      ? withExtra(c, p.index, { ...s.extra[p.index]!, id })
      : withStorage(c, { mainName: { primary: s.primary, id } });
  // The design's own name needs no entry.
  if (p.main) {
    const plain = withStorage(next, {});
    plain.storage = without(plain.storage, 'mainName');
    if (mainStorageId(plain) === id) next = plain;
  }
  next = renamedParts(
    next,
    Object.fromEntries(NAMED.map((k) => [`${k}${p.id}`, `${k}${id}`])),
    undefined,
    true,
  );
  const { jobs } = next.backup;
  return jobs?.some((j) => j.storage === p.id)
    ? { ...next, backup: { ...next.backup, jobs: jobs.map((j) => (j.storage === p.id ? { ...j, storage: id } : j)) } } // prettier-ignore
    : next;
}

/** What is wrong with the name, or null. */
export function idTaken(c: Config, p: PlanStorage, id: string): 'reserved' | 'duplicate' | null {
  if (id === p.id) return null;
  if (p.main) {
    if (c.storage.extra.some((e) => e.id === id)) return 'duplicate';
    const fixed = [...Object.values(SYSTEM_ID), ...(usesPbs(c) ? ['pbs1', pbsStorageId(c)] : [])];
    return fixed.includes(id) ? 'reserved' : null;
  }
  const next = withStorageId(c, p, id);
  // Of two with one name, the later one is meant; here either is wrong.
  return (
    idProblem(next, p.index!) ??
    (c.storage.extra.some((e, i) => i !== p.index && e.id === id) ? 'duplicate' : null)
  );
}

/** What it holds; VMs keep a place on the storage of new VMs. */
export const withContent = (c: Config, p: PlanStorage, content: StorageContent[]): Config =>
  withoutLostJobs(c, holding(c, p, content));
function holding(c: Config, p: PlanStorage, content: StorageContent[]): Config {
  const held = CONTENT_BY_KIND[kindOf(p)].filter((x) => content.includes(x));
  if (held.length === 0 || (p.main && !held.includes('images'))) return c;
  if (p.index !== undefined)
    return withExtra(c, p.index, { ...c.storage.extra[p.index]!, content: held });
  const next = withStorage(c, { mainContent: held });
  if (held.join() === 'images,rootdir') next.storage = without(next.storage, 'mainContent');
  return next;
}

export const withServers = (c: Config, p: PlanStorage, nodes: number[] | undefined): Config => {
  if (p.index !== undefined) {
    const e = without(c.storage.extra[p.index]!, 'nodes');
    return withExtra(c, p.index, nodes ? { ...e, nodes } : e);
  }
  const next = withStorage(c, {});
  next.storage = without(next.storage, 'mainNodes');
  if (nodes) next.storage.mainNodes = nodes;
  return next;
};

/** Its usable size (SAN, NAS), or that of the boot disks it is on. */
export function withSize(c: Config, p: PlanStorage, sizeTb: number): Config {
  const s = c.storage;
  if (p.index !== undefined)
    return withExtra(c, p.index, { ...without(s.extra[p.index]!, 'sizeTb'), ...(sizeTb ? { sizeTb } : {}) }); // prettier-ignore
  if (p.kind === 'zfs-replication') return withStorage(c, { zfs: { ...s.zfs, systemDiskTb: Math.min(100, sizeTb) } }); // prettier-ignore
  if (isLocal(p)) return withStorage(c, { local: { ...s.local, sizeTb: Math.min(10_000, sizeTb) } }); // prettier-ignore
  return withStorage(c, { sharedCapacityTb: sizeTb });
}

/**
 * The disks in a SAN or NAS, as text; '' = nothing noted. By its name, as the design from before
 * an open change gets the note too, where the storage may stand elsewhere or not be there.
 */
export function withArrayDisks(c: Config, id: string, text: string): Config {
  const p = planStorages(c).find((x) => x.id === id);
  if (p?.kind !== 'shared-file' && p?.kind !== 'shared-block') return c;
  const note = text ? { arrayDisks: text } : {};
  if (p.index !== undefined)
    return withExtra(c, p.index, { ...without(c.storage.extra[p.index]!, 'arrayDisks'), ...note });
  return { ...c, storage: { ...without(c.storage, 'arrayDisks'), ...note } };
}

/** The data it has to hold; 0 = not given. */
export function withData(c: Config, p: PlanStorage, dataTb: number): Config {
  const s = c.storage;
  if (p.kind === 'ceph') return withStorage(c, { ceph: { ...s.ceph, plannedDataTb: dataTb } });
  if (p.index === undefined) return withStorage(c, { plannedDataTb: dataTb });
  return withExtra(c, p.index, { ...without(s.extra[p.index]!, 'dataTb'), ...(dataTb ? { dataTb } : {}) }); // prettier-ignore
}

/** The switches of this one alone; the others stay where they are. */
export function withUplink(c: Config, p: PlanStorage, uplink: StorageUplink): Config {
  if (p.index !== undefined) return withExtra(c, p.index, { ...c.storage.extra[p.index]!, uplink });
  return withStorage(eachItsOwnUplink(c), {
    sharedDualUplink: uplink.dual,
    sharedUplink: uplink.pick,
  });
}

export function withSsd(c: Config, p: PlanStorage, ssd: SsdClass | undefined): Config {
  if (p.index !== undefined) {
    const e = without(c.storage.extra[p.index]!, 'ssd');
    return withExtra(c, p.index, ssd ? { ...e, ssd } : e);
  }
  const next = withStorage(eachItsOwnSsd(c), {});
  next.storage = without(next.storage, 'dataSsd');
  if (ssd) next.storage.dataSsd = ssd;
  return next;
}

export function withFileProtocol(
  c: Config,
  p: PlanStorage,
  fileProtocol: PlanStorage['fileProtocol'],
): Config {
  return p.index !== undefined
    ? withExtra(c, p.index, { ...c.storage.extra[p.index]!, fileProtocol })
    : withStorage(c, { sharedFileProtocol: fileProtocol });
}

/** One controller of the NAS takes over when the other fails. */
export const withNasControllers = (c: Config, two: boolean): Config => {
  const next = withStorage(c, { nasControllers: two ? 2 : undefined } as Partial<
    Config['storage']
  >);
  const key = `nas-${planStorages(next).find((p) => p.main)?.id}`;
  const own = next.network.devicePorts?.[key];
  // Ports somebody arranged for one controller are none for two, and the other way round.
  if (!own || (two && bothHavePorts(own))) return next;
  const rest = omit(next.network.devicePorts!, key);
  const network = { ...next.network, devicePorts: rest };
  return {
    ...next,
    network: Object.keys(rest).length > 0 ? network : omit(network, 'devicePorts'),
  };
};

/** A new SAN protocol; on HBAs, with a port speed it offers. */
export function withBlockProtocol(c: Config, p: PlanStorage, protocol: SanProtocol): Config {
  if (p.index !== undefined)
    return withExtra(c, p.index, changeBlockProtocol(c.storage.extra[p.index]!, protocol));
  return withStorage(
    c,
    usesHba(protocol)
      ? {
          sharedBlockProtocol: protocol,
          sanPortSpeed: sanPortSpeed({ ...c.storage, sharedBlockProtocol: protocol })!.speed,
        }
      : { sharedBlockProtocol: protocol },
  );
}

export const withPortSpeed = (
  c: Config,
  p: PlanStorage,
  speed: PlanStorage['sanPortSpeed'],
): Config =>
  p.index !== undefined
    ? withExtra(c, p.index, { ...c.storage.extra[p.index]!, sanPortSpeed: speed })
    : withStorage(c, { sanPortSpeed: speed });

export const withPaths = (c: Config, p: PlanStorage, paths: number): Config =>
  p.index !== undefined
    ? withExtra(c, p.index, { ...c.storage.extra[p.index]!, multipathPaths: paths })
    : withStorage(c, { multipathPaths: paths });

/** Address `at` of a NAS or SAN; '' = not decided. */
export function withAddress(c: Config, p: PlanStorage, at: number, address: string): Config {
  const list = [...p.addresses];
  while (list.length <= at) list.push('');
  list[at] = address;
  while (list.at(-1) === '') list.pop();
  return p.index !== undefined
    ? withExtra(c, p.index, { ...c.storage.extra[p.index]!, addresses: list })
    : withStorage(c, { sharedAddresses: list });
}

// ---------------------------------------------------------------- disks in the servers

/** Fewest disks each layout of a pool makes sense with. */
export const MIN_DISKS: Record<ZfsConfig['layout'], number> = { mirror: 2, raidz1: 3, raidz2: 4 };

/** Fewest disks one server has to give this storage. */
export const fewestDisks = (c: Config, p: PlanStorage): number =>
  kindOf(p) === 'local-zfs' ? MIN_DISKS[storageDetails(c, p).layout] : 1;
/** LVM-thin and a directory are on one disk, or on one volume of a RAID controller. */
export const oneDisk = (p: PlanStorage): boolean =>
  p.kind === 'local-lvm' || p.kind === 'local-dir';

const fitting = (c: Config, p: PlanStorage, d: DiskSet): DiskSet => ({
  ...d,
  disks: oneDisk(p) ? 1 : Math.max(fewestDisks(c, p), d.disks),
});

/** The disks of every server that has none of its own. */
export function withDisks(c: Config, p: PlanStorage, disks: DiskSet): Config {
  const s = c.storage;
  const d = fitting(c, p, disks);
  if (p.kind === 'ceph')
    return withStorage(c, {
      ceph: { ...s.ceph, osdsPerNode: d.disks, osdSizeTb: Math.min(300, d.sizeTb), media: d.media },
    });
  if (p.index !== undefined) return withExtra(c, p.index, { ...s.extra[p.index]!, disks: d });
  if (p.kind === 'zfs-replication')
    return withStorage(c, {
      zfs: { ...s.zfs, disksPerNode: d.disks, diskSizeTb: Math.min(300, d.sizeTb), media: d.media },
    });
  return withStorage(c, { local: { ...s.local, sizeTb: d.sizeTb, media: d.media } });
}

/** Other disks in one server; null = as the others. */
export function withDisksOn(
  c: Config,
  p: PlanStorage,
  node: number,
  disks: DiskSet | null,
): Config {
  const s = c.storage;
  const key = String(node);
  const d = disks && fitting(c, p, disks);
  if (p.kind === 'ceph') {
    const nodes = { ...s.ceph.nodes };
    if (d)
      nodes[key] = { osdsPerNode: d.disks, osdSizeTb: Math.min(300, d.sizeTb), media: d.media };
    else delete nodes[key];
    const ceph = without(s.ceph, 'nodes');
    return withStorage(c, { ceph: Object.keys(nodes).length ? { ...ceph, nodes } : ceph });
  }
  const nodes = { ...storageDetails(c, p).diskNodes };
  if (d) nodes[key] = d;
  else delete nodes[key];
  const some = Object.keys(nodes).length > 0;
  if (p.index !== undefined) {
    const e = without(s.extra[p.index]!, 'diskNodes');
    return withExtra(c, p.index, some ? { ...e, diskNodes: nodes } : e);
  }
  if (p.kind === 'zfs-replication') {
    const zfs = without(s.zfs, 'nodes');
    return withStorage(c, { zfs: some ? { ...zfs, nodes } : zfs });
  }
  const local = without(s.local, 'nodes');
  return withStorage(c, { local: some ? { ...local, nodes } : local });
}

/** Another layout of the pool, with as many disks as it needs at least, in every server. */
export function withLayout(c: Config, p: PlanStorage, layout: ZfsConfig['layout']): Config {
  const s = c.storage;
  const next =
    p.index !== undefined
      ? withExtra(c, p.index, { ...s.extra[p.index]!, layout })
      : withStorage(c, { zfs: { ...s.zfs, layout } });
  const { disks, diskNodes } = storageDetails(next, p);
  let out = disks ? withDisks(next, p, disks) : next;
  for (const [node, d] of Object.entries(diskNodes)) out = withDisksOn(out, p, Number(node), d);
  return out;
}

/** On disks of its own, or on the boot disks. */
export function withPlace(c: Config, p: PlanStorage, place: 'own' | 'system'): Config {
  const s = c.storage;
  if (p.index === undefined) {
    const next =
      p.kind === 'zfs-replication'
        ? withStorage(c, { zfs: { ...s.zfs, place } })
        : withStorage(c, { local: { ...s.local, place } });
    // On the boot disks it is the installer's, with the installer's name.
    if (place === 'system') next.storage = without(next.storage, 'mainName');
    return next;
  }
  const e = without(s.extra[p.index]!, 'place');
  if (!isLocal(e)) return c;
  if (place === 'system')
    return withExtra(c, p.index, { ...without(e, 'diskNodes', 'disks'), place, id: SYSTEM_ID[e.kind] }); // prettier-ignore
  return withExtra(c, p.index, {
    ...without(e, 'sizeTb'),
    id: newExtraStorage(c, e.kind).id,
    disks: e.kind === 'local-zfs' ? STARTING : { ...STARTING, disks: 1 },
  });
}

/** Whether the guests on ZFS are copied to another server. */
export const withCopies = (c: Config, on: boolean): Config =>
  withStorage(c, {
    zfs: on ? without(c.storage.zfs, 'replicated') : { ...c.storage.zfs, replicated: false },
  });

export const withMirror = (c: Config, patch: Partial<Storage['sanMirror']>): Config =>
  withStorage(c, { sanMirror: { ...DEFAULT_SAN_MIRROR, ...c.storage.sanMirror, ...patch } });
