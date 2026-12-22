import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { AccessState, LoginError } from '../src/lib/serviceTypes.ts';
import { writePrivate } from './privateFile.ts';
import { SignIns, type Who } from './signIns.ts';
import { base32, matchCode, newSecret } from './totp.ts';

/**
 * The one local admin (PLAN.md v2.0 item 2): password and second factor in `login.json`,
 * recovery codes, sessions in memory. Without a login the service can only be set up, with a code that
 * stands in its log; there is no default password.
 */

export const PASSWORD_MIN = 12;
const PASSWORD_MAX = 256;
const SESSION_MS = 12 * 3600_000;
const PENDING_MS = 15 * 60_000;
const MAX_SESSIONS = 20;
const MAX_PENDING = 5;
const MAX_WAITING = 20;
const RECOVERY_CODES = 8;
/** Failed attempts of one address before it has to wait, first a minute, 15 at most. */
const FREE_ATTEMPTS = 5;

interface StoredLogin {
  version: 1;
  id: string;
  salt: string;
  hash: string;
  secret: string;
  /** Each one signs in once instead of the authenticator; only their hashes are kept. */
  recovery?: { madeAt: string; codes: string[] };
}

interface Session {
  /** Names it on the page; says nothing about its token. */
  id: string;
  login: string;
  since: number;
  until: number;
  who: Who;
}

/** Password and code once more, for a change of the login. */
export interface Proof {
  password: string;
  /** From the authenticator app, or a recovery code. */
  code: string;
}

export type { LoginError };
export type LoginResult = { session: string } | LoginError;

const random = () => randomBytes(32).toString('base64url');
const key = (token: string) => digest(token).toString('hex');
/** `XXXX-XXXX-XXXX-XXXX`, 80 random bits. */
const newCode = () => (base32(randomBytes(10)).match(/.{4}/g) ?? []).join('-');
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

/** The setup code of a service without a login; made when there is none yet. */
export function setupCode(dataDir: string): string {
  const path = join(dataDir, 'setup-code');
  if (!existsSync(path)) {
    writePrivate(path, `${newCode()}\n`);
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

/** Why a new password cannot be taken, if so. */
function notAllowed(password: string, repeat: string): LoginError | null {
  if (password.length < PASSWORD_MIN) return { error: 'short' };
  if (password.length > PASSWORD_MAX) return { error: 'long' };
  return password === repeat ? null : { error: 'different' };
}

export class Login {
  private readonly dataDir: string;
  private readonly now: () => number;
  private readonly sessions = new Map<string, Session>();
  /** Sessions that move to another authenticator, with its secret. */
  private readonly moves = new Map<string, { secret: string; until: number }>();
  private readonly signIns: SignIns;
  /** Setups under way; `stored` once the password is chosen. */
  private readonly pending = new Map<
    string,
    { secret: string; stored: StoredLogin | null; until: number }
  >();
  private readonly failed = new Map<string, { count: number; until: number }>();
  /** The last time step a code was used for, so nobody can use a seen code again. */
  private usedStep = -1;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(dataDir: string, now: () => number = Date.now) {
    this.dataDir = dataDir;
    this.now = now;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.signIns = new SignIns(dataDir, now);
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
    const session = this.sessions.get(key(token));
    return !!session && session.until > this.now() && session.login === this.stored()?.id;
  }

  end(token: string | undefined) {
    if (token) this.sessions.delete(key(token));
  }

  private save(stored: StoredLogin) {
    writePrivate(join(this.dataDir, 'login.json'), `${JSON.stringify(stored)}\n`);
  }

  /**
   * Whether both are right; then the code is spent. All of it is always checked, so the answer
   * does not tell what was wrong. `null` = no.
   */
  private async prove(
    stored: StoredLogin,
    { password, code }: Proof,
  ): Promise<{ stored: StoredLogin; recovery: boolean } | null> {
    if (password.length > PASSWORD_MAX || code.length > 64) return null;
    const right = same(await derive(password, stored.salt), stored.hash);
    const step = matchCode(stored.secret, code, this.now(), this.usedStep);
    const typed = letters(code);
    const codes = stored.recovery?.codes ?? [];
    const left = codes.filter((c) => !same(c, key(typed)));
    if (!right) return null;
    if (step !== null) {
      this.usedStep = step;
      return { stored, recovery: false };
    }
    if (typed.length !== 16 || left.length === codes.length) return null;
    const spent = { ...stored, recovery: { ...stored.recovery!, codes: left } };
    this.save(spent);
    return { stored: spent, recovery: true };
  }

  /** `recovery`: with one of those codes, so the authenticator may be lost. */
  signIn(who: Who, proof: Proof): Promise<{ session: string; recovery: boolean } | LoginError> {
    return this.attempt(who, async () => {
      const stored = this.stored();
      const proven = stored && (await this.prove(stored, proof));
      if (!proven) return { error: 'login' };
      this.signIns.add(proven.recovery ? 'recovery' : 'in', who);
      return { session: this.start(proven.stored.id, who), recovery: proven.recovery };
    });
  }

  /** What the page “Access” shows to the session of `token`. */
  access(token: string): Pick<AccessState, 'sessions' | 'recovery' | 'records'> {
    const stored = this.stored();
    return {
      sessions: [...this.sessions]
        .filter(([, s]) => s.until > this.now() && s.login === stored?.id)
        .map(([k, s]) => ({
          ...{ id: s.id, ...s.who, current: k === key(token) },
          since: new Date(s.since).toISOString(),
        }))
        .toReversed(),
      recovery: {
        left: stored?.recovery?.codes.length ?? 0,
        madeAt: stored?.recovery?.madeAt ?? null,
      },
      records: this.signIns.list(),
    };
  }

  /** Keeps a changed login, under another id: that ends every session but the one of `token`. */
  private renew(stored: StoredLogin, token: string) {
    const id = random();
    this.save({ ...stored, id });
    const own = this.sessions.get(key(token));
    this.sessions.clear();
    this.moves.clear();
    if (own) this.sessions.set(key(token), { ...own, login: id });
  }

  changePassword(
    who: Who,
    token: string,
    proof: Proof,
    next: string,
    repeat: string,
  ): Promise<{ ok: true } | LoginError> {
    return this.attempt(who, async () => {
      const wrong = notAllowed(next, repeat);
      if (wrong) return wrong;
      const stored = this.stored();
      const proven = stored && (await this.prove(stored, proof));
      if (!proven) return { error: 'login' };
      const salt = randomBytes(16).toString('base64url');
      this.renew({ ...proven.stored, salt, hash: await derive(next, salt) }, token);
      this.signIns.add('password', who);
      return { ok: true };
    });
  }

  /** Whether password and code are right, before something else is changed. */
  confirm(who: Who, proof: Proof): Promise<{ ok: true } | LoginError> {
    return this.attempt(who, async () => {
      const stored = this.stored();
      return stored && (await this.prove(stored, proof)) ? { ok: true } : { error: 'login' };
    });
  }

  /** The secret for another authenticator; the old one stays until the new one is proven. */
  beginMove(who: Who, token: string, proof: Proof): Promise<{ secret: string } | LoginError> {
    return this.attempt(who, async () => {
      const stored = this.stored();
      if (!stored || !(await this.prove(stored, proof))) return { error: 'login' };
      const secret = newSecret();
      this.moves.set(key(token), { secret, until: this.now() + PENDING_MS });
      return { secret };
    });
  }

  finishMove(who: Who, token: string, code: string): Promise<{ ok: true } | LoginError> {
    return this.attempt(who, async () => {
      const stored = this.stored();
      const move = this.moves.get(key(token));
      if (!stored || !move || move.until <= this.now()) return { error: 'expired' };
      const step = matchCode(move.secret, code, this.now());
      if (step === null) return { error: 'code' };
      this.renew({ ...stored, secret: move.secret }, token);
      this.usedStep = step;
      this.signIns.add('authenticator', who);
      return { ok: true };
    });
  }

  /** New recovery codes; those of before no longer count. They are shown only this once. */
  makeRecoveryCodes(who: Who, proof: Proof): Promise<{ codes: string[] } | LoginError> {
    return this.attempt(who, async () => {
      const stored = this.stored();
      const proven = stored && (await this.prove(stored, proof));
      if (!proven) return { error: 'login' };
      const codes = Array.from({ length: RECOVERY_CODES }, newCode);
      const madeAt = new Date(this.now()).toISOString();
      this.save({
        ...proven.stored,
        recovery: { madeAt, codes: codes.map((c) => key(letters(c))) },
      });
      this.signIns.add('codes', who);
      return { codes };
    });
  }

  /** Signs out the session `id`, or every one but that of `token`. */
  endOthers(who: Who, token: string, id: string | null) {
    const own = key(token);
    const gone = [...this.sessions].filter(([k, s]) => k !== own && (id === null || s.id === id));
    for (const [k] of gone) this.sessions.delete(k);
    if (gone.length > 0) this.signIns.add('ended', who);
  }

  /** First step of the setup: whoever knows the setup code may go on, for a quarter of an hour. */
  begin(who: Who, code: string): Promise<{ pending: string } | LoginError> {
    return this.attempt(who, async () => {
      if (this.exists || !same(letters(code), letters(setupCode(this.dataDir))))
        return { error: 'setupCode' };
      const pending = random();
      // One secret for the whole setup: a page loaded again shows the code already scanned.
      this.pending.set(pending, {
        ...{ secret: newSecret(), stored: null, until: this.now() + PENDING_MS },
      });
      while (this.pending.size > MAX_PENDING)
        this.pending.delete(this.pending.keys().next().value!);
      return { pending };
    });
  }

  /** Second step: keeps the password's hash until the second factor is proven. */
  choose(
    who: Who,
    pending: string,
    password: string,
    repeat: string,
  ): Promise<{ secret: string } | LoginError> {
    return this.attempt(who, async () => {
      const p = this.underWay(pending);
      if (!p) return { error: 'expired' };
      const wrong = notAllowed(password, repeat);
      if (wrong) return wrong;
      const salt = randomBytes(16).toString('base64url');
      p.stored = {
        ...{ version: 1, id: random(), salt, secret: p.secret },
        hash: await derive(password, salt),
      };
      return { secret: p.secret };
    });
  }

  private underWay(pending: string) {
    const p = this.pending.get(pending);
    return p && p.until > this.now() && !this.exists ? p : null;
  }

  /** The secret of a setup that is under way, to show its page again after a wrong code. */
  pendingSecret(pending: string): string | null {
    return this.underWay(pending)?.stored?.secret ?? null;
  }

  finish(who: Who, pending: string, code: string): Promise<LoginResult> {
    return this.attempt(who, async () => {
      const stored = this.underWay(pending)?.stored;
      if (!stored) return { error: 'expired' };
      const step = matchCode(stored.secret, code, this.now());
      if (step === null) return { error: 'code' };
      this.save(stored);
      try {
        unlinkSync(join(this.dataDir, 'setup-code'));
      } catch {
        // Already gone.
      }
      this.pending.clear();
      this.usedStep = step;
      this.signIns.add('setup', who);
      return { session: this.start(stored.id, who) };
    });
  }

  private start(login: string, who: Who): string {
    const token = random();
    const since = this.now();
    for (const [k, s] of this.sessions) if (s.until <= this.now()) this.sessions.delete(k);
    this.sessions.set(key(token), {
      ...{ id: randomBytes(8).toString('hex'), login, who },
      ...{ since, until: since + SESSION_MS },
    });
    while (this.sessions.size > MAX_SESSIONS)
      this.sessions.delete(this.sessions.keys().next().value!);
    return token;
  }

  /**
   * One attempt after the other: hashing needs 128 MB each time, and attempts sent at once
   * must not get past the limit.
   */
  private async attempt<T extends object>(
    who: Who,
    run: () => Promise<T | LoginError>,
  ): Promise<T | LoginError> {
    if (this.waiting >= MAX_WAITING) return { error: 'busy' };
    this.waiting++;
    const turn = this.queue.then(async (): Promise<T | LoginError> => {
      const { address } = who;
      const now = this.now();
      const before = this.failed.get(address);
      if (before && before.until > now)
        return { error: 'locked', minutes: Math.ceil((before.until - now) / 60_000) };
      const result = await run();
      const wrong =
        'error' in result && ['login', 'setupCode', 'code'].includes((result as LoginError).error);
      if (wrong) {
        this.signIns.add('failed', who);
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
