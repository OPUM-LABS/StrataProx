import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { base32, matchCode, newSecret } from './totp.ts';

/**
 * The one local admin (PLAN.md v2.0 item 2): password and second factor in `login.json`,
 * sessions in memory. Without a login the service can only be set up, with a code that
 * stands in its log; there is no default password.
 */

export const PASSWORD_MIN = 12;
const PASSWORD_MAX = 256;
const SESSION_MS = 12 * 3600_000;
const PENDING_MS = 15 * 60_000;
const MAX_SESSIONS = 20;
const MAX_PENDING = 5;
const MAX_WAITING = 20;
/** Failed attempts of one address before it has to wait, first a minute, 15 at most. */
const FREE_ATTEMPTS = 5;

interface StoredLogin {
  version: 1;
  id: string;
  salt: string;
  hash: string;
  secret: string;
}

export type LoginError =
  | { error: 'login' | 'busy' | 'setupCode' | 'short' | 'long' | 'different' | 'code' | 'expired' }
  | { error: 'locked'; minutes: number };
export type LoginResult = { session: string } | LoginError;

const random = () => randomBytes(32).toString('base64url');
const digest = (text: string) => createHash('sha256').update(text).digest();
/** A setup code as typed: with or without dashes, in any case. */
const letters = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, '');
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function derive(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) =>
    scrypt(
      password.normalize('NFKC'),
      Buffer.from(salt, 'base64url'),
      32,
      { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
      (e, key) => (e ? reject(e) : resolve(key.toString('base64url'))),
    ),
  );
}

/** Writes a file only its owner can read, in one step. */
export function writeBinaryPrivate(path: string, data: Buffer) {
  writeFileSync(`${path}.new`, data, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

export function writePrivate(path: string, text: string) {
  writeFileSync(`${path}.new`, text, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

/** The setup code of a service without a login; made when there is none yet. */
export function setupCode(dataDir: string): string {
  const path = join(dataDir, 'setup-code');
  if (!existsSync(path)) {
    const code = base32(randomBytes(10));
    writePrivate(path, `${(code.match(/.{4}/g) ?? []).join('-')}\n`);
  }
  return readFileSync(path, 'utf8').trim();
}

export const hasLogin = (dataDir: string) => existsSync(join(dataDir, 'login.json'));

/** Forgets password, second factor and, through the changed id, every session. */
export function resetLogin(dataDir: string): string {
  rmSync(join(dataDir, 'login.json'), { force: true });
  rmSync(join(dataDir, 'setup-code'), { force: true });
  return setupCode(dataDir);
}

export class Login {
  private readonly dataDir: string;
  private readonly now: () => number;
  private readonly sessions = new Map<string, { login: string; until: number }>();
  private readonly pending = new Map<string, { stored: StoredLogin; until: number }>();
  private readonly failed = new Map<string, { count: number; until: number }>();
  /** The last time step a code was used for, so nobody can use a seen code again. */
  private usedStep = -1;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(dataDir: string, now: () => number = Date.now) {
    this.dataDir = dataDir;
    this.now = now;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }

  /** Read every time: `strataprox reset-login` works while the service runs. */
  private stored(): StoredLogin | null {
    let text: string;
    try {
      text = readFileSync(join(this.dataDir, 'login.json'), 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
    return JSON.parse(text) as StoredLogin;
  }

  get exists(): boolean {
    return hasLogin(this.dataDir);
  }

  valid(token: string | undefined): boolean {
    if (!token) return false;
    const session = this.sessions.get(digest(token).toString('hex'));
    return !!session && session.until > this.now() && session.login === this.stored()?.id;
  }

  end(token: string | undefined) {
    if (token) this.sessions.delete(digest(token).toString('hex'));
  }

  signIn(address: string, password: string, code: string): Promise<LoginResult> {
    return this.attempt(address, async () => {
      const stored = this.stored();
      if (!stored || password.length > PASSWORD_MAX) return { error: 'login' };
      // Both are always checked, so the answer does not tell which one was wrong.
      const right = same(await derive(password, stored.salt), stored.hash);
      const step = matchCode(stored.secret, code, this.now(), this.usedStep);
      if (!right || step === null) return { error: 'login' };
      this.usedStep = step;
      return { session: this.start(stored.id) };
    });
  }

  /** First step of the setup: keeps the password's hash until the second factor is proven. */
  begin(
    address: string,
    code: string,
    password: string,
    repeat: string,
  ): Promise<{ pending: string; secret: string } | LoginError> {
    return this.attempt(address, async () => {
      if (this.exists || !same(letters(code), letters(setupCode(this.dataDir))))
        return { error: 'setupCode' };
      if (password.length < PASSWORD_MIN) return { error: 'short' };
      if (password.length > PASSWORD_MAX) return { error: 'long' };
      if (password !== repeat) return { error: 'different' };
      const salt = randomBytes(16).toString('base64url');
      const stored: StoredLogin = {
        version: 1,
        id: random(),
        salt,
        hash: await derive(password, salt),
        secret: newSecret(),
      };
      const pending = random();
      this.pending.set(pending, { stored, until: this.now() + PENDING_MS });
      while (this.pending.size > MAX_PENDING)
        this.pending.delete(this.pending.keys().next().value!);
      return { pending, secret: stored.secret };
    });
  }

  /** The secret of a setup that is under way, to show its page again after a wrong code. */
  pendingSecret(pending: string): string | null {
    const p = this.pending.get(pending);
    return p && p.until > this.now() && !this.exists ? p.stored.secret : null;
  }

  finish(address: string, pending: string, code: string): Promise<LoginResult> {
    return this.attempt(address, async () => {
      const p = this.pending.get(pending);
      if (!p || p.until <= this.now() || this.exists) return { error: 'expired' };
      const step = matchCode(p.stored.secret, code, this.now());
      if (step === null) return { error: 'code' };
      writePrivate(join(this.dataDir, 'login.json'), `${JSON.stringify(p.stored)}\n`);
      try {
        unlinkSync(join(this.dataDir, 'setup-code'));
      } catch {
        // Already gone.
      }
      this.pending.clear();
      this.usedStep = step;
      return { session: this.start(p.stored.id) };
    });
  }

  private start(login: string): string {
    const token = random();
    for (const [k, s] of this.sessions) if (s.until <= this.now()) this.sessions.delete(k);
    this.sessions.set(digest(token).toString('hex'), { login, until: this.now() + SESSION_MS });
    while (this.sessions.size > MAX_SESSIONS)
      this.sessions.delete(this.sessions.keys().next().value!);
    return token;
  }

  /**
   * One attempt after the other: hashing needs 128 MB each time, and attempts sent at once
   * must not get past the limit.
   */
  private async attempt<T extends object>(
    address: string,
    run: () => Promise<T | LoginError>,
  ): Promise<T | LoginError> {
    if (this.waiting >= MAX_WAITING) return { error: 'busy' };
    this.waiting++;
    const turn = this.queue.then(async (): Promise<T | LoginError> => {
      const now = this.now();
      const before = this.failed.get(address);
      if (before && before.until > now)
        return { error: 'locked', minutes: Math.ceil((before.until - now) / 60_000) };
      const result = await run();
      const wrong =
        'error' in result && ['login', 'setupCode', 'code'].includes((result as LoginError).error);
      if (wrong) {
        const count = (before?.count ?? 0) + 1;
        const minutes = count < FREE_ATTEMPTS ? 0 : Math.min(15, 2 ** (count - FREE_ATTEMPTS));
        this.failed.delete(address);
        this.failed.set(address, { count, until: now + minutes * 60_000 });
        while (this.failed.size > 1000) this.failed.delete(this.failed.keys().next().value!);
      } else if (!('error' in result)) this.failed.delete(address);
      return result;
    });
    this.queue = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      this.waiting--;
    }
  }
}
