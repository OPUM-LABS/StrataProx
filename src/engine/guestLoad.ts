// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { backupGuests } from './backupGuests.ts';
import type { Guest } from '../model/guests.ts';
import type { Move, ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { type LiveGuests, isLost, liveGuests } from './guestCompare.ts';
import { guestStorages } from './guestGuide.ts';
import { sizeGb, stillToCome } from './moves.ts';

/** What the guests need of the servers, and whether the servers run at all. Pure. */

export interface GuestLoad {
  /** Guests that count: the running ones and the planned ones. */
  count: number;
  cores: number;
  memoryGb: number;
  /** Of `count`: in the project, but not on the servers yet. */
  planned: number;
  /** On the servers, but switched off: they need nothing until they are started. */
  off: { count: number; cores: number; memoryGb: number };
}

const sum = (list: readonly { cores: number; memoryGb: number }[]) => ({
  count: list.length,
  cores: list.reduce((s, g) => s + g.cores, 0),
  memoryGb: Math.round(list.reduce((s, g) => s + g.memoryGb, 0) * 10) / 10,
});

/** It was on a server that no longer has it: deleted there. */
export const isGone = (
  g: Guest,
  live: (Pick<LiveGuests, 'complete'> & { readAt?: string }) | null,
  found: boolean,
) => !found && isLost(g, live);

/**
 * The load of all guests: what runs on the servers, plus what the project plans to add. Of a
 * guest in both, the larger size counts. Drafts do not count. When every guest is off, as
 * after maintenance, all of them count: the servers are there to run them.
 */
export function guestLoad(
  guests: readonly Guest[],
  live: (Pick<LiveGuests, 'guests' | 'complete'> & { readAt?: string }) | null,
  /** VMs that will move here (engine/moves.ts). */
  moves: readonly Move[] = [],
): GuestLoad {
  const onServers = live?.guests ?? [];
  const byId = new Map(onServers.map((g) => [g.id, g]));
  const mine = new Map(guests.map((g) => [g.id, g]));
  const size = (g: LiveGuest) => {
    const own = mine.get(g.id);
    return own && !own.draft
      ? { cores: Math.max(g.cores, own.cores), memoryGb: Math.max(g.memoryGb, own.memoryGb) }
      : g;
  };
  const running = onServers.filter((g) => g.running);
  const on = running.length > 0 ? running : onServers;
  const planned = guests.filter((g) => !g.draft && !byId.has(g.id) && !isGone(g, live, false));
  const coming = stillToCome(moves, new Set([...byId.keys(), ...mine.keys()]));
  return {
    ...sum([...on.map(size), ...planned, ...coming]),
    planned: planned.length + coming.length,
    off: sum(running.length > 0 ? onServers.filter((g) => !g.running).map(size) : []),
  };
}

/** The size of the guests' disks on the main storage, in TB: the most they can fill. */
export function guestDataTb(
  guests: readonly Guest[],
  config: ProjectConfig,
  live: (Pick<LiveGuests, 'guests' | 'complete'> & { readAt?: string }) | null,
  moves: readonly Move[] = [],
): number {
  const main = guestStorages(config, false)[0]?.id;
  const found = new Set(live?.guests.map((g) => g.id));
  const coming = stillToCome(moves, new Set([...found, ...guests.map((g) => g.id)]));
  const gb =
    guests
      .filter((g) => !g.draft && !isGone(g, live, found.has(g.id)))
      .flatMap((g) => [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
      .filter((d) => (d.storage || main) === main)
      .reduce((s, d) => s + d.sizeGb, 0) + coming.reduce((s, m) => s + sizeGb(m), 0);
  // Proxmox VE counts disks in GiB, the storages of the plan in TB.
  return Math.round((gb * 2 ** 30) / 1e9) / 1000;
}

/** The same on all storages together. */
export function allGuestsTb(
  guests: readonly Guest[],
  live: (Pick<LiveGuests, 'guests' | 'complete'> & { readAt?: string }) | null,
  moves: readonly Move[] = [],
): number {
  const found = new Set(live?.guests.map((g) => g.id));
  const coming = stillToCome(moves, new Set([...found, ...guests.map((g) => g.id)]));
  const own = guests.filter((g) => !g.draft && !isGone(g, live, found.has(g.id)));
  const gb = own.reduce((n, g) => n + g.diskGb + g.disks.reduce((m, d) => m + d.sizeGb, 0), 0) + coming.reduce((n, m) => n + sizeGb(m), 0); // prettier-ignore
  return Math.round((gb * 2 ** 30) / 1e9) / 1000;
}

/** The guests as last read, without what was read before a server is installed anew. */
export const readGuests = (config: ProjectConfig, servers: Record<string, ServerFacts>) =>
  liveGuests(currentReads(servers), config.cluster.nodeCount);

/**
 * The design counts with the sum of the guests: writes it where every check looks for the
 * load. The same config when nothing changes.
 */
export function withGuestLoad(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  moves: readonly Move[] = [],
): ProjectConfig {
  return withRamAndCpu(withCounted(config, guests, servers, moves), guests, servers, moves);
}

/** How much data they are, for everything that has to hold or save it. */
function withCounted(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  moves: readonly Move[],
): ProjectConfig {
  const { compute } = config.cluster;
  const live = readGuests(config, servers);
  const allTb = allGuestsTb(guests, live, moves);
  const counted = allTb > 0 ? { mainTb: guestDataTb(guests, config, live, moves), allTb, backupTb: backupGuests({ config, guests, servers, moves })?.dataTb ?? 0 } : undefined; // prettier-ignore
  if (JSON.stringify(counted) === JSON.stringify(compute.counted)) return config;
  const rest = { ...compute };
  delete rest.counted;
  return { ...config, cluster: { ...config.cluster, compute: { ...rest, ...(counted && { counted }) } } }; // prettier-ignore
}

function withRamAndCpu(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  moves: readonly Move[],
): ProjectConfig {
  const { compute } = config.cluster;
  if (compute.loadFrom !== 'guests') return config;
  const load = guestLoad(guests, readGuests(config, servers), moves);
  const plannedVcpu = Math.min(1_000_000, load.cores);
  // 0 would mean “not specified”.
  const plannedRamGb = Math.min(
    10_000_000,
    load.memoryGb && Math.max(1, Math.round(load.memoryGb)),
  );
  if (plannedVcpu === compute.plannedVcpu && plannedRamGb === compute.plannedRamGb) return config;
  return {
    ...config,
    cluster: { ...config.cluster, compute: { ...compute, plannedVcpu, plannedRamGb } },
  };
}

/**
 * VMs with Windows among those of the project, on its servers and still to move here. Which of them
 * are Windows Server, Proxmox VE does not know: a number to start with.
 */
export function windowsGuests(
  guests: readonly Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  moves: readonly Move[] = [],
): number {
  const live = readGuests(config, servers)?.guests ?? [];
  const ids = new Set([
    ...guests.filter((g) => g.kind === 'windows' && !g.draft).map((g) => g.id),
    ...live.filter((g) => /^w/.test(g.check?.ostype ?? '')).map((g) => g.id),
  ]);
  const known = new Set([...guests.map((g) => g.id), ...live.map((g) => g.id)]);
  const coming = moves.filter(
    (m) => /windows server/i.test(m.os) && !(m.vmid !== undefined && known.has(m.vmid)),
  );
  return ids.size + coming.length;
}

/**
 * Guests can be created: the project was read from a running cluster, or a read shows Proxmox
 * VE on a server, and in a cluster that it has joined it.
 */
export const serversRun = (config: ProjectConfig, servers: Record<string, ServerFacts>): boolean =>
  config.meta.running === true ||
  Object.values(currentReads(servers)).some(
    (f) => !!f.pveVersion && (config.cluster.deployment === 'standalone' || !!f.cluster),
  );
