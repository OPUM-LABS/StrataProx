// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { applyRead } from '../src/engine/applyRead.ts';
import { judgeUpdated } from '../src/engine/updateRound.ts';
import { runningState } from '../src/lib/operation.ts';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { backAgainScript, NO_BOOT, NOTHING_MARK, RESTART_MARK, ROUND_BLOCKED, ROUND_GONE, roundScript, serverSteps, type RoundTask } from '../src/engine/roundScript.ts'; // prettier-ignore
import { checkPeers } from '../src/engine/verifyServers.ts';
import type { Locale } from '../src/i18n/types.ts';
import {
  ROUND_STEPS,
  splitAddress,
  type RoundJob,
  type RoundStep,
} from '../src/lib/serviceTypes.ts';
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
const MARK = new RegExp(`^${RESTART_MARK} (yes|no)\n?`, 'm');
const MARKS = new RegExp(`^(${RESTART_MARK} (yes|no)|${NOTHING_MARK})\n?`, 'gm');
/** So long everything may need to be well again after a restart. */
const SETTLE_MS = 15 * 60_000;
/** After these the pages would say of the servers what was so before. */
const TOLD_BY_READ: readonly RoundStep[] = ['lists', 'save', 'cover', 'empty', 'back', 'noout-off'];
/** It answers, but its read says nothing of it: that does not get better by waiting. */
const UNREAD_MS = 60_000;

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

type Kept = RoundJob & { readText: string };

export class RoundRunner {
  activity: Activity | null = null;
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly hosts: Pick<KnownHosts, 'confirm'>;
  private readonly options: Options;
  /**
   * By project: the last step of each kind, until the service restarts. A backup on the way does not
   * wipe out what a restore test or a round of updates is waiting for. The newest one is the last.
   */
  private readonly jobs = new Map<string, Kept[]>();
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

  /** What runs, whatever it is, as nothing else can begin meanwhile; else the last one of these kinds. */
  private jobOf(project: string, kinds?: readonly string[]): Kept | undefined {
    const all = this.jobs.get(project) ?? [];
    const last = all.at(-1);
    return last?.result === null ? last : all.findLast((j) => !kinds || kinds.includes(j.kind));
  }

  state(project: string, kinds?: readonly string[]): RoundJob | null {
    const job = this.jobOf(project, kinds);
    if (!job) return null;
    const told: Partial<typeof job> = { ...job };
    delete told.readText;
    return told as RoundJob;
  }

  /** The servers after a restart, as the collector printed them. */
  read(project: string, kinds?: readonly string[]): string {
    const job = this.jobOf(project, kinds);
    if (!job?.read) throw new ServiceError('notFound');
    return job.readText;
  }

  /** Forgets a finished one. */
  forget(project: string, kinds?: readonly string[]) {
    const job = this.jobOf(project, kinds);
    if (job && job.result !== null)
      this.jobs.set(project, this.jobs.get(project)!.filter((j) => j !== job)); // prettier-ignore
  }

  /** Waits no longer until a server is well: what is done stays done. */
  stopWaiting(project: string) {
    if (this.jobOf(project)?.phase === 'settle') this.running.get(project)?.abort();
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
    const { kind, step, server, guest, guests } = given;
    const { project } = parsed;
    const scriptOf = (one: RoundStep) => roundScript(project, { kind, step: one, server, ...(guest === undefined ? {} : { guest }), ...(guests ? { guests } : {}) }, given.locale); // prettier-ignore
    const steps = kind === 'updates' && step === 'server' ? serverSteps(project, server) : null;
    const made = Object.hasOwn(ROUND_STEPS, kind) && scriptOf(steps ? 'update' : step);
    if (!made) throw new ServiceError('input');
    const { host } = made;
    const clock = this.options.now ?? Date.now;
    const time = () => new Date(clock()).toISOString();
    const job: RoundJob & { readText: string } = {
      ...{ kind, step, server, host, phase: 'run', result: null, output: '' },
      ...(guest === undefined ? {} : { guest }),
      ...{ read: false, readText: '', startedAt: time() },
    };
    this.jobs.set(id, [...(this.jobs.get(id) ?? []).filter((j) => j.kind !== kind), job]);
    const stop = new AbortController();
    this.running.set(id, stop);
    // Whom it is about, for the list of what was done: the server alone says little there.
    const test = kind === 'restore' ? project.restoreTests?.open : undefined;
    const who = guests?.map((g) => project.guests.find((x) => x.id === g)?.name || String(g)).slice(0, 5).join(', '); // prettier-ignore
    const about = test ? { guest: test.guest, about: test.name } : {};
    const ended = this.activity?.begin({ kind: 'round', project: id, name: step === 'cover' && who ? who : host, ...about, round: kind, does: step, ...(guest === undefined ? {} : { guest, about: project.guests.find((g) => g.id === guest)?.name ?? '' }) }); // prettier-ignore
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
    /** What the steps before this one printed. */
    let printed = '';
    const show = (script: string, args: string) => {
      const decoder = new TextDecoder();
      let text = printed;
      return onServer(script, args, (c) => {
        text += decoder.decode(c, { stream: true });
        // Found again it begins at its start: what is shown changes only once there is as much.
        if (text.length >= job.output.length || args === '') job.output = text.slice(-MAX_OUTPUT);
      });
    };

    const { config } = project;
    const cluster = config.cluster.deployment === 'cluster' && allNodes(config).length > 1;
    /** Waits until the server is well, then reads all of them; false = it did not come back. */
    const readAgain = async (boot: string): Promise<boolean> => {
      const again = backAgainScript(host, boot, cluster);
      const from = clock();
      let since: number | null = null;
      for (;;) {
        const { code } = await onServer(again);
        if (code === 0) break;
        // It runs, but without the majority of the cluster.
        if (code === 8) {
          since ??= clock();
          if (clock() - since > QUORUM_MS) break;
        }
        await pause();
        if (stop.signal.aborted || clock() - from > BACK_MS) return false;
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
      return true;
    };

    type Result = Exclude<RoundJob['result'], null>;
    const runOne = async (one: RoundStep): Promise<Result> => {
      const script = scriptOf(one)?.script;
      if (!script) return 'failed';
      job.phase = 'run';
      let r = await show(script, '');
      let result = resultOf(r);
      if (result !== 'noAnswer') this.hosts.confirm(`${at.host}:${at.port}`, given.hostKey);
      if (one !== 'restart') {
        for (let i = 0; result === 'lost' && i < AGAIN && !stop.signal.aborted; i++) {
          await pause();
          r = await show(script, '--follow');
          result = r.code === ROUND_GONE ? 'failed' : resultOf(r);
          if (result === 'noAnswer') result = 'lost';
        }
        if (one === 'update' && result === 'ok') {
          const told = MARK.exec(r.stdout)?.[1];
          if (told) job.restart = told === 'yes';
          job.nothing = r.stdout.includes(NOTHING_MARK);
          job.output = job.output.replace(MARKS, '');
        }
        return result;
      }
      const boot = /^strataprox-boot ([0-9a-f-]{36})$/m.exec(r.stdout)?.[1];
      if (result !== 'ok') return result;
      if (!boot) return 'failed';
      job.output = job.output.replace(/^strataprox-boot .*\n?/m, '');
      job.phase = 'wait';
      await pause();
      return (await readAgain(boot)) ? 'ok' : 'notBack';
    };

    /** Reads until all is well: links and the disks of Ceph need a moment after a restart. */
    const check = async (fresh: boolean): Promise<Result> => {
      const from = clock();
      for (let read = fresh; ; read = false) {
        if (!read && !(await readAgain(NO_BOOT))) return stop.signal.aborted ? 'unwell' : 'notBack';
        const now = applyRead(project, job.readText) ?? project;
        const state = runningState(now);
        const { well, settles, unread, waits } = judgeUpdated(state, project, server, project.updateRound!, given.locale); // prettier-ignore
        job.waits = waits;
        if (well) return 'ok';
        const long = clock() - from > (unread ? UNREAD_MS : SETTLE_MS);
        if (!settles || stop.signal.aborted || long) return 'unwell';
        job.phase = 'settle';
        await pause();
      }
    };

    /** One server from its first part to its last. It stops at whatever does not go through. */
    const whole = async (all: readonly (RoundStep | 'check')[]): Promise<Result> => {
      for (const one of all) {
        // Not needed: the updates brought no new kernel.
        if (one === 'restart' && job.restart === false) continue;
        job.at = one;
        const result = one === 'check' ? await check(job.read) : await runOne(one);
        if (result !== 'ok') return result;
        if (one !== 'check') printed = job.output === '' ? '' : `${job.output.trimEnd()}\n\n`;
      }
      // Its guests are back and Ceph is as before: the page is to show that, not how it was meanwhile.
      await readAgain(NO_BOOT);
      return 'ok';
    };

    const work = async (): Promise<Result> => {
      if (steps) return whole(steps);
      const result = await runOne(step);
      // Nothing is left to do on it: whether it is well, the servers can tell at once. When they
      // do not, it went through all the same, and the page offers to read.
      const tells = TOLD_BY_READ.includes(step) || (step === 'update' && job.restart === false);
      if (result === 'ok' && tells) await readAgain(NO_BOOT);
      return result;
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

function resultOf(r: PasswordRun): Exclude<RoundJob['result'], null | 'notBack' | 'unwell'> {
  if (r.code === 0) return 'ok';
  if (r.failure?.kind === 'denied') return 'password';
  if (r.failure?.kind === 'hostKey') return 'noAnswer';
  if (r.code === ROUND_BLOCKED) return 'blocked';
  // Nothing printed yet: it never got to the server.
  if (r.code === null || r.failure?.kind === 'unreachable')
    return /^== /m.test(r.stdout) ? 'lost' : 'noAnswer';
  return 'failed';
}
