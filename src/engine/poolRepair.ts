// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CheckLine } from './verifyServers.ts';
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

/** What ZFS calls in trouble: one line for each server, the pool of the system included. */
export function illPools(reads: readonly ServerFacts[], locale: Locale): CheckLine[] {
  const t = MESSAGES[locale].output.operation;
  return reads.flatMap((f) => {
    const bad = (f.zfs ?? []).filter((p) => !p.well).map((p) => p.name);
    if (bad.length === 0) return [];
    const names = bad.map((p) => (p === SYSTEM_POOL ? t.systemPool(p) : p)).join(', ');
    return [{ state: 'fail', help: 'zfs', host: f.host, pools: bad, text: t.zfsBad(f.host, names) }]; // prettier-ignore
  });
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

/** A name that only the server knows, or the label of the disk: `<OLD-DISK>`, `<NEW-DISK>`. */
export interface PoolStep {
  id: 'find' | 'swap' | 'replace' | 'wait' | 'anew';
  title: string;
  detail: string;
  commands: string[];
}

/** The steps for one of them, with its names in the commands. */
export function poolSteps(pool: DataPool, locale: Locale): PoolStep[] {
  const t = MESSAGES[locale].projects.change.poolRepair.steps;
  const { host, name } = pool;
  const find: PoolStep = {
    ...{ id: 'find', title: t.findTitle(name), detail: t.find },
    commands: [
      t.onHost(host),
      `zpool status -v ${name}   ${t.findStatus}`,
      ...pool.suspects
        .filter((d) => /^[\w-]+$/.test(d.serial))
        .map((d) => `ls -l /dev/disk/by-id/ | grep ${d.serial}   ${t.findSerial(d.name)}`),
    ],
  };
  if (pool.alone)
    return [
      find,
      { id: 'anew', title: t.anewTitle(name), detail: t.alone, commands: [t.onHost(host), `zpool status ${name}`] }, // prettier-ignore
    ];
  return [
    find,
    {
      ...{ id: 'swap', title: t.swapTitle, detail: t.swap },
      commands: [
        t.onHost(host),
        `[ "$(hostname)" = ${host} ] && zpool offline ${name} <OLD-DISK>   ${t.offline}`,
        t.swapNow,
        `ls -l /dev/disk/by-id/ | grep -v part   ${t.id}`,
      ],
    },
    {
      ...{ id: 'replace', title: t.replaceTitle(name), detail: t.replace },
      commands: [
        t.onHost(host),
        `zpool replace ${name} <OLD-DISK> /dev/disk/by-id/<NEW-DISK>`,
        `zpool status ${name}   ${t.replaceLook}`,
      ],
    },
    {
      ...{ id: 'wait', title: t.waitTitle, detail: t.wait },
      commands: [
        t.onHost(host),
        `zpool status ${name}   ${t.waitLook}`,
        `zpool clear ${name}   ${t.clear}`,
      ],
    },
  ];
}
