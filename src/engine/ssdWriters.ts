// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import type { DiskWear, ServerDisk, ServerFacts, SsdWriter } from '../model/serverFacts.ts';

/**
 * What wrote to an SSD since the server's last restart (PLAN.md v1.46): the kernel counts the
 * writes of every service, VM and container (cgroup v2, `io.stat`). Pure.
 */

/** Less than this share of all writes goes into "everything else". */
const MIN_SHARE = 0.01;
const MOST = 8;

function writer(group: string, written: number): SsdWriter | null {
  const [slice = '', ...rest] = group.split('/');
  const unit = rest.join('/');
  const id = Number(/^(\d+)(\.scope)?$/.exec(unit)?.[1]);
  if (slice === 'qemu.slice' && id) return { kind: 'vm', name: String(id), written };
  if (slice === 'lxc' && id) return { kind: 'container', name: String(id), written };
  if (slice !== 'system.slice' || !unit) return null;
  if (unit === 'pvescheduler.service') return { kind: 'backup', name: '', written };
  if (unit === 'systemd-journald.service') return { kind: 'log', name: '', written };
  // systemd writes a dash as \x2d.
  const name = unit.replace(/\.(service|scope|slice)$/, '').replace(/\\x2d/g, '-');
  return { kind: 'service', name: name.replace(/^(docker)-[0-9a-f]{12,}$/, '$1'), written };
}

/** A running VM and the bytes it wrote since it started, to all its disks. */
export interface VmWrites {
  id: string;
  written: number;
}

/**
 * The VMs of one SSD when the kernel only counts them together (no `io` for their scopes, as
 * seen on PVE 9). What the VMs report themselves covers all their disks, so it only counts
 * when it adds up to what was written here.
 */
function togetherVms(slice: number, vms: readonly VmWrites[]): SsdWriter[] {
  const sum = vms.reduce((n, v) => n + v.written, 0);
  if (sum >= slice * 0.9 && sum <= slice * 1.02)
    return vms.map((v) => ({ kind: 'vm', name: v.id, written: v.written }));
  return [{ kind: 'vms', name: '', written: slice }];
}

/**
 * The largest writers of one SSD, the rest of the counted ones together as `other`;
 * undefined = not read. `groups` maps a cgroup to its bytes; a slice includes its children,
 * also those that are gone by now.
 */
export function readWriters(
  groups: unknown,
  recent: DiskWear['recent'],
  vms: readonly VmWrites[] = [],
): SsdWriter[] | undefined {
  if (!groups || typeof groups !== 'object' || Array.isArray(groups) || !recent?.written)
    return undefined;
  const entries = Object.entries(groups as Record<string, unknown>).filter(
    (e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0,
  );
  const total = entries.filter(([g]) => !g.includes('/')).reduce((sum, [, n]) => sum + n, 0);
  const oneByOne = entries.some(([g]) => g.startsWith('qemu.slice/'));
  const named = entries
    .flatMap(([g, n]) => {
      // Whoever logged in: not by user, but all together.
      if (g === 'user.slice') return [{ kind: 'user' as const, name: '', written: n }];
      if (g === 'qemu.slice' && !oneByOne) return togetherVms(n, vms);
      const w = writer(g, n);
      return w ? [w] : [];
    })
    .filter((w) => w.written >= recent.written * MIN_SHARE)
    .sort((a, b) => b.written - a.written)
    .slice(0, MOST)
    .map((w) => ({ ...w, name: w.name.slice(0, 128) }));
  const other = total - named.reduce((sum, w) => sum + w.written, 0);
  // The VMs' own count can be a little above the kernel's.
  return other > 0 ? [...named, { kind: 'other', name: '', written: other }] : named;
}

export interface WriterShare {
  kind: SsdWriter['kind'] | 'rest';
  label: string;
  /** Of all that was written to the SSD, in percent. */
  percent: number;
  bytesPerDay: number;
}

type Texts = Messages['storage']['step']['ssdWear']['writers'];

/**
 * The writers with their names, and what the kernel assigns to nobody; empty = not known or
 * less than a day since the restart.
 */
export function writerShares(
  disk: ServerDisk,
  host: string,
  servers: readonly ServerFacts[],
  t: Texts,
): WriterShare[] {
  const recent = disk.wear?.recent;
  if (!disk.writers || !recent?.written || recent.hours < 24) return [];
  const guests = servers.flatMap((s) => s.guests.list ?? []);
  const guest = (id: string) => {
    const same = guests.filter((g) => String(g.id) === id);
    return (same.find((g) => g.node === host) ?? same[0])?.name;
  };
  const share = (kind: WriterShare['kind'], label: string, written: number): WriterShare => ({
    kind,
    label,
    percent: (written / recent.written) * 100,
    bytesPerDay: (written / recent.hours) * 24,
  });
  const list = disk.writers.map(({ kind, name, written }) =>
    share(
      kind,
      kind === 'vm' || kind === 'container'
        ? t[kind](guest(name) ? `${guest(name)} (${name})` : name)
        : kind === 'service'
          ? t.service(name)
          : t[kind],
      written,
    ),
  );
  const rest = recent.written - disk.writers.reduce((sum, w) => sum + w.written, 0);
  return rest >= recent.written * MIN_SHARE ? [...list, share('rest', t.rest, rest)] : list;
}

/** Those worth a look, for a sentence. */
export const mainWriters = (shares: readonly WriterShare[]) =>
  shares.filter((w) => w.percent >= 10 && w.kind !== 'rest' && w.kind !== 'other').slice(0, 3);
