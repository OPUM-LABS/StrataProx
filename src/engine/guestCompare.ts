import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { GUEST_TAG, GuestNameSchema, GuestPoolSchema, type Guest } from '../model/guests.ts';
import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';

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
    covered.add(f.host);
    f.cluster?.nodes.forEach((n) => covered.add(n));
    guests.push(...f.guests.list!);
    readAt = f.collectedAt;
  }
  return { guests, readAt, complete: covered.size >= nodeCount };
}

/** By ID; servers without a cluster can have the same ID twice, then the name decides. */
function findLive(guest: Guest, live: readonly LiveGuest[]): LiveGuest | null {
  const same = live.filter((l) => l.id === guest.id);
  return same.find((l) => l.name === guest.name) ?? same[0] ?? null;
}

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

export function checkGuest(
  guest: Guest,
  live: readonly LiveGuest[],
  locale: Locale = 'en',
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
  if (found.pool !== guest.pool) out.push(t.pool(guest.pool, found.pool));
  return {
    state: out.length > 0 ? 'different' : 'created',
    live: found,
    differences: out,
    tagCommand: found.tags.includes(GUEST_TAG)
      ? null
      : `${container ? 'pct' : 'qm'} set ${guest.id} --tags '${[...found.tags, GUEST_TAG].join(';')}'`,
  };
}

/** Guests on the servers that the project does not know. */
export function unknownGuests(guests: readonly Guest[], live: readonly LiveGuest[]): LiveGuest[] {
  const ids = new Set(guests.map((g) => g.id));
  return live.filter((l) => !ids.has(l.id)).sort((a, b) => a.id - b.id);
}

/** A guest of the servers as a saved one; what the server does not tell stays open. */
export function adoptGuest(live: LiveGuest): Guest {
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
    storage: '',
    network: '',
    address: '',
    gateway: '',
    pool: GuestPoolSchema.safeParse(live.pool).success ? live.pool : '',
    onboot: false,
    ha: false,
    device: 'none',
    folders: [],
    adopted: true,
  };
}
