import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { backAgainScript, ROUND_BLOCKED, ROUND_GONE, roundScript, type RoundTask } from '../src/engine/roundScript.ts'; // prettier-ignore
import { checkPeers } from '../src/engine/verifyServers.ts';
import type { Locale } from '../src/i18n/types.ts';
import { splitAddress, type RoundJob } from '../src/lib/serviceTypes.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import type { Activity } from './activity.ts';
import type { KnownHosts } from './knownHosts.ts';
import { ServiceError } from './servers.ts';
import { isHostKey, runWithPassword, type PasswordRun } from './ssh.ts';

/**
 * Runs the steps of the rounds through a running cluster: updates, new names for the network
 * cards, and the test of a restore (engine/roundScript.ts). As with a new guest, no key stays on
 * the servers for it: it signs in with the root password, which is used for this step and kept
 * nowhere. The script is made here from the project. A step runs on the server by itself, so when
 * the connection breaks, StrataProx finds it again.
 */

const MAX_OUTPUT = 200_000;
/** Disks that move along can take hours. */
const STEP_MS = 12 * 3600_000;
/** Longer than a server that finds no network needs to take its old names back and start again. */
const BACK_MS = 20 * 60_000;
/** Then a server without a majority is read all the same: the page says what is wrong. */
const QUORUM_MS = 3 * 60_000;
const AGAIN = 30;

export interface RoundRun extends RoundTask {
  project: string;
  address: string;
  hostKey: string;
  password: string;
  locale: Locale;
}
interface Options {
  /** Only for the tests. */
  user?: string;
  now?: () => number;
  /** Between two tries to reach a server. */
  pause?: number;
}

export class RoundRunner {
  activity: Activity | null = null;
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly hosts: Pick<KnownHosts, 'confirm'>;
  private readonly options: Options;
  /** By project: the last step, until the service restarts. */
  private readonly jobs = new Map<string, RoundJob & { readText: string }>();
  private readonly running = new Map<string, AbortController>();

  constructor(
    dataDir: string,
    log: (line: string) => void,
    hosts: Pick<KnownHosts, 'confirm'>,
    options: Options = {},
  ) {
    this.dir = join(dataDir, 'rounds');
    this.log = log;
    this.hosts = hosts;
    this.options = options;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  state(project: string): RoundJob | null {
    const job = this.jobs.get(project);
    if (!job) return null;
    const told: Partial<typeof job> = { ...job };
    delete told.readText;
    return told as RoundJob;
  }

  /** The servers after a restart, as the collector printed them. */
  read(project: string): string {
    const job = this.jobs.get(project);
    if (!job?.read) throw new ServiceError('notFound');
    return job.readText;
  }

  /** Forgets a finished one. */
  forget(project: string) {
    if (!this.running.has(project)) this.jobs.delete(project);
  }

  /** Runs a step; `state()` follows it. */
  run(id: string, given: RoundRun): Promise<void> {
    const at = splitAddress(given.address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(given.hostKey) || given.password === '' || given.password.length > 1024)
      throw new ServiceError('input');
    if (this.running.has(id)) throw new ServiceError('busy');
    const parsed = parseProjectFile(given.project);
    if (!parsed.ok) throw new ServiceError('input');
    const { kind, step, server, guest } = given;
    const made = Object.hasOwn({ updates: 1, nics: 1, restore: 1 }, kind) && roundScript(parsed.project, { kind, step, server, ...(guest === undefined ? {} : { guest }) }, given.locale); // prettier-ignore
    if (!made) throw new ServiceError('input');
    const { host, script } = made;
    const clock = this.options.now ?? Date.now;
    const time = () => new Date(clock()).toISOString();
    const job: RoundJob & { readText: string } = {
      ...{ kind, step, server, host, phase: 'run', result: null, output: '' },
      ...(guest === undefined ? {} : { guest }),
      ...{ read: false, readText: '', startedAt: time() },
    };
    this.jobs.set(id, job);
    const stop = new AbortController();
    this.running.set(id, stop);
    const ended = this.activity?.begin({ kind: 'round', project: id, name: host, round: kind, does: step }); // prettier-ignore
    const target = {
      id: host,
      ...{ host: at.host, port: at.port, hostKey: given.hostKey },
      user: this.options.user ?? 'root',
    };
    const onServer = (text: string, args = '', onOutput?: (c: Buffer) => void) =>
      runWithPassword(this.dir, target, given.password, text, stop.signal, args, onOutput, '', STEP_MS); // prettier-ignore
    const pause = () =>
      new Promise<void>((r) => {
        const timer = setTimeout(r, this.options.pause ?? 10_000);
        stop.signal.addEventListener('abort', () => (clearTimeout(timer), r()), { once: true });
      });
    const show = (args: string) => {
      const decoder = new TextDecoder();
      let text = '';
      return onServer(script, args, (c) => {
        text += decoder.decode(c, { stream: true });
        // Found again it begins at its start: what is shown changes only once there is as much.
        if (text.length >= job.output.length || args === '') job.output = text.slice(-MAX_OUTPUT);
      });
    };

    const work = async (): Promise<Exclude<RoundJob['result'], null>> => {
      let r = await show('');
      let result = resultOf(r);
      if (result !== 'noAnswer') this.hosts.confirm(`${at.host}:${at.port}`, given.hostKey);
      if (step !== 'restart') {
        for (let i = 0; result === 'lost' && i < AGAIN && !stop.signal.aborted; i++) {
          await pause();
          r = await show('--follow');
          result = r.code === ROUND_GONE ? 'failed' : resultOf(r);
          if (result === 'noAnswer') result = 'lost';
        }
        return result;
      }
      const boot = /^strataprox-boot ([0-9a-f-]{36})$/m.exec(r.stdout)?.[1];
      if (result !== 'ok') return result;
      if (!boot) return 'failed';
      job.output = job.output.replace(/^strataprox-boot .*\n?/m, '');
      job.phase = 'wait';
      const { config } = parsed.project;
      const cluster = config.cluster.deployment === 'cluster' && allNodes(config).length > 1;
      const again = backAgainScript(host, boot, cluster);
      const from = clock();
      let since: number | null = null;
      for (;;) {
        await pause();
        if (stop.signal.aborted || clock() - from > BACK_MS) return 'notBack';
        const { code } = await onServer(again);
        if (code === 0) break;
        // It runs, but without the majority of the cluster.
        if (code !== 8) continue;
        since ??= clock();
        if (clock() - since > QUORUM_MS) break;
      }
      job.phase = 'read';
      const peers = checkPeers(config, planNetwork(config)).join(',');
      const args = [
        ...(cluster ? ['--cluster'] : []),
        '--stdout',
        ...(/^[0-9.:,]+$/.test(peers) ? ['--peers', peers] : []),
      ];
      const read = await onServer(COLLECTOR_SCRIPT, args.join(' '));
      if (read.code === 0 && read.stdout.trim()) {
        job.readText = read.stdout;
        job.read = true;
      }
      return 'ok';
    };
    return work()
      .catch((e: unknown) => {
        this.log(`${kind}, ${step} on ${host}: ${String(e)}`);
        return 'failed' as const;
      })
      .then((result) => {
        job.endedAt = time();
        job.result = result;
        this.log(`${kind}, ${step} on ${host}: ${result}`);
        ended?.(result === 'ok' ? 'done' : 'failed', result === 'ok' ? '' : result);
      })
      .finally(() => this.running.delete(id));
  }

  /** The service ends: what a server is doing goes on there. */
  close() {
    for (const r of this.running.values()) r.abort();
  }
}

function resultOf(r: PasswordRun): Exclude<RoundJob['result'], null | 'notBack'> {
  if (r.code === 0) return 'ok';
  if (r.failure?.kind === 'denied') return 'password';
  if (r.failure?.kind === 'hostKey') return 'noAnswer';
  if (r.code === ROUND_BLOCKED) return 'blocked';
  // Nothing printed yet: it never got to the server.
  if (r.code === null || r.failure?.kind === 'unreachable')
    return /^== /m.test(r.stdout) ? 'lost' : 'noAnswer';
  return 'failed';
}
