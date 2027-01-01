import type { ProjectConfig } from '../model/schema.ts';
import type { Guest } from '../model/guests.ts';
import type { LiveGuest } from '../model/serverFacts.ts';
import { planStorages, storageNodes } from '../model/extraStorage.ts';
import { usesHardware } from './changeNames.ts';
import { guestStorageIds } from './guestList.ts';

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

const SHARED = new Set<string>(['ceph', 'shared-file', 'shared-block', 'zfs-replication']);

export function serverLoss(
  config: ProjectConfig,
  /** Of the project: they say where the disks are. */
  guests: readonly Guest[],
  /** Those on the server, as last read. */
  there: readonly LiveGuest[],
): ServerLoss {
  const kinds = new Map(planStorages(config).map((s) => [s.id, s.kind as string]));
  const out: ServerLoss = { again: [], byHand: [], stuck: [], unclear: [], off: [] };
  for (const g of there) {
    if (!g.running) {
      out.off.push({ id: g.id, name: g.name || String(g.id), type: g.type, on: [] });
      continue;
    }
    const ids = guests.filter((x) => x.id === g.id).flatMap(guestStorageIds);
    const on = ids.filter((id) => kinds.has(id) && !SHARED.has(kinds.get(id)!));
    const one: LostGuest = { id: g.id, name: g.name || String(g.id), type: g.type, on };
    if (on.length > 0 || usesHardware(g)) out.stuck.push(one);
    else if (ids.length === 0 || ids.some((id) => !kinds.has(id))) out.unclear.push(one);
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
      (p) => !SHARED.has(p.kind) && ids.includes(p.id) && storageNodes(config, p).length === 1,
    )
    .map((p) => p.id);
}

/**
 * Whether the others reach every disk of this guest without the server it was on. `local-zfs` and
 * the like have the same name on all of them, and on each other disks: that counts as not reached.
 */
export function reachedByOthers(config: ProjectConfig, guest: Guest | undefined): boolean {
  const kinds = new Map(planStorages(config).map((s) => [s.id, s.kind as string]));
  const ids = guest ? guestStorageIds(guest) : [];
  return ids.length > 0 && ids.every((id) => SHARED.has(kinds.get(id) ?? '') && kinds.get(id) !== 'zfs-replication'); // prettier-ignore
}

/** Guests of the project with a disk on a storage that is in one server only. */
export function guestsOnOne(
  config: ProjectConfig,
  guests: readonly Guest[],
): { name: string; on: string[] }[] {
  const own = new Set(
    planStorages(config)
      .filter((s) => !SHARED.has(s.kind))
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
 * Takes guests off a server that is dead for good, so that they can be restored elsewhere under the
 * number they had. Their files stay, for whoever needs to look.
 */
export const takeOffCommands = (host: string, guests: readonly LostGuest[]): string =>
  guests
    .map((g) => `mv /etc/pve/nodes/${host}/${folder(g)}/${g.id}.conf /root/   # ${g.name}`)
    .join('\n');
