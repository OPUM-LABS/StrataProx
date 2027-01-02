// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { osdId } from '../engine/diskRoles.ts';
import type { KeptDisk } from '../engine/checklistGenerator.ts';

/**
 * Names in commands that only the servers tell, such as `<NEW-DISK>`. Those of the design are filled
 * in from there, and secrets are typed on the server: only these are asked for here. Pure.
 */
export const BLANKS = ['CEPH-DISK', 'OLD-DISK', 'NEW-DISK', 'HEALTHY-DISK', 'OLD-PARTITION', 'ID', 'POOL-ID', 'POOL'] as const; // prettier-ignore
export type Blank = (typeof BLANKS)[number];

const COMMENT = /(\s{2,}#.*|^\s*#.*)$/;
const codeOf = (line: string) => line.replace(COMMENT, '');
const spot = (b: Blank) => `<${b}>`;

/** Those the commands need, in the order they come; what a comment says does not count. */
export function blanksIn(commands: string): Blank[] {
  const code = commands.split('\n').map(codeOf).join('\n');
  return BLANKS.filter((b) => code.includes(spot(b))).sort(
    (a, b) => code.indexOf(spot(a)) - code.indexOf(spot(b)),
  );
}

/**
 * As it may stand in a command; null = it would do something else there. The path every disk has is
 * in the command already.
 */
export function blankValue(text: string): string | null {
  const plain = text.trim().replace(/^\/dev\/disk\/by-id\//, '');
  return /^[\w][\w.:@+/-]*$|^\/dev\/[\w.:@+/-]+$/.test(plain) ? plain : null;
}

/** The disk of `keep` that somebody entered, by its name, one of its partitions or its serial number. */
export function keptDisk(text: string, keep: readonly KeptDisk[]): KeptDisk | undefined {
  const name = text.trim().replace(/^\/?dev\//, '');
  return keep.find(
    (d) =>
      (name.startsWith(d.name) &&
        (/\d$/.test(d.name) ? /^(p\d+)?$/ : /^\d*$/).test(name.slice(d.name.length))) ||
      (d.serial.length > 4 && name.includes(d.serial)),
  );
}

/**
 * As the kernel calls a disk. By any other name (`wwn-…`, a path, a label) nobody can see here which
 * disk it is, and with disks to keep in the same server that is not good enough.
 */
const KERNEL_NAME =
  /^(?:\/dev\/)?(?:sd[a-z]{1,3}|vd[a-z]{1,2}|xvd[a-z]|hd[a-z]|nvme\d+n\d+|mmcblk\d+)$/;
/** Model and serial number, as Linux names the disk itself: that tells which one it is. */
const WITH_SERIAL =
  /^(?:\/dev\/disk\/by-id\/)?(?:ata|nvme|scsi-SATA|scsi-S)[-_](?!eui\.)[\w.+-]+_[\w-]{6,}$/;
export const isUnclear = (text: string, keep: readonly KeptDisk[]): boolean => {
  if (keep.length === 0) return false;
  // Where the serial number of a disk to keep is not known, its name proves nothing.
  const told = keep.every((d) => d.serial.length > 4);
  return text.split(/[\s,]+/).some((x) => x !== '' && !KERNEL_NAME.test(x) && !(told && WITH_SERIAL.test(x))); // prettier-ignore
};
/** Names for the example, none of them of a disk to keep. */
export const exampleDisk = (keep: readonly KeptDisk[]): string =>
  ['nvme0n1', 'sdc', 'sdd', 'sde', 'sdf', 'nvme8n1'].find((n) => !keep.some((d) => d.name === n)) ?? 'sdz'; // prettier-ignore

/** What of it goes into the commands, one by one; a disk to keep never does. null = none of it. */
export function valuesOf(b: Blank, text: string, keep: readonly KeptDisk[] = []): string[] | null {
  if (b !== 'CEPH-DISK') {
    // The disks that were in the server before are none of them the new one.
    if (b === 'NEW-DISK' && keptDisk(text, keep)) return null;
    // The app itself calls it `osd.5`; the commands want the number.
    const one = b === 'ID' ? (osdId(text)?.toString() ?? null) : blankValue(text);
    return one === null ? null : [one];
  }
  if (isUnclear(text, keep)) return null;
  // The commands have `/dev/` already, and by-id is a folder in it.
  const all = text.split(/[\s,]+/).filter(Boolean).map((x) => (keptDisk(x, keep) ? null : blankValue(WITH_SERIAL.test(x) ? `disk/by-id/${x.replace(/^\/dev\/disk\/by-id\//, '')}` : x.replace(/^\/dev\//, '')))); // prettier-ignore
  const good = all.filter((x) => x !== null);
  return good.length > 0 && good.length === all.length ? [...new Set(good)] : null;
}

/** The commands with what was entered; the rest stays to be filled in. */
export const fillBlanks = (
  commands: string,
  given: Partial<Record<Blank, string>>,
  keep: readonly KeptDisk[] = [],
): string =>
  commands
    .split('\n')
    .flatMap((line) => {
      const code = codeOf(line);
      // Several disks: the line for each of them.
      return blanksIn(code)
        .reduce(
          (lines, b) => {
            const values = valuesOf(b, given[b] ?? '', keep);
            return values === null ? lines : lines.flatMap((s) => values.map((v) => s.replaceAll(spot(b), v))); // prettier-ignore
          },
          [code],
        )
        .map((done) => done + line.slice(code.length));
    })
    .join('\n');
