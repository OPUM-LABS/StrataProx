import type { ServerFacts } from '../model/serverFacts.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { diskState, type WearState } from './measuredWear.ts';

/**
 * A failed disk in a ZFS pool that is not the one of the system: it is swapped on its server, and
 * the design stays as it is. What is known of the pool is filled in. Pure.
 */

const SYSTEM_POOL = 'rpool';
/** What a disk tells before it fails, or while it does. */
const SUSPECT: readonly WearState[] = ['failing', 'worn', 'errors'];

export interface PoolDisk {
  name: string;
  serial: string;
  model: string;
  state: WearState;
}
export interface DataPool {
  key: string;
  host: string;
  name: string;
  /** false = a disk is missing or has errors; null = not told. */
  well: boolean | null;
  /** One more may not fail: without a second copy, a lost disk is a lost pool. */
  alone: boolean;
  /** So many more disks may fail once one is gone; null = not told. */
  spare: number | null;
  /** The storages of Proxmox VE on it. */
  storages: readonly string[];
  /** Its disks that report trouble themselves. */
  suspects: PoolDisk[];
}

/** The data pools of all servers read, those in trouble first. */
export function dataPools(reads: readonly ServerFacts[]): DataPool[] {
  return reads
    .flatMap((f) => {
      const uses = (f.diskUse ?? []).filter((u) => u.kind === 'zfs');
      const names = new Set([
        ...uses.map((u) => u.name),
        ...(f.zfs ?? []).map((p) => p.name).filter((n) => n !== SYSTEM_POOL),
      ]);
      return [...names].map((name): DataPool => {
        const use = uses.find((u) => u.name === name);
        return {
          ...{ key: `${f.host}/${name}`, host: f.host, name },
          well: f.zfs?.find((p) => p.name === name)?.well ?? null,
          spare: use?.layout === 'raidz2' ? 1 : use?.layout === 'raidz3' ? 2 : use?.layout === 'mirror' || use?.layout === 'raidz1' ? 0 : null, // prettier-ignore
          storages: use?.storages ?? [],
          alone: use?.layout === 'single' || use?.layout === 'stripe',
          suspects: f.disks.flatMap((d) => {
            const state = diskState(d);
            return use?.disks.includes(d.name) && SUSPECT.includes(state)
              ? [{ name: d.name, serial: d.serial, model: d.model, state }]
              : [];
          }),
        };
      });
    })
    .sort((a, b) => Number(a.well !== false) - Number(b.well !== false) || a.key.localeCompare(b.key)); // prettier-ignore
}

/** The steps for one of them, with its names in the commands. */
export function poolSteps(pool: DataPool, locale: Locale): string[] {
  const t = MESSAGES[locale].projects.change.poolRepair.steps;
  const { host, name } = pool;
  return [
    t.backup(name),
    t.find(host, name),
    ...(pool.alone ? [t.alone] : [t.offline(name), t.swap]),
    ...(pool.alone ? [] : [t.id, t.replace(name), t.wait(name), t.clear(name)]),
  ];
}
