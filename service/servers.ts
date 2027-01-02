// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Activity } from './activity.ts';
import { currentZone } from './settings.ts';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dayOf, summarize, type DaySummary } from '../src/engine/readHistory.ts';
import { parseCollected } from '../src/engine/collector.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { machineRead } from '../src/engine/machineRead.ts';
import { MACHINE_SCRIPT, machineRemoval, machineSetup } from '../src/engine/machineScript.ts';
import {
  NAS_LINE_VERSION,
  nasByHand,
  nasFactsOf,
  nasRemoval,
  nasRoot,
  nasSetup,
} from '../src/engine/nasRead.ts';
import {
  FIREWALL_LINE_VERSION,
  firewallByHand,
  firewallFactsOf,
  firewallRoot,
  ipFireRemoval,
  ipFireSetup,
} from '../src/engine/firewallRead.ts';
import { readerRemoval, readerScript, STARTER_SCRIPT } from '../src/engine/readerScript.ts';
import {
  type ReadErrorKind,
  isAccount,
  splitAddress,
  READ_KEEP_DEFAULT,
  READ_TIME_DEFAULT,
  type ReadSchedule,
  type ScriptStanding,
  type ServiceErrorCode,
  type ServiceServer,
  type ServiceState,
} from '../src/lib/serviceTypes.ts';
import { readPrivate, writeBinaryPrivate, writePrivate } from './privateFile.ts';
import {
  fingerprintOf,
  isHostKey,
  readKey,
  lookAtServer,
  readServer,
  runWithPassword,
  scanHostKey,
} from './ssh.ts';

/**
 * The servers that may be read (PLAN.md v2.0 item 3): `servers.json` with their confirmed
 * host keys, and the newest read of each in `reads/`. A failed read never replaces a good one.
 *
 * Every night each one is read again (item 4). One read per day is kept, compressed, in
 * `reads/<id>/<day>.json.gz`, with a summary of every kept day in `reads/<id>/days.json`.
 */

interface Stored extends Omit<ServiceServer, 'fingerprint' | 'reading' | 'outdated'> {
  hostKey: string;
  /** SHA-256 of the collector that made the newest read. */
  collector: string;
  /** The same of the script that starts it; missing when that one did not say it. */
  starter?: string;
  /** The addresses its latest read pinged, so the nightly read pings them too. */
  peers?: string[];
}

interface Settings extends ReadSchedule {
  /** The day of the last nightly run. */
  lastNight: string;
}

/** One in a backup that can be taken as it is. */
const isKept = (v: unknown): v is Stored => {
  const s = v as Partial<Stored> | null;
  return (
    !!s &&
    typeof s === 'object' &&
    typeof s.id === 'string' &&
    /^[0-9a-f]{16}$/.test(s.id) &&
    typeof s.address === 'string' &&
    typeof s.collector === 'string' &&
    (s.hostKey === '' || (typeof s.hostKey === 'string' && isHostKey(s.hostKey))) &&
    // Of one that was entered by hand it is a name.
    (s.manual === true || splitAddress(s.address) !== null)
  );
};

/** What the key on a NAS shows, as it is kept. */
function nasRead(text: string, address: string, at: string) {
  const got = nasFactsOf(text);
  return got && nasRoot(got.host || address, got.facts, at);
}

/** The same of a firewall. */
function firewallRead(text: string, address: string, at: string) {
  const got = firewallFactsOf(text);
  return got && firewallRoot(got.host || address, got.facts, at);
}

const MAX_SERVERS = 100;
/** What `sudo` says when it gives no root rights, also the one in Rust of a newer Ubuntu. */
const NO_SUDO =
  /^sudo(?:-rs)?: .*(?:password|authentication failed|sorry)|not in the sudoers|not allowed to/im;
const hashOf = (script: string) => createHash('sha256').update(script).digest('hex');
const CURRENT = hashOf(COLLECTOR_SCRIPT);
const CURRENT_MACHINE = hashOf(MACHINE_SCRIPT);
const CURRENT_STARTER = hashOf(STARTER_SCRIPT);

/** What the key there has to start for the read to be one of today. */
const lineOf = (s: Pick<Stored, 'nas' | 'machine' | 'firewall'>) =>
  s.firewall
    ? FIREWALL_LINE_VERSION
    : s.nas
      ? NAS_LINE_VERSION
      : s.machine
        ? CURRENT_MACHINE
        : CURRENT;

/** What a read told of the script on the server. A machine has only one, which starts itself. */
const standingOf = (s: Stored): ScriptStanding =>
  s.collector === ''
    ? 'unknown'
    : s.collector !== lineOf(s)
      ? 'outdated'
      : s.machine || s.starter === CURRENT_STARTER
        ? 'current'
        : 'update';

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Name and number of servers in what the collector printed, or null if it is no such file. */
function describe(text: string): Omit<NonNullable<ServiceServer['last']>, 'at'> | null {
  try {
    const d = JSON.parse(text) as Record<string, unknown>;
    if (d.strataprox === 'machine' || d.strataprox === 'nas' || d.strataprox === 'firewall')
      return { name: String((d.system as { hostname?: unknown }).hostname), servers: 1, failed: 0 };
    if (d.strataprox === 'collector') {
      const system = d.system as { hostname?: unknown } | undefined;
      const name = String(system?.hostname ?? '');
      const about = parseCollected(text);
      const backup = !about.ok && about.error === 'backupServer';
      return { name, servers: 1, failed: 0, ...(backup ? { backup } : {}) };
    }
    if (d.strataprox === 'collector-bundle' && Array.isArray(d.servers))
      return {
        name: String(d.name ?? ''),
        servers: d.servers.length,
        failed: Array.isArray(d.errors) ? d.errors.length : 0,
      };
  } catch {
    // Not JSON.
  }
  return null;
}

export class Servers {
  /** Where it says what it does; none in most tests. */
  activity: Activity | null = null;
  private readonly dataDir: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly user: string;
  private readonly running = new Map<string, AbortController>();
  private readonly pause: number;
  private readonly patience: number;
  /** Reads that somebody stopped, until the next one of the same server. */
  private readonly stopped = new Map<string, string>();
  private list: Stored[];
  private settings: Settings;
  /** Called with every good read, so the projects that follow the server take it. */
  private readonly onRead: (id: string, text: string) => void;
  /** Called when the nightly read is over, whether it worked or not. */
  private readonly onNight: () => Promise<void> | void;
  private nightly: Promise<void> | null = null;

  /** `user` is another one than root only in the tests. */
  constructor(
    dataDir: string,
    log: (line: string) => void,
    {
      now = Date.now,
      user = 'root',
      onRead = () => undefined,
      onNight = () => undefined,
      pause = 5000,
      patience = 15 * 60_000,
    }: {
      now?: () => number;
      user?: string;
      onRead?: (id: string, text: string) => void;
      onNight?: () => Promise<void> | void;
      /** Between two attempts while another read goes on there, and how long in all. */
      pause?: number;
      patience?: number;
    } = {},
  ) {
    this.pause = pause;
    this.patience = patience;
    this.onRead = onRead;
    this.onNight = onNight;
    this.dataDir = dataDir;
    this.log = log;
    this.now = now;
    this.user = user;
    mkdirSync(join(dataDir, 'reads'), { recursive: true, mode: 0o700 });
    const kept = readPrivate(join(dataDir, 'servers.json'), log, Array.isArray);
    this.list = (kept as Stored[] | null) ?? [];
    let stored: Partial<Settings> = {};
    try {
      stored = JSON.parse(readFileSync(this.settingsFile, 'utf8')) as Partial<Settings>;
    } catch {
      // Not set yet.
    }
    const at = stored.at ?? READ_TIME_DEFAULT;
    // A night whose time has passed before the service first ran is not made up.
    const start = new Date(this.now());
    if (!this.due(start, at)) start.setDate(start.getDate() - 1);
    this.settings = { at, keepDays: READ_KEEP_DEFAULT, lastNight: dayOf(start), ...stored };
  }

  /** Whether the time of the nightly read has come on the day of `now`. */
  private due(now: Date, at: string) {
    const [h, m] = at.split(':').map(Number) as [number, number];
    return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
  }

  private get settingsFile() {
    return join(this.dataDir, 'reads.json');
  }

  /** When the servers are read every night, and how many days are kept. */
  schedule(next: ReadSchedule) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(next.at)) throw new ServiceError('input');
    if (!Number.isInteger(next.keepDays) || next.keepDays < 7 || next.keepDays > 730)
      throw new ServiceError('input');
    this.settings = { ...this.settings, at: next.at, keepDays: next.keepDays };
    writePrivate(this.settingsFile, JSON.stringify(this.settings));
    for (const s of this.list) this.prune(s.id, true);
  }

  /**
   * Called every minute: once the time of the nightly read has come, reads every server, one
   * after the other. A day missed while the service was off is not made up.
   */
  tick(): Promise<void> | null {
    if (this.nightly) return null;
    const now = new Date(this.now());
    const today = dayOf(now);
    // A day still to come was noted while the clock was wrong: it says nothing.
    if (this.settings.lastNight === today || !this.due(now, this.settings.at)) return null;
    this.settings.lastNight = today;
    try {
      writePrivate(this.settingsFile, JSON.stringify(this.settings));
    } catch (e) {
      // A full disk, say. Noted here at least, so it is read once and not every minute.
      this.log(`The day of the nightly read could not be saved: ${String(e)}`);
    }
    this.nightly = (async () => {
      this.log(`Nightly read of ${this.list.length} servers`);
      for (const s of [...this.list]) {
        if (!this.list.includes(s) || s.manual || this.running.has(s.id)) continue;
        await this.read(s.id, s.peers ?? []).catch(() => undefined);
      }
      if (this.list.length > 0) await this.onNight();
    })()
      .catch((e: unknown) => this.log(`After the nightly read: ${String(e)}`))
      .finally(() => {
        this.nightly = null;
      });
    return this.nightly;
  }

  private dayDir = (id: string) => join(this.dataDir, 'reads', id);

  /** Keeps a good read as the one of its day, and its summary. */
  private keepDay(id: string, text: string, at: Date) {
    const dir = this.dayDir(id);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const summary = summarize(text, at);
    writeBinaryPrivate(join(dir, `${summary.day}.json.gz`), gzipSync(text));
    const days = this.allDays(id).filter((d) => d.day !== summary.day);
    days.push(summary);
    days.sort((a, b) => a.day.localeCompare(b.day));
    writePrivate(join(dir, 'days.json'), JSON.stringify(days));
    this.prune(id);
  }

  /** Forgets the days past the kept ones. */
  private prune(id: string, asked = false) {
    const dir = this.dayDir(id);
    if (!existsSync(dir)) return;
    const files = readdirSync(dir)
      .filter((n) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n))
      .sort();
    // From the read before the newest one, unless someone asks: a clock that is wrong for a
    // moment must not take them all.
    const from = new Date(this.now());
    const before = files.at(-2)?.slice(0, 10);
    if (!asked && before && before < dayOf(from)) from.setTime(Date.parse(`${before}T12:00:00`));
    from.setDate(from.getDate() - this.settings.keepDays + 1);
    const first = dayOf(from);
    for (const n of files) if (n < first) rmSync(join(dir, n));
    const days = this.allDays(id);
    const kept = days.filter((d) => d.day >= first);
    if (kept.length !== days.length) writePrivate(join(dir, 'days.json'), JSON.stringify(kept));
  }

  /** The summary of every kept day, oldest first; none a wrong clock put into the future. */
  days(id: string): DaySummary[] {
    const tomorrow = dayOf(new Date(this.now() + 24 * 3600_000));
    return this.allDays(id).filter((d) => d.day <= tomorrow);
  }

  private allDays(id: string): DaySummary[] {
    this.get(id);
    try {
      return JSON.parse(readFileSync(join(this.dayDir(id), 'days.json'), 'utf8')) as DaySummary[];
    } catch {
      return [];
    }
  }

  /** The kept read of a day, as the collector printed it. */
  dayRead(id: string, day: string): Buffer {
    this.get(id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ServiceError('input');
    try {
      return gunzipSync(readFileSync(join(this.dayDir(id), `${day}.json.gz`)));
    } catch {
      throw new ServiceError('notFound');
    }
  }

  private save() {
    writePrivate(join(this.dataDir, 'servers.json'), `${JSON.stringify(this.list, null, 1)}\n`);
  }

  private get(id: string): Stored {
    const server = this.list.find((s) => s.id === id);
    if (!server) throw new ServiceError('notFound');
    return server;
  }

  has = (id: string): boolean => this.list.some((s) => s.id === id);

  /** What a backup of StrataProx has of the connections (restore.ts). */
  static in(dir: string): Stored[] {
    try {
      const read: unknown = JSON.parse(readFileSync(join(dir, 'servers.json'), 'utf8'));
      return Array.isArray(read) ? read.filter(isKept) : [];
    } catch {
      return [];
    }
  }
  private static nightsIn = (dir: string): string[] =>
    existsSync(dir) ? readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n)) : [];

  /** Here under another ID: its address is connected already. */
  sameAddress = (address: string): string | null =>
    this.list.find((s) => s.address === address)?.id ?? null;

  /** Kept nights of a connection that are in the backup and not here. */
  missingNights(dir: string, id: string): string[] {
    const here = new Set(Servers.nightsIn(this.dayDir(id)));
    return Servers.nightsIn(join(dir, 'reads', id)).filter((n) => !here.has(n));
  }

  /**
   * Takes a connection out of a backup. One that is here stays as it is, with the host key somebody
   * confirmed last, and only gets the nights it lacks.
   */
  takeBack(dir: string, theirs: Stored) {
    const { id } = theirs;
    if (!isKept(theirs)) throw new ServiceError('input');
    const from = join(dir, 'reads', id);
    const nights = this.missingNights(dir, id);
    const into = this.dayDir(id);
    if (nights.length > 0) mkdirSync(into, { recursive: true, mode: 0o700 });
    for (const n of nights) writeBinaryPrivate(join(into, n), readFileSync(join(from, n)));
    const days = (at: string): DaySummary[] => {
      try {
        const read: unknown = JSON.parse(readFileSync(join(at, 'days.json'), 'utf8'));
        return Array.isArray(read) ? (read as DaySummary[]).filter((d) => typeof d?.day === 'string') : []; // prettier-ignore
      } catch {
        return [];
      }
    };
    if (nights.length > 0) {
      // Of the same day, what is here counts.
      const all = new Map([...days(from), ...days(into)].map((d) => [d.day, d]));
      const sorted = [...all.values()].sort((a, b) => a.day.localeCompare(b.day));
      writePrivate(join(into, 'days.json'), JSON.stringify(sorted));
    }
    if (this.has(id)) return;
    const read = join(dir, 'reads', `${id}.json`);
    if (existsSync(read)) writePrivate(this.path(id), readFileSync(read, 'utf8'));
    this.list = [...this.list, theirs];
    this.save();
    this.log(`Connection taken from a backup: ${theirs.address}`);
  }

  /** The key that reads the servers: that of the backup, as long as nothing is connected here. */
  takeKey(dir: string) {
    if (this.list.length > 0) throw new ServiceError('exists');
    // The public one last: without it the pair is made anew.
    rmSync(join(this.dataDir, 'read_key.pub'), { force: true });
    for (const n of ['read_key', 'read_key.pub'])
      writePrivate(join(this.dataDir, n), readFileSync(join(dir, n), 'utf8'));
  }
  private path = (id: string) => join(this.dataDir, 'reads', `${id}.json`);

  state(): ServiceState {
    return {
      key: readKey(this.dataDir),
      schedule: { at: this.settings.at, keepDays: this.settings.keepDays },
      zone: currentZone(),
      servers: this.list.map((s) => ({
        ...{ id: s.id, address: s.address, last: s.last, error: s.error },
        fingerprint: s.hostKey && fingerprintOf(s.hostKey),
        reading: this.running.has(s.id),
        ...(this.stopped.has(s.id) ? { stopped: this.stopped.get(s.id)! } : {}),
        outdated: s.collector !== '' && s.collector !== lineOf(s),
        ...(s.manual ? {} : { script: standingOf(s) }),
        ...(s.machine ? { machine: s.machine } : {}),
        ...(s.nas ? { nas: s.nas } : {}),
        ...(s.firewall ? { firewall: s.firewall } : {}),
        ...(s.ipfire ? { ipfire: s.ipfire } : {}),
        ...(s.system ? { system: s.system } : {}),
        ...(s.manual ? { manual: s.manual } : {}),
        ...(s.signIn ? { signIn: s.signIn } : {}),
      })),
    };
  }

  /** The confirmed host key of a server that is read here, if it is one. */
  hostKeyOf(address: string): string | undefined {
    const at = splitAddress(address);
    const name = at && (at.port === 22 ? at.host : `${at.host}:${at.port}`);
    return this.list.find((s) => s.address === name)?.hostKey;
  }

  async scan(address: string): Promise<{ hostKey: string; fingerprint: string }> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    const hostKey = await scanHostKey(at.host, at.port);
    if (!hostKey) throw new ServiceError('noAnswer');
    return { hostKey, fingerprint: fingerprintOf(hostKey) };
  }

  /** `hostKey` is the one whose fingerprint was compared. */
  add(
    address: string,
    hostKey: string,
    kind: '' | 'machine' | 'nas' | 'firewall' | 'ipfire' = '',
    user = '',
  ): string {
    if (user && !isAccount(user)) throw new ServiceError('input');
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(hostKey)) throw new ServiceError('input');
    const name = at.port === 22 ? at.host : `${at.host}:${at.port}`;
    if (this.list.some((s) => s.address === name)) throw new ServiceError('known');
    if (this.list.length >= MAX_SERVERS) throw new ServiceError('input');
    const id = randomBytes(8).toString('hex');
    this.list.push({
      ...{ id, address: name, hostKey, collector: '', last: null, error: null },
      ...(kind ? { machine: true as const } : {}),
      ...(kind === 'nas' ? { nas: true as const, signIn: user || 'admin' } : {}),
      ...(kind === 'firewall' ? { firewall: true as const, signIn: user || 'strataprox' } : {}),
      ...(kind === 'ipfire'
        ? { firewall: true as const, ipfire: true as const, signIn: 'root' }
        : {}),
    });
    this.save();
    this.log(`Server added: ${name}`);
    return id;
  }

  /**
   * Lets StrataProx read a server from now on: signs in once with the root password and runs the
   * same block that can be run there by hand. It leaves the collector and a key that starts only
   * that. The password is used for this one connection and kept nowhere. A server that is known
   * keeps its ID and its kept days, also with another host key: `hostKey` is the compared one.
   *
   * With `user` it is a Linux machine that is no Proxmox server, and `user` signs in there. On a
   * NAS the key stays with this account, and shows nothing but versions.
   */
  async connect(
    address: string,
    hostKey: string,
    password: string,
    user?: string,
    nas = false,
    ipfire = false,
  ): Promise<{ id: string } | { output: string }> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(hostKey) || (user !== undefined && !isAccount(user)))
      throw new ServiceError('input');
    const name = at.port === 22 ? at.host : `${at.host}:${at.port}`;
    const before = this.list.find((s) => s.address === name);
    // A server of the cluster does not become a machine beside it, or the other way round.
    if (
      before &&
      (!!before.machine !== (user !== undefined) ||
        !!before.nas !== nas ||
        !!before.firewall !== ipfire ||
        !!before.ipfire !== ipfire)
    )
      throw new ServiceError('known');
    const key = readKey(this.dataDir);
    const script =
      user === undefined
        ? readerScript(key)
        : ipfire
          ? ipFireSetup(key)
          : nas
            ? nasSetup(key)
            : machineSetup(key);
    const r = await this.block({ address: name, hostKey }, password, script, user, nas || ipfire);
    if ('output' in r) return r;
    this.log(`Allowed to read ${name}, with its password`);
    const kind = user === undefined ? '' : ipfire ? 'ipfire' : nas ? 'nas' : 'machine';
    const known = this.letIn(name, hostKey, kind);
    if (user !== undefined) {
      known.signIn = user;
      this.save();
    }
    return { id: known.id };
  }

  /** The block that lets StrataProx read a Proxmox server. */
  readerBlock = (): string => readerScript(readKey(this.dataDir));

  /** Notes a server that has the key now, with the host key it was reached with. */
  letIn(address: string, hostKey: string, kind: Parameters<Servers['add']>[2] = ''): Stored {
    const at = splitAddress(address);
    const name = at && at.port !== 22 ? `${at.host}:${at.port}` : (at?.host ?? address);
    const known =
      this.list.find((s) => s.address === name) ?? this.get(this.add(name, hostKey, kind));
    known.hostKey = hostKey;
    known.error = null;
    // Unknown until the next read, and no longer the old one.
    known.collector = '';
    this.save();
    return known;
  }

  /** The same for a server that is connected, with the host key confirmed before. */
  reconnect(id: string, password: string, user = '') {
    const { address, hostKey, machine, nas, firewall, ipfire, signIn } = this.get(id);
    // It writes the keys anew from its own settings, so only its own page can change them.
    if (firewall && !ipfire) throw new ServiceError('input');
    const as = machine && (user || signIn || 'root');
    return this.connect(address, hostKey, password, as, nas, ipfire);
  }

  /** Takes the key and the collector off the server, then forgets it. */
  async disconnect(
    id: string,
    password: string,
    user = '',
  ): Promise<{ ok: true } | { output: string }> {
    const server = this.get(id);
    if ((server.firewall && !server.ipfire) || (user && !isAccount(user)))
      throw new ServiceError('input');
    const r = server.machine
      ? await this.block(
          ...([
            server,
            password,
            server.ipfire ? ipFireRemoval() : server.nas ? nasRemoval() : machineRemoval(),
          ] as const),
          // On a NAS the key lies with the account that reads.
          ...([
            (!server.nas && !server.ipfire && user) || server.signIn || 'root',
            server.nas || server.ipfire,
          ] as const),
        )
      : await this.block(server, password, readerRemoval());
    if ('output' in r) return r;
    this.remove(id);
    return { ok: true };
  }

  /** Runs a script of StrataProx as root, signing in with the password. */
  private async block(
    { address, hostKey }: Pick<Stored, 'address' | 'hostKey'>,
    password: string,
    script: string,
    /** Of a Linux machine: who signs in there. */
    machine?: string,
    nas = false,
  ): Promise<{ ok: true } | { output: string }> {
    if (password === '' || password.length > 1024 || /[\0\r\n]/.test(password))
      throw new ServiceError('input');
    const { host, port } = splitAddress(address)!;
    const key = `block ${address}`;
    if (this.running.has(key)) throw new ServiceError('busy');
    const stop = new AbortController();
    this.running.set(key, stop);
    const ended = this.activity?.begin({ kind: 'connect', name: address });
    let ok = false;
    try {
      const target = { id: 'connect', host, port, hostKey, user: machine ?? this.user };
      const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(120_000)]);
      const r = await runWithPassword(
        ...([this.dataDir, target, password, script, signal] as const),
        ...([undefined, undefined, machine === undefined ? '' : nas ? 'account' : 'root'] as const),
      );
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      if (r.failure?.kind === 'hostKey') throw new ServiceError('otherHostKey');
      if (r.failure?.kind === 'unreachable') throw new ServiceError('noAnswer');
      const no = machine && /^strataprox-no (\w+)$/m.exec(r.output)?.[1];
      if (no === 'proxmox') throw new ServiceError('proxmox');
      if (no === 'login') throw new ServiceError('rootLogin');
      if (no === 'ipfire') throw new ServiceError('noIpFire');
      if (no === 'nas') throw new ServiceError('noNas');
      if (no === 'truenas') throw new ServiceError('trueNas');
      if (no === 'home') throw new ServiceError('noHome');
      if (no === 'homeOpen') throw new ServiceError('homeOpen');
      if (no || (machine && r.code !== 0 && NO_SUDO.test(r.output)))
        throw new ServiceError('noSudo');
      ok = r.code === 0;
      return ok ? { ok: true } : { output: r.output };
    } finally {
      ended?.(ok ? 'done' : 'failed');
      this.running.delete(key);
    }
  }

  /**
   * A NAS or a firewall without a way in: what stands on its own page is typed in, and compared every night like
   * any other. The same for one that is there, after an update.
   */
  enterNas(id: string, name: string, system: string, version: string): string {
    const firewall = firewallByHand(system, version);
    const nas = nasByHand(system, version);
    if (!firewall && !nas) throw new ServiceError('version');
    const before = id ? this.get(id) : null;
    if (before && !before.manual) throw new ServiceError('input');
    const address = before?.address ?? name.trim();
    if (!/^[\p{L}\d](?:[\p{L}\d ._-]{0,61}[\p{L}\d])?$/u.test(address))
      throw new ServiceError('input');
    if (!before && this.list.some((s) => s.address === address)) throw new ServiceError('known');
    if (!before && this.list.length >= MAX_SERVERS) throw new ServiceError('input');
    const at = new Date(this.now()).toISOString();
    const entry: Stored = before ?? {
      ...{ id: randomBytes(8).toString('hex'), address, hostKey: '', collector: '', error: null },
      ...{ last: null, machine: true, manual: true },
    };
    // Somebody can have replaced one with the other.
    delete entry.nas;
    delete entry.firewall;
    entry.system = system;
    if (firewall) entry.firewall = true;
    else entry.nas = true;
    writePrivate(
      this.path(entry.id),
      JSON.stringify(firewall ? firewallRoot(address, firewall, at) : nasRoot(address, nas!, at)),
    );
    entry.last = { at, name: address, servers: 1, failed: 0 };
    if (!before) this.list.push(entry);
    this.save();
    this.log(`${firewall ? 'Firewall' : 'NAS'} entered: ${address}`);
    this.onRead(entry.id, '');
    return entry.id;
  }

  remove(id: string) {
    const { address } = this.get(id);
    this.running.get(id)?.abort();
    this.list = this.list.filter((s) => s.id !== id);
    this.save();
    rmSync(this.path(id), { force: true });
    rmSync(this.dayDir(id), { recursive: true, force: true });
    this.log(`Server removed: ${address}`);
  }

  /**
   * Reads a whole cluster once from one of its servers, signing in with the root password: the
   * collector reads the others over the cluster's own SSH. Nothing stays on the servers, and the
   * password is used for this one connection and kept nowhere. `hostKey` is the compared one.
   */
  async readCluster(
    address: string,
    hostKey: string,
    password: string,
    /** Only how they are just now, which nobody keeps. */
    look = false,
  ): Promise<{ text: string } | { output: string }> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(hostKey) || password === '' || password.length > 1024)
      throw new ServiceError('input');
    const key = `${look ? 'look' : 'cluster'} ${at.host}:${at.port}`;
    if (this.running.has(key)) throw new ServiceError('busy');
    const stop = new AbortController();
    this.running.set(key, stop);
    const name = at.port === 22 ? at.host : `${at.host}:${at.port}`;
    const ended = look ? undefined : this.activity?.begin({ kind: 'readOnce', name });
    let ok = false;
    try {
      const target = { id: 'cluster', host: at.host, port: at.port, hostKey, user: this.user };
      const r = await runWithPassword(
        this.dataDir,
        target,
        password,
        COLLECTOR_SCRIPT,
        stop.signal,
        look ? '--look-all' : '--cluster --stdout',
        ...([undefined, undefined, undefined, true] as const),
      );
      if (stop.signal.aborted) {
        this.log(`Read of ${name} stopped`);
        ended?.('stopped');
        throw new ServiceError('stopped');
      }
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      if (r.failure?.kind === 'hostKey' || r.failure?.kind === 'unreachable')
        throw new ServiceError('noAnswer');
      this.log(
        `Cluster ${look ? 'looked at' : 'read'} with password: ${name}${r.code === 0 ? '' : ' (failed)'}`,
      );
      ok = r.code === 0 && r.stdout.trim() !== '';
      return ok ? { text: r.stdout } : { output: r.output };
    } finally {
      ended?.(ok ? 'done' : 'failed');
      this.running.delete(key);
    }
  }

  /**
   * How the servers behind a connection are just now (engine/lookNow.ts), within seconds. It keeps
   * nothing, and may run beside a read. `outdated`: the key there starts an older collector.
   */
  async look(
    id: string,
  ): Promise<{ text: string } | { failed: ReadErrorKind | 'outdated'; detail: string }> {
    const server = this.get(id);
    if (server.machine || server.manual || server.last?.backup) throw new ServiceError('input');
    const { host, port } = splitAddress(server.address)!;
    const r = await lookAtServer(this.dataDir, {
      ...{ id, host, port, hostKey: server.hostKey, user: this.user },
    });
    if ('text' in r) return { text: r.text };
    if (/^A look is running/.test(r.detail)) throw new ServiceError('busy');
    const old = r.detail === 'This key can only read.';
    this.log(`Look at ${server.address}: ${old ? 'outdated' : `${r.kind} ${r.detail}`}`.trim());
    return { failed: old ? 'outdated' : r.kind, detail: old ? '' : r.detail };
  }

  /** Starts a read; `state()` tells when it is over. */
  read(id: string, peers: string[]): Promise<void> {
    const server = this.get(id);
    if (peers.length > 500 || peers.some((p) => !/^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?$/.test(p)))
      throw new ServiceError('input');
    if (this.running.has(id)) throw new ServiceError('busy');
    // Somebody typed it in; there is nothing to read.
    if (server.manual) return Promise.resolve();
    const stop = new AbortController();
    this.running.set(id, stop);
    this.stopped.delete(id);
    const ended = this.activity?.begin({
      ...{ kind: 'read', server: id, name: server.last?.name || server.address },
      of: server.machine ? 'device' : server.last?.backup ? 'backup' : 'cluster',
    });
    server.peers = peers;
    const { host, port } = splitAddress(server.address)!;
    readKey(this.dataDir);
    const target = {
      ...{ id, host, port, hostKey: server.hostKey },
      user: ((server.nas || server.firewall) && server.signIn) || this.user,
    };
    return this.whenFree(() => readServer(this.dataDir, target, peers, stop.signal), stop.signal)
      .then((r) => {
        // Removed in the meantime.
        if (!this.list.includes(server)) return ended?.(null);
        const at = new Date(this.now()).toISOString();
        if (stop.signal.aborted && !('text' in r)) {
          // No failure: what was read last stays, and so does what was wrong before.
          this.stopped.set(id, at);
          this.log(`Read ${server.address}: stopped`);
          return ended?.('stopped');
        }
        const text =
          'text' in r
            ? server.machine
              ? JSON.stringify(
                  server.nas || server.firewall
                    ? (server.nas ? nasRead : firewallRead)(r.text, server.address, at)
                    : machineRead(r.text, at),
                )
              : r.text
            : '';
        const found = 'text' in r ? describe(text) : null;
        if ('text' in r && found) {
          writePrivate(this.path(id), text);
          // The history is about the servers of the cluster.
          if (!server.machine) this.keepDay(id, text, new Date(this.now()));
          try {
            this.onRead(id, text);
          } catch (e) {
            this.log(`Read ${server.address}: not put into its projects: ${String(e)}`);
          }
          server.last = { at, ...found };
          server.error = null;
          ended?.('done', '', {
            name: found.name || server.address,
            ...(found.backup ? { of: 'backup' as const } : {}),
          });
          server.collector = server.firewall || server.nas ? lineOf(server) : r.collector;
          server.starter = r.starter;
          this.log(`Read ${server.address}: ${found.servers} servers, ${found.failed} failed`);
        } else {
          server.error =
            'text' in r ? { at, kind: 'data', detail: '' } : { at, kind: r.kind, detail: r.detail };
          ended?.('failed', server.error.detail || server.error.kind);
          this.log(`Read ${server.address}: ${server.error.kind} ${server.error.detail}`.trim());
        }
        this.save();
      })
      .catch((e: unknown) => {
        ended?.('failed', String(e));
        this.log(`Read ${server.address}: ${String(e)}`);
      })
      .finally(() => this.running.delete(id));
  }

  /**
   * One that was stopped, or that a restart of StrataProx cut off, can go on there for a moment. That
   * is nobody's mistake, so the next one waits for it.
   */
  private async whenFree(
    once: () => ReturnType<typeof readServer>,
    signal: AbortSignal,
  ): ReturnType<typeof readServer> {
    for (const until = Date.now() + this.patience; ;) {
      const r = await once();
      const taken = 'detail' in r && r.detail.startsWith('A read is running already');
      if (!taken || signal.aborted || Date.now() > until) return r;
      await sleep(this.pause, undefined, { signal }).catch(() => undefined);
      if (signal.aborted) return r;
    }
  }

  /** Whether there was one to stop: it can have ended a moment ago, which is as good. */
  stopRead(id: string): boolean {
    this.get(id);
    const running = this.running.get(id);
    running?.abort();
    return running !== undefined;
  }
  /** The same for a cluster that is read with its password. */
  stopCluster(address: string): boolean {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    const running = this.running.get(`cluster ${at.host}:${at.port}`);
    running?.abort();
    return running !== undefined;
  }

  /** The newest good read, as the collector printed it. */
  newest(id: string): Buffer {
    if (!this.get(id).last) throw new ServiceError('notFound');
    return readFileSync(this.path(id));
  }

  /** Ends running reads when the service stops. */
  stop() {
    for (const r of this.running.values()) r.abort();
  }
}
