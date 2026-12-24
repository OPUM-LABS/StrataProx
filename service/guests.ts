import type { Activity } from './activity.ts';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { createMissing, createServers, renderCreateScript } from '../src/engine/guestCreate.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { checkPeers } from '../src/engine/verifyServers.ts';
import type { Locale } from '../src/i18n/types.ts';
import { splitAddress, type GuestJob, type GuestScan } from '../src/lib/serviceTypes.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { writePrivate } from './privateFile.ts';
import { ServiceError, type Servers } from './servers.ts';
import { fingerprintOf, isHostKey, runWithPassword, scanHostKey, type PasswordRun } from './ssh.ts';

/**
 * Creates the VMs and containers of a project on its servers (PLAN.md, VMs & containers round
 * 3). No key stays on a running cluster for it: each time it signs in with the root password,
 * which is used for these connections and kept nowhere. The script is made here from the
 * project, and only what a preview has just shown may be run.
 */

/** After this time the servers can look different from what the preview found. */
const PREVIEW_MS = 30 * 60_000;
const MAX_OUTPUT = 200_000;
/** The script's exit code when a check stops it. */
const BLOCKED = 3;

export interface GuestRun {
  project: string;
  guest: number;
  server: number;
  address: string;
  hostKey: string;
  password: string;
  locale: Locale;
  apply: boolean;
}
interface Job extends GuestJob {
  /** Of the script and of where it goes. */
  hash: string;
  shownAt: number;
  readText: string;
}
interface Options {
  /** Their host keys are confirmed already. */
  servers?: Pick<Servers, 'hostKeyOf'>;
  /** The rest only for the tests. */
  user?: string;
  now?: () => number;
}

export class GuestCreator {
  /** Where it says what it does; none in most tests. */
  activity: Activity | null = null;
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly options: Options;
  /** By project: the last one, until the service restarts. */
  private readonly jobs = new Map<string, Job>();
  private readonly running = new Map<string, AbortController>();
  /** Confirmed host keys, by address. */
  private readonly known: Map<string, string>;

  constructor(dataDir: string, log: (line: string) => void, options: Options = {}) {
    this.dir = join(dataDir, 'guests');
    this.log = log;
    this.options = options;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    let known: Record<string, string> = {};
    try {
      known = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, string>;
    } catch {
      // None confirmed yet.
    }
    this.known = new Map(Object.entries(known));
  }

  private get file() {
    return join(this.dir, 'hosts.json');
  }

  state(project: string): GuestJob | null {
    const job = this.jobs.get(project);
    if (!job) return null;
    const { guest, name, server, host, phase, result, output, read } = job;
    return { guest, name, server, host, phase, result, output, read };
  }

  /** What the servers looked like after the guest was created, as the collector printed it. */
  read(project: string): string {
    const job = this.jobs.get(project);
    if (!job?.read) throw new ServiceError('notFound');
    return job.readText;
  }

  /** Forgets a finished one. */
  forget(project: string) {
    if (!this.running.has(project)) this.jobs.delete(project);
  }

  async scan(address: string): Promise<GuestScan> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    const hostKey = await scanHostKey(at.host, at.port);
    if (!hostKey) throw new ServiceError('noAnswer');
    const before = [
      this.known.get(`${at.host}:${at.port}`),
      this.options.servers?.hostKeyOf(address),
    ].filter((k) => k !== undefined);
    const known = before.includes(hostKey);
    return {
      hostKey,
      fingerprint: fingerprintOf(hostKey),
      known,
      changed: !known && before.length > 0,
    };
  }

  /** Shows what it would run or, with `apply`, runs what was just shown; `state()` follows it. */
  run(id: string, given: GuestRun): Promise<void> {
    const at = splitAddress(given.address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(given.hostKey) || given.password === '' || given.password.length > 1024)
      throw new ServiceError('input');
    if (this.running.has(id)) throw new ServiceError('busy');
    const parsed = parseProjectFile(given.project);
    if (!parsed.ok) throw new ServiceError('input');
    const { config, servers = {}, guests = [] } = parsed.project;
    const guest = guests.find((g) => g.id === given.guest);
    if (!guest || guest.draft || guest.adopted || createMissing(guest, config, servers).length > 0)
      throw new ServiceError('input');
    const plan = planNetwork(config);
    const server = createServers(guest, config, plan, servers).find(
      (s) => s.index === given.server,
    );
    if (!server || !/^[A-Za-z0-9-]+$/.test(server.hostname)) throw new ServiceError('input');
    const script = renderCreateScript(guest, config, plan, servers, server.hostname, given.locale);
    const now = this.options.now ?? Date.now;
    const hash = createHash('sha256')
      .update(JSON.stringify([script, at, given.hostKey]))
      .digest('hex');
    const last = this.jobs.get(id);
    if (
      given.apply &&
      !(
        last?.phase === 'preview' &&
        last.result === 'ok' &&
        last.hash === hash &&
        now() - last.shownAt < PREVIEW_MS
      )
    )
      throw new ServiceError('dryFirst');

    const job: Job = {
      guest: guest.id,
      name: guest.name,
      server: server.index,
      host: server.hostname,
      phase: given.apply ? 'create' : 'preview',
      result: null,
      output: '',
      read: false,
      readText: '',
      hash,
      shownAt: now(),
    };
    this.jobs.set(id, job);
    const stop = new AbortController();
    this.running.set(id, stop);
    const ended = this.activity?.begin({
      ...{ kind: 'guest', project: id, guest: guest.id, name: guest.name },
      phase: given.apply ? 'create' : 'preview',
    });
    const target = {
      id: server.hostname,
      host: at.host,
      port: at.port,
      hostKey: given.hostKey,
      user: this.options.user ?? 'root',
    };
    const onServer = (text: string, args: string, onOutput?: (c: Buffer) => void) =>
      runWithPassword(this.dir, target, given.password, text, stop.signal, args, onOutput);
    const cluster = config.cluster.deployment === 'cluster' && allNodes(config).length > 1;
    const peers = checkPeers(config, plan).join(',');
    return (async () => {
      const decoder = new TextDecoder();
      const r = await onServer(script, given.apply ? '--apply' : '', (c) => {
        job.output = (job.output + decoder.decode(c, { stream: true })).slice(-MAX_OUTPUT);
      });
      const result = resultOf(r, given.apply);
      // It let ssh as far as the password, so it is the server with the compared key.
      if (result !== 'noAnswer') this.confirm(`${at.host}:${at.port}`, given.hostKey);
      this.log(
        `Guest ${guest.id} on ${server.hostname}: ${given.apply ? 'create' : 'preview'}: ${result}`,
      );
      if (given.apply && result === 'ok') {
        job.phase = 'read';
        const args = [
          ...(cluster ? ['--cluster'] : []),
          '--stdout',
          ...(/^[0-9.:,]+$/.test(peers) ? ['--peers', peers] : []),
        ];
        const read = await onServer(COLLECTOR_SCRIPT, args.join(' ')).catch(() => null);
        if (read?.code === 0 && read.stdout.trim()) {
          job.readText = read.stdout;
          job.read = true;
        }
      }
      job.result = result;
      // A preview that went well waits on its page; only what goes wrong is news.
      ended?.(
        result !== 'ok' ? 'failed' : given.apply ? 'done' : null,
        result === 'ok' ? '' : result,
      );
    })()
      .catch((e: unknown) => {
        job.result = 'failed';
        ended?.('failed', String(e));
        this.log(`Guest ${guest.id} on ${server.hostname}: ${String(e)}`);
      })
      .finally(() => this.running.delete(id));
  }

  /** Someone compared this key, or it is known, and the server has it. */
  private confirm(name: string, hostKey: string) {
    if (this.known.get(name) === hostKey) return;
    this.known.set(name, hostKey);
    writePrivate(this.file, `${JSON.stringify(Object.fromEntries(this.known), null, 1)}\n`);
  }

  /** The service ends: what a server is creating goes on there. */
  close() {
    for (const r of this.running.values()) r.abort();
  }
}

function resultOf(r: PasswordRun, apply: boolean): Exclude<GuestJob['result'], null> {
  if (r.code === 0) return 'ok';
  if (r.failure?.kind === 'denied') return 'password';
  if (r.failure?.kind === 'hostKey') return 'noAnswer';
  if (r.code === BLOCKED) return 'blocked';
  // Nothing printed yet: it never got to the server.
  if (r.code === null || r.failure?.kind === 'unreachable')
    return apply && /^== /m.test(r.output) ? 'lost' : 'noAnswer';
  return 'failed';
}
