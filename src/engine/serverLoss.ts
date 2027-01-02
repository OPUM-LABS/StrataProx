// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { asTheyLie } from './guestStatus.ts';
import { storageFills } from './storageFill.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { Guest } from '../model/guests.ts';
import type { ServerFacts, LiveGuest } from '../model/serverFacts.ts';
import { afterLoss, planStorages, storageNodes } from '../model/extraStorage.ts';
import { usesHardware } from './changeNames.ts';
import { guestDiskGb, guestStorageIds } from './guestList.ts';

/**
 * What becomes of the guests of a server that is gone: which start by themselves, which somebody
 * has to start, and which are lost with it until it is back or their backup is restored. Pure.
 */

export interface LostGuest {
  id: number;
  name: string;
  type: LiveGuest['type'];
  /** Storages that only this server has. */
  on: string[];
}
export interface ServerLoss {
  /** HA starts them elsewhere. */
  again: LostGuest[];
  /** Their disks are reached from the others too. */
  byHand: LostGuest[];
  /** Their disks, or a device they need, are in this server. */
  stuck: LostGuest[];
  /** Their storage is not known, so nobody can promise anything. */
  unclear: LostGuest[];
  /** Switched off: nobody misses them now, but they are not there either. */
  off: LostGuest[];
}

export function serverLoss(
  config: ProjectConfig,
  /** Of the project: they say where the disks are. */
  guests: readonly Guest[],
  /** Those on the server, as last read. */
  there: readonly LiveGuest[],
): ServerLoss {
  const then = new Map(planStorages(config).map((s) => [s.id, afterLoss(config, s)]));
  const out: ServerLoss = { again: [], byHand: [], stuck: [], unclear: [], off: [] };
  for (const g of there) {
    if (!g.running) {
      out.off.push({ id: g.id, name: g.name || String(g.id), type: g.type, on: [] });
      continue;
    }
    const ids = asTheyLie(guests.filter((x) => x.id === g.id)).flatMap(guestStorageIds);
    const on = ids.filter((id) => then.get(id) === 'gone');
    const one: LostGuest = { id: g.id, name: g.name || String(g.id), type: g.type, on };
    if (on.length > 0 || usesHardware(g)) out.stuck.push(one);
    else if (ids.length === 0 || ids.some((id) => (then.get(id) ?? 'unknown') === 'unknown'))
      out.unclear.push(one);
    else if (g.check?.ha) out.again.push(one);
    else out.byHand.push(one);
  }
  return out;
}

/** Storages with disks of this guest that only one server has: it cannot move off that one. */
export function boundTo(config: ProjectConfig, guest: Guest | undefined): string[] {
  if (!guest) return [];
  const ids = guestStorageIds(guest);
  return planStorages(config)
    .filter(
      (p) =>
        afterLoss(config, p) !== 'reached' &&
        ids.includes(p.id) &&
        storageNodes(config, p).length === 1,
    )
    .map((p) => p.id);
}

/**
 * Whether the others reach every disk of this guest without the server it was on. `local-zfs` and
 * the like have the same name on all of them, and on each other disks: that counts as not reached.
 */
export function reachedByOthers(config: ProjectConfig, guest: Guest | undefined): boolean {
  const then = new Map(planStorages(config).map((s) => [s.id, afterLoss(config, s)]));
  const ids = guest ? guestStorageIds(guest) : [];
  return ids.length > 0 && ids.every((id) => then.get(id) === 'reached');
}

/** Guests of the project with a disk on a storage that is in one server only. */
export function guestsOnOne(
  config: ProjectConfig,
  guests: readonly Guest[],
): { name: string; on: string[] }[] {
  const own = new Set(
    planStorages(config)
      .filter((s) => afterLoss(config, s) === 'gone')
      .map((s) => s.id),
  );
  return guests.flatMap((g) => {
    const on = guestStorageIds(g).filter((id) => own.has(id));
    return on.length > 0 ? [{ name: g.name || String(g.id), on }] : [];
  });
}

const folder = (g: LostGuest) => (g.type === 'vm' ? 'qemu-server' : 'lxc');

/** Starts them on another server: only once the old one is off for good. */
export const takeOverCommands = (host: string, to: string, guests: readonly LostGuest[]): string =>
  guests
    .flatMap((g) => [
      `mv /etc/pve/nodes/${host}/${folder(g)}/${g.id}.conf /etc/pve/nodes/${to}/${folder(g)}/   # ${g.name}`,
      `${g.type === 'vm' ? 'qm' : 'pct'} start ${g.id}`,
    ])
    .join('\n');

/**
 * Those whose disks fit into no storage of the other servers, with the most room there is, in GB:
 * a backup cannot be restored where there is no room for it. Empty also where no read tells.
 */
export function withoutRoom(
  lost: readonly LostGuest[],
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  host: string,
): { name: string; gb: number; most: number }[] {
  const rooms = storageFills(servers).filter((s) => s.host !== host && s.type !== 'pbs').map((s) => (s.totalBytes - s.usedBytes) / 1e9); // prettier-ignore
  if (rooms.length === 0) return [];
  const most = Math.max(...rooms);
  return lost.flatMap((g) => {
    const own = guests.find((x) => x.id === g.id);
    const gb = own ? guestDiskGb(own) : 0;
    return gb > most ? [{ name: `${g.name} (${g.id})`, gb, most }] : [];
  });
}
