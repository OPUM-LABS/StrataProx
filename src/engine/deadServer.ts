// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import type { KnownDead, ProjectConfig } from '../model/schema.ts';
import type { ChangeNames } from './changeNames.ts';
import { diskLabel } from './changeNames.ts';
import { coverOf } from './guestCover.ts';
import { powers } from './serverState.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * What only a dead server has: storages on disks of its own, with guests on them. The installation
 * erases the disks it is given and the cluster forgets the folder with the configuration of its
 * guests, so both are kept first and brought back at the end. Pure.
 */

/**
 * What the reads know of a server that is dead, for the whole repair. `until` = when it began: a later
 * read may be of the new server. Whether a guest ran is told by a read that saw the server alive.
 */
export function knownDead(
  before: ProjectConfig,
  reads: Record<string, ServerFacts>,
  node: number,
  until = Infinity,
): KnownDead | null {
  const host = allNodes(before).find((n) => n.index === node)?.hostname;
  if (!host) return null;
  const at = (f: ServerFacts) => Date.parse(f.collectedAt) || 0;
  const every = Object.values(currentReads(reads)).sort((a, b) => at(b) - at(a));
  const early = every.filter((f) => at(f) <= until);
  const all = early.length > 0 ? early : every;
  if (all.length === 0) return null;
  const sawIt = (f: ServerFacts) => f.host === host || f.live.online?.includes(host) === true;
  const newest = all.find((f) => f.guests.list !== null);
  const lived = all.find((f) => f.guests.list !== null && sawIt(f));
  const mine = (f: ServerFacts | undefined) => (f?.guests.list ?? []).filter((g) => g.node === host); // prettier-ignore
  const was = mine(lived);
  const now = mine(newest);
  // Its folder is gone already: then who was in it is known from before, but for those moved away.
  const inside = newest?.cluster?.nodes.includes(host) ?? true;
  const there = new Set(newest?.guests.list?.map((g) => g.id));
  const list = inside ? now : [...now, ...was.filter((g) => !there.has(g.id))];
  const guests = list.map((g) => ({
    ...g,
    running: (was.find((w) => w.id === g.id) ?? g).running,
  }));
  const own = all.find((f) => f.host === host);
  const templates = all.map((f) => (f.templates ?? []).filter((x) => x.node === host)).find((x) => x.length > 0); // prettier-ignore
  const osds = all.flatMap((f) => (f.cephCluster ? [f.cephCluster.osds.filter((o) => o.host === host).map((o) => o.id)] : [])); // prettier-ignore
  // Only monitors that take part are told: of a dead one a read from then knows nothing.
  const mons = all.find((f) => sawIt(f) && f.cephCluster?.mons)?.cephCluster?.mons;
  const cover = coverOf(guests, all, at(all[0]!));
  return {
    readAt: (lived ?? newest ?? all[0]!).collectedAt,
    ...(own && { own }),
    guests: newest ? guests.sort((a, b) => a.id - b.id) : null,
    ...(!lived && guests.some((g) => !g.running) && { unsure: true as const }),
    templates: templates ?? [],
    osds: osds.find((x) => x.length > 0) ?? osds[0] ?? null,
    mon: mons ? mons.includes(host) : null,
    unsaved: cover.flatMap((c) => (c.worth === 'none' ? [c.guest.id] : [])),
    missed: cover.flatMap((c) => (c.missed && c.worth !== 'none' ? [c.guest.id] : [])),
  };
}

/** The names for the steps, with those of the dead server as they were when it died. */
export function namesWithDead(real: ChangeNames, host: string, dead: KnownDead): ChangeNames {
  const rest = real.mons?.filter((m) => m !== host);
  return {
    ...real,
    readAt: dead.readAt,
    guestsOf: (h) => (h === host ? dead.guests : real.guestsOf(h)),
    templatesOf: (h) => (h === host ? dead.templates : real.templatesOf(h)),
    osdsOf: (h) => (h === host ? (dead.osds?.map((id) => ({ id, up: false })) ?? null) : real.osdsOf(h)), // prettier-ignore
    disksOf: (h) => (h === host ? (dead.own?.disks.map(diskLabel) ?? []) : real.disksOf(h)),
    mons: dead.mon === null ? null : rest ? [...rest, ...(dead.mon ? [host] : [])] : null,
  };
}

export interface OwnStorage {
  id: string;
  /** Only a pool: Proxmox VE has no storage on it. */
  bare?: true;
  /** Its disks as they were read: name, size, model, serial number. */
  disks: readonly string[];
  /** Its ZFS pool; null = LVM or a directory. */
  pool: string | null;
  /** On the boot disks, which the installation erases. */
  system: boolean;
  /** The guests with a disk on it; null = the servers were not read. */
  guests: readonly LiveGuest[] | null;
}

/** Where the configuration of its guests waits, on a server that stays. */
export const keptConfig = (host: string): string => `/root/${host}-guests`;
/** The pool of the old boot disks beside the new one, which has the same name. */
const OLD_SYSTEM = 'rpool-old';

const calledOf = (g: LiveGuest) => (g.name ? `${g.name} (${g.id})` : String(g.id));
const dirOf = (g: LiveGuest) => (g.type === 'vm' ? 'qemu-server' : 'lxc');
const toolOf = (g: LiveGuest) => (g.type === 'vm' ? 'qm' : 'pct');
const names = (s: OwnStorage) => s.guests?.map(calledOf).join(', ') ?? '';

/** A copy of the configuration, looked at before the folder goes. */
export function keepConfigCommands(host: string, own: readonly OwnStorage[], locale: Locale) {
  const x = MESSAGES[locale].engine.change.repair;
  const kept = keptConfig(host);
  const from = `/etc/pve/nodes/${host}`;
  const files = guestsOf(own).map((g) => `${g.id}.conf`);
  return {
    copy: [
      `mkdir -p ${kept} && cp -r ${from}/qemu-server ${from}/lxc ${kept}/   ${x.keepConfig}`,
      `ls ${kept}/qemu-server ${kept}/lxc   ${files.length > 0 ? x.keepLook(files.join(', ')) : x.keepLookAny}`,
    ],
    // Nobody reads a check that stands above it when all lines are pasted at once (round 27).
    remove: `diff -r ${from}/qemu-server ${kept}/qemu-server && diff -r ${from}/lxc ${kept}/lxc && rm -r ${from}   ${x.leftovers}`,
  };
}

/** All of them, each once. */
const guestsOf = (own: readonly OwnStorage[]): LiveGuest[] => [
  ...new Map(own.flatMap((s) => s.guests ?? []).map((g) => [g.id, g])).values(),
];

export function keepDisks(
  host: string,
  own: readonly OwnStorage[],
  /** In use, and nothing read tells for what. */
  unknown: readonly string[],
  locale: Locale,
  /** Lines about one that carries a part of another Ceph. */
  foreign: readonly string[] = [],
) {
  const x = MESSAGES[locale].engine.change.repair;
  const ids = (list: readonly OwnStorage[]) => list.map((s) => s.id).join(', ');
  const [system, data] = [own.filter((s) => s.system), own.filter((s) => !s.system)];
  return {
    title: x.disksTitle(host),
    detail: [
      own.length > 0 && x.disksDetail,
      unknown.length > 0 && x.disksUnknown,
      foreign.length > 0 && x.disksForeign,
      data.length > 0 && x.disksData(ids(data)),
      system.length > 0 && x.disksSystem(ids(system)),
    ]
      .filter(Boolean)
      .join(' '),
    commands: [
      ...own.flatMap((s) => [
        `# ${s.id}: ${names(s) || (s.guests ? x.disksNoGuests : x.disksGuests(host))}`,
        ...(s.disks.length > 0 ? s.disks.map((d) => `#   ${d}`) : [`#   ${x.disksNotRead}`]),
      ]),
      ...(unknown.length > 0 ? [`# ${x.disksUnknownList}`, ...unknown.map((d) => `#   ${d}`)] : []),
      ...foreign,
    ],
  };
}

/** The pools again, and with them the guests that were nowhere else. */
export function bringBack(
  host: string,
  stays: string,
  own: readonly OwnStorage[],
  /** Nobody read whether they ran before the failure. */
  unsure: boolean,
  locale: Locale,
) {
  const x = MESSAGES[locale].engine.change.repair;
  const kept = keptConfig(host);
  const guests = guestsOf(own);
  const read = own.every((s) => s.guests !== null);
  const [system, data] = [own.filter((s) => s.system), own.filter((s) => !s.system)];
  const oldSystem = system.filter((s) => s.pool !== null);
  const copies = oldSystem.flatMap((s) =>
    s.guests === null ? ['<VMID>'] : s.guests.map((g) => String(g.id)),
  );
  const move = (id: string) =>
    `for d in $(zfs list -H -o name -r ${OLD_SYSTEM}/data | grep -E -- '-${id}-'); do zfs send $d | zfs recv rpool/data/\${d##*/}; done`;
  return {
    title: x.backTitle(host),
    detail: guestsOf(own).length > 0 || own.some((s) => s.guests === null) ? x.backDetail : x.backPools, // prettier-ignore
    commands: [
      x.onHost(host),
      ...(own.some((s) => s.pool !== null) ? [`zpool import   ${x.importList}`] : []),
      ...data.flatMap((s) =>
        s.pool === null
          ? [`lsblk -f   ${x.importOther(s.id)}`]
          : [`zpool import -f ${s.pool}   ${x.importPool}`, `zpool status ${s.pool}`],
      ),
      ...system.filter((s) => s.pool === null).map((s) => `lsblk -f   ${x.importOther(s.id)}`),
      ...(oldSystem.length > 0
        ? [
            `zpool import -f -N <POOL-ID> ${OLD_SYSTEM}   ${x.importSystem}`,
            ...copies.map(move),
            `zpool export ${OLD_SYSTEM}   ${x.exportSystem}`,
          ]
        : []),
      ...own
        .filter((s) => !s.bare)
        .map((s) => `pvesm status --storage ${s.id}   ${x.storageActive}`),
      MESSAGES[locale].engine.change.shared.onHost(stays),
      ...(read
        ? guests.map(
            (g) =>
              `cp ${kept}/${dirOf(g)}/${g.id}.conf /etc/pve/nodes/${host}/${dirOf(g)}/${g.name ? `   # ${g.name}` : ''}`,
          )
        : [
            `cp ${kept}/qemu-server/<VMID>.conf /etc/pve/nodes/${host}/qemu-server/   ${x.guestsMove}`,
            `cp ${kept}/lxc/<CTID>.conf /etc/pve/nodes/${host}/lxc/`,
          ]),
      MESSAGES[locale].engine.change.shared.onHost(host),
      ...(read
        ? guests.map((g) =>
            g.running
              ? `${toolOf(g)} start ${g.id}`
              : unsure
                ? `${toolOf(g)} start ${g.id}   # ${x.ranUnknown}`
                : `# ${x.wasOff(calledOf(g))}`,
          )
        : [`qm start <VMID>; pct start <CTID>`]),
    ],
  };
}

/** Those that were started elsewhere, on their server again; HA moves its own. */
export function goHome(
  host: string,
  from: string,
  guests: readonly LiveGuest[] | null,
  templates: readonly { id: number; name: string }[],
  replicated: boolean,
  locale: Locale,
  /** Those HA looks after: without a rule they stay where they are (round 32). */
  watched: readonly LiveGuest[] = [],
) {
  const x = MESSAGES[locale].engine.change.repair;
  const disks = replicated ? ' --with-local-disks' : '';
  return {
    title: x.homeTitle(host),
    detail: x.homeDetail(host),
    commands: [
      MESSAGES[locale].engine.change.shared.onHost(from),
      ...(guests === null
        ? [
            `qm migrate <VMID> ${host} --online${disks}   ${x.guestsMove}`,
            `pct migrate <CTID> ${host} --restart`,
          ]
        : guests.map((g) => {
            const how = g.type === 'vm' ? ` --online${disks}` : ' --restart';
            return `${toolOf(g)} migrate ${g.id} ${host}${g.running ? how : ''}${g.name ? `   # ${g.name}` : ''}`;
          })),
      ...(watched.length > 0 ? [`# ${x.homeWatched}`] : []),
      ...watched.map((g) => `ha-manager migrate ${g.type === 'vm' ? 'vm' : 'ct'}:${g.id} ${host}${g.name ? `   # ${g.name}` : ''}`), // prettier-ignore
      ...templates.map((x) => `qm migrate ${x.id} ${host}   # ${MESSAGES[locale].engine.change.names.template(x.name)}`), // prettier-ignore
    ],
  };
}

/**
 * The guests of a server as they were when it last lived. Once it is dead, a read of the others calls
 * them off: then nobody would seem to miss it, just when that list is needed.
 */
export function livedOn(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): LiveGuest[] | null {
  const reads = Object.values(currentReads(servers)).sort((a, b) => (Date.parse(b.collectedAt) || 0) - (Date.parse(a.collectedAt) || 0)); // prettier-ignore
  const newest = reads.find((f) => f.guests.list !== null);
  if (!newest) return null;
  const host = servers[String(node)]?.host || allNodes(config).find((n) => n.index === node)?.hostname; // prettier-ignore
  if (powers(servers).of(host ?? '').is !== 'off')
    return newest.guests.list!.filter((g) => g.node === host);
  return knownDead(config, servers, node)?.guests ?? [];
}

/** A guest that was on a server when it last lived, and where the newest read has it. */
export interface WasThere {
  id: number;
  name: string;
  /** The server it is on now; null = it is in no read any more. */
  on: string | null;
  running: boolean;
  /** It ran there then. */
  ran: boolean;
}

/** Between which two reads a server that is off now has failed; null = it lives, or nobody saw it live. */
export function failedBetween(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): { from: string; until: string } | null {
  const was = wereOn(config, servers, node);
  if (!was) return null;
  // The first read that lacks it is not kept: the newest one is the latest it can have been.
  const until = Object.values(currentReads(servers)).map((f) => f.collectedAt).filter((x) => x > was.readAt).sort()[0]; // prettier-ignore
  return until ? { from: was.readAt, until } : null;
}

/**
 * Everybody who was on a server that is off now, also those that high availability has started
 * elsewhere since: “what ran on it?” is the first question of the night (round 29). Null = the
 * server lives, or was never read.
 */
export function wereOn(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): { readAt: string; guests: WasThere[] } | null {
  const own = servers[String(node)];
  const host = own?.host || allNodes(config).find((n) => n.index === node)?.hostname;
  if (!host || powers(servers).of(host).is !== 'off') return null;
  const at = (f: ServerFacts) => Date.parse(f.collectedAt) || 0;
  const reads = Object.values(currentReads(servers)).filter((f) => f.guests.list !== null).sort((a, b) => at(b) - at(a)); // prettier-ignore
  const lived = reads.find((f) => f.host === host || f.live.online?.includes(host) === true);
  const newest = reads[0];
  if (!lived || !newest || lived === newest) return null;
  const now = new Map(newest.guests.list!.map((g) => [g.id, g]));
  return {
    readAt: lived.collectedAt,
    guests: lived.guests
      .list!.filter((g) => g.node === host)
      .map((g) => {
        const x = now.get(g.id);
        return { id: g.id, name: g.name, on: x?.node ?? null, running: x?.running === true, ran: g.running }; // prettier-ignore
      }),
  };
}
