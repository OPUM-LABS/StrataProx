// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { untilHangup } from '../src/engine/untilHangup.ts';
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReadErrorKind } from '../src/lib/serviceTypes.ts';

/** SSH with the system's own client: the key that can only read, host keys and the read. */

const READ_MS = 15 * 60_000;
/** The servers answer within seconds, or are cut off (readerScript.ts). */
const LOOK_MS = 75_000;
const MAX_OUTPUT = 64 * 1024 * 1024;

/** The public key that may read; made when there is none yet. */
export function readKey(dataDir: string): string {
  const path = join(dataDir, 'read_key');
  if (!existsSync(path) || !existsSync(`${path}.pub`)) {
    rmSync(path, { force: true });
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', path], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  }
  return readFileSync(`${path}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ');
}

export const isHostKey = (key: string) => /^ssh-ed25519 [A-Za-z0-9+/]{60,100}={0,2}$/.test(key);

/** As `ssh-keygen -l` shows it. */
export function fingerprintOf(key: string): string {
  const hash = createHash('sha256').update(Buffer.from(key.split(' ')[1]!, 'base64'));
  return `SHA256:${hash.digest('base64').replace(/=+$/, '')}`;
}

/** The server's host key as it shows it now, or null when there is no answer. */
export function scanHostKey(host: string, port: number): Promise<string | null> {
  return new Promise((resolve) =>
    execFile(
      'ssh-keyscan',
      ['-T', '8', '-t', 'ed25519', '-p', String(port), host],
      { timeout: 15_000 },
      (_, stdout) => {
        const line = stdout.split('\n').find((l) => / ssh-ed25519 /.test(l) && !l.startsWith('#'));
        const key = line?.trim().split(/\s+/).slice(1, 3).join(' ') ?? '';
        resolve(isHostKey(key) ? key : null);
      },
    ),
  );
}

export type ReadResult =
  { text: string; collector: string; starter: string } | { kind: ReadErrorKind; detail: string };

export interface ReadTarget {
  id: string;
  host: string;
  port: number;
  hostKey: string;
  user: string;
}

/** The key to use: a file, or with `agent` the public key of one the agent holds. */
interface Identity {
  file: string;
  agent?: string;
}

/**
 * Starts a command on a server, whose host key has to be the confirmed one. `done` removes
 * what only this call needed.
 */
function startSsh(dataDir: string, target: ReadTarget, identity: Identity, command: string) {
  const known = join(dataDir, `known-${target.id}-${randomBytes(4).toString('hex')}`);
  writeFileSync(known, `${target.id} ${target.hostKey}\n`, { mode: 0o600 });
  const options = [
    'BatchMode=yes',
    'IdentitiesOnly=yes',
    `IdentityAgent=${identity.agent ? `"${identity.agent}"` : 'none'}`,
    'StrictHostKeyChecking=yes',
    'HostKeyAlgorithms=ssh-ed25519',
    `HostKeyAlias=${target.id}`,
    `UserKnownHostsFile="${known}"`,
    'GlobalKnownHostsFile=/dev/null',
    'UpdateHostKeys=no',
    'ConnectTimeout=10',
    'ServerAliveInterval=15',
    'ServerAliveCountMax=4',
    'LogLevel=ERROR',
  ].flatMap((o) => ['-o', o]);
  const args = [
    ...['-F', '/dev/null', '-T', '-i', identity.file, ...options],
    ...['-p', String(target.port), '-l', target.user, '--', target.host, command],
  ];
  return { args, done: () => rmSync(known, { force: true }) };
}

/** What went wrong, from the exit code and what ssh or the server printed as errors. */
function failure(code: number | null, err: string): { kind: ReadErrorKind; detail: string } {
  const lines = err.split('\n').filter((l) => l.trim() && !l.startsWith('strataprox-'));
  const detail = (lines.at(-1) ?? '').trim().slice(0, 300);
  if (/host key verification failed|host identification has changed/i.test(err))
    return { kind: 'hostKey', detail: '' };
  if (/permission denied \(/i.test(err)) return { kind: 'denied', detail: '' };
  return { kind: code === 255 ? 'unreachable' : 'failed', detail };
}

/** Starts the one command the key for reading allows. */
export function readServer(
  dataDir: string,
  target: ReadTarget,
  peers: string[],
  signal?: AbortSignal,
): Promise<ReadResult> {
  return askReader(dataDir, target, peers.length > 0 ? `read --peers ${peers.join(',')}` : 'read', READ_MS, signal); // prettier-ignore
}

/** How its servers are just now, with the same key (engine/lookScript.ts). */
export const lookAtServer = (dataDir: string, target: ReadTarget, signal?: AbortSignal) =>
  askReader(dataDir, target, 'look', LOOK_MS, signal);

function askReader(
  dataDir: string,
  target: ReadTarget,
  command: string,
  timeout: number,
  signal?: AbortSignal,
): Promise<ReadResult> {
  const call = startSsh(dataDir, target, { file: join(dataDir, 'read_key') }, command);
  return new Promise((resolve) => {
    const ssh = spawn('ssh', call.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout,
      signal,
    });
    const out: Buffer[] = [];
    let size = 0;
    let err = '';
    ssh.stdout.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_OUTPUT) ssh.kill();
      else out.push(c);
    });
    ssh.stderr.on('data', (c: Buffer) => {
      err = (err + c.toString('utf8')).slice(-20_000);
    });
    const done = (result: ReadResult) => {
      call.done();
      resolve(result);
    };
    ssh.on('error', (e) => done({ kind: 'failed', detail: e.message }));
    ssh.on('close', (code) => {
      const collector = /^strataprox-collector ([0-9a-f]{64})$/m.exec(err)?.[1] ?? '';
      const starter = /^strataprox-starter ([0-9a-f]{64})$/m.exec(err)?.[1] ?? '';
      if (code === 0)
        return done({ text: Buffer.concat(out).toString('utf8'), collector, starter });
      done(failure(code, err));
    });
  });
}

/** An SSH agent of the service's own that holds one key, as long as the deployment is open. */
export class Agent {
  readonly socket: string;
  private readonly process: ChildProcess;

  private constructor(socket: string, process: ChildProcess) {
    this.socket = socket;
    this.process = process;
  }

  static async start(dataDir: string, privateKey: string): Promise<Agent> {
    const socket = join(dataDir, 'agent');
    rmSync(socket, { force: true });
    const process = spawn('ssh-agent', ['-D', '-a', socket], { stdio: 'ignore' });
    const agent = new Agent(socket, process);
    let failed = false;
    process.on('error', () => (failed = true));
    process.on('exit', () => (failed = true));
    for (let i = 0; i < 100 && !existsSync(socket) && !failed; i++)
      await new Promise((r) => setTimeout(r, 20));
    const added = await new Promise<number | null>((resolve) => {
      const add = spawn('ssh-add', ['-q', '-'], {
        stdio: ['pipe', 'ignore', 'ignore'],
        env: { PATH: globalThis.process.env.PATH, SSH_AUTH_SOCK: socket },
      });
      add.on('error', () => resolve(null));
      add.on('close', resolve);
      add.stdin.on('error', () => undefined);
      add.stdin.end(privateKey);
    });
    if (added !== 0) {
      agent.stop();
      throw new Error('The SSH agent did not take the key');
    }
    return agent;
  }

  stop() {
    this.process.kill();
    rmSync(this.socket, { force: true });
  }
}

export interface StepResult {
  code: number | null;
  failure: { kind: ReadErrorKind; detail: string } | null;
  refused: { code: string; detail: string } | null;
}

/** Runs a step with the deploy key; `script` goes to its input, its output to `onOutput`. */
export function deployStep(
  dataDir: string,
  target: ReadTarget,
  identity: Identity,
  command: string,
  script: string,
  onOutput: (chunk: Buffer) => void,
  signal: AbortSignal,
  onLine: (line: string) => void = () => undefined,
): Promise<StepResult> {
  const call = startSsh(dataDir, target, identity, command);
  return new Promise((resolve) => {
    const ssh = spawn('ssh', call.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: READ_MS + 60_000,
      signal,
    });
    let err = '';
    let line = '';
    ssh.stdin.on('error', () => undefined);
    ssh.stdin.end(script);
    ssh.stdout.on('data', onOutput);
    ssh.stderr.on('data', (c: Buffer) => {
      err = (err + c.toString('utf8')).slice(-20_000);
      const lines = (line + c.toString('utf8')).split('\n');
      line = lines.pop()!.slice(-20_000);
      lines.forEach(onLine);
    });
    const done = (result: StepResult) => {
      call.done();
      resolve(result);
    };
    ssh.on('error', (e) =>
      done({ code: null, failure: { kind: 'failed', detail: e.message }, refused: null }),
    );
    ssh.on('close', (code) => {
      const m = /^strataprox-refused (\w+)(?: (.*))?$/m.exec(err);
      if (m && code === 4)
        return done({ code, failure: null, refused: { code: m[1]!, detail: m[2] ?? '' } });
      done({ code, failure: code === 0 ? null : failure(code, err), refused: null });
    });
  });
}

/** Runs what it gets on stdin as a script, and removes it again. */
const runInput = (args: string) =>
  `bash -c 'f=$(mktemp) && cat > "$f" && bash "$f"${args ? ` ${args}` : ''}; r=$?; rm -f "$f"; exit $r'`;

/** The same for one that only reads: it ends when StrataProx hangs up. */
const runReading = (args: string) =>
  `bash -c 'f=$(mktemp) && cat > "$f" || exit 1
${untilHangup(READ_MS / 1000, `bash "$f" ${args}`)}rm -f "$f"; exit "$code"'`;

/**
 * The same with `sh`, as a small Linux has no bash. Someone else than root becomes it by `sudo`:
 * the first line of the input is the password then, and it only ever goes on through a pipe.
 */
const runWithSh = (user: string) =>
  user === 'root'
    ? `sh -c 'f=$(mktemp) && cat > "$f" && sh "$f"; r=$?; rm -f "$f"; exit $r'`
    : `sh -c 'IFS= read -r p; f=$(mktemp) && cat > "$f" || exit 1; if command -v sudo > /dev/null; then printf "%s\\n" "$p" | sudo -S -p "" sh "$f"; r=$?; else echo "strataprox-no sudo"; r=5; fi; rm -f "$f"; exit $r'`;

export interface PasswordRun {
  code: number | null;
  failure: StepResult['failure'];
  /** The end of what it printed, errors included. */
  output: string;
  /** All it printed to stdout. */
  stdout: string;
}

/**
 * Runs `script` on a server that takes no key yet, signing in once with a password. The host
 * key has to be the confirmed one. The password goes to ssh through SSH_ASKPASS from the
 * environment of this one process: never on the command line, in a file or in a log.
 */
export function runWithPassword(
  dataDir: string,
  target: ReadTarget,
  password: string,
  script: string,
  signal: AbortSignal,
  /** Options of the script, fixed or checked: never as a user typed them. */
  scriptArgs = '',
  onOutput: (chunk: Buffer) => void = () => undefined,
  /** Beside the cluster: the script runs with `sh`, as root or as the account itself. */
  machine: '' | 'root' | 'account' = '',
  timeout = READ_MS,
  /** It changes nothing, so it may be cut off at any time. */
  reads = false,
): Promise<PasswordRun> {
  const command = reads ? runReading(scriptArgs) : machine ? runWithSh(machine === 'root' ? target.user : 'root') : runInput(scriptArgs); // prettier-ignore
  const input = machine === 'root' && target.user !== 'root' ? `${password}\n${script}` : script;
  return withPassword(dataDir, target, password, command, input, signal, onOutput, timeout);
}

/**
 * The same on Windows with its SSH server, whose shell may be another one: PowerShell gets the
 * script as one word it understands everywhere. `cmd` takes no more than 8191 characters.
 */
export function runOnWindows(
  dataDir: string,
  target: ReadTarget,
  password: string,
  script: string,
  signal: AbortSignal,
  timeout: number,
): Promise<PasswordRun> {
  const quiet = "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; "; // prettier-ignore
  const word = Buffer.from(quiet + script, 'utf16le').toString('base64');
  const command = `powershell -NoProfile -NonInteractive -EncodedCommand ${word}`;
  return withPassword(dataDir, target, password, command, '', signal, () => undefined, timeout);
}

function withPassword(
  dataDir: string,
  target: ReadTarget,
  password: string,
  command: string,
  /** What the command gets on its input. */
  input: string,
  signal: AbortSignal,
  onOutput: (chunk: Buffer) => void,
  timeout: number,
): Promise<PasswordRun> {
  const known = join(dataDir, `known-${target.id}-${randomBytes(4).toString('hex')}`);
  writeFileSync(known, `${target.id} ${target.hostKey}\n`, { mode: 0o600 });
  const askpass = join(dataDir, 'askpass');
  writeFileSync(askpass, `#!/bin/sh\nprintf '%s\\n' "$STRATAPROX_SSH_PASSWORD"\n`, { mode: 0o700 });
  const options = [
    'BatchMode=no',
    'PubkeyAuthentication=no',
    'IdentityAgent=none',
    'PreferredAuthentications=password,keyboard-interactive',
    'NumberOfPasswordPrompts=1',
    'StrictHostKeyChecking=yes',
    'HostKeyAlgorithms=ssh-ed25519',
    `HostKeyAlias=${target.id}`,
    `UserKnownHostsFile="${known}"`,
    'GlobalKnownHostsFile=/dev/null',
    'UpdateHostKeys=no',
    'ConnectTimeout=10',
    'ServerAliveInterval=15',
    'ServerAliveCountMax=4',
    'LogLevel=ERROR',
  ].flatMap((o) => ['-o', o]);
  const args = [
    ...['-F', '/dev/null', '-T', ...options],
    ...['-p', String(target.port), '-l', target.user, '--', target.host],
    command,
  ];
  return new Promise((resolve) => {
    const ssh = spawn('ssh', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout,
      signal,
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        HOME: process.env.HOME ?? '/',
        SSH_ASKPASS: askpass,
        SSH_ASKPASS_REQUIRE: 'force',
        // Older clients only ask with a display.
        DISPLAY: ':0',
        STRATAPROX_SSH_PASSWORD: password,
      },
      // Without a terminal of its own, ssh takes the password from SSH_ASKPASS.
      detached: true,
    });
    let output = '';
    let err = '';
    const out: Buffer[] = [];
    let size = 0;
    const add = (c: Buffer) => {
      output = (output + c.toString('utf8')).slice(-20_000);
      onOutput(c);
    };
    ssh.stdin.on('error', () => undefined);
    ssh.stdin.end(input);
    ssh.stdout.on('data', (c: Buffer) => {
      add(c);
      size += c.length;
      if (size > MAX_OUTPUT) ssh.kill();
      else out.push(c);
    });
    ssh.stderr.on('data', (c: Buffer) => {
      add(c);
      err = (err + c.toString('utf8')).slice(-20_000);
    });
    const done = (code: number | null, why: StepResult['failure']) => {
      rmSync(known, { force: true });
      resolve({ code, failure: why, output, stdout: Buffer.concat(out).toString('utf8') });
    };
    ssh.on('error', (e) => done(null, { kind: 'failed', detail: e.message }));
    ssh.on('close', (code) => done(code, code === 0 ? null : failure(code, err)));
  });
}
