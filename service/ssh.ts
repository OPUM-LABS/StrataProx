import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReadErrorKind } from '../src/lib/serviceTypes.ts';

/** SSH with the system's own client: the key that can only read, host keys and the read. */

const READ_MS = 15 * 60_000;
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
  { text: string; collector: string } | { kind: ReadErrorKind; detail: string };

export interface ReadTarget {
  id: string;
  host: string;
  port: number;
  hostKey: string;
  user: string;
}

/** Starts the one command the key allows. The host key has to be the confirmed one. */
export function readServer(
  dataDir: string,
  target: ReadTarget,
  peers: string[],
  signal?: AbortSignal,
): Promise<ReadResult> {
  const known = join(dataDir, `known-${target.id}`);
  writeFileSync(known, `${target.id} ${target.hostKey}\n`, { mode: 0o600 });
  const options = [
    'BatchMode=yes',
    'IdentitiesOnly=yes',
    'IdentityAgent=none',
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
  const command = peers.length > 0 ? `read --peers ${peers.join(',')}` : 'read';
  return new Promise((resolve) => {
    const ssh = spawn(
      'ssh',
      [
        ...['-F', '/dev/null', '-T', '-i', join(dataDir, 'read_key'), ...options],
        ...['-p', String(target.port), '-l', target.user, '--', target.host, command],
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], timeout: READ_MS, signal },
    );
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
      rmSync(known, { force: true });
      resolve(result);
    };
    ssh.on('error', (e) => done({ kind: 'failed', detail: e.message }));
    ssh.on('close', (code) => {
      const collector = /^strataprox-collector ([0-9a-f]{64})$/m.exec(err)?.[1] ?? '';
      if (code === 0) return done({ text: Buffer.concat(out).toString('utf8'), collector });
      const lines = err.split('\n').filter((l) => l.trim() && !l.startsWith('strataprox-'));
      const detail = (lines.at(-1) ?? '').trim().slice(0, 300);
      if (/host key verification failed|host identification has changed/i.test(err))
        return done({ kind: 'hostKey', detail: '' });
      if (/permission denied/i.test(err)) return done({ kind: 'denied', detail: '' });
      done({ kind: code === 255 ? 'unreachable' : 'failed', detail });
    });
  });
}
