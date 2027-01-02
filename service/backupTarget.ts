// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitAddress } from '../src/lib/serviceTypes.ts';
import { ServiceError } from './servers.ts';
import { fingerprintOf, isHostKey, runWithPassword, scanHostKey } from './ssh.ts';

/**
 * A copy of the backups on another computer, over SFTP: any machine with SSH, a NAS for one. The
 * files are encrypted, so whoever looks after it cannot read them. With a key of its own, which
 * opens nothing else.
 */

export interface Target {
  /** With `:port` when it is not 22. */
  address: string;
  user: string;
  /** From where the account begins, or absolute. */
  folder: string;
  hostKey: string;
  fingerprint: string;
}

export class CopyFailure extends Error {
  readonly kind: 'unreachable' | 'hostKey' | 'denied' | 'copy';
  constructor(kind: CopyFailure['kind'], detail = '') {
    super(detail);
    this.kind = kind;
  }
}

const COPY_MS = 6 * 3600_000;
const QUICK_MS = 60_000;

/** The public key that has to be allowed there; made when there is none yet. */
export function targetKey(dataDir: string): string {
  const path = join(dataDir, 'backup_key');
  if (!existsSync(path) || !existsSync(`${path}.pub`)) {
    rmSync(path, { force: true });
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', path], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  }
  return readFileSync(`${path}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ');
}
/** Only files over SFTP, nothing else: no shell and no way on into its network. */
export const allowedLine = (key: string) =>
  `restrict,command="internal-sftp" ${key} strataprox-backup`;

/** What somebody entered; `hostKey` is the one they have confirmed. */
export function targetFrom(given: Record<string, unknown>): Target {
  const text = (k: string) => (typeof given[k] === 'string' ? given[k].trim() : '');
  const [address, user, hostKey] = [text('address'), text('user'), text('hostKey')];
  const folder = text('folder').replace(/(?<=.)\/+$/, '');
  if (!splitAddress(address)) throw new ServiceError('address');
  if (!/^[a-z_][a-z0-9_.-]{0,31}$/i.test(user) || !isHostKey(hostKey))
    throw new ServiceError('input');
  // In the commands it stands between quotes.
  if (!/^[\p{L}\p{N}_/ .-]{1,200}$/u.test(folder) || folder.split('/').includes('..'))
    throw new ServiceError('input');
  return { address, user, folder, hostKey, fingerprint: fingerprintOf(hostKey) };
}

export async function scanTarget(
  address: string,
): Promise<{ hostKey: string; fingerprint: string }> {
  const at = splitAddress(address.trim());
  if (!at) throw new ServiceError('address');
  const hostKey = await scanHostKey(at.host, at.port);
  if (!hostKey) throw new ServiceError('noAnswer');
  return { hostKey, fingerprint: fingerprintOf(hostKey) };
}

/** Puts the key there with the password of the account, which is used once and kept nowhere. */
export async function allowKey(dataDir: string, t: Target, password: string) {
  if (!password || password.length > 1024) throw new ServiceError('input');
  const at = splitAddress(t.address)!;
  const script = `set -eu
umask 077
mkdir -p "$HOME/.ssh"
f="$HOME/.ssh/authorized_keys"
touch "$f"
[ -z "$(tail -c 1 "$f")" ] || echo >> "$f"
grep -qF '${targetKey(dataDir)}' "$f" || echo '${allowedLine(targetKey(dataDir))}' >> "$f"
`;
  const r = await runWithPassword(
    dataDir,
    { id: 'backup-target', host: at.host, port: at.port, hostKey: t.hostKey, user: t.user },
    password,
    script,
    AbortSignal.timeout(QUICK_MS),
    '',
    () => undefined,
    'account',
    QUICK_MS,
  );
  if (r.failure?.kind === 'denied') throw new ServiceError('password');
  if (r.failure?.kind === 'hostKey') throw new ServiceError('otherHostKey');
  if (r.failure?.kind === 'unreachable') throw new ServiceError('noAnswer');
  if (r.code !== 0) throw new ServiceError('backupShell');
}

const quoted = (path: string) => `"${path.replace(/["\\]/g, '\\$&')}"`;

/** Runs commands of `sftp`; a line that begins with `-` may fail. What it printed. */
function sftp(dataDir: string, t: Target, commands: string[], timeout: number): Promise<string> {
  const at = splitAddress(t.address)!;
  targetKey(dataDir);
  const known = join(dataDir, `known-backup-${randomBytes(4).toString('hex')}`);
  writeFileSync(known, `backup-target ${t.hostKey}\n`, { mode: 0o600 });
  const options = [
    ...['BatchMode=yes', 'IdentitiesOnly=yes', 'IdentityAgent=none', 'StrictHostKeyChecking=yes'],
    ...['HostKeyAlgorithms=ssh-ed25519', 'HostKeyAlias=backup-target'],
    ...[`UserKnownHostsFile="${known}"`, 'GlobalKnownHostsFile=/dev/null', 'UpdateHostKeys=no'],
    ...['ConnectTimeout=10', 'ServerAliveInterval=15', 'ServerAliveCountMax=4', 'LogLevel=ERROR'],
    `User=${t.user}`,
  ].flatMap((o) => ['-o', o]);
  const args = [
    // Not `-q`: it would also hide why ssh was refused.
    ...['-F', '/dev/null', '-b', '-', '-i', join(dataDir, 'backup_key'), ...options],
    ...['-P', String(at.port), '--', at.host],
  ];
  return new Promise((resolve, reject) => {
    const p = spawn('sftp', args, { stdio: ['pipe', 'pipe', 'pipe'], timeout });
    let out = '';
    let err = '';
    p.stdout.on('data', (c: Buffer) => (out = (out + c.toString('utf8')).slice(-1_000_000)));
    p.stderr.on('data', (c: Buffer) => (err = (err + c.toString('utf8')).slice(-20_000)));
    p.stdin.on('error', () => undefined);
    p.stdin.end(`${commands.join('\n')}\n`);
    const done = () => rmSync(known, { force: true });
    p.on('error', (e) => {
      done();
      reject(new CopyFailure('copy', e.message));
    });
    p.on('close', (code) => {
      done();
      if (code === 0) return resolve(out);
      const last = err.split('\n').filter((l) => l.trim()).at(-1)?.trim().slice(0, 300) ?? ''; // prettier-ignore
      if (/host key verification failed|host identification has changed/i.test(err))
        return reject(new CopyFailure('hostKey'));
      if (/permission denied \(/i.test(err)) return reject(new CopyFailure('denied'));
      reject(new CopyFailure(code === 255 ? 'unreachable' : 'copy', last));
    });
  });
}

/** Name and size of the files there, from `ls -ln`. */
export function listed(out: string): Map<string, number> {
  const files = new Map<string, number>();
  for (const line of out.split('\n')) {
    const m = /^-\S+\s+\S+\s+\S+\s+\S+\s+(\d+)\s.*?([^\s/]+)$/.exec(line.trim());
    if (m) files.set(m[2]!, Number(m[1]));
  }
  return files;
}

const look = async (dataDir: string, t: Target) =>
  listed(await sftp(dataDir, t, [`ls -ln ${quoted(t.folder)}`], QUICK_MS));

/** Makes the folder and looks into it: so everything a copy needs has worked once. */
export async function testTarget(dataDir: string, t: Target): Promise<string[]> {
  await sftp(dataDir, t, [`-mkdir ${quoted(t.folder)}`], QUICK_MS);
  return [...(await look(dataDir, t)).keys()];
}

/** Sends what is missing there, looks whether all of it arrived, then deletes what is too old. */
export async function copyBackups(
  dataDir: string,
  t: Target,
  from: string,
  names: readonly string[],
  outdated: (there: string[]) => string[],
) {
  await sftp(dataDir, t, [`-mkdir ${quoted(t.folder)}`], QUICK_MS);
  const there = await look(dataDir, t);
  const size = (n: string) => statSync(join(from, n)).size;
  // What would be deleted right away is not sent.
  const old = new Set(outdated([...new Set([...there.keys(), ...names])]));
  const missing = names.filter((n) => !old.has(n) && there.get(n) !== size(n));
  for (const n of missing) {
    const at = `${t.folder}/${n}`;
    // Under another name until it is whole.
    await sftp(
      dataDir,
      t,
      [`put ${quoted(join(from, n))} ${quoted(`${at}.part`)}`, `-rm ${quoted(at)}`, `rename ${quoted(`${at}.part`)} ${quoted(at)}`], // prettier-ignore
      COPY_MS,
    );
  }
  if (missing.length > 0) {
    const now = await look(dataDir, t);
    if (missing.some((n) => now.get(n) !== size(n))) throw new CopyFailure('copy');
  }
  const gone = [...there.keys()].filter((n) => old.has(n));
  if (gone.length > 0)
    await sftp(
      dataDir,
      t,
      gone.map((n) => `-rm ${quoted(`${t.folder}/${n}`)}`),
      QUICK_MS,
    );
}

/** The names in a folder there; none when it is not there. */
export async function namesThere(dataDir: string, t: Target): Promise<string[]> {
  await sftp(dataDir, t, [`-mkdir ${quoted(t.folder)}`], QUICK_MS);
  return [...(await look(dataDir, t)).keys()];
}

export async function fetchBackup(dataDir: string, t: Target, name: string, to: string) {
  await sftp(dataDir, t, [`get ${quoted(`${t.folder}/${name}`)} ${quoted(to)}`], COPY_MS);
}
