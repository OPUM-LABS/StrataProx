// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, Repair } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { diskLabel } from './changeNames.ts';
import { diskState } from './measuredWear.ts';

/**
 * What each disk of a server carries, decided here for everything about a repair: which disk a field
 * takes, whether the right one went out, whether the new one is really in use, and what the history
 * says of it. By the serial number, as the new disk gets the short name of the old one. Pure.
 */

export type DiskRole = 'system' | 'ceph' | 'pool' | 'data' | 'unclear' | 'free';
export interface RoleDisk {
  name: string;
  serial: string;
  /** `sdb, 3.84 TB, model, serial`. */
  label: string;
  what: DiskRole;
  /** The name of its pool. */
  of: string;
  /** It reports trouble itself. */
  ill?: true | undefined;
}

const ROLE = { system: 'system', ceph: 'ceph', zfs: 'pool', volume: 'data', folder: 'data' } as const; // prettier-ignore

export function diskRoles(f: ServerFacts | undefined): RoleDisk[] {
  return (f?.disks ?? []).map((d) => {
    const use = f!.diskUse?.find((u) => u.disks.includes(d.name));
    return {
      ...{ name: d.name, serial: d.serial.trim(), label: diskLabel(d) },
      what: use ? ROLE[use.kind] : d.used ? 'unclear' : 'free',
      of: use?.kind === 'zfs' ? use.name : '',
      ...(['failing', 'worn', 'errors'].includes(diskState(d)) && { ill: true as const }),
    };
  });
}

/** A serial number that tells one disk from another. */
const isSerial = (s: string): boolean => s.length > 3;

/** What a disk of this repair carries. */
export const isOfRepair = (r: Repair, d: RoleDisk): boolean =>
  r.kind === 'osd'
    ? d.what === 'ceph'
    : r.kind === 'boot-disk'
      ? d.what === 'system'
      : r.kind === 'pool-disk' && d.what === 'pool' && (!r.pool || d.of === r.pool);

export interface Swap {
  /** Went out since the repair began, and came in. */
  out: RoleDisk[];
  in: RoleDisk[];
  /** Of those that went out: with something on them, and not of this repair. */
  lost: RoleDisk[];
  /** One that reports trouble is still in, and a good one went out instead. */
  missed: RoleDisk | null;
  /** A new one carries what the old one did. */
  inUse: boolean;
  /** Of the system, still in the server, and no longer part of its mirror. */
  dropped: RoleDisk[];
}

/** What happened to the disks since the repair began; null = nobody can tell. */
export function swapOf(
  change: Pick<Change, 'repair' | 'disksWere' | 'osdsWere'>,
  f: ServerFacts | undefined,
): Swap | null {
  const { repair, disksWere: was } = change;
  const now = diskRoles(f).filter((d) => isSerial(d.serial));
  if (!repair || repair.kind === 'server' || !was?.length || now.length === 0) return null;
  const before = was.filter((d) => isSerial(d.serial));
  const out = before.filter((d) => !now.some((n) => n.serial === d.serial));
  // A disk that lay empty in the server already takes the place as well: a spare one, or the new one of
  // somebody who swapped it before the repair was begun (round 32).
  const mine = before.filter((d) => isOfRepair(repair, d));
  const lacked = repair.kind === 'boot-disk' ? mine.length === 1 : repair.kind === 'osd' ? mine.length < (change.osdsWere?.length ?? 0) : false; // prettier-ignore
  const empty = before.filter((d) => d.what === 'free');
  const taken = now.filter((d) => empty.some((b) => b.serial === d.serial) && (isOfRepair(repair, d) || (lacked && empty.length === 1))); // prettier-ignore
  const came = [...now.filter((d) => !before.some((b) => b.serial === d.serial)), ...taken];
  const ill = before.filter((d) => d.ill && isOfRepair(repair, d));
  const goodOut = out.some((d) => isOfRepair(repair, d) && !d.ill);
  const stays = ill.find((d) => !out.includes(d));
  return {
    ...{ out, in: came },
    lost: out.filter((d) => d.what !== 'free' && !isOfRepair(repair, d)),
    missed: goodOut && stays ? stays : null,
    inUse: came.some((d) => isOfRepair(repair, d)),
    dropped: repair.kind === 'boot-disk' && came.length > 0 ? before.filter((d) => d.what === 'system' && now.some((n) => n.serial === d.serial && n.what !== 'system')) : [], // prettier-ignore
  };
}

/**
 * The disks of the server as a repair left them that came in between: for the one that waited, what
 * went out with that is no disk somebody has to put back (round 32).
 */
export function disksAfter(
  waits: Pick<Change, 'repair' | 'disksWere' | 'had'>,
  done: Pick<Change, 'repair' | 'disksWere' | 'osdsWere'>,
  f: ServerFacts | undefined,
): Pick<Change, 'disksWere' | 'had'> {
  const { repair, disksWere, had } = waits;
  if (!repair || repair.node !== done.repair?.node) return { disksWere, had };
  const swap = swapOf(done, f);
  if (!swap || !disksWere) return { disksWere, had };
  const gone = new Set(swap.out.map((d) => d.serial));
  const came = swap.in.filter((d) => !disksWere.some((w) => w.serial === d.serial));
  return {
    disksWere: [...disksWere.filter((d) => !gone.has(d.serial)), ...came].slice(0, 512),
    had: had && [...had.filter((s) => !gone.has(s)), ...came.map((d) => d.serial)].slice(0, 512),
  };
}

/** The same in words: where the repair stands, and what went wrong with it. */
export function swapNews(
  change: Pick<Change, 'repair' | 'disksWere' | 'osdsWere'>,
  f: ServerFacts | undefined,
  locale: Locale,
): { wrong: string[]; next: string } {
  const s = swapOf(change, f);
  if (!s || !f) return { wrong: [], next: '' };
  const t = MESSAGES[locale].engine.change.disks;
  const gone = s.out.find((d) => isOfRepair(change.repair!, d))?.label ?? '';
  return {
    wrong: [
      ...s.lost.map((d) => t.lost(d.label, f.host, t.use(d.what, d.of))),
      ...(s.missed ? [t.missed(s.missed.label, f.host, gone)] : []),
      ...s.dropped.map((d) => t.dropped(d.label, f.host)),
      ...(s.in.length > 0 && !s.inUse ? [t.empty(s.in.map((d) => d.label).join('; '), f.host)] : []), // prettier-ignore
    ],
    next: s.in.length === 0 && s.lost.length === 0 ? t.swapNow(f.host) : '',
  };
}

// ----------------------------------------------------------------- what a field may take

/** What the fields of a repair are checked against. */
export interface DiskRules {
  repair: Repair;
  host: string;
  was: RoleDisk[];
  now: RoleDisk[];
  /** Serial numbers in the other servers. */
  others: { serial: string; host: string }[];
  /** All Ceph disks, by server; null = not read. */
  osds: { id: number; host: string }[] | null;
  /** The pool lacks a disk or has errors already. */
  poolIll: boolean;
}

export function diskRulesOf(
  change: Pick<Change, 'repair' | 'disksWere'>,
  host: string,
  servers: Record<string, ServerFacts>,
): DiskRules | null {
  const { repair } = change;
  if (!repair || repair.kind === 'server') return null;
  const reads = Object.values(currentReads(servers));
  const own = reads.find((f) => f.host === host);
  const now = diskRoles(own);
  return {
    ...{ repair, host, now, was: change.disksWere?.length ? change.disksWere : now },
    others: reads.flatMap((f) => (f.host === host ? [] : f.disks.map((d) => ({ serial: d.serial.trim(), host: f.host })))), // prettier-ignore
    osds: reads.find((f) => f.cephCluster)?.cephCluster?.osds ?? null,
    poolIll: own?.zfs?.some((p) => p.name === (repair.kind === 'boot-disk' ? 'rpool' : repair.pool) && !p.well) ?? false, // prettier-ignore
  };
}

/** The disk somebody means: by its serial number, its name or one of its partitions. */
function meant(text: string, disks: readonly RoleDisk[]): RoleDisk | undefined {
  const name = text.trim().replace(/^\/?dev\//, '');
  return (
    disks.find((d) => d.serial.length > 4 && name.includes(d.serial)) ??
    disks.find(
      (d) =>
        name.startsWith(d.name) &&
        (/\d$/.test(d.name) ? /^(p\d+)?$/ : /^\d*$/).test(name.slice(d.name.length)),
    )
  );
}

/** The disk a field names, in full: whoever pulls it sees the serial number on its label. */
export const namedDisk = (blank: string, text: string, rules: DiskRules): string =>
  ['OLD-DISK', 'OLD-PARTITION', 'HEALTHY-DISK'].includes(blank) && text.trim() !== ''
    ? ((meant(text, rules.was) ?? meant(text, rules.now))?.label ?? '')
    : '';

/** A short name such as `sdb3`, and no longer one that could come from somewhere else. */
const SHORT = /^(?:\/dev\/)?(?:sd[a-z]{1,3}|nvme\d+n\d+)(?:p?\d+)?$/;

type Asked = 'ID' | 'OLD-DISK' | 'NEW-DISK' | 'HEALTHY-DISK' | 'OLD-PARTITION';
const ASKED: readonly string[] = ['ID', 'OLD-DISK', 'NEW-DISK', 'HEALTHY-DISK', 'OLD-PARTITION'] satisfies Asked[]; // prettier-ignore

/** Why this disk cannot be the one; '' = nothing is known against it. */
export function againstDisk(
  blank: string,
  text: string,
  rules: DiskRules,
  given: Partial<Record<string, string>>,
  locale: Locale,
): string {
  if (text.trim() === '' || !ASKED.includes(blank)) return '';
  const t = MESSAGES[locale].engine.change.disks;
  const { repair, host, was, now, others, osds } = rules;
  const carries = (d: RoleDisk) => t.carries(d.label, t.use(d.what, d.of));
  if (blank === 'ID') {
    const id = osdId(text);
    if (id === null) return t.onlyNumber;
    const osd = osds?.find((o) => o.id === id);
    return !osds ? '' : !osd ? t.noOsd(id) : osd.host === host ? '' : t.otherOsd(id, osd.host);
  }
  // The short name can be that of another disk after the next start.
  if ((blank === 'NEW-DISK' || blank === 'HEALTHY-DISK') && /^(?:\/dev\/)?(?:sd|vd|nvme\d+n)\w+$/.test(text.trim())) return t.byId; // prettier-ignore
  if (blank === 'NEW-DISK') {
    const old = was.find((d) => d.serial.length > 4 && text.includes(d.serial));
    if (old && old.what !== 'free') return t.wasThere(old.label, t.use(old.what, old.of));
    const there = now.find((d) => d.serial.length > 4 && text.includes(d.serial));
    if (there && there.what !== 'free' && !isOfRepair(repair, there)) return carries(there);
    const other = others.find((d) => d.serial.length > 4 && text.includes(d.serial));
    return other ? t.inOther(other.serial, other.host) : '';
  }
  const disk = meant(text, was) ?? meant(text, now);
  // Only where its disks were read: then an invented name is known as one (round 30).
  if (!disk) return was.length > 0 && SHORT.test(text.trim()) ? t.noDisk(text.trim(), host) : '';
  if (blank === 'OLD-PARTITION' && !/\d$/.test(text.trim().replace(disk.name, ''))) return t.partition(disk.name); // prettier-ignore
  if (!isOfRepair(repair, disk)) return carries(disk);
  const twin = blank === 'OLD-PARTITION' ? given['HEALTHY-DISK'] : blank === 'HEALTHY-DISK' ? given['OLD-PARTITION'] : undefined; // prettier-ignore
  if (twin && (meant(twin, was) ?? meant(twin, now)) === disk) return t.twice;
  // One of them has left the server already: no other one is the old disk, and that one is not the
  // healthy one. Round 31: with the wrong name typed, the next command took the last good disk out.
  const is = (d: RoleDisk) => now.some((n) => n.serial === d.serial);
  const gone = now.length > 0 ? was.filter((d) => isSerial(d.serial) && isOfRepair(repair, d) && !is(d)) : []; // prettier-ignore
  if (gone.length > 0 && was.includes(disk) && isSerial(disk.serial)) {
    const left = gone.map((d) => d.label).join('; ');
    if (blank === 'HEALTHY-DISK' && gone.includes(disk)) return t.hasLeft(disk.label, host);
    if (blank !== 'HEALTHY-DISK' && !gone.includes(disk) && !disk.ill) return t.stillIn(disk.label, left); // prettier-ignore
  }
  const ill = was.filter((d) => d.ill && isOfRepair(repair, d));
  if (blank !== 'HEALTHY-DISK' && rules.poolIll && !disk.ill && ill.length > 0) return t.works(disk.label, ill.map((d) => d.label).join('; ')); // prettier-ignore
  return '';
}

/** `osd.5` and `5` are the same one. */
export const osdId = (text: string): number | null => {
  const m = /^(?:osd\.)?(\d{1,6})$/i.exec(text.trim());
  return m ? Number(m[1]) : null;
};
