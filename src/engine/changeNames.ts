// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import type { OsdLayout } from '../model/schema.ts';

/**
 * The real guests, Ceph disks and monitors of a cluster that was read, so that the steps of a
 * change name them instead of `<VMID>` and `<ID>`. They are as good as the read: what runs where
 * can have changed since, so every step still lists or checks it first. Pure.
 */

/** More than this are not listed one by one. */
const MAX_GUESTS = 40;
const MAX_DISKS = 32;

export interface ChangeNames {
  /** When it was read; '' = no server was. */
  readAt: string;
  /** Without templates; null = not read. */
  guestsOf: (host: string) => LiveGuest[] | null;
  templatesOf: (host: string) => { id: number; name: string }[];
  /** IDs of the Ceph disks; null = not read. */
  osdsOf: (host: string) => { id: number; up: boolean }[] | null;
  mons: string[] | null;
  /** The disks of a server as last read, for a comment: `sdb, 3.84 TB, model, serial`. */
  disksOf: (host: string) => string[];
  /** The free disks that fit the planned Ceph disks, when there are exactly as many. */
  freeDisks: (node: number, count: number, layout: OsdLayout) => { path: string; what: string }[];
}

/** `sdb, 3.84 TB, model, serial`, to be compared with the label. */
export const diskLabel = (d: ServerFacts['disks'][number]): string =>
  [
    d.name,
    d.sizeBytes >= 1e12
      ? `${Math.round(d.sizeBytes / 1e10) / 100} TB`
      : `${Math.round(d.sizeBytes / 1e9)} GB`,
    d.model,
    d.serial,
  ]
    .filter(Boolean)
    .join(', ');

export function changeNames(reads: Record<string, ServerFacts>): ChangeNames {
  const current = currentReads(reads);
  // Each server tells of the whole cluster: the newest one counts.
  const newest = Object.values(current).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));
  const list = newest.find((f) => f.guests.list !== null)?.guests.list ?? null;
  const ceph = newest.find((f) => f.cephCluster)?.cephCluster ?? null;
  return {
    readAt: newest[0]?.collectedAt ?? '',
    guestsOf: (host) => list && list.filter((g) => g.node === host).sort((a, b) => a.id - b.id),
    templatesOf: (host) =>
      (newest.find((f) => f.templates)?.templates ?? []).filter((x) => x.node === host),
    osdsOf: (host) => ceph && ceph.osds.filter((o) => o.host === host),
    mons: ceph?.mons ?? null,
    disksOf: (host) =>
      (newest.find((f) => f.host === host)?.disks ?? []).slice(0, MAX_DISKS).map(diskLabel),
    freeDisks: (node, count, layout) => {
      const disks = (current[String(node)]?.disks ?? []).filter(
        (d) =>
          !d.used &&
          d.rotational === (layout.media === 'hdd') &&
          Math.abs(d.sizeBytes / 1e12 / layout.osdSizeTb - 1) < 0.05,
      );
      return disks.length !== count
        ? []
        : disks.map((d) => ({
            path: `/dev/${d.name}`,
            what: [`${layout.osdSizeTb} TB`, d.model, d.serial].filter(Boolean).join(', '),
          }));
    },
  };
}

/** A card or USB device of this very server; a mapping can exist on the others too. */
export const usesHardware = (g: LiveGuest): boolean =>
  g.check?.devices?.some((d) => !d.ref.startsWith('mapping:') && d.type !== 'dir') ?? false;

const named = (g: LiveGuest) => (g.name ? `${g.name} (${g.id})` : String(g.id));

/** `web (100), dns (101)` for a comment; '' = none or not read. */
export function guestNames(guests: LiveGuest[] | null): string {
  if (!guests || guests.length === 0) return '';
  const shown = guests.slice(0, MAX_GUESTS).map(named).join(', ');
  return guests.length > MAX_GUESTS ? `${shown} …` : shown;
}

/**
 * Commands that move the guests of a server away, each to the server with the most free RAM at
 * that point. Null = not read, or too many to list: then the general way is told. Guests that use
 * hardware of the server cannot move and are named instead.
 */
export function guestMoves(
  guests: LiveGuest[] | null,
  stays: { host: string; ramGb: number; usedGb: number }[],
  {
    localDisks,
    onlyHere = () => [],
    reaches = () => true,
    takesDisks = () => false,
    locale,
  }: {
    localDisks: boolean;
    /** Storages of this server alone that hold its disks. */
    onlyHere?: (g: LiveGuest) => string[];
    /** Whether a server has the storages of its disks too. */
    reaches?: (g: LiveGuest, to: string) => boolean;
    /** Its disks lie in the servers themselves: they are copied over. */
    takesDisks?: (g: LiveGuest) => boolean;
    locale: Locale;
  },
): string[] | null {
  if (!guests || guests.length > MAX_GUESTS || stays.length === 0) return null;
  const t = MESSAGES[locale].engine.change.names;
  const load = stays.map((s) => ({ ...s }));
  const out: string[] = [];
  const bound: string[] = [];
  for (const g of [...guests].sort((a, b) => b.memoryGb - a.memoryGb || a.id - b.id)) {
    if (usesHardware(g)) {
      bound.push(t.bound(named(g)));
      continue;
    }
    const here = onlyHere(g);
    if (here.length > 0) {
      bound.push(t.onlyHere(named(g), here.join(', ')));
      continue;
    }
    // Unknown RAM counts as the same everywhere.
    const free = (s: (typeof load)[number]) => (s.ramGb || 1e6) - s.usedGb;
    const able = load.filter((s) => reaches(g, s.host));
    if (able.length === 0) {
      bound.push(t.nowhere(named(g)));
      continue;
    }
    const to = able.reduce((a, b) => (free(b) > free(a) ? b : a));
    const own = localDisks || takesDisks(g);
    to.usedGb += g.memoryGb;
    const vm = g.type === 'vm';
    const command = [
      `${vm ? 'qm' : 'pct'} migrate ${g.id} ${to.host}`,
      g.running && (vm ? '--online' : '--restart'),
      g.running && vm && own && '--with-local-disks',
    ]
      .filter(Boolean)
      .join(' ');
    const how = !g.running ? t.off(g.name) : vm ? t.vm(g.name) : t.container(g.name);
    out.push(`${command}   # ${how}${takesDisks(g) ? `, ${t.copies}` : ''}`);
  }
  return [...out, ...bound];
}
