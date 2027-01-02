// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { fullAt } from './storageFill.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';

/**
 * What the live look at the servers found (engine/lookScript.ts), judged: what is wrong, what
 * runs just now, and what is in order. It stands for the commands of the emergency page, so that
 * nobody has to run them or to know what good looks like. Pure; nothing of it is kept.
 *
 * The limits are rules of thumb, except where Ceph or Proxmox VE names a state itself.
 */

/** Part of its CPU, of a whole. */
const CPU_BUSY = 0.85;
const RAM_FREE = 0.05;
/** KB per second in and out of the swap: a few pages now and then are nothing. */
const SWAPPING = 1024;
/** Milliseconds for one read or write, and so many a second that the number says something. */
const SLOW_SSD = 30;
const SLOW_HDD = 80;
const ENOUGH_IOS = 5;
/** One disk of Ceph against the middle of the others of its kind. */
const OUTLIER = 5;
const OUTLIER_MS = { ssd: 30, hdd: 100 } as const;
/** A guest that uses so much of the CPU of its server. */
const HOG = 0.5;

/** `bad`: something is wrong. `now`: it only runs just now. `unknown`: it gave no answer. */
export type LookState = 'bad' | 'now' | 'unknown' | 'good';
export type LookTopic =
  | 'servers'
  | 'quorum'
  | 'ha'
  | 'tasks'
  | 'load'
  | 'ceph'
  | 'zfs'
  | 'disks'
  | 'stuck'
  | 'storages'
  | 'log'
  | 'guests';
/** What is likelier the cause of the rest comes first: a dead server, then a dying disk. */
const ORDER: readonly LookTopic[] = [
  ...(['servers', 'quorum', 'log', 'zfs', 'disks', 'ceph', 'stuck'] as const),
  ...(['load', 'guests', 'storages', 'ha', 'tasks'] as const),
];
export interface LookLine {
  topic: LookTopic;
  state: LookState;
  text: string;
  /** What to do about it. */
  todo?: string;
  /** The words of the server itself. */
  details?: string[];
  guest?: number;
}
export interface LookResult {
  /** When the servers answered. */
  at: string;
  lines: LookLine[];
  /** Every guest as it is just now. */
  guests: LookGuest[];
}
export interface LookGuest {
  id: number;
  node: string;
  running: boolean;
  /** Part of the CPU it has, 0 to 1. */
  cpu: number;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v)
    ? v
    : typeof v === 'string' && v !== '' && Number.isFinite(Number(v))
      ? Number(v)
      : null;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (names: readonly string[]) => [...new Set(names)].join(', ');

export interface OsdSpeed {
  id: number;
  host: string;
  ms: number;
  hdd: boolean;
}

/** Response times of `ceph osd perf`; older and newer releases nest them differently. */
export function osdSpeeds(perf: unknown, tree: unknown): OsdSpeed[] {
  const nodes = arr(obj(tree).nodes);
  const osds = new Map(nodes.filter((n) => str(n.type) === 'osd').map((n) => [num(n.id), n]));
  const hostOf = new Map(
    nodes
      .filter((n) => str(n.type) === 'host')
      .flatMap((h) =>
        (Array.isArray(h.children) ? h.children : []).map(
          (id) => [num(id), str(h.name).split('~')[0]!] as const,
        ),
      ),
  );
  const root = obj(perf);
  return arr(obj(root.osdstats).osd_perf_infos ?? root.osd_perf_infos).flatMap((o) => {
    const id = num(o.id);
    const stats = obj(o.perf_stats);
    const times = [num(stats.commit_latency_ms), num(stats.apply_latency_ms)].filter((x) => x !== null); // prettier-ignore
    if (id === null || times.length === 0) return [];
    return [
      {
        ...{ id, host: hostOf.get(id) ?? '', ms: Math.max(...times) },
        hdd: str(osds.get(id)?.device_class) === 'hdd',
      },
    ];
  });
}

/** Disks of Ceph that take many times as long as the others of their kind; `usual`: those. */
export function slowOsds(all: readonly OsdSpeed[]): (OsdSpeed & { usual: number })[] {
  return all.flatMap((o) => {
    const others = all.filter((x) => x.id !== o.id && x.hdd === o.hdd).map((x) => x.ms);
    // Two disks do not tell which of them is the odd one.
    if (others.length < 2) return [];
    const usual = others.sort((a, b) => a - b)[Math.floor(others.length / 2)]!;
    const least = OUTLIER_MS[o.hdd ? 'hdd' : 'ssd'];
    return o.ms >= least && o.ms >= OUTLIER * Math.max(usual, 1) ? [{ ...o, usual }] : [];
  });
}

/** What a task of Proxmox VE is, as far as it slows others down. */
const TASKS: Record<string, 'backup' | 'restore' | 'move' | 'copy' | 'updates'> = {
  ...{ vzdump: 'backup', qmrestore: 'restore', vzrestore: 'restore' },
  ...{ qmigrate: 'move', vzmigrate: 'move', migrateall: 'move', hamigrate: 'move' },
  ...{ qmmove: 'move', move_volume: 'move', qmclone: 'copy', vzclone: 'copy', imgcopy: 'copy' },
  ...{ aptupdate: 'updates' },
};

/** The answers of the servers, one JSON object in each line; null when there is none. */
export function readLook(text: string): Json[] | null {
  const found = text.split('\n').flatMap((line) => {
    try {
      const v = obj(JSON.parse(line));
      return v.strataprox === 'look' && str(v.host) ? [v] : [];
    } catch {
      return [];
    }
  });
  return found.length > 0 ? found : null;
}

export function judgeLook(text: string, locale: Locale): LookResult | null {
  const servers = readLook(text);
  if (!servers) return null;
  const t = MESSAGES[locale].engine.look;
  const n = (x: number, digits = 0) =>
    MESSAGES[locale].common.num(String(Math.round(x * 10 ** digits) / 10 ** digits));
  const lines: LookLine[] = [];
  const add = (topic: LookTopic, state: LookState, words: string, more: Partial<LookLine> = {}) =>
    lines.push({ topic, state, text: words, ...more });
  const silent = servers.filter((s) => s.silent === true).map((s) => str(s.host));
  const here = servers.filter((s) => s.silent !== true);
  const main = here.find((s) => 'cluster' in s) ?? {};
  const cluster = arr(main.cluster);
  const nodes = cluster.filter((x) => str(x.type) === 'node');
  const offline = nodes.filter((x) => num(x.online) === 0).map((x) => str(x.name));

  // ---------------------------------------------------------------- the servers and the cluster
  const gone = silent.filter((h) => offline.includes(h));
  const mute = silent.filter((h) => !offline.includes(h));
  if (offline.length > 0) add('servers', 'bad', t.offline(list([...offline, ...gone])), { todo: t.offlineTodo }); // prettier-ignore
  if (mute.length > 0) add('servers', 'unknown', t.mute(list(mute)), { todo: t.muteTodo });
  if (silent.length + offline.length === 0) add('servers', 'good', t.allAnswer(here.length));
  const quorum = cluster.find((x) => str(x.type) === 'cluster');
  if (quorum) {
    if (num(quorum.quorate) === 1) add('quorum', 'good', t.quorate);
    else add('quorum', 'bad', t.notQuorate, { todo: t.notQuorateTodo });
  }
  const ha = str(main.ha)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /\b(error|fence|recovery)\b/.test(l) && !/^(quorum|master)\b/.test(l));
  if (ha.length > 0) add('ha', 'bad', t.ha(ha.length), { todo: t.haTodo, details: ha });

  // ---------------------------------------------------------------- what runs just now
  for (const s of here)
    for (const task of arr(s.tasks)) {
      const kind = TASKS[str(task.type)];
      if (!kind) continue;
      const since = num(task.since);
      const minutes = since === null ? null : Math.max(0, Math.round((Date.parse(str(s.at)) / 1000 - since) / 60)); // prettier-ignore
      add('tasks', 'now', t.task[kind](str(s.host), str(task.id), minutes), { todo: t.taskTodo });
    }

  // ---------------------------------------------------------------- CPU, memory, disks
  let loaded = false;
  const measured = here.filter((s) => num(obj(s.sample).memTotalKb) !== null);
  for (const s of measured) {
    const m = obj(s.sample);
    const host = str(s.host);
    const cpu = num(m.cpu);
    if (cpu !== null && cpu >= CPU_BUSY) {
      loaded = true;
      add('load', 'bad', t.cpu(host, n(cpu * 100)), { todo: t.cpuTodo });
    }
    const free = num(m.memFreeKb);
    const share = free === null ? null : free / num(m.memTotalKb)!;
    if (share !== null && share < RAM_FREE) {
      loaded = true;
      add('load', 'bad', t.ram(host, n(free! / 2 ** 20, 1)), { todo: t.ramTodo });
    }
    const swap = num(m.swapPerSecond);
    if (swap !== null && swap >= SWAPPING) {
      loaded = true;
      add('load', 'bad', t.swapping(host, n(swap / 1024)), { todo: t.ramTodo });
    }
    const slow = arr(m.disks).filter((d) => {
      const ms = num(d.ms);
      return ms !== null && (num(d.perSecond) ?? 0) >= ENOUGH_IOS && ms >= (d.rotational === true ? SLOW_HDD : SLOW_SSD); // prettier-ignore
    });
    for (const d of slow)
      add('disks', 'bad', t.disk(host, str(d.name), n(num(d.ms)!)), { todo: t.diskTodo });
    const stuck = (Array.isArray(m.stuck) ? m.stuck : []).map(str).filter(Boolean);
    if (stuck.length > 0) add('stuck', 'bad', t.stuck(host, list(stuck)), { todo: t.stuckTodo });
  }
  if (measured.length > 0) {
    if (!loaded) add('load', 'good', t.loadGood);
    if (!lines.some((l) => l.topic === 'disks' || l.topic === 'stuck'))
      add('disks', 'good', t.disksGood);
  }

  // ---------------------------------------------------------------- the storages
  const seen = new Set<string>();
  let storages = 0;
  for (const s of here)
    for (const x of arr(s.storages)) {
      if (num(x.enabled) === 0) continue;
      storages += 1;
      const shared = num(x.shared) === 1;
      const name = str(x.storage);
      const key = shared ? name : `${str(s.host)} ${name}`;
      const used = num(x.used);
      const total = num(x.total);
      if (num(x.active) === 0)
        add('storages', 'bad', t.storageOff(str(s.host), name), { todo: t.storageOffTodo });
      else if (used !== null && total && used / total >= fullAt(str(x.type)) && !seen.has(key)) {
        seen.add(key);
        add('storages', 'bad', t.full(key, n((used / total) * 100)), { todo: t.fullTodo });
      }
    }
  const askedNoStorage = here.filter((s) => !Array.isArray(s.storages)).map((s) => str(s.host));
  if (askedNoStorage.length > 0)
    add('storages', 'unknown', t.storagesMute(list(askedNoStorage)), { todo: t.storageOffTodo }); // prettier-ignore
  else if (storages > 0 && !lines.some((l) => l.topic === 'storages'))
    add('storages', 'good', t.storagesGood);

  const ceph = obj(main.ceph);
  const health = obj(ceph.health);
  if (str(health.status)) {
    const problems = Object.entries(obj(health.checks)).map(([code, c]) => str(obj(obj(c).summary).message) || code); // prettier-ignore
    const repair = num(obj(ceph.pgmap).degraded_ratio);
    const repairs = /recover|backfill/.test(JSON.stringify(obj(ceph.pgmap).pgs_by_state ?? ''));
    if (repairs) add('ceph', 'now', t.cephRepairs(repair === null ? '' : n(repair * 100, 1)), { todo: t.cephRepairsTodo }); // prettier-ignore
    if (str(health.status) !== 'HEALTH_OK')
      add('ceph', 'bad', t.ceph(str(health.status)), { todo: t.cephTodo, details: problems });
    const slow = slowOsds(osdSpeeds(main.osdPerf, main.osdTree));
    for (const o of slow)
      add('ceph', 'bad', t.osd(o.id, o.host, n(o.ms), n(Math.max(o.usual, 1))), { todo: t.osdTodo }); // prettier-ignore
    if (!lines.some((l) => l.topic === 'ceph')) add('ceph', 'good', t.cephGood);
  }

  for (const s of here) {
    const host = str(s.host);
    for (const pool of str(s.zpool)
      .split(/^ *pool: */m)
      .slice(1)) {
      const name = pool.split('\n')[0]!.trim();
      const state = /^ *state: *(\S+)/m.exec(pool)?.[1] ?? '';
      const errors = /^ *errors: *(.*)$/m.exec(pool)?.[1] ?? '';
      if ((state && state !== 'ONLINE') || (errors && !/^No known/.test(errors)))
        add('zfs', 'bad', t.zfs(host, name, state), { todo: t.zfsTodo, details: errors ? [errors] : [] }); // prettier-ignore
      const work = /^ *scan: *(scrub|resilver) in progress/m.exec(pool)?.[1];
      if (work === 'scrub') add('zfs', 'now', t.scrub(host, name), { todo: t.taskTodo });
      if (work === 'resilver') add('zfs', 'now', t.resilver(host, name), { todo: t.taskTodo });
    }
    const log = str(s.log).split('\n').map((l) => l.trim().replace(/^(\d+) /, '$1 × ')).filter(Boolean); // prettier-ignore
    if (log.length > 0) add('log', 'bad', t.log(host), { todo: t.logTodo, details: log });
  }

  // ---------------------------------------------------------------- the guests
  const cores = new Map(here.map((s) => [str(s.host), num(obj(s.sample).cores) ?? 0]));
  for (const g of arr(main.guests)) {
    const used = (num(g.cpu) ?? 0) * (num(g.maxcpu) ?? 0);
    const all = cores.get(str(g.node)) ?? 0;
    const id = num(g.vmid);
    if (all > 0 && id !== null && used / all >= HOG)
      add('guests', 'bad', t.hog(str(g.name) || String(id), str(g.node), n(used, 1), n(all)), { todo: t.hogTodo, guest: id }); // prettier-ignore
  }

  const rank: Record<LookState, number> = { bad: 0, unknown: 1, now: 2, good: 3 };
  return {
    at: here.map((s) => str(s.at)).filter(Boolean).sort()[0] ?? '', // prettier-ignore
    lines: lines.sort(
      (a, b) => rank[a.state] - rank[b.state] || ORDER.indexOf(a.topic) - ORDER.indexOf(b.topic),
    ),
    guests: arr(main.guests).flatMap((g) => {
      const id = num(g.vmid);
      return id === null || num(g.template) === 1
        ? []
        : [{ id, node: str(g.node), running: str(g.status) === 'running', cpu: num(g.cpu) ?? 0 }];
    }),
  };
}
