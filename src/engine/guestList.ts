// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from '../model/extraStorage.ts';
import { allNodes } from './networkRenderer.ts';
import { guestsWithoutRoom, roomWords } from './guestRoom.ts';
import { TEXT_DATES } from '../i18n/dates.ts';
import { memoryFull, sizeOf } from './guestSizing.ts';
import { killedText, memoryText } from './memoryTexts.ts';
import { currentReads } from '../model/serverFacts.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest, GuestKind } from '../model/guests.ts';
import type { ProjectConfig, VmIdRange } from '../model/schema.ts';
import { liveCluster } from './liveCluster.ts';
import { isOld, OLD_CPU } from './rules/live.rules.ts';
import { addressList } from './addressPlan.ts';
import {
  local,
  DEFAULT_SWAP_MB,
  devicesFor,
  freeDiskPath,
  GUEST_DEFAULTS,
  guestCommands,
  guestNetworks,
  networkCalled,
  guestStorages,
} from './guestGuide.ts';
import { DEFAULT_SYSTEM } from './containerSystems.ts';
import { DEFAULT_IMAGE, TEMPLATE_IDS } from './guestImages.ts';
import { agentSilent, endOfUpdates, isOver, monthOf } from './guestOs.ts';
import { guestKills, guestSwap } from './swapState.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { derive } from '../model/derive.ts';

/** The guests saved in the project (PLAN.md v1.27): free IDs, totals and what collides. Pure. */

/**
 * The first free ID, from 100 for VMs and 200 for containers; the same within the numbers of the
 * cluster, where it has some of its own.
 */
export function nextGuestId(used: Iterable<number>, kind: GuestKind, range?: VmIdRange): number {
  const taken = new Set([...used, ...TEMPLATE_IDS]);
  const { id: first } = GUEST_DEFAULTS[kind];
  const from = range ? range.from + first - 100 : first;
  let id = range && from > range.to ? range.from : from;
  while (taken.has(id)) id++;
  // The numbers are used up: any free one of them before one beyond.
  if (range && id > range.to) {
    let early = range.from;
    while (early <= range.to && taken.has(early)) early++;
    if (early <= range.to) return early;
  }
  return id;
}

/** `name`, or `name-2`, `name-3`, … when another guest has it. */
export function freeGuestName(name: string, guests: readonly Guest[]): string {
  const taken = new Set(guests.map((g) => g.name));
  if (!taken.has(name)) return name;
  const base = name.replace(/-\d+$/, '').slice(0, 56).replace(/-+$/, '');
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/**
 * What a new guest is made of. It is written down, though it is the default: of a guest without
 * it, nobody chose anything here.
 */
const madeOf = (kind: GuestKind): Partial<Guest> =>
  kind === 'container'
    ? { system: DEFAULT_SYSTEM, swapMb: DEFAULT_SWAP_MB }
    : kind === 'cloud'
      ? { image: DEFAULT_IMAGE }
      : {};

/** A new guest of this kind with the next free ID, also on the servers. */
export function newGuest(
  kind: GuestKind,
  guests: readonly Guest[],
  liveIds: readonly number[] = [],
  range?: VmIdRange,
): Guest {
  const defaults = GUEST_DEFAULTS[kind];
  return {
    kind,
    ...defaults,
    ...madeOf(kind),
    id: nextGuestId([...guests.map((g) => g.id), ...liveIds], kind, range),
    name: freeGuestName(defaults.name, guests),
    purpose: '',
    storage: '',
    network: '',
    address: '',
    gateway: '',
    pool: '',
    onboot: true,
    ha: false,
    device: 'none',
    folders: [],
    disks: [],
    nets: [],
    adopted: false,
    draft: false,
  };
}

/** Puts a new guest on the plan's first storage and network. */
export function placeGuest(guest: Guest, config: ProjectConfig, plan: NetworkPlan): Guest {
  const [storage] = guestStorages(config, guest.kind === 'container');
  return {
    ...guest,
    storage: storage?.id ?? '',
    // As the design says of the VMs; on a disk of one server HA has nothing to start it from.
    ha: config.cluster.haRequired && config.cluster.deployment === 'cluster' && storage !== undefined && !local(storage), // prettier-ignore
    network: guestNetworks(config, plan)[0]?.id ?? '',
  };
}

/** A real guest under a free ID and name; two guests cannot have the same address. */
export function copyGuest(
  guest: Guest,
  guests: readonly Guest[],
  liveIds: readonly number[] = [],
  range?: VmIdRange,
): Guest {
  const copied = { ...guest };
  delete copied.leaving;
  delete copied.cameAt;
  return {
    ...copied,
    id: nextGuestId([...guests.map((g) => g.id), ...liveIds], guest.kind, range),
    name: freeGuestName(guest.name, guests),
    address: '',
    gateway: '',
    nets: guest.nets.map((n) => ({ ...n, address: '' })),
    draft: false,
    // The original is on the servers, not the copy.
    seen: false,
  };
}

/**
 * Another kind of guest: what still had the old kind's default gets the new one's, and what
 * the new kind cannot have goes.
 */
export function changeKind(
  guest: Guest,
  kind: GuestKind,
  guests: readonly Guest[],
  config: ProjectConfig,
): Guest {
  const was = GUEST_DEFAULTS[guest.kind];
  const now = GUEST_DEFAULTS[kind];
  const size = (key: 'cores' | 'memoryGb' | 'diskGb') =>
    guest[key] === was[key] ? now[key] : guest[key];
  const untouched = guest.name.replace(/-\d+$/, '') === was.name;
  const storages = guestStorages(config, kind === 'container');
  const taken = [...guest.folders.map((f) => f.guest), ...guest.disks.map((d) => d.path)];
  const fits = (storage: string) =>
    storage === '' || storages.some((s) => s.id === storage) ? storage : (storages[0]?.id ?? '');
  return {
    ...guest,
    kind,
    name: untouched
      ? freeGuestName(
          now.name,
          guests.filter((g) => g.id !== guest.id),
        )
      : guest.name,
    cores: size('cores'),
    memoryGb: size('memoryGb'),
    diskGb: size('diskGb'),
    storage: fits(guest.storage),
    disks: guest.disks.map((d) => {
      const path = kind !== 'container' || d.path ? d.path : freeDiskPath(taken);
      taken.push(path);
      return { ...d, storage: fits(d.storage), path };
    }),
    device: devicesFor(kind).includes(guest.device) ? guest.device : 'none',
    // A container takes the device itself, a VM its mapping.
    ...((kind === 'container') === (guest.kind === 'container') ? {} : { deviceId: undefined }),
    // Another system has another ISO.
    ...(kind === guest.kind
      ? {}
      : {
          ...{ iso: undefined, system: undefined, image: undefined, swapMb: undefined },
          ...madeOf(kind),
        }),
  };
}

/** All disks of a guest together. */
export const guestDiskGb = (g: Guest): number =>
  Math.round(g.disks.reduce((sum, d) => sum + d.sizeGb, g.diskGb) * 100) / 100;
/** Its storages or networks, each once, the first one's first. */
export const guestStorageIds = (g: Guest): string[] => [
  ...new Set([g.storage, ...g.disks.map((d) => d.storage)].filter(Boolean)),
];
export const guestNetworkIds = (g: Guest): string[] => [
  ...new Set([g.network, ...g.nets.map((n) => n.network)].filter(Boolean)),
];
export const guestAddresses = (g: Guest): string[] =>
  [g.address, ...g.nets.map((n) => n.address)].filter(Boolean);

export interface GuestTotals {
  count: number;
  cores: number;
  memoryGb: number;
  diskGb: number;
}
/** What the guests need together; drafts do not count. */
export function guestTotals(all: readonly Guest[]): GuestTotals {
  const guests = all.filter((g) => !g.draft);
  const sum = (of: (g: Guest) => number) =>
    Math.round(guests.reduce((s, g) => s + of(g), 0) * 10) / 10;
  return {
    count: guests.length,
    cores: sum((g) => g.cores),
    memoryGb: sum((g) => g.memoryGb),
    diskGb: sum(guestDiskGb),
  };
}

/** The system of a guest; of a VM taken over from a server it is not known. */
export const guestSystem = (g: Guest): GuestKind | 'vm' =>
  g.adopted && g.kind !== 'container' ? 'vm' : g.kind;

const ipOf = (address: string) => address.split('/')[0]!;

const INSTALLER_STORAGES = ['local', 'local-lvm', 'local-zfs'];

/** Storage and network that are not in the plan. */
function planLimits(
  guest: Guest,
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
): string[] {
  const t = MESSAGES[locale].guests.list.problems;
  const storages = guestStorages(config, guest.kind === 'container');
  const networks = guestNetworks(config, plan);
  return [
    // The installer's own storages are on every server; the plan lists them only as the main one.
    ...guestStorageIds(guest)
      .filter(
        (id) =>
          !(config.meta.running && INSTALLER_STORAGES.includes(id)) &&
          !storages.some((s) => s.id === id),
      )
      .map(t.storage),
    ...guestNetworkIds(guest)
      .filter((id) => !networkCalled(networks, id))
      .map(t.network),
  ];
}

/**
 * The guests one can collide with. On a running cluster a guest that is off disturbs nobody:
 * often it is the old copy of one that runs under the same name and address.
 */
function rivals(
  guest: Guest,
  guests: readonly Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): Guest[] {
  const others = guests.filter((g) => g.id !== guest.id);
  const live = config.meta.running ? liveCluster(servers, config.cluster.nodeCount) : null;
  if (!live) return others;
  const off = new Set(live.guests.filter((g) => !g.running).map((g) => g.id));
  return off.has(guest.id) ? [] : others.filter((g) => !off.has(g.id));
}

/** What collides with other guests or no longer fits the plan. `others` are without `guest`. */
export function guestProblems(
  guest: Guest,
  others: readonly Guest[],
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].guests.list.problems;
  const out: string[] = [];
  const name = guest.name.toLowerCase();
  const sameName = others.find((g) => g.name.toLowerCase() === name);
  if (sameName) out.push(t.name(sameName.id));
  const own = guestAddresses(guest).map(ipOf);
  const planned = own.length > 0 ? addressList(config, plan, locale) : [];
  for (const ip of new Set(own)) {
    const sameIp = others.find((g) => guestAddresses(g).some((a) => ipOf(a) === ip));
    if (sameIp) out.push(t.address(ip, sameIp.name));
    if (own.filter((x) => x === ip).length > 1) out.push(t.address(ip, guest.name));
    const device = planned.find((r) => r.address === ip && !r.suggested)?.device;
    if (device) out.push(t.address(ip, device));
  }
  const limits = planLimits(guest, config, plan, locale);
  // What the plan of a running cluster cannot hold is no fault of the guest (guestNotices).
  if (!config.meta.running) out.push(...limits);
  // Of the others, their commands say it.
  if (guest.adopted && guest.ha) {
    const ids = guestStorageIds(guest);
    for (const s of guestStorages(config, guest.kind === 'container'))
      if (ids.includes(s.id) && local(s))
        out.push(MESSAGES[locale].guests.builder.warnings.haLocal(s.id));
  }
  return out;
}

/** What the last read of the servers says about a saved guest (PLAN.md v1.30). */
export function guestGaps(
  guest: Guest,
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale = 'en',
): GuestNotices {
  const t = MESSAGES[locale].guests.list.gaps;
  const num = MESSAGES[locale].common.num;
  const live = liveCluster(servers, config.cluster.nodeCount);
  const found = live?.guests.find((g) => g.id === guest.id);
  const check =
    (found?.type === 'container') === (guest.kind === 'container') ? found?.check : undefined;
  if (!live || !found || !check) return { warnings: [], notes: [] };
  const usage = Object.values(currentReads(servers))
    .flatMap((f) => f.guestUsage ?? [])
    .find((u) => u.id === found.id);
  const size = usage ? sizeOf(found, usage, live.readAt) : null;
  const full = usage ? memoryFull(found, usage, live.readAt) : null;
  const killed = guestKills(found, live.servers, live.readAt);
  const ends = endOfUpdates(found, servers);
  const swap = guestSwap(found, live.servers);
  const { ownJobs } = derive(config);
  const old = check.snapshots && isOld(check.snapshots.oldest, live.readAt);
  const date = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString(TEXT_DATES[locale], { dateStyle: 'medium' });
  // By its address: on another server there is another card at it, or none.
  const rawCards = (check.devices ?? [])
    .filter((d) => d.type === 'pci' && !d.ref.startsWith('mapping:'))
    .map((d) => d.ref);
  const wasFull = full && memoryText(full, found, locale);
  const wasKilled = killed && killedText(killed, locale);
  return {
    memory: [wasFull, wasKilled].filter((x) => x !== null),
    warnings: [
      ...(check.backup === false && !ownJobs ? [t.noBackup] : []),
      ...(guest.ha && rawCards.length > 0 ? [t.haCard(rawCards.join(', '))] : []),
      ...(check.backup !== false && check.noBackup.length > 0 && !ownJobs
        ? [t.disks(check.noBackup.join(', '))]
        : []),
      ...(size?.small?.includes('cpu') ? [t.cpuSmall] : []),
      ...(wasFull && full.needsMore ? [wasFull] : []),
      ...(wasKilled && killed.recent ? [wasKilled] : []),
      ...(ends && isOver(ends.until, live.readAt)
        ? [t.unsupported(ends.name, monthOf(ends.until, locale))]
        : []),
      ...(old ? [t.snapshots(check.snapshots!.count, date(check.snapshots!.oldest))] : []),
    ],
    notes: [
      ...(check.agent === false ? [t.agent] : []),
      ...(agentSilent(found, servers) ? [t.agentSilent] : []),
      ...(found.running && !check.onboot && !check.ha ? [t.autostart] : []),
      ...(check.cpu && OLD_CPU.test(check.cpu) ? [t.cpu(check.cpu)] : []),
      ...(size?.ram ? [t.ramLarge(num(String(size.ram.peakGb)), num(String(found.memoryGb)), num(String(size.ram.enoughGb)))] : []), // prettier-ignore
      ...(wasFull && !full.needsMore ? [wasFull] : []),
      ...(wasKilled && !killed.recent ? [wasKilled] : []),
      ...(swap && swap.usedGb >= 0.5 ? [t.swap(num(String(swap.usedGb)))] : []),
      ...(size?.cpu ? [t.cpuLarge(num(String(size.cpu.peak)), found.cores, size.cpu.enough)] : []),
    ],
  };
}

export interface GuestNotices {
  /** What should be changed. */
  warnings: string[];
  /** What a wanted choice costs, e.g. no live migration with a graphics card. */
  notes: string[];
  /** Those of both about memory that ran out: the page explains them in the same box. */
  memory?: string[];
}

/** Everything the page says about a guest, without what its commands say. */
/** A storage that only other servers have: on its own the disk cannot lie there (round 32). */
function notOnItsServer(
  guest: Guest,
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): string[] {
  const host = liveCluster(servers, config.cluster.nodeCount)?.guests.find((g) => g.id === guest.id)?.node; // prettier-ignore
  const node = allNodes(config).find((n) => n.hostname === host)?.index;
  if (!host || !node) return [];
  const ids = guestStorageIds(guest);
  return planStorages(config).filter((p) => ids.includes(p.id) && p.nodes && !p.nodes.includes(node)).map((p) => MESSAGES[locale].guests.list.problems.storageElsewhere(p.id, host, p.nodes!.map((n) => allNodes(config)[n - 1]?.hostname ?? '').join(', '))); // prettier-ignore
}

export function savedNotices(
  guest: Guest,
  guests: readonly Guest[],
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): GuestNotices {
  const gaps = guestGaps(guest, config, servers, locale);
  const others = rivals(guest, guests, config, servers);
  return {
    memory: gaps.memory ?? [],
    warnings: [
      ...guestProblems(guest, others, config, plan, locale),
      ...notOnItsServer(guest, config, servers, locale),
      ...roomWords(guestsWithoutRoom(guests, config, liveCluster(servers, config.cluster.nodeCount)).find((x) => x.guest.id === guest.id), locale), // prettier-ignore
      ...gaps.warnings,
    ],
    notes: [...gaps.notes, ...(config.meta.running ? planLimits(guest, config, plan, locale) : [])],
  };
}

/** Everything the page says about a guest: the list marks guests that have any of it. */
export function guestNotices(
  guest: Guest,
  guests: readonly Guest[],
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): GuestNotices {
  const saved = savedNotices(guest, guests, config, plan, servers, locale);
  // Of a guest taken over, too little is known to judge its commands.
  if (guest.adopted) return saved;
  const { warnings, fixable } = guestCommands(guest, config, plan, servers, locale);
  return {
    warnings: [...saved.warnings, ...fixable],
    notes: [...warnings.filter((w) => !fixable.includes(w)), ...saved.notes],
  };
}
