// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestDiskGb } from './guestList.ts';
import { storageFills } from './storageFill.ts';
import { offNow } from './serverState.ts';
import { hiddenIds } from './testCopy.ts';
import {
  RestoreTestSchema,
  type ProjectConfig,
  type RestoreTest,
  type RestoreTests,
} from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import type { Guest } from '../model/guests.ts';
import { newestBackup, storedBackups } from './storedBackups.ts';
import { guestStorages } from './guestGuide.ts';
import { readGuests } from './guestLoad.ts';

/**
 * Restores the backup of one guest beside the guest itself, to see that it works: under a
 * number of its own, without network, hardware and folders of the server, so that the copy can
 * touch nothing. Then it is deleted again. What StrataProx runs itself is in roundScript.ts. Pure.
 */

type Servers = Record<string, ServerFacts>;

/** Far from the numbers people give; a test guest is easy to tell apart. */
const FIRST_ID = 9000;
const RAM_USABLE = 0.9;

export interface Candidate {
  guest: LiveGuest;
  /** Seconds; null = not told. */
  newest: number | null;
  /** Storage of the newest backup and its type; '' = not told. */
  storage: string;
  type: string;
  /** Days of the last test; '' = never. */
  tested: string;
  /** Its last test did not work out. */
  failed: boolean;
  /** The backup server found damage in its newest backup. */
  damaged: boolean;
}

/** The last test of each guest. */
const lastTests = (tests: RestoreTests | undefined) =>
  new Map((tests?.done ?? []).map((t) => [t.guest, t]));

const weight = (g: LiveGuest) => (g.check?.ha ? 0 : g.check?.onboot ? 1 : 2);

/**
 * The guests with a backup: first those whose last test failed, then those never tested, then
 * the longest ago; what matters more goes first.
 */
export function candidates(
  config: ProjectConfig,
  servers: Servers,
  tests: RestoreTests | undefined,
): Candidate[] {
  const stored = storedBackups(Object.values(currentReads(servers)));
  const last = lastTests(tests);
  return (readGuests(config, servers)?.guests ?? [])
    .flatMap((guest) => {
      const b = stored && newestBackup(stored, guest.id);
      // Told that there is none, or no job covers it as far as anybody knows.
      if (stored ? !b : guest.check?.backup === false) return [];
      const before = last.get(guest.id);
      return [
        {
          guest,
          newest: b?.newest ?? null,
          storage: b?.storage ?? '',
          type: b?.type ?? '',
          tested: before?.day ?? '',
          failed: before?.result === 'problem',
          damaged: b?.verified === false,
        },
      ];
    })
    .sort(
      (a, b) =>
        // One that is known to be damaged needs a new backup, not a test.
        Number(a.damaged) - Number(b.damaged) ||
        Number(b.failed) - Number(a.failed) ||
        a.tested.localeCompare(b.tested) ||
        weight(a.guest) - weight(b.guest) ||
        a.guest.id - b.guest.id,
    );
}

/** The name of a backup on a backup server follows from its time; elsewhere somebody looks. */
export function volumeOf(c: Pick<Candidate, 'guest' | 'newest' | 'storage' | 'type'>): string {
  if (c.type !== 'pbs' || !c.newest) return '';
  const at = new Date(c.newest * 1000).toISOString().replace('.000Z', 'Z');
  return `${c.storage}:backup/${c.guest.type === 'vm' ? 'vm' : 'ct'}/${c.guest.id}/${at}`;
}

/** What `pvesm list` prints in its first column: nothing that a shell would read as more. */
export const isVolume = (v: string): boolean => RestoreTestSchema.shape.volume.safeParse(v).success;

/** A number nobody has: no guest, no template and no plan. */
export function testId(config: ProjectConfig, servers: Servers, guests: readonly Guest[]): number {
  const taken = new Set([
    ...guests.map((g) => g.id),
    ...(readGuests(config, servers)?.guests ?? []).map((g) => g.id),
    // One that was forgotten has its number still.
    ...hiddenIds(servers),
  ]);
  let id = FIRST_ID;
  while (taken.has(id)) id++;
  return id;
}

/** What each server that was read has free; null = it does not say how much it has. */
export function freeRam(
  config: ProjectConfig,
  servers: Servers,
): { host: string; free: number | null }[] {
  // prettier-ignore
  const running = (readGuests(config, servers)?.guests ?? []).filter((g) => g.running);
  return Object.values(currentReads(servers)).map((f) => ({
    host: f.host,
    free:
      f.memGib === null
        ? null
        : f.memGib * RAM_USABLE -
          running.filter((g) => g.node === f.host).reduce((n, g) => n + g.memoryGb, 0),
  }));
}

/** The server with the most free RAM, and whether that is enough for the copy. */
export function roomiest(
  config: ProjectConfig,
  servers: Servers,
  memoryGb: number,
  /** Only servers that have it. */
  storage = '',
): { host: string; fits: boolean | null; freeGb: number | null } {
  const off = offNow(servers);
  const own = hostsOf(servers, storage);
  // One that is off has all its memory free, and nobody restores anything on it (round 32).
  const best = freeRam(config, servers)
    .filter((x) => !off.has(x.host) && (own.length === 0 || own.includes(x.host)))
    .sort((a, b) => (b.free ?? -Infinity) - (a.free ?? -Infinity))[0];
  if (!best) return { host: '', fits: null, freeGb: null };
  return {
    host: best.host,
    fits: best.free === null ? null : best.free >= memoryGb,
    freeGb: best.free === null ? null : Math.floor(best.free),
  };
}

/** Storages that can hold the copy, the one of the guest first. */
export function targetStorages(
  config: ProjectConfig,
  guests: readonly Guest[],
  guest: LiveGuest,
  servers: Servers = {},
): string[] {
  const own = guests.find((g) => g.id === guest.id)?.storage;
  const all = guestStorages(config, guest.type === 'container').map((s) => s.id);
  const off = offNow(servers);
  // On disks of a server that is off: nothing can be put there.
  const there = (id: string) => {
    const hosts = hostsOf(servers, id);
    return hosts.length === 0 || hosts.some((h) => !off.has(h));
  };
  return [...new Set([...(own ? [own] : []), ...all])].filter(there);
}

/** The servers on whose own disks this storage is; none = all reach it, or no read tells. */
const hostsOf = (servers: Servers, storage: string): string[] =>
  storage ? storageFills(servers).flatMap((s) => (s.id === storage && s.host ? [s.host] : [])) : [];

/** Where a guest whose server is off can be brought back: the storage with the most room, and a server that has it. */
export function restorePlace(
  config: ProjectConfig,
  servers: Servers,
  guests: readonly Guest[],
  guest: LiveGuest,
): { host: string; storage: string; freeGb: number | null; needsGb: number; fits: boolean } | null {
  const planned = guests.find((g) => g.id === guest.id);
  const needsGb = planned ? guestDiskGb(planned) : guest.diskGb;
  const options = targetStorages(config, guests, guest, servers).flatMap((storage) => {
    const { host } = roomiest(config, servers, guest.memoryGb, storage);
    if (!host) return [];
    const s = storageFills(servers).find((x) => x.id === storage && (!x.host || x.host === host));
    return [{ host, storage, freeGb: s ? (s.totalBytes - s.usedBytes) / 2 ** 30 : null, needsGb }];
  });
  const best = options.sort((a, b) => (b.freeGb ?? -1) - (a.freeGb ?? -1))[0];
  return best ? { ...best, fits: best.freeGb === null || best.freeGb >= needsGb } : null;
}

// ------------------------------------------------------------------ the commands

type Open = Pick<RestoreTest, 'guest' | 'type' | 'id' | 'volume' | 'storage'>;
const tool = (t: Pick<Open, 'type'>) => (t.type === 'vm' ? 'qm' : 'pct');

export const listCommand = (guest: number, storage: string) =>
  `pvesm list ${storage || '<STORAGE>'} --content backup --vmid ${guest}`;

/** Restores the copy, and takes everything from it that reaches out of it. */
export function restoreCommands(t: Open): { restore: string; isolate: string } {
  const c = tool(t);
  const each = (keys: string, body: string) =>
    `for k in $(${c} config ${t.id} | grep -oE '^(${keys})[0-9]+'); do ${body}; done`;
  return {
    restore:
      t.type === 'vm'
        ? `qmrestore '${t.volume}' ${t.id} --storage ${t.storage} --unique 1`
        : `pct restore ${t.id} '${t.volume}' --storage ${t.storage} --unique 1`,
    isolate: [
      // Its cables are pulled: two machines with one name and address are never on the network.
      each(
        'net',
        `v=$(${c} config ${t.id} | sed -n "s/^$k: //p" | sed 's/,link_down=[01]//'); ${c} set ${t.id} "--$k" "$v,link_down=1"`,
      ),
      t.type === 'vm'
        ? // The original has its cards and sticks.
          each('hostpci|usb', `qm set ${t.id} --delete "$k"`)
        : // Folders and devices of the server: the copy would write into the real ones.
          `for k in $(pct config ${t.id} | grep -E '^(mp[0-9]+: /|dev[0-9]+:)' | cut -d: -f1); do pct set ${t.id} --delete "$k"; done`,
      `${c} set ${t.id} --onboot 0 --${t.type === 'vm' ? 'name' : 'hostname'} restore-test-${t.guest}`,
      `${c} config ${t.id}`,
    ].join('\n'),
  };
}

export const startCommands = (t: Open) => `${tool(t)} start ${t.id}`;

/** What can be asked without a network. */
export const lookCommands = (t: Open) =>
  t.type === 'vm'
    ? `qm agent ${t.id} ping && qm guest cmd ${t.id} get-fsinfo`
    : `pct exec ${t.id} -- df -h\npct exec ${t.id} -- systemctl --failed`;

export const removeCommands = (t: Open) =>
  `${tool(t)} config ${t.id} | grep restore-test-${t.guest} && { ${tool(t)} stop ${t.id}; ${tool(t)} destroy ${t.id} --purge 1; }`;

export const TEST_PARTS = ['restore', 'look', 'remove'] as const;

/** So many tests are kept. */
export const MAX_TESTS = 200;

/** How many of the guests there were ever tested with success. */
export function testedCount(list: readonly Candidate[]): number {
  return list.filter((c) => c.tested !== '' && !c.failed).length;
}
