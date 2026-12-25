import type { Guest } from '../model/guests.ts';
import type { StoredBackups } from '../model/backupFacts.ts';
import type { Move, ProjectData, Service } from '../model/schema.ts';
import { currentReads, type LiveGuest } from '../model/serverFacts.ts';
import { newestBackup, storedBackups } from './backupState.ts';
import { readGuests } from './guestLoad.ts';

/**
 * What people call by one name, such as the ERP, is often several VMs. A service holds them in the
 * order they start, says which other services have to run before, and who has to know when it stands
 * still. Emergency, maintenance, switching off and on and the documents go by it. Pure.
 */

const byId = (all: readonly Service[]) => new Map(all.map((s) => [s.id, s]));

/** In the order they start: what others need first, else as they stand in the list. */
export function startOrder(all: readonly Service[]): Service[] {
  const known = byId(all);
  const out: Service[] = [];
  const seen = new Set<string>();
  const add = (s: Service) => {
    // Two that need each other: neither can wait for the other, so the list decides.
    if (seen.has(s.id)) return;
    seen.add(s.id);
    for (const id of s.needs) {
      const before = known.get(id);
      if (before) add(before);
    }
    out.push(s);
  };
  all.forEach(add);
  return out;
}

/** The guests of all services in the order they start, each once. */
export const guestOrder = (all: readonly Service[]): number[] => [
  ...new Set(startOrder(all).flatMap((s) => s.guests)),
];

/** A guest got another number. */
export const renumbered = (all: readonly Service[], from: number, to: number): Service[] =>
  all.map((s) => ({ ...s, guests: s.guests.map((g) => (g === from ? to : g)) }));

export const withoutGuest = (all: readonly Service[], guest: number): Service[] =>
  all.map((s) => ({ ...s, guests: s.guests.filter((g) => g !== guest) }));

export const servicesOf = (all: readonly Service[], guest: number): Service[] =>
  all.filter((s) => s.guests.includes(guest));

/** Those that need this one, also by way of others. */
export function needing(all: readonly Service[], id: string): Service[] {
  const out = new Set<string>();
  const add = (of: string) => {
    for (const s of all)
      if (s.needs.includes(of) && s.id !== id && !out.has(s.id)) {
        out.add(s.id);
        add(s.id);
      }
  };
  add(id);
  return all.filter((s) => out.has(s.id));
}

export interface Affected {
  service: Service;
  /** Its own guests among those that stop; none = it only needs a service that does. */
  guests: number[];
  /** The services it needs that stand still. */
  because: string[];
}

/** What stands still when these guests stop, the services hit themselves first. */
export function affected(all: readonly Service[], guests: Iterable<number>): Affected[] {
  const off = new Set(guests);
  const hit = all.filter((s) => s.guests.some((g) => off.has(g)));
  const direct = new Set(hit.map((s) => s.id));
  const names = new Map(all.map((s) => [s.id, s.name]));
  const later = new Map<string, Set<string>>();
  for (const s of hit)
    for (const n of needing(all, s.id))
      if (!direct.has(n.id)) later.set(n.id, (later.get(n.id) ?? new Set()).add(s.id));
  return [
    ...hit.map((service) => ({
      ...{ service, because: [] },
      guests: service.guests.filter((g) => off.has(g)),
    })),
    ...all
      .filter((s) => later.has(s.id))
      .map((service) => ({
        ...{ service, guests: [] },
        because: [...later.get(service.id)!].map((id) => names.get(id)!),
      })),
  ];
}

export type PartState = 'on' | 'off' | 'planned' | 'gone' | 'unknown';
export type PartBackup = 'good' | 'unchecked' | 'old' | 'damaged' | 'none' | 'unknown';
export interface ServicePart {
  id: number;
  name: string;
  /** Where it runs; '' = not known. */
  node: string;
  state: PartState;
  backup: PartBackup;
}

const OLD_DAYS = 8;

/** Its guests as the last read saw them, in the order they start. */
export function serviceParts(
  service: Service,
  {
    live,
    complete,
    guests,
    stored,
    now,
  }: {
    /** null = no read tells which guests there are. */
    live: readonly LiveGuest[] | null;
    /** Every server was read: one that is missing is gone. */
    complete: boolean;
    guests: readonly Guest[];
    /** null = the backups were not read. */
    stored: readonly StoredBackups[] | null;
    now: number;
  },
): ServicePart[] {
  return service.guests.map((id) => {
    const real = live?.find((g) => g.id === id);
    const own = guests.find((g) => g.id === id);
    const b = stored && newestBackup(stored, id);
    const backup: PartBackup = !stored?.length
      ? 'unknown'
      : !b
        ? 'none'
        : b.verified === false
          ? 'damaged'
          : now / 1000 - b.newest > OLD_DAYS * 86_400
            ? 'old'
            : b.verified === null
              ? 'unchecked'
              : 'good';
    const state: PartState = real
      ? real.running
        ? 'on'
        : 'off'
      : live === null || !complete
        ? 'unknown'
        : own && own.seen === false && !own.adopted
          ? 'planned'
          : 'gone';
    return {
      id,
      name: real?.name || own?.name || String(id),
      node: real?.node ?? '',
      state,
      backup,
    };
  });
}

export type ServiceState = 'on' | 'part' | 'off' | 'unknown' | 'empty';

/** Whether it runs. What is only planned or gone does not count: it cannot be switched on. */
export function serviceState(parts: readonly ServicePart[]): ServiceState {
  const there = parts.filter((p) => p.state === 'on' || p.state === 'off');
  if (there.length === 0) return parts.some((p) => p.state === 'unknown') ? 'unknown' : 'empty';
  const on = there.filter((p) => p.state === 'on').length;
  return on === there.length ? 'on' : on > 0 ? 'part' : 'off';
}

/** Those of its parts that could not be brought back as they are. */
export const withoutBackup = (parts: readonly ServicePart[]): ServicePart[] =>
  parts.filter(
    (p) =>
      (p.state === 'on' || p.state === 'off') &&
      (p.backup === 'none' || p.backup === 'damaged' || p.backup === 'old'),
  );

export interface ServiceView {
  service: Service;
  parts: ServicePart[];
  state: ServiceState;
  /** What it needs, in the order it starts. */
  needs: Service[];
  neededBy: Service[];
}

type Project = Pick<ProjectData, 'config' | 'servers' | 'guests' | 'services'>;

/** Every service with its guests as the last read saw them. */
export function serviceViews(project: Project, now: number): ServiceView[] {
  const all = project.services ?? [];
  if (all.length === 0) return [];
  const live = readGuests(project.config, project.servers);
  const known = {
    ...{ live: live?.guests ?? null, complete: live?.complete === true },
    ...{ guests: project.guests, now },
    stored: storedBackups(Object.values(currentReads(project.servers))),
  };
  const order = startOrder(all);
  return all.map((service) => {
    const parts = serviceParts(service, known);
    return {
      ...{ service, parts, state: serviceState(parts) },
      needs: order.filter((s) => service.needs.includes(s.id)),
      neededBy: needing(all, service.id),
    };
  });
}

// ------------------------------------------------------------- the order in Proxmox VE

export interface StartupLine {
  id: number;
  name: string;
  tool: 'qm' | 'pct';
  /** The server it is on. */
  node: string;
  order: number;
  /** High availability starts it, without any order. */
  ha: boolean;
}

/** Between a guest and the next one, in seconds. */
export const START_WAIT = 30;

/** The place of each guest that is on a server, for the start order of Proxmox VE. */
export function startupLines(project: Project): StartupLine[] {
  const live = readGuests(project.config, project.servers)?.guests ?? [];
  return guestOrder(project.services ?? []).flatMap((id, i) => {
    const g = live.find((x) => x.id === id);
    if (!g) return [];
    const tool = g.type === 'vm' ? ('qm' as const) : ('pct' as const);
    return [{ id, name: g.name, tool, node: g.node, order: i + 1, ha: g.check?.ha ?? false }];
  });
}

export const startupCommand = (l: StartupLine): string =>
  `${l.tool} set ${l.id} --startup order=${l.order},up=${START_WAIT}`;

// ------------------------------------------------------------------- suggestions

export interface Suggestion {
  name: string;
  /** In a likely order: what others sign in to, then databases, then the rest. */
  guests: number[];
  why: 'pool' | 'name' | 'moved';
}

type Named = Pick<LiveGuest, 'id' | 'name' | 'pool'>;
const RANK: RegExp[] = [
  /(^|[^a-z])(ad)?dc\d*($|[^a-z])|(^|[^a-z])(dns|ldap|auth|sso)/i,
  /sql|db\d*($|[^a-z])|(^|[^a-z])pg\d*($|[^a-z])|postgres|maria|mongo|redis|database|datenbank/i,
  /licen[cs]e|lizenz|files?\d*($|[^a-z])/i,
];
const LAST = /(^|[^a-z])(web|www|proxy|front(end)?|portal|gateway)\d*($|[^a-z])/i;
const rankOf = (name: string) => {
  const at = RANK.findIndex((r) => r.test(name));
  return at >= 0 ? at : LAST.test(name) ? RANK.length + 1 : RANK.length;
};
const likely = (list: readonly Named[]) =>
  [...list].sort((a, b) => rankOf(a.name) - rankOf(b.name) || a.id - b.id).map((g) => g.id);

/** `erp` of `erp-db1`, `erp2` and `erp`; '' = the name has no such beginning. */
const stem = (name: string) => /^([a-z]{3,})(?=\d*$|[-_.]\S)/i.exec(name)?.[1]?.toLowerCase() ?? '';
/** They say what a machine is, not what it is for. */
const COMMON = new Set(['srv', 'server', 'test', 'prod', 'win', 'linux', 'ubuntu', 'debian', 'docker', 'vm', 'old', 'new', 'dev', 'lxc', 'web', 'app', 'sql', 'node']); // prettier-ignore

/** Groups that are likely one service, of guests that are in none yet. */
export function suggest(
  all: readonly Service[],
  guests: readonly Named[],
  moves: readonly Move[] = [],
): Suggestion[] {
  const taken = new Set(all.flatMap((s) => s.guests));
  const called = new Set(all.map((s) => s.name.toLowerCase()));
  const out: Suggestion[] = [];
  const offer = (name: string, list: readonly Named[], why: Suggestion['why']) => {
    const free = list.filter((g) => !taken.has(g.id));
    if (free.length < 2 || called.has(name.toLowerCase())) return;
    free.forEach((g) => taken.add(g.id));
    called.add(name.toLowerCase());
    out.push({ name, guests: likely(free), why });
  };
  const groups = (key: (g: Named) => string) => {
    const m = new Map<string, Named[]>();
    for (const g of guests) if (key(g)) m.set(key(g), [...(m.get(key(g)) ?? []), g]);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  };
  // Somebody put them together already.
  for (const [pool, list] of groups((g) => g.pool)) offer(pool, list, 'pool');
  // Said when they moved here: they had to come on the same evening.
  for (const m of moves) {
    const with1 = m.dependsOn.split(/[,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean); // prettier-ignore
    if (with1.length === 0) continue;
    const list = guests.filter((g) => g.id === m.vmid || with1.includes(g.name.toLowerCase()));
    offer(stem(m.name) || m.name, list, 'moved');
  }
  for (const [name, list] of groups((g) => (COMMON.has(stem(g.name)) ? '' : stem(g.name))))
    offer(name.length <= 4 ? name.toUpperCase() : name[0]!.toUpperCase() + name.slice(1), list, 'name'); // prettier-ignore
  return out;
}
