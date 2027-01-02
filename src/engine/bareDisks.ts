// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { DiskSet } from '../model/schema.ts';
import type { ServerDisk } from '../model/serverFacts.ts';

/**
 * Which disks of a server without Proxmox VE are for the system and which for data. Nothing says it
 * there, so it is read from what is usual: the smallest ones are for the system. Somebody looks at it
 * in the design, and again before anything is erased. Pure.
 */

/** What is needed of a disk; the installation has no more (`InstallMachine.disks`). */
export type DiskFacts = Pick<
  ServerDisk,
  'name' | 'sizeBytes' | 'rotational' | 'transport' | 'model' | 'serial'
>;
export type BootKind = 'single' | 'zfs-mirror' | 'hw-raid';

/** Small cards that mirror two disks by themselves, made to start from. */
const BOOT_CARD = /\bBOSS\b|DELLBOSS|\bNS204i/i;
/** Smaller is a stick or a card for a rescue system. */
const SMALLEST = 30e9;

const mediaOf = (d: DiskFacts): DiskSet['media'] =>
  d.transport === 'nvme' || d.name.startsWith('nvme') ? 'nvme' : d.rotational ? 'hdd' : 'ssd';
const tbOf = (d: DiskFacts) => Math.max(0.1, Math.min(300, Math.round(d.sizeBytes / 1e10) / 100));

/** The disks that count: what is on them does not, as it is erased. */
const usable = <T extends DiskFacts>(disks: readonly T[]) =>
  disks.filter((d) => d.transport !== 'usb' && d.sizeBytes >= SMALLEST);

const alike = <T extends DiskFacts>(disks: readonly T[]): T[][] => {
  const by = new Map<string, T[]>();
  for (const d of disks) {
    const key = `${tbOf(d)}/${mediaOf(d)}`;
    by.set(key, [...(by.get(key) ?? []), d]);
  }
  return [...by.values()].sort((a, b) => a[0]!.sizeBytes - b[0]!.sizeBytes);
};

export const bootCard = <T extends DiskFacts>(disks: readonly T[]): T | undefined =>
  usable(disks).find((d) => BOOT_CARD.test(d.model));

/** The disks for the system: a card made for it, else the smallest of which there are enough. */
export function bootDisksOf<T extends DiskFacts>(disks: readonly T[], planned: BootKind): T[] {
  const card = bootCard(disks);
  if (card) return [card];
  const need = planned === 'zfs-mirror' ? 2 : 1;
  const all = usable(disks);
  const group = alike(all).find((g) => g.length >= need);
  return (group ?? [...all].sort((a, b) => a.sizeBytes - b.sizeBytes)).slice(0, need);
}

/** The disks for data: how many of the kind there is most of; null = none is left. */
export function dataDisksOf(
  disks: readonly ServerDisk[],
  planned: BootKind,
): { set: DiskSet; mixed: boolean } | null {
  const boot = new Set(bootDisksOf(disks, planned));
  const groups = alike(usable(disks).filter((d) => !boot.has(d)));
  const top = [...groups].sort(
    (a, b) => b.length - a.length || b[0]!.sizeBytes - a[0]!.sizeBytes,
  )[0];
  if (!top) return null;
  return {
    set: { disks: top.length, sizeTb: tbOf(top[0]!), media: mediaOf(top[0]!) },
    mixed: groups.length > 1,
  };
}
