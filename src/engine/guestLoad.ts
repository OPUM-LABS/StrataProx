import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { type LiveGuests, liveGuests, wasThere } from './guestCompare.ts';
import { guestStorages } from './guestGuide.ts';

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
export const isGone = (g: Guest, live: Pick<LiveGuests, 'complete'> | null, found: boolean) =>
  wasThere(g) && !found && live?.complete === true;

/**
 * The load of all guests: what runs on the servers, plus what the project plans to add. Of a
 * guest in both, the larger size counts. Drafts do not count. When every guest is off, as
 * after maintenance, all of them count: the servers are there to run them.
 */
export function guestLoad(
  guests: readonly Guest[],
  live: Pick<LiveGuests, 'guests' | 'complete'> | null,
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
  return {
    ...sum([...on.map(size), ...planned]),
    planned: planned.length,
    off: sum(running.length > 0 ? onServers.filter((g) => !g.running).map(size) : []),
  };
}

/** The size of the guests' disks on the main storage, in TB: the most they can fill. */
export function guestDataTb(
  guests: readonly Guest[],
  config: ProjectConfig,
  live: Pick<LiveGuests, 'guests' | 'complete'> | null,
): number {
  const main = guestStorages(config, false)[0]?.id;
  const found = new Set(live?.guests.map((g) => g.id));
  const gb = guests
    .filter((g) => !g.draft && !isGone(g, live, found.has(g.id)))
    .flatMap((g) => [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
    .filter((d) => (d.storage || main) === main)
    .reduce((s, d) => s + d.sizeGb, 0);
  // Proxmox VE counts disks in GiB, the storages of the plan in TB.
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
): ProjectConfig {
  const { compute } = config.cluster;
  if (compute.loadFrom !== 'guests') return config;
  const load = guestLoad(guests, readGuests(config, servers));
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
 * Guests can be created: the project was read from a running cluster, or a read shows Proxmox
 * VE on a server, and in a cluster that it has joined it.
 */
export const serversRun = (config: ProjectConfig, servers: Record<string, ServerFacts>): boolean =>
  config.meta.running === true ||
  Object.values(currentReads(servers)).some(
    (f) => !!f.pveVersion && (config.cluster.deployment === 'standalone' || !!f.cluster),
  );
