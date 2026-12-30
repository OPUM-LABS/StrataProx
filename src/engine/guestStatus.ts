import type { GuestNetwork } from './guestGuide.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { Locale } from '../i18n/types.ts';
import {
  adoptGuest,
  checkGuest,
  type GuestCheck,
  isLost,
  liveGuests,
  type LiveGuests,
  sameKind,
  wasThere,
} from './guestCompare.ts';
import { withRealGraphics } from './deviceChoice.ts';
import { guestAddresses, guestDiskGb, guestNetworkIds, guestStorageIds } from './guestList.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';

/** Where each guest stands and what comes next for it (PLAN.md, VMs & containers round 2). Pure. */

/** In the order of their urgency: what asks for an answer comes first. */
export const GUEST_STATUS = [
  /** It was on the servers and is not any more. */
  'gone',
  'different',
  /** Taken over, or copied from such a guest: some details are missing. */
  'incomplete',
  /** It was on the servers, but not all of them have been read since. */
  'unread',
  'planned',
  'draft',
  'matches',
] as const;
export type GuestStatus = (typeof GUEST_STATUS)[number];

export function guestStatus(
  guest: Guest,
  live: LiveGuests | null,
  locale: Locale = 'en',
  networks: readonly GuestNetwork[] = [],
): { status: GuestStatus; check: GuestCheck | null } {
  const check = live && checkGuest(guest, live.guests, locale, networks);
  const status = (): GuestStatus => {
    if (check?.live)
      // It runs as it is; what the project does not know of it is needed only to make it anew.
      return check.state === 'different' ? 'different' : 'matches';
    if (guest.draft) return 'draft';
    if (wasThere(guest)) return isLost(guest, live) ? 'gone' : 'unread';
    return guest.adopted ? 'incomplete' : 'planned';
  };
  return { status: status(), check };
}

/**
 * Remembers which guests the last read found, so one that is missing later was deleted and is
 * not merely planned, and which graphics card it is that a guest uses. The same list when nothing
 * is new.
 */
export function markSeen(
  guests: Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): Guest[] {
  const live = liveGuests(currentReads(servers), config.cluster.nodeCount);
  if (!live) return guests;
  const byId = new Map(live.guests.map((g) => [g.id, g]));
  const isNew = (g: Guest) => {
    const found = byId.get(g.id);
    return !g.seen && found !== undefined && sameKind(g, found);
  };
  const next = guests.map((g) => {
    const found = byId.get(g.id);
    const known = found && sameKind(g, found) ? withRealGraphics(g, found, servers) : g;
    return isNew(g) ? { ...known, seen: true } : known;
  });
  return next.some((g, i) => g !== guests[i]) ? next : guests;
}

/** The guest is wanted, though the servers do not have it: it is to be created again. */
export const planAgain = (guest: Guest): Guest => ({ ...guest, seen: false });

/** What the server says about the guest goes into the project; the rest stays. */
export function takeLiveValues(guest: Guest, live: LiveGuest): Guest {
  const real = adoptGuest(live);
  return {
    ...guest,
    name: real.name,
    cores: real.cores,
    memoryGb: real.memoryGb,
    ...(real.swapMb === undefined ? {} : { swapMb: real.swapMb }),
    // 0 = the server does not say.
    diskGb: live.diskGb > 0 ? real.diskGb : guest.diskGb,
    pool: real.pool,
  };
}

export const GUEST_SORTS = ['id', 'name', 'status', 'cores', 'memory', 'disk'] as const;
export type GuestSort = (typeof GUEST_SORTS)[number];

/** From this many guests on, searching is quicker than looking. */
export const SEARCH_FROM = 6;

export interface GuestView {
  search: string;
  /** '' = all. */
  status: GuestStatus | '';
  kind: 'vm' | 'container' | '';
  sort: GuestSort;
  down: boolean;
}
export const GUEST_VIEW: GuestView = { search: '', status: '', kind: '', sort: 'id', down: false };

export interface GuestRow {
  guest: Guest;
  status: GuestStatus;
  check: GuestCheck | null;
  /** Its operating system, '' = not known (engine/guestOs.ts). */
  system: string;
}

/** The rows of the list as searched, filtered and sorted; every word of the search must match. */
export function guestRows(rows: readonly GuestRow[], view: GuestView): GuestRow[] {
  const words = view.search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = ({ guest: g, check, system }: GuestRow) =>
    [
      ...[g.id, g.name, system, g.purpose, g.pool, check?.live?.node],
      ...[...guestAddresses(g), ...guestStorageIds(g), ...guestNetworkIds(g)],
    ]
      .join(' ')
      .toLowerCase();
  const by: Record<GuestSort, (a: GuestRow, b: GuestRow) => number> = {
    id: (a, b) => a.guest.id - b.guest.id,
    name: (a, b) => a.guest.name.localeCompare(b.guest.name, 'en', { numeric: true }),
    status: (a, b) => GUEST_STATUS.indexOf(a.status) - GUEST_STATUS.indexOf(b.status),
    cores: (a, b) => a.guest.cores - b.guest.cores,
    memory: (a, b) => a.guest.memoryGb - b.guest.memoryGb,
    disk: (a, b) => guestDiskGb(a.guest) - guestDiskGb(b.guest),
  };
  return rows
    .filter(
      (r) =>
        (!view.status || r.status === view.status) &&
        (!view.kind || (r.guest.kind === 'container') === (view.kind === 'container')) &&
        (words.length === 0 || words.every((w) => text(r).includes(w))),
    )
    .sort((a, b) => (view.down ? -1 : 1) * by[view.sort](a, b) || by.id(a, b));
}
