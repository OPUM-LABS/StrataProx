// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isTestCopy } from './testCopy.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { guestsToBridge } from './guestBridge.ts';
import { ensurePool, networkCalled, type GuestNetwork } from './guestGuide.ts';
import { GUEST_TAG, GuestNameSchema, GuestPoolSchema, type Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { usedDevice } from './deviceChoice.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * Traces the project's guests on the real servers (PLAN.md v1.27 item 4): the collector reads
 * every guest of the cluster, and each saved one is looked up by its ID. Pure.
 */

export interface LiveGuests {
  guests: LiveGuest[];
  /** Time of the oldest read used. */
  readAt: string;
  /** Every planned server is covered, so a guest not found is really not there. */
  complete: boolean;
}

/**
 * The guests on the servers as last read; null = never read. One read of a cluster covers all
 * its servers, so only the newest counts; servers without a cluster each tell of their own.
 */
export function liveGuests(
  servers: Record<string, ServerFacts>,
  nodeCount: number,
): LiveGuests | null {
  const reads = Object.values(servers)
    .filter((f) => f.guests.list !== null)
    .sort((a, b) => (Date.parse(b.collectedAt) || 0) - (Date.parse(a.collectedAt) || 0));
  if (reads.length === 0) return null;
  const covered = new Set<string>();
  const guests: LiveGuest[] = [];
  let readAt = '';
  for (const f of reads) {
    if (covered.has(f.host)) continue;
    // A former member of a cluster that is read already: its old list names the same guests again.
    if (f.cluster?.nodes.some((n) => covered.has(n))) continue;
    covered.add(f.host);
    f.cluster?.nodes.forEach((n) => covered.add(n));
    // The copy of a restore test is no guest of anybody (engine/testCopy.ts names those).
    guests.push(...f.guests.list!.filter((g) => !isTestCopy(g)));
    readAt = f.collectedAt;
  }
  return { guests, readAt, complete: covered.size >= nodeCount };
}

/** How many guests each server has and how many of them run, by its number in the plan. */
export function guestsByServer(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): Record<number, { on: number; all: number }> {
  const live = liveGuests(currentReads(servers), config.cluster.nodeCount);
  if (!live) return {};
  const reads = Object.values(currentReads(servers));
  return Object.fromEntries(
    allNodes(config).flatMap((n) => {
      const host = servers[String(n.index)]?.host || n.hostname;
      // Of a server no read covers, nothing is known.
      if (!reads.some((f) => f.host === host || f.cluster?.nodes.includes(host))) return [];
      const mine = live.guests.filter((g) => g.node === host);
      return [[n.index, { on: mine.filter((g) => g.running).length, all: mine.length }]];
    }),
  );
}

/** By ID; servers without a cluster can have the same ID twice, then the name decides. */
export function findLive(guest: Guest, live: readonly LiveGuest[]): LiveGuest | null {
  const same = live.filter((l) => l.id === guest.id);
  return same.find((l) => l.name === guest.name) ?? same[0] ?? null;
}

/** It is or was on the servers, as far as a read told. */
export const wasThere = (g: Guest): boolean => g.seen ?? g.adopted;

/** It was there and a read since then did not find it: deleted there. */
export const isLost = (
  g: Guest,
  live: (Pick<LiveGuests, 'complete'> & { readAt?: string }) | null,
): boolean =>
  wasThere(g) &&
  live?.complete === true &&
  !(g.cameAt && !(Date.parse(live.readAt ?? '') > Date.parse(g.cameAt)));

export const sameKind = (guest: Guest, live: LiveGuest): boolean =>
  (guest.kind === 'container') === (live.type === 'container');

export interface GuestCheck {
  state: 'created' | 'different' | 'missing';
  live: LiveGuest | null;
  differences: string[];
  /** Command that adds the app's tag next to the others; null = it is there. */
  tagCommand: string | null;
}

/** Commands give whole GB; a running container reports a little less than its disk. */
const near = (plan: number, real: number, container: boolean) =>
  Math.abs(plan - real) <= (container ? Math.max(1, plan * 0.1) : 0.1);

/** The swap a container really has, when the project says another; null = the same, or not told. */
function swapDiffers(guest: Guest, live: LiveGuest): number | null {
  const real = live.check?.swapMb;
  return guest.swapMb !== undefined && real !== undefined && real !== guest.swapMb ? real : null;
}

/** `--tags` replaces the whole list, so the command reads what is there at that moment. */
const addTag = (tool: 'qm' | 'pct', id: number) =>
  `${tool} set ${id} --tags "$(${tool} config ${id} | sed -n 's/^tags: //p');${GUEST_TAG}"`;

export function checkGuest(
  guest: Guest,
  live: readonly LiveGuest[],
  locale: Locale = 'en',
  /** The networks of the design; left out = its networks are not compared. */
  networks: readonly GuestNetwork[] = [],
): GuestCheck {
  const found = findLive(guest, live);
  if (!found) return { state: 'missing', live: null, differences: [], tagCommand: null };
  const M = MESSAGES[locale];
  const t = M.guests.check.differences;
  const container = guest.kind === 'container';
  // Another kind under this ID is another guest; comparing its size would say nothing.
  if (container !== (found.type === 'container'))
    return {
      state: 'different',
      live: found,
      differences: [t.other(found.name)],
      tagCommand: null,
    };
  const num = (x: number) => M.common.num(String(x));
  const out: string[] = [];
  if (found.name !== guest.name) out.push(t.name(found.name));
  if (found.cores !== guest.cores) out.push(t.cores(guest.cores, found.cores));
  if (!near(guest.memoryGb, found.memoryGb, false))
    out.push(t.memory(num(guest.memoryGb), num(found.memoryGb)));
  // 0 = the server does not say, e.g. a VM without a boot disk.
  if (found.diskGb > 0 && !near(guest.diskGb, found.diskGb, container))
    out.push(t.disk(num(guest.diskGb), num(found.diskGb)));
  const swap = swapDiffers(guest, found);
  if (swap !== null) out.push(t.swap(num(guest.swapMb!), num(swap)));
  // Only where a read told it; HA is a matter of a cluster.
  if (found.check && found.check.onboot !== guest.onboot) out.push(t.onboot(guest.onboot));
  if (found.check && found.check.ha !== guest.ha) out.push(t.ha(guest.ha));
  if (found.pool !== guest.pool) out.push(t.pool(guest.pool, found.pool));
  if (guest.storageWas !== undefined && guest.storageWas !== guest.storage) out.push(t.storage(guest.storage, guest.storageWas)); // prettier-ignore
  for (const { wanted, real } of netsApart(guest, found, networks)) out.push(t.network(netName(wanted), netName(real))); // prettier-ignore
  return {
    state: out.length > 0 ? 'different' : 'created',
    live: found,
    differences: out,
    tagCommand: found.tags.includes(GUEST_TAG) ? null : addTag(container ? 'pct' : 'qm', guest.id),
  };
}

type OnBridge = Pick<GuestNetwork, 'bridge' | 'tag'>;
export const netName = ({ bridge, tag }: OnBridge) => (tag === null ? bridge || '–' : `${bridge}, VLAN ${tag}`); // prettier-ignore

/** Its network cards that are on another bridge or in another VLAN there than in the project. */
/** Guests that HA should watch and does not: planned is not switched on. */
export function haMissing(guests: readonly Guest[], live: readonly LiveGuest[]): string[] {
  return guests
    .filter((g) => !g.draft && g.ha && findLive(g, live)?.check?.ha === false)
    .map((g) => g.name || String(g.id));
}

/**
 * A VNet of a VLAN zone and its VLAN on the bridge below are one network: a VM from before the SDN sits
 * on the bridge and reaches the same ones (round 30).
 */
const isOnNetwork = (wanted: GuestNetwork, real: OnBridge): boolean =>
  (wanted.bridge === real.bridge && wanted.tag === real.tag) ||
  (wanted.wire !== undefined && wanted.wire.bridge === real.bridge && wanted.wire.tag === real.tag);

export function netsApart(
  guest: Guest,
  live: LiveGuest,
  networks: readonly GuestNetwork[],
): { wanted: OnBridge; real: OnBridge }[] {
  return [guest.network, ...guest.nets.map((n) => n.network)].flatMap((id, i) => {
    const wanted = id ? networkCalled(networks, id) : null;
    const real = live.check?.nets?.[i];
    if (!wanted || !real || isOnNetwork(wanted, real)) return [];
    return [{ wanted, real }];
  });
}

const POOL = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

/**
 * Commands that bring an existing guest to what the project says; empty when nothing differs
 * or another kind of guest has the ID. A disk only ever grows: shrinking destroys data.
 */
export function changeCommands(
  guest: Guest,
  { state, live, tagCommand }: GuestCheck,
  locale: Locale = 'en',
  networks: readonly GuestNetwork[] = [],
): { code: string; notes: string[] } {
  const container = guest.kind === 'container';
  if (!live || container !== (live.type === 'container')) return { code: '', notes: [] };
  const t = MESSAGES[locale].guests.change;
  const { id } = guest;
  const tool = container ? 'pct' : 'qm';
  const out: string[] = [];
  const notes: string[] = [];
  if (state === 'different') {
    const options: string[] = [];
    if (live.name !== guest.name) {
      options.push(`--${container ? 'hostname' : 'name'} ${guest.name}`);
      notes.push(t.otherGuest(live.name));
    }
    const size: string[] = [];
    // The server tells the total of all sockets.
    if (live.cores !== guest.cores)
      size.push(`${container ? '' : '--sockets 1 '}--cores ${guest.cores}`);
    if (!near(guest.memoryGb, live.memoryGb, false))
      size.push(`--memory ${Math.round(guest.memoryGb * 1024)}`);
    if (swapDiffers(guest, live) !== null) size.push(`--swap ${guest.swapMb}`);
    options.push(...size);
    if (options.length > 0)
      out.push(
        `${tool} set ${id} ${options.join(' ')}${size.length > 0 && !container ? `   # ${t.restart}` : ''}`,
      );
    if (live.diskGb > 0 && !near(guest.diskGb, live.diskGb, container)) {
      if (guest.diskGb < live.diskGb) notes.push(t.noShrink);
      else if (container) out.push(`pct resize ${id} rootfs ${guest.diskGb}G`);
      else {
        out.push(
          `qm config ${id} | grep -E '^(scsi|virtio|sata|ide)[0-9]+:'   # ${t.whichDisk}`,
          `qm disk resize ${id} scsi0 ${guest.diskGb}G`,
        );
        notes.push(t.partition);
      }
    }
    for (const { real, wanted } of netsApart(guest, live, networks)) out.push(...guestsToBridge([guest], real, wanted)); // prettier-ignore
    if (live.check && live.check.onboot !== guest.onboot)
      out.push(`${tool} set ${id} --onboot ${guest.onboot ? 1 : 0}`);
    if (live.check && live.check.ha !== guest.ha)
      out.push(
        guest.ha
          ? `ha-manager add ${container ? 'ct' : 'vm'}:${id} --state started`
          : `ha-manager remove ${container ? 'ct' : 'vm'}:${id}`,
      );
    if (live.pool !== guest.pool) {
      if (POOL.test(live.pool)) out.push(`pveum pool modify ${live.pool} --vms ${id} --delete 1`);
      if (guest.pool)
        out.push(ensurePool(guest.pool), `pveum pool modify ${guest.pool} --vms ${id}`);
    }
  }
  if (tagCommand) out.push(tagCommand);
  return { code: out.join('\n'), notes };
}

/** Guests on the servers that the project does not know. */
export function unknownGuests(guests: readonly Guest[], live: readonly LiveGuest[]): LiveGuest[] {
  const ids = new Set(guests.map((g) => g.id));
  return live.filter((l) => !ids.has(l.id)).sort((a, b) => a.id - b.id);
}

/** A guest of the servers as a saved one; what the server does not tell stays open. */
export function adoptGuest(live: LiveGuest, servers: Record<string, ServerFacts> = {}): Guest {
  const container = live.type === 'container';
  return {
    kind: container ? 'container' : 'linux',
    id: live.id,
    name: GuestNameSchema.safeParse(live.name).success
      ? live.name
      : `${container ? 'ct' : 'vm'}-${live.id}`,
    purpose: '',
    cores: Math.min(1024, Math.max(1, live.cores)),
    memoryGb: Math.min(65_536, Math.max(0.01, live.memoryGb)),
    diskGb: Math.min(1_000_000, live.diskGb),
    ...(live.check?.swapMb === undefined ? {} : { swapMb: Math.min(1_048_576, live.check.swapMb) }),
    storage: '',
    network: '',
    address: '',
    gateway: '',
    pool: GuestPoolSchema.safeParse(live.pool).success ? live.pool : '',
    onboot: false,
    ha: false,
    ...(usedDevice(live, servers) ?? { device: 'none' as const }),
    folders: [],
    disks: [],
    nets: [],
    adopted: true,
    seen: true,
    draft: false,
  };
}
