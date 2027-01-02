// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { nodeInfo } from './networkRenderer.ts';
import { doneSteps } from '../lib/pausedChange.ts';
import { installedRamGb } from './collector.ts';
import { guestStorageIds } from './guestList.ts';
import { goneSince, offNow, powers } from './serverState.ts';
import { buildChangePlan } from './changePlan.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, ProjectData, UpdateRound } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { operationOf, problemsOf, runningState } from '../lib/operation.ts';
import type { Guest } from '../model/guests.ts';
import { boundTo } from './serverLoss.ts';
import { healthLines, NOOUT } from './changeChecks.ts';
import { readGuests } from './guestLoad.ts';
import { allNodes } from './networkRenderer.ts';
import type { HelpId } from './lineHelp.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * Updates of a running cluster, one server after the other: its guests go to the others, it is
 * updated and restarted, checked, and gets its guests back. The commands are here; what StrataProx
 * runs itself is made of the same (engine/roundScript.ts). Pure.
 */

type Servers = Record<string, ServerFacts>;
export type RoundPart = UpdateRound['part'];
export type RoundGuest = UpdateRound['guests'][number];

/** What was read longer ago says little about now. */
const FRESH_MS = 24 * 3_600_000;
/** The servers look every day by themselves. */
const LOOKED_MS = 4 * 86_400_000;
/** Of the RAM of a server; the rest is for Proxmox VE itself, ZFS and Ceph. */
const RAM_USABLE = 0.85;

/** With one server less, these can stop the cluster or cost data; the others wait. */
const RISKY: ReadonlySet<HelpId> = new Set<HelpId>([
  ...([
    'notQuorate',
    'offline',
    'offlineOut',
    'linksDown',
    'ceph',
    'noout',
    'ha',
    'storageOff',
  ] as const),
  ...([
    'cephFullNow',
    'cephFull',
    'storageFullNow',
    'zfs',
    'osdsDown',
    'osdsMissing',
    'attacked',
    'guestsGone',
  ] as const),
]);

export interface ServerUpdates {
  node: number;
  host: string;
  /** Null = the read does not tell. */
  updates: NonNullable<ServerFacts['updates']> | null;
}

/** The servers of the cluster as it runs, with what waits on each. */
export function serverUpdates(config: ProjectConfig, servers: Servers): ServerUpdates[] {
  const reads = currentReads(servers);
  const off = offNow(servers);
  return allNodes(config).map((n) => {
    const facts = reads[String(n.index)];
    const host = facts?.host ?? n.hostname;
    // One that is off tells nothing: what it said before is not how it is.
    return { node: n.index, host, updates: off.has(host) ? null : (facts?.updates ?? null) };
  });
}

/** Nothing waits and nothing is left to restart. */
export const isUpToDate = ({ updates: u }: ServerUpdates): boolean =>
  !!u && u.ok && u.total === 0 && u.restart === '';

/** Every server has everything, and has looked for more of late. */
export const allUpToDate = (config: ProjectConfig, servers: Servers, now: number): boolean =>
  serverUpdates(config, servers).every(
    (s) =>
      isUpToDate(s) && s.updates!.looked !== '' && now - Date.parse(s.updates!.looked) <= LOOKED_MS,
  );

// ------------------------------------------------------------------ the guests

/** Bound to its server: a card, a USB device or a folder of it. */
const staysThere = (g: LiveGuest) => (g.check?.devices ?? []).length > 0;

/** The one server that has this storage, as all of them say themselves; null = several, or not told. */
function onlyAt(reads: Servers, id: string): string | null {
  const told = Object.values(reads).filter((f) => f.live.storageStatus?.length);
  if (told.length < 2 || told.length < Object.keys(reads).length) return null;
  const at = told.filter((f) => f.live.storageStatus!.some((s) => s.id === id));
  return at.length === 1 ? at[0]!.host : null;
}

/** Running guests that have to leave each server, and where each finds room. */
export function guestsOfRound(
  config: ProjectConfig,
  servers: Servers,
  /** Of the project: they say where the disks are. */
  known: readonly Guest[] = [],
): { guests: RoundGuest[]; short: { host: string; gb: number }[] } {
  const off = offNow(servers);
  const list = serverUpdates(config, servers).filter((s) => !off.has(s.host));
  const reads = currentReads(servers);
  const running = (readGuests(config, servers)?.guests ?? []).filter((g) => g.running);
  const copies = new Map<number, string>();
  for (const f of Object.values(reads))
    for (const r of f.replication ?? []) copies.set(r.guest, r.target);
  const used = (host: string) =>
    running.filter((g) => g.node === host).reduce((n, g) => n + g.memoryGb, 0);
  const short: { host: string; gb: number }[] = [];
  const guests = list.flatMap(({ host }) => {
    const free = new Map(
      list
        .filter((s) => s.host !== host)
        .map((s) => {
          const ram = reads[String(s.node)]?.memGib;
          return [s.host, ram ? ram * RAM_USABLE - used(s.host) : 0] as const;
        }),
    );
    let missing = 0;
    const mine = running
      .filter((g) => g.node === host)
      .sort((a, b) => b.memoryGb - a.memoryGb || a.id - b.id)
      .map((g): RoundGuest => {
        const base = { id: g.id, name: g.name, type: g.type, node: host, memoryGb: g.memoryGb };
        const guest = known.find((x) => x.id === g.id);
        if (
          free.size === 0 ||
          staysThere(g) ||
          boundTo(config, guest).length > 0 ||
          (guest && guestStorageIds(guest).some((id) => onlyAt(reads, id) === host))
        )
          return { ...base, how: 'stop', to: '' };
        // A copy is there already, so only what changed since has to move.
        const copy = copies.get(g.id);
        const [roomy, room] = [...free].sort((a, b) => b[1] - a[1])[0]!;
        const to = copy && (free.get(copy) ?? -1) >= g.memoryGb ? copy : roomy;
        if (to === roomy && room < g.memoryGb) missing += g.memoryGb - Math.max(0, room);
        free.set(to, free.get(to)! - g.memoryGb);
        return g.check?.ha ? { ...base, how: 'ha', to: '' } : { ...base, how: 'move', to };
      });
    // Without the RAM of the others nothing can be said.
    const told = list.every((s) => s.host === host || reads[String(s.node)]?.memGib);
    if (missing > 0 && told) short.push({ host, gb: Math.ceil(missing) });
    return mine;
  });
  return { guests, short };
}

// ------------------------------------------------------------------ before it starts

const hasThirdVote = (config: ProjectConfig) => config.cluster.qdevice === 'available';

/**
 * Servers that are off already, when nobody may take another one out: the updates need all of them,
 * and with one more away the others would lose the majority and stop everything. Pure.
 */
export function offBefore(config: ProjectConfig, servers: Servers, only?: number): string[] {
  const off = offNow(servers);
  const nodes = allNodes(config).map((n) => currentReads(servers)[String(n.index)]?.host ?? n.hostname); // prettier-ignore
  const away = nodes.filter((h) => off.has(h));
  if (away.length === 0) return [];
  if (only === undefined) return away;
  const mine = currentReads(servers)[String(only)]?.host ?? allNodes(config)[only - 1]?.hostname;
  // To work on the one that is off takes nothing away.
  if (mine && off.has(mine)) return [];
  const votes = nodes.length + (hasThirdVote(config) ? 1 : 0);
  return votes - away.length - 1 < Math.floor(votes / 2) + 1 ? away : [];
}

/** What has to be well before a server may be missing. */
export function beforeRound(
  project: Pick<
    ProjectData,
    'config' | 'servers' | 'change' | 'asRuns' | 'checklistState' | 'backupServer'
  > &
    Partial<Pick<ProjectData, 'services' | 'guests' | 'updateRound'>>,
  now: number,
  locale: Locale,
  /** Also what matters only for installing updates. */
  updates = true,
  /** The one server that is taken out; missing = each has its turn. */
  only?: number,
): CheckLine[] {
  const t = MESSAGES[locale].guided.updates.before;
  const { config } = runningState(project);
  const reads = currentReads(project.servers);
  const list = serverUpdates(config, project.servers);
  const lines: CheckLine[] = [];
  const add = (state: CheckLine['state'], text: string) => lines.push({ state, text });
  const names = (some: ServerUpdates[]) => some.map((s) => s.host).join(', ');

  const off = offNow(project.servers);
  const old = list.filter((s) => {
    const at = reads[String(s.node)]?.collectedAt;
    return !at || !(now - Date.parse(at) <= FRESH_MS);
  });
  const away = offBefore(config, project.servers, only);
  if (away.length > 0) add('fail', only === undefined ? t.away(away.join(', ')) : t.awayOne(away.join(', '))); // prettier-ignore
  if (old.length > 0) add('fail', t.oldRead(names(old)));
  else add('pass', t.read);

  const state = operationOf(project, now, locale);
  const wrong = problemsOf(state);
  // Red is what makes a server less dangerous now. The rest is still to do, and no reason to wait.
  lines.push(...wrong.map((l) => (l.help && !RISKY.has(l.help) ? { ...l, state: 'unknown' as const } : l)).toSorted((a, b) => Number(b.state === 'fail') - Number(a.state === 'fail'))); // prettier-ignore
  if (state.readAt && wrong.length === 0) add('pass', t.well);
  if (
    state.backups.some((l) => l.state !== 'pass') &&
    !state.backups.some((l) => l.state === 'fail')
  )
    add('unknown', t.backupsUnknown);
  if (project.change) {
    const { name } = project.change;
    const step = only === undefined ? null : changeStepFor(project, only, locale);
    if (step) add('pass', t.changeThis(name, step));
    else if (only !== undefined) add('unknown', t.changeOther(name));
    // One that waits for a part, until a day somebody has named, stops nothing else.
    else if (project.change.waitUntil && Date.parse(project.change.waitUntil) > now)
      add('unknown', t.changeWaits(name, project.change.waitFor ?? ''));
    // Begun, and nothing of it is on a server: a new disk that is ordered stops no updates.
    else if (doneSteps(project.checklistState).length === 0) add('unknown', t.changeBegun(name));
    else add('fail', t.change);
  }

  const { short, guests } = guestsOfRound(config, project.servers, project.guests);
  const its = list.filter((s) => only === undefined || s.node === only).map((s) => s.host);
  for (const s of short) if (its.includes(s.host)) add('fail', t.short(s.host, s.gb));
  // Whoever works with them has to know before it starts, not when they are gone.
  const stop = guests.filter((g) => g.how === 'stop' && its.includes(g.node));
  if (stop.length > 0)
    add('unknown', t.off(stop.map((g) => `${g.name || g.id} (${g.id}, ${g.node})`).join(', ')));
  if (list.length > 1 && !short.some((s) => its.includes(s.host)))
    add('pass', stop.length > 0 ? t.roomOthers : t.room);
  if (list.length === 2 && !hasThirdVote(config)) add('fail', t.twoServers);
  if (!updates) return lines;

  for (const s of list) {
    const u = s.updates;
    if (!u) continue;
    if (!u.ok) add('fail', t.broken(s.host));
    if (u.removes.includes('proxmox-ve')) add('fail', t.removesPve(s.host));
    if (u.looked && now - Date.parse(u.looked) > LOOKED_MS) add('fail', t.looked(s.host));
  }
  const silent = list.filter((s) => reads[String(s.node)] && !s.updates && !off.has(s.host));
  if (silent.length > 0) add('unknown', t.silent(names(silent)));
  return lines;
}

/** The step of the open change that this maintenance is for; null = it has none for this server. */
export function changeStepFor(
  p: Pick<ProjectData, 'config' | 'servers' | 'change'> & Partial<Pick<ProjectData, 'guests' | 'backupServer'>>, // prettier-ignore
  node: number,
  locale: Locale,
): string | null {
  if (!p.change) return null;
  const plan = buildChangePlan(
    p.config,
    p.change,
    locale,
    p.servers,
    p.backupServer,
    p.guests ?? [],
  );
  return plan.change.find((s) => s.maintenance === node)?.title ?? null;
}

// ------------------------------------------------------------------ the round

/** The server with the fewest guests first: when something goes wrong, it hits the least. */
export function startRound(
  config: ProjectConfig,
  servers: Servers,
  now: Date,
  known: readonly Guest[] = [],
): UpdateRound {
  const { guests } = guestsOfRound(config, servers, known);
  const count = (host: string) => guests.filter((g) => g.node === host).length;
  const list = serverUpdates(config, servers);
  const sorted = list.toSorted((a, b) => count(a.host) - count(b.host) || a.node - b.node);
  const open = sorted.filter((s) => !isUpToDate(s));
  const order = (open.length > 0 ? open : sorted).map((s) => s.node);
  const at = now.toISOString();
  return {
    startedAt: at,
    order,
    done: {},
    skipped: [],
    part: firstPart(config),
    since: at,
    guests,
  };
}

/** One server for a while without guests, to work on it: the same way there and back. */
export function startMaintenance(
  config: ProjectConfig,
  servers: Servers,
  node: number,
  now: Date,
  known: readonly Guest[] = [],
): UpdateRound {
  const at = now.toISOString();
  return {
    ...{ startedAt: at, for: 'maintenance', order: [node], done: {}, skipped: [] },
    ...{ part: firstPart(config), since: at, guests: guestsOfRound(config, servers, known).guests },
  };
}

const alone = (config: ProjectConfig) => allNodes(config).length === 1;
/** A server on its own has nowhere to move its guests. */
export const partsOf = (config: ProjectConfig): RoundPart[] =>
  alone(config) ? ['update', 'check'] : ['empty', 'update', 'check', 'back'];
export const firstPart = (config: ProjectConfig) => partsOf(config)[0]!;

/** The server it is the turn of; null = all are done or left out. */
export const currentServer = (r: UpdateRound): number | null =>
  r.order.find((n) => !r.done[String(n)] && !r.skipped.includes(n)) ?? null;

/** Who is where they were, by a read made after the last step; null = none was. */
export function guestsBackHome(
  round: UpdateRound,
  config: ProjectConfig,
  servers: Servers,
): { back: number; away: string[]; guests: { id: number; name: string }[] } | null {
  const since = Math.max(Date.parse(round.startedAt), ...Object.values(round.done).map((d) => Date.parse(d))); // prettier-ignore
  const fresh = Object.values(currentReads(servers)).filter((f) => Date.parse(f.collectedAt) > since); // prettier-ignore
  if (fresh.length === 0) return null;
  const hosts = new Set(serverUpdates(config, servers).filter((s) => round.done[String(s.node)]).map((s) => s.host)); // prettier-ignore
  const now = new Map(fresh.flatMap((f) => f.guests.list ?? []).map((g) => [g.id, g]));
  const mine = round.guests.filter((g) => hosts.has(g.node));
  const away = mine.filter((g) => now.get(g.id)?.node !== g.node || !now.get(g.id)?.running);
  return { back: mine.length - away.length, away: away.map((g) => `${g.name || g.id} (${g.id})`), guests: away.map(({ id, name }) => ({ id, name })) }; // prettier-ignore
}

/** The round after the part at hand is done. */
export function nextPart<R extends UpdateRound>(r: R, config: ProjectConfig, now: Date): R {
  const node = currentServer(r);
  if (node === null) return r;
  const parts = partsOf(config);
  const next = parts[parts.indexOf(r.part) + 1];
  const since = now.toISOString();
  if (next) {
    // It was off, and everything read since then is of the server after the work on it.
    const from = next === 'check' && r.for === 'maintenance' && r.away ? goneSince(r) : since;
    return { ...r, part: next, since: from, ...(next === 'check' ? { checkSince: from } : {}) };
  }
  const after = { ...r, part: parts[0]!, since, done: { ...r.done, [String(node)]: since } };
  delete after.checkSince;
  delete after.still;
  delete after.away;
  return after;
}

/** The round after all parts of the server at hand. */
export function serverDone(r: UpdateRound, config: ProjectConfig, now: Date): UpdateRound {
  const node = currentServer(r);
  let next = r;
  while (node !== null && currentServer(next) === node) next = nextPart(next, config, now);
  return next;
}

/** Servers still to come on which nothing waits; none once something of the one at hand is done. */
export function needless(r: UpdateRound, config: ProjectConfig, servers: Servers): number[] {
  if (r.for === 'maintenance' || r.part !== firstPart(config)) return [];
  const list = serverUpdates(config, servers);
  const left = r.order.filter((n) => !r.done[String(n)] && !r.skipped.includes(n));
  return left.filter((n) => list.some((s) => s.node === n && isUpToDate(s)));
}

/** Where one step back leads: to a part of a server, or to before the round (`null`). */
export function partBefore(
  r: UpdateRound,
  config: ProjectConfig,
): { node: number; part: RoundPart } | null {
  const parts = partsOf(config);
  const now = currentServer(r);
  if (now !== null && parts.indexOf(r.part) > 0)
    return { node: now, part: parts[parts.indexOf(r.part) - 1]! };
  // Also after the last one: the server before it is opened again.
  const before = now === null ? r.order.length : r.order.indexOf(now);
  const node = r.order[before - 1];
  if (node === undefined) return null;
  return { node, part: r.skipped.includes(node) ? parts[0]! : parts.at(-1)! };
}

/**
 * The round one step back. Nothing changes on the servers: what was done there stays, and each
 * part can be done again.
 */
export function stepBack<R extends UpdateRound>(r: R, config: ProjectConfig, now: Date): R | null {
  const to = partBefore(r, config);
  if (!to) return null;
  const done = { ...r.done };
  delete done[String(to.node)];
  const same = to.node === currentServer(r);
  const back = {
    ...r,
    ...{ part: to.part, done, skipped: r.skipped.filter((n) => n !== to.node) },
    // A read that counted already counts again.
    since: (same && to.part === 'check' && r.checkSince) || now.toISOString(),
  };
  if (!same) delete back.checkSince;
  if (to.part === 'empty') delete back.still;
  return back;
}

/** One that was left out after all: it comes last. */
export const takeIn = <R extends UpdateRound>(r: R, node: number): R => ({
  ...r,
  order: [...r.order.filter((n) => n !== node), node],
  skipped: r.skipped.filter((n) => n !== node),
});

export const skipServer = <R extends UpdateRound>(r: R, config: ProjectConfig, now: Date): R => {
  const node = currentServer(r);
  if (node === null) return r;
  return { ...r, skipped: [...r.skipped, node], part: firstPart(config), since: now.toISOString() };
};

// ------------------------------------------------------------------ what the server itself said

/** Who runs on it by a read made since the round came here: `100 (web)`; null = none was made. */
export function seenRunning(
  r: UpdateRound,
  host: string,
  config: ProjectConfig,
  servers: Servers,
): string[] | null {
  const read = readGuests(config, servers);
  if (!read || !(Date.parse(read.readAt) > Date.parse(r.since))) return null;
  return read.guests
    .filter((g) => g.running && g.node === host)
    .map((g) => (g.name ? `${g.id} (${g.name})` : String(g.id)));
}

/** Who still runs there, as the script said at its end: `100 (web)`; [] = it did not say so. */
export function stillRunning(output: string): string[] {
  const starts = Object.values(MESSAGES).map((m) => m.guided.run.script.stillRuns.split('%s')[0]!);
  const line = output.trimEnd().split('\n').at(-1) ?? '';
  const start = starts.find((x) => line.startsWith(x));
  return start === undefined ? [] : line.slice(start.length).split(', ').filter(Boolean);
}

const idOf = (named: string) => Number.parseInt(named, 10);

/**
 * The round with the guests the server named as well: one that came there since the last read
 * is planned like the others. Those no read knows stay for the person at the console.
 */
export function withStill<R extends UpdateRound>(
  r: R,
  host: string,
  named: readonly string[],
  config: ProjectConfig,
  servers: Servers,
): R {
  const known = readGuests(config, servers)?.guests ?? [];
  const mine = new Set(r.guests.filter((g) => g.node === host).map((g) => g.id));
  const reads = currentReads(servers);
  const others = serverUpdates(config, servers).filter((s) => s.host !== host);
  const room = (s: ServerUpdates) =>
    (reads[String(s.node)]?.memGib ?? 0) * RAM_USABLE -
    known.filter((g) => g.running && g.node === s.host).reduce((n, g) => n + g.memoryGb, 0);
  const to = [...others].sort((a, b) => room(b) - room(a))[0]?.host ?? '';
  const more = named.map(idOf).flatMap((id): RoundGuest[] => {
    const g = mine.has(id) ? undefined : known.find((x) => x.id === id);
    if (!g) return [];
    const base = { id, name: g.name, type: g.type, node: host, memoryGb: g.memoryGb };
    if (to === '' || staysThere(g)) return [{ ...base, how: 'stop', to: '' }];
    return [g.check?.ha ? { ...base, how: 'ha', to: '' } : { ...base, how: 'move', to }];
  });
  const ids = new Set(more.map((g) => g.id));
  return { ...r, guests: [...r.guests.filter((g) => !ids.has(g.id)), ...more] };
}

// ------------------------------------------------------------------ the commands

/** Commands, and the server they run on. */
export interface Block {
  on: string;
  commands: string;
}

const tool = (g: RoundGuest) => (g.type === 'vm' ? 'qm' : 'pct');
/** A shared storage needs no copy; else the disks go along. */
const SHARED = new Set<ProjectConfig['storage']['primary']>([
  'ceph',
  'shared-block',
  'shared-file',
]);
export const sharesDisks = (config: ProjectConfig) => SHARED.has(config.storage.primary);
const migrate = (g: RoundGuest, to: string, config: ProjectConfig) =>
  g.type === 'vm'
    ? `qm migrate ${g.id} ${to} --online${sharesDisks(config) ? '' : ' --with-local-disks'}`
    : `pct migrate ${g.id} ${to} --restart`;

export const usesHa = (r: UpdateRound, config: ProjectConfig) =>
  !alone(config) && (config.cluster.haRequired || r.guests.some((g) => g.how === 'ha'));

/** Gets the running guests off the server. */
export function emptyBlocks(r: UpdateRound, host: string, config: ProjectConfig): Block[] {
  const mine = r.guests.filter((g) => g.node === host);
  const lines = [
    // First: HA must not try to move what cannot move.
    ...mine.filter((g) => g.how === 'stop').map((g) => `${tool(g)} shutdown ${g.id}`),
    ...(usesHa(r, config) ? [`ha-manager crm-command node-maintenance enable ${host}`] : []),
    ...mine.filter((g) => g.how === 'move').map((g) => migrate(g, g.to, config)),
  ];
  return lines.length > 0 ? [{ on: host, commands: lines.join('\n') }] : [];
}

/** Brings them back; those that HA watches come by themselves. */
export function backBlocks(r: UpdateRound, host: string, config: ProjectConfig): Block[] {
  const mine = r.guests.filter((g) => g.node === host);
  const here = [
    ...(usesHa(r, config) ? [`ha-manager crm-command node-maintenance disable ${host}`] : []),
    ...mine.filter((g) => g.how === 'stop').map((g) => `${tool(g)} start ${g.id}`),
  ];
  const from = [...new Set(mine.filter((g) => g.how === 'move').map((g) => g.to))].sort();
  return [
    ...(here.length > 0 ? [{ on: host, commands: here.join('\n') }] : []),
    ...from.map((on) => ({
      on,
      commands: mine
        .filter((g) => g.how === 'move' && g.to === on)
        .map((g) => migrate(g, host, config))
        .join('\n'),
    })),
  ];
}

export const UPDATE_COMMANDS = 'apt update\napt full-upgrade';

/** Whether the server restarts: yes, no, or nobody knows before. */
export const needsRestart = (u: ServerUpdates['updates']): boolean | null =>
  u ? u.kernel || u.restart !== '' : null;

export const checkCommands = (config: ProjectConfig): string =>
  [
    'pveversion',
    'systemctl --failed',
    ...(alone(config) ? [] : ['pvecm status']),
    ...(hasCeph(config) ? ['ceph -s'] : []),
  ].join('\n');

/** Adds what is known, and says when it is not. */
function sayTo(lines: CheckLine[]) {
  return (ok: boolean | null, yes: string, no: string, open: string, help?: HelpId) =>
    lines.push(
      ok === null
        ? { state: 'unknown', text: open }
        : { state: ok ? 'pass' : 'fail', text: ok ? yes : no, ...(!ok && help ? { help } : {}) },
    );
}

/** Whether a server that was restarted is well: its services, the cluster and Ceph. */
export function serverWell(f: ServerFacts, config: ProjectConfig, locale: Locale): CheckLine[] {
  const t = MESSAGES[locale].guided.updates.after;
  const lines: CheckLine[] = [];
  const say = sayTo(lines);
  const failed = f.services?.filter((s) => s.state === 'failed').map((s) => s.name);
  say(failed ? failed.length === 0 : null, t.services, t.failed((failed ?? []).join(', ')), t.servicesUnknown, 'serviceFailed'); // prettier-ignore
  if (!alone(config)) say(f.live.quorate, t.quorate, t.notQuorate, t.quorumUnknown, 'notQuorate');
  if (hasCeph(config)) {
    const osds = f.cephCluster?.osds;
    const down = osds?.filter((o) => o.in && !o.up).length;
    say(
      down === undefined ? null : down === 0,
      t.osds,
      t.osdsDown(down ?? 0),
      t.cephUnknown,
      'osdsDown',
    );
  }
  return lines;
}

/** How the server is after its update, from a read made since; Ceph's noout is wanted. */
export function afterUpdate(
  r: UpdateRound,
  node: number,
  config: ProjectConfig,
  servers: Servers,
  locale: Locale,
): CheckLine[] {
  const t = MESSAGES[locale].guided.updates.after;
  const f = currentReads(servers)[String(node)];
  const name = nodeInfo(config, node).hostname;
  // The others were read, and say that it is off: that is what to do something about (round 31).
  if (offNow(servers).has(name) && Object.values(servers).some((x) => Date.parse(x.collectedAt) > Date.parse(r.since))) // prettier-ignore
    return [{ state: 'fail', text: t.stillOff(name) }];
  if (!f || !(Date.parse(f.collectedAt) > Date.parse(r.since)))
    return [{ state: 'unknown', text: r.for === 'maintenance' ? t.notReadWork : t.notRead }];
  const lines: CheckLine[] = [];
  const say = sayTo(lines);
  const u = f.updates;
  if (r.for !== 'maintenance')
    say(
      u ? u.ok && u.total === 0 : null,
      t.updated,
      t.left(u?.total ?? 0),
      t.updatesUnknown,
      'updatesLeft',
    );
  if (u) say(u.restart === '', t.restarted, t.restart(u.restart), '', 'updatesLeft');
  // What the work was often about: whoever built in memory wants to see that all of it is there.
  if (r.for === 'maintenance' && f.memGib && f.cpu) lines.push({ state: 'pass', text: t.hasNow(installedRamGb(f.memGib), f.cpu.coresPerSocket * Math.max(1, f.cpu.sockets)) }); // prettier-ignore
  return [...lines, ...serverWell(f, config, locale)];
}

/**
 * Whether a server that StrataProx has just updated and read is well, and the cluster with it:
 * what Ceph reported before the round is no news, and its noout is ours. `settles`: what is wrong
 * goes away by itself, as while disks and links come back; it is worth another look.
 */
export function judgeUpdated(
  project: Pick<ProjectData, 'config' | 'servers'>,
  /** The project before the round went on. */
  before: Pick<ProjectData, 'servers'>,
  node: number,
  round: UpdateRound,
  locale: Locale,
): { well: boolean; settles: boolean; unread: boolean; waits: string[] } {
  const { config, servers } = project;
  const key = String(node);
  const read = servers[key];
  // The cluster was read, but this one did not answer.
  if (!read || read.collectedAt === before.servers[key]?.collectedAt)
    return {
      ...{ well: false, settles: true, unread: true },
      waits: [MESSAGES[locale].guided.updates.after.unread(allNodes(config).find((n) => n.index === node)?.hostname ?? key)], // prettier-ignore
    };
  // Read by this very step: its clock may differ from ours.
  const since = new Date(0).toISOString();
  const lines = [
    ...afterUpdate({ ...round, since }, node, config, servers, locale),
    ...clusterLines(config, servers, locale),
  ];
  const known = new Set(problemsIn(before.servers));
  const news = problemsIn(servers).filter((p) => p !== NOOUT && !known.has(p));
  const wrong = lines.filter(
    (l) => l.state !== 'pass' && !(l.help === 'ceph' && news.length === 0),
  );
  return {
    well: wrong.length === 0,
    // What nobody can tell now, nobody can tell in five minutes either.
    settles: wrong.some((l) => l.state === 'fail') && !wrong.some((l) => l.help === 'updatesLeft'),
    unread: false,
    waits: wrong.map((l) => l.text),
  };
}
/** As of the last read, Ceph is told to leave its data alone. */
export const nooutSet = (servers: Servers): boolean => problemsIn(servers).includes(NOOUT);
const problemsIn = (servers: Servers) =>
  Object.values(currentReads(servers)).flatMap((f) => f.cephCluster?.problems ?? []);
/** Quorum, links and Ceph; what storages and HA say has its own place. */
const clusterLines = (config: ProjectConfig, servers: Servers, locale: Locale) =>
  healthLines(config, currentReads(servers), locale, { daily: true, round: true }).filter(
    (l) => l.help === 'notQuorate' || l.help === 'linksDown' || l.help === 'ceph',
  );

export const setNoout = (config: ProjectConfig) =>
  !alone(config) && hasCeph(config) ? 'ceph osd set noout' : '';
export const unsetNoout = (config: ProjectConfig) =>
  !alone(config) && hasCeph(config) ? 'ceph osd unset noout\nceph -s' : '';

/** Puts the cluster back when a round is given up in the middle. */
export function giveUpBlocks(r: UpdateRound, config: ProjectConfig, servers: Servers): Block[] {
  const node = currentServer(r);
  const host = serverUpdates(config, servers).find((s) => s.node === node)?.host;
  const blocks = host && !alone(config) ? backBlocks(r, host, config) : [];
  const ceph = unsetNoout(config);
  return [...blocks, ...(ceph ? [{ on: '', commands: ceph }] : [])];
}

/**
 * The server to ask for something any of them can do: one that was online at the last read, so that
 * nobody is sent to the very one that is down.
 */
export function anyServer(config: ProjectConfig, servers: Servers) {
  const list = serverUpdates(config, servers);
  const { of } = powers(servers);
  return list.find((s) => of(s.host).is === 'on') ?? list[0];
}
