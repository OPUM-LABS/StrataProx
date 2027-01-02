// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planStorages } from '../model/extraStorage.ts';
import { computeSizing } from './computeSizing.ts';
import { allNodes } from './networkRenderer.ts';
import type { LiveCluster } from './liveCluster.ts';
import { mainSpace, spaceOf } from './storageCapacity.ts';
import { cephLimit, storageFills } from './storageFill.ts';

/**
 * Whether there is room for what is planned: a VM runs on one server and its disk lies on one
 * storage, so the sum over all of them says too little. Pure.
 */

type Live = Pick<LiveCluster, 'servers' | 'guests'> | null;

/** Memory free for guests on each server, by what runs there now; the most first. */
export function freeMemory(config: ProjectConfig, live: Live): { host: string; gb: number }[] {
  if (!live || live.servers.length === 0) return [];
  const { hosts } = computeSizing(config);
  const names = new Map(allNodes(config).map((n) => [n.index, n.hostname]));
  return live.servers
    .flatMap((f) => {
      const mine = hosts.find((h) => names.get(h.node) === f.host);
      if (!mine || mine.guestGb <= 0) return [];
      const used = live.guests.filter((g) => g.running && g.node === f.host).reduce((n, g) => n + g.memoryGb, 0); // prettier-ignore
      return [{ host: f.host, gb: Math.max(0, mine.guestGb - used) }];
    })
    .sort((a, b) => b.gb - a.gb);
}

const GIB = 2 ** 30;
/** What a disk can take there, in GB as Proxmox VE counts them; null = nobody knows. */
export function freeSpace(config: ProjectConfig, live: Live, id: string): number | null {
  const reads = Object.fromEntries((live?.servers ?? []).map((f, i) => [String(i + 1), f])) as Record<string, ServerFacts>; // prettier-ignore
  const fills = storageFills(reads).filter((s) => s.id === id);
  if (fills.length > 0)
    return Math.max(...fills.map((s) => Math.max(0, s.totalBytes * (s.type === 'rbd' ? (cephLimit(config) ?? 1) : 1) - s.usedBytes) / GIB)); // prettier-ignore
  const p = planStorages(config).find((x) => x.id === id);
  const tb = p && (p.main ? mainSpace(config) : spaceOf(config, p))?.usableTb;
  return tb ? (tb * 1e12) / GIB : null;
}

/** GB a guest puts on each storage; '' = the main one. */
const needs = (g: Guest, main: string): Map<string, number> => {
  const out = new Map<string, number>();
  for (const d of [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
    out.set(d.storage || main, (out.get(d.storage || main) ?? 0) + d.sizeGb);
  return out;
};

export interface RoomTrouble {
  guest: Guest;
  /** No server has so much memory free, or no storage so much space. */
  memory?: { host: string; gb: number };
  space?: { id: string; need: number; free: number };
}

/** The planned guests that fit nowhere, or not beside the others that are planned. */
export function guestsWithoutRoom(
  guests: readonly Guest[],
  config: ProjectConfig,
  live: Live,
): RoomTrouble[] {
  const there = new Set(live?.guests.map((g) => g.id));
  const planned = guests.filter((g) => !g.draft && !g.seen && !there.has(g.id));
  if (planned.length === 0) return [];
  const main = planStorages(config).find((p) => p.main)?.id ?? '';
  const [most] = freeMemory(config, live);
  const free = new Map<string, number | null>();
  const spaceAt = (id: string) => {
    if (!free.has(id)) free.set(id, freeSpace(config, live, id));
    return free.get(id)!;
  };
  const all = new Map<string, number>();
  for (const g of planned)
    for (const [id, gb] of needs(g, main)) all.set(id, (all.get(id) ?? 0) + gb);
  return planned.flatMap((guest): RoomTrouble[] => {
    const memory = most && guest.memoryGb > most.gb ? most : undefined;
    const space = [...needs(guest, main)].flatMap(([id, need]) => {
      const left = spaceAt(id);
      if (left === null || need === 0) return [];
      // On its own, or together with the other planned ones on a cluster that runs.
      return need > left || (live !== null && all.get(id)! > left) ? [{ id, need: need > left ? need : all.get(id)!, free: left }] : []; // prettier-ignore
    })[0];
    return memory || space ? [{ guest, ...(memory && { memory }), ...(space && { space }) }] : [];
  });
}

/** The same in words, for the page of one guest. */
export function roomWords(x: RoomTrouble | undefined, locale: Locale): string[] {
  const t = MESSAGES[locale].guests.list.problems;
  const { num } = MESSAGES[locale].common;
  const gb = (n: number) => num(String(Math.floor(n)));
  return [
    ...(x?.memory ? [t.noMemory(gb(x.guest.memoryGb), x.memory.host, gb(x.memory.gb))] : []),
    ...(x?.space ? [t.noSpace(x.space.id, gb(x.space.need), gb(x.space.free))] : []),
  ];
}
