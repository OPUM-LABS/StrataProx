// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import {
  FIRST_USER,
  USER_ROLES,
  type AccessState,
  type LoginError,
  type User,
  type UserInfo,
  type UserRole,
} from '../src/lib/serviceTypes.ts';
import type { RestorePerson } from '../src/lib/backupTypes.ts';
import { parseRights, type Rights } from '../src/lib/rights.ts';
import { noteLimits } from './dataFormat.ts';
import { writePrivate } from './privateFile.ts';
import { SignIns, type Who } from './signIns.ts';
import { base32, matchCode, newSecret } from './totp.ts';

/**
 * Who can sign in (PLAN.md v2.0 item 2): the first account in `login.json`, an administrator,
 * and those it invited in `users.json`. Each has a password, a second factor and recovery codes
 * of its own; sessions are in memory. Without the first account the service can only be set up,
 * with a code that stands in its log; there is no default password.
 */

export const PASSWORD_MIN = 12;
const PASSWORD_MAX = 256;
const SESSION_MS = 12 * 3600_000;
const PENDING_MS = 15 * 60_000;
/** So long after unlocking, or after the last change, an administrator is not asked again. */
export const UNLOCK_MS = 5 * 60_000;
const INVITE_MS = 7 * 86_400_000;
const MAX_USERS = 100;
/** As someone writes it: letters, digits and a few signs. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,39}$/u;
const MAX_SESSIONS = 100;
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
  /** What the first account wants to be called. */
  shown?: string;
  /** Knows Proxmox VE, so StrataProx explains less. */
  expert?: boolean;
  /** The first account, invited again by another administrator. */
  invite?: { code: string; until: number };
}

/** Someone who can sign in; the first one is an administrator. */
type Account = StoredLogin & User;
interface StoredUser extends Account {
  createdAt: string;
  /** Not set up yet: `salt`, `hash` and `secret` are empty. Only the hash of the code is kept. */
  invite?: { code: string; until: number };
}
/** Of before the rights: these two counted for every project. */
const BEFORE: Record<string, Rights> = {
  editor: { all: 'edit', team: true },
  viewer: { all: 'view', team: true },
};
/** Rights that end somewhere: a StrataProx of before would not know them. */
const isLimited = (u: Pick<User, 'role' | 'rights'>) =>
  u.role !== 'admin' && (!u.rights.all || !!u.rights.customers || !!u.rights.projects);
/** A code to pass on, and until when it works. */
interface Invited {
  code: string;
  until: string;
}
const fold = (name: string) => name.normalize('NFKC').trim().toLowerCase();

interface Session {
  /** Names it on the page; says nothing about its token. */
  id: string;
  login: string;
  since: number;
  until: number;
  who: Who;
  /** Until when it may change people and the certificate. */
  unlocked?: number;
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
const isRole = (role: string): role is UserRole => (USER_ROLES as readonly string[]).includes(role);
/** Of someone who has not chosen a password yet. */
const EMPTY = { version: 1 as const, salt: '', hash: '', secret: '' };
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
  readonly signIns: SignIns;
  /** Setups under way; `stored` once the password is chosen. */
  private readonly pending = new Map<
    string,
    /** `user` = invited; '' = the first account. */
    { secret: string; stored: StoredLogin | null; until: number; user: string }
  >();
  private readonly failed = new Map<string, { count: number; until: number }>();
  /** By name, the last time step a code was used for, so nobody can use a seen code again. */
  private readonly usedStep = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(dataDir: string, now: () => number = Date.now) {
    this.dataDir = dataDir;
    this.now = now;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.signIns = new SignIns(dataDir, now);
    // Also after the mark was lost, or a backup of only a part was put back.
    if (this.invited().some(isLimited)) noteLimits(dataDir, true);
  }

  private readFile(name: string): unknown {
    try {
      return JSON.parse(readFileSync(join(this.dataDir, name), 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  /** Read every time: `strataprox reset-login` works while the service runs. */
  private first(): Account | null {
    const stored = this.readFile('login.json') as StoredLogin | null;
    return stored && { ...stored, name: FIRST_USER, role: 'admin', rights: {} };
  }

  private invited(): StoredUser[] {
    const users = (this.readFile('users.json') as { users: StoredUser[] } | null)?.users ?? [];
    return users.map((u) => {
      const before = BEFORE[u.role as string];
      return before ? { ...u, role: 'member', rights: before } : { ...u, rights: u.rights ?? {} };
    });
  }

  private saveUsers(users: StoredUser[]) {
    // First, so that no moment has the rights without the mark.
    if (users.some(isLimited)) noteLimits(this.dataDir, true);
    writePrivate(join(this.dataDir, 'users.json'), `${JSON.stringify({ version: 1, users })}\n`);
    if (!users.some(isLimited)) noteLimits(this.dataDir, false);
  }

  /** Everybody who is set up. Without the first account nobody signs in. */
  private accounts(): Account[] {
    const first = this.first();
    return first ? [first, ...this.invited()].filter((u) => !u.invite) : [];
  }

  private byName(name: string): Account | null {
    const wanted = fold(name) || FIRST_USER;
    const all = this.accounts();
    return (
      all.find((a) => fold(a.name) === wanted) ??
      all.find((a) => a.shown && fold(a.shown) === wanted) ??
      null
    );
  }

  /** Whose session it is. */
  private bySession(token: string | undefined): Account | null {
    const session = token ? this.sessions.get(key(token)) : undefined;
    if (!session || session.until <= this.now()) return null;
    return this.accounts().find((a) => a.id === session.login) ?? null;
  }

  /** Who is signed in; null = nobody. */
  user(token: string | undefined): User | null {
    const account = this.bySession(token);
    return (
      account && {
        ...{ name: account.name, role: account.role, rights: account.rights },
        ...(account.shown && { shown: account.shown }),
        ...(account.expert && { expert: true }),
      }
    );
  }

  /** The sign-in asks for a name only when there is more than one. */
  get several(): boolean {
    // Who has not accepted an invitation yet cannot sign in there.
    return this.invited().some((u) => !u.invite);
  }

  /** Somebody has an invitation they have not used yet. */
  get awaits(): boolean {
    return this.invited().some((u) => u.invite);
  }

  get exists(): boolean {
    return hasLogin(this.dataDir);
  }

  valid(token: string | undefined): boolean {
    return this.bySession(token) !== null;
  }

  end(token: string | undefined) {
    if (token) this.sessions.delete(key(token));
  }

  private save({ name, role, rights, ...stored }: Account) {
    if (name === FIRST_USER)
      return writePrivate(join(this.dataDir, 'login.json'), `${JSON.stringify(stored)}\n`);
    this.saveUsers(
      this.invited().map((u) => (u.name === name ? { ...u, ...stored, name, role, rights } : u)),
    );
  }

  /**
   * Whether both are right; then the code is spent. All of it is always checked, so the answer
   * does not tell what was wrong. `null` = no.
   */
  private async prove(
    stored: Account | null,
    { password, code }: Proof,
  ): Promise<{ stored: Account; recovery: boolean } | null> {
    if (password.length > PASSWORD_MAX || code.length > 64) return null;
    if (!stored) {
      // As long as for a name that exists, so the time does not tell which ones do.
      await derive(password, 'AAAAAAAAAAAAAAAAAAAAAA');
      return null;
    }
    const right = same(await derive(password, stored.salt), stored.hash);
    const step = matchCode(stored.secret, code, this.now(), this.usedStep.get(stored.name) ?? -1);
    const typed = letters(code);
    const codes = stored.recovery?.codes ?? [];
    const left = codes.filter((c) => !same(c, key(typed)));
    if (!right) return null;
    if (step !== null) {
      this.usedStep.set(stored.name, step);
      return { stored, recovery: false };
    }
    if (typed.length !== 16 || left.length === codes.length) return null;
    const spent = { ...stored, recovery: { ...stored.recovery!, codes: left } };
    this.save(spent);
    return { stored: spent, recovery: true };
  }

  /** `recovery`: with one of those codes, so the authenticator may be lost. */
  signIn(
    who: Who,
    proof: Proof,
    /** '' = the first account. */
    name = '',
  ): Promise<{ session: string; recovery: boolean } | LoginError> {
    return this.attempt(who, async () => {
      const proven = await this.prove(this.byName(name), proof);
      if (!proven) return { error: 'login' };
      this.signIns.add(proven.recovery ? 'recovery' : 'in', who, proven.stored.name);
      return { session: this.start(proven.stored.id, who), recovery: proven.recovery };
    });
  }

  /** What the page “Settings” shows to the session of `token`: others only to an administrator. */
  access(
    token: string,
  ): Pick<AccessState, 'sessions' | 'recovery' | 'records' | 'me' | 'users' | 'unlocked'> {
    const stored = this.bySession(token);
    const all = stored?.role === 'admin';
    const names = new Map(this.accounts().map((a) => [a.id, a.name]));
    const mine = (user: string) => all || user === stored?.name;
    // The first account can have a name of its own beside the one it signs in with.
    const shownAs = (user: string) => (user === FIRST_USER && this.firstName) || user;
    return {
      me: this.user(token) ?? { name: '', role: 'member', rights: {} },
      users: all ? this.users() : [],
      unlocked: Math.ceil(this.unlockedFor(token) / 1000),
      sessions: [...this.sessions]
        .filter(([, s]) => s.until > this.now() && names.has(s.login))
        .map(([k, s]) => ({
          ...{ id: s.id, user: names.get(s.login)!, ...s.who, current: k === key(token) },
          since: new Date(s.since).toISOString(),
        }))
        .filter((s) => mine(s.user))
        .map((s) => ({ ...s, user: shownAs(s.user) }))
        .toReversed(),
      recovery: {
        left: stored?.recovery?.codes.length ?? 0,
        madeAt: stored?.recovery?.madeAt ?? null,
      },
      records: this.signIns
        .list()
        .filter((r) => all || (r.event !== 'failed' && (r.user ?? FIRST_USER) === stored?.name))
        .map((r) => (r.user ? { ...r, user: shownAs(r.user) } : r)),
    };
  }

  /** Keeps a changed login, under another id: that ends every session but the one of `token`. */
  private renew(stored: Account, token: string) {
    const id = random();
    this.save({ ...stored, id });
    const own = this.sessions.get(key(token));
    this.endOf(stored.id);
    this.moves.delete(key(token));
    if (own) this.sessions.set(key(token), { ...own, login: id });
  }

  /** Signs one account out everywhere. */
  private endOf(login: string) {
    for (const [k, s] of this.sessions)
      if (s.login === login) {
        this.sessions.delete(k);
        this.moves.delete(k);
      }
  }

  users(): UserInfo[] {
    const state = (invite: StoredUser['invite']): UserInfo['state'] =>
      !invite ? 'ready' : invite.until > this.now() ? 'invited' : 'expired';
    const first = this.first();
    return [
      ...(first
        ? [
            {
              ...{ name: first.name, role: first.role, rights: first.rights, since: '' },
              ...(first.shown && { shown: first.shown }),
              state: state(first.invite),
            },
          ]
        : []),
      ...this.invited().map(({ name, role, rights, createdAt, invite }) => ({
        ...{ name, role, rights, since: createdAt, state: state(invite) },
      })),
    ];
  }

  /**
   * Password and code once, then an administrator changes people and the certificate without
   * being asked again, in this session only. The own login still asks every time.
   */
  unlock(who: Who, token: string, proof: Proof): Promise<{ ok: true } | LoginError> {
    return this.attempt(
      who,
      async () => {
        const by = this.bySession(token);
        if (by?.role !== 'admin') return { error: 'role' };
        if (!(await this.prove(by, proof))) return { error: 'login' };
        this.stayUnlocked(token);
        this.signIns.add('unlocked', who, by.name);
        return { ok: true };
      },
      this.bySession(token)?.name,
    );
  }

  lock(token: string) {
    const session = this.sessions.get(key(token));
    if (session) delete session.unlocked;
  }

  private stayUnlocked(token: string) {
    const session = this.sessions.get(key(token));
    if (session) session.unlocked = this.now() + UNLOCK_MS;
  }

  /** What the first account is called; '' = as it signs in. */
  get firstName(): string {
    return this.first()?.shown ?? '';
  }

  private unlockedFor(token: string): number {
    return Math.max(0, (this.sessions.get(key(token))?.unlocked ?? 0) - this.now());
  }

  /** Runs a change that needs the unlocked session. One that is made keeps it unlocked. */
  whileUnlocked<T extends object>(
    token: string,
    run: (by: User) => T | LoginError,
  ): T | LoginError {
    const by = this.user(token);
    if (by?.role !== 'admin') return { error: 'role' };
    if (this.unlockedFor(token) === 0) return { error: 'unlock' };
    const result = run(by);
    if (!('error' in result)) this.stayUnlocked(token);
    return result;
  }

  /** Every name somebody signs in with. */
  private names(): string[] {
    const first = this.first()?.shown;
    return [FIRST_USER, ...(first ? [first] : []), ...this.invited().map((u) => u.name)];
  }

  /** After a restore into an empty StrataProx: the first account is called as it was, unless it has a name. */
  nameAsIn(token: string, dir: string): void {
    const name = Login.firstIn(dir);
    if (name && this.bySession(token)?.name === FIRST_USER && !this.first()?.shown)
      this.setShown(token, name);
  }

  /** What the first account is called from now on; it can sign in with both. */
  setShown(token: string, name: string): { ok: true } | LoginError {
    const by = this.bySession(token);
    if (by?.name !== FIRST_USER) return { error: 'role' };
    const wanted = name.normalize('NFKC').trim();
    if (wanted && !NAME.test(wanted)) return { error: 'name' };
    const others = this.invited().map((u) => fold(u.name));
    if (others.includes(fold(wanted))) return { error: 'taken' };
    const rest = { ...by };
    delete rest.shown;
    this.save({ ...rest, ...(wanted && fold(wanted) !== FIRST_USER && { shown: wanted }) });
    return { ok: true };
  }

  /** How whoever is signed in wants to see StrataProx, wherever they sign in. */
  setExpert(token: string, expert: boolean): { ok: true } | LoginError {
    const by = this.bySession(token);
    if (!by) return { error: 'role' };
    this.save({ ...by, expert });
    return { ok: true };
  }

  /** For the list of what happened: something about a customer. */
  note(
    who: Who,
    event: 'customerAdded' | 'customerRemoved',
    by: string | undefined,
    about: string,
  ) {
    this.signIns.add(event, who, by, about);
  }

  /** Rights that name something that is gone go too. */
  forgetRights(what: 'customers' | 'projects', ids: readonly string[]) {
    const users = this.invited();
    const next = users.map((u) => {
      const list = Object.entries(u.rights[what] ?? {}).filter(([id]) => !ids.includes(id));
      const rights = { ...u.rights };
      delete rights[what];
      return {
        ...u,
        rights: { ...rights, ...(list.length && { [what]: Object.fromEntries(list) }) },
      };
    });
    if (JSON.stringify(next) !== JSON.stringify(users)) this.saveUsers(next);
  }

  private invitation() {
    const code = newCode();
    const until = this.now() + INVITE_MS;
    return { code, invite: { code: key(letters(code)), until } };
  }

  /** The code is shown only this once; with it the new user chooses a password. */
  addUser(
    who: Who,
    token: string,
    name: string,
    role: string,
    given: unknown = {},
  ): Invited | LoginError {
    const rights = role === 'admin' ? {} : parseRights(given);
    return this.whileUnlocked(token, (by): Invited | LoginError => {
      const wanted = name.normalize('NFKC').trim();
      const users = this.invited();
      if (!NAME.test(wanted) || !isRole(role) || !rights) return { error: 'name' };
      if (this.names().some((n) => fold(n) === fold(wanted))) return { error: 'taken' };
      if (users.length >= MAX_USERS) return { error: 'busy' };
      const { code, invite } = this.invitation();
      const createdAt = new Date(this.now()).toISOString();
      this.saveUsers([
        ...users,
        { ...EMPTY, id: random(), name: wanted, role, rights, createdAt, invite },
      ]);
      this.signIns.add('userAdded', who, by.name, wanted);
      return { code, until: new Date(invite.until).toISOString() };
    });
  }

  /** Who could sign in when a backup of StrataProx was made, without the first account. */
  static in(dir: string): RestorePerson[] {
    return Login.kept(dir).map(({ name, role, invite }) => ({
      ...{ name, role, state: 'new' as const, ready: !invite },
    }));
  }
  /** What the first account was called in a backup; '' = nothing of its own. */
  static firstIn(dir: string): string {
    try {
      const read = JSON.parse(readFileSync(join(dir, 'login.json'), 'utf8')) as { shown?: unknown };
      return typeof read.shown === 'string' && NAME.test(read.shown) ? read.shown : '';
    } catch {
      return '';
    }
  }
  /**
   * Whether whoever is signed in signs in now as they did at the time of a backup: `same`, with
   * another authenticator or password (`other`), or they are not in it (`none`).
   */
  ownIn(token: string, dir: string): 'same' | 'other' | 'none' {
    const me = this.bySession(token);
    if (!me) return 'none';
    const then =
      me.name === FIRST_USER
        ? Login.firstOf(dir)
        : Login.kept(dir).find((u) => !u.invite && fold(u.name) === fold(me.name));
    if (!then?.secret) return 'none';
    return then.secret === me.secret && then.hash === me.hash ? 'same' : 'other';
  }
  private static firstOf(dir: string): Partial<StoredLogin> | null {
    try {
      return JSON.parse(readFileSync(join(dir, 'login.json'), 'utf8')) as Partial<StoredLogin>;
    } catch {
      return null;
    }
  }
  private static kept(dir: string): StoredUser[] {
    try {
      const read = JSON.parse(readFileSync(join(dir, 'users.json'), 'utf8')) as { users?: unknown };
      return (Array.isArray(read.users) ? (read.users as StoredUser[]) : []).flatMap((u) => {
        const before = BEFORE[u?.role as string];
        const role = before ? 'member' : u?.role;
        const rights = role === 'admin' ? {} : (before ?? parseRights(u?.rights ?? {}));
        const whole = [u?.name, u?.salt, u?.hash, u?.secret].every((x) => typeof x === 'string');
        return whole && NAME.test(u.name) && isRole(role) && rights ? [{ ...u, role, rights }] : [];
      });
    } catch {
      return [];
    }
  }
  /** Nobody but the first account is here: only then may the logins of a backup count again. */
  get alone(): boolean {
    return this.invited().length === 0;
  }
  /** Whether somebody signs in with this name already. */
  taken = (name: string): boolean => this.names().some((n) => fold(n) === fold(name));

  /**
   * Brings people of a backup back. Their password of then never counts beside logins that are in
   * use: they are invited, with a code that is shown only this once. `login` only where nobody else
   * is here yet. Somebody who is here stays as they are.
   */
  takeBack(
    who: Who,
    token: string,
    dir: string,
    wanted: Readonly<Record<string, 'login' | 'invite'>>,
    /** What of their rights still means something here. */
    rightsHere: (rights: Rights) => Rights,
  ): { invited: { name: string; code: string; until: string }[]; taken: number } | LoginError {
    return this.whileUnlocked(token, (by) => {
      const { alone } = this;
      const users = this.invited();
      const invited: { name: string; code: string; until: string }[] = [];
      const names: string[] = [];
      for (const { name, role, rights, createdAt, ...old } of Login.kept(dir)) {
        const how = Object.hasOwn(wanted, name) ? wanted[name] : undefined;
        if (!how || users.length >= MAX_USERS) continue;
        if (this.taken(name) || names.some((n) => fold(n) === fold(name))) continue;
        const own = { name, role, rights: rightsHere(rights), createdAt: String(createdAt ?? '') };
        if (how === 'login' && alone && !old.invite && old.hash && old.secret) {
          const { salt, hash, secret, recovery, expert } = old;
          users.push({
            ...{ version: 1, id: random(), salt, hash, secret, ...own },
            ...{ ...(recovery && { recovery }), ...(expert && { expert }) },
          });
        } else {
          const { code, invite } = this.invitation();
          users.push({ ...EMPTY, id: random(), ...own, invite });
          invited.push({ name, code, until: new Date(invite.until).toISOString() });
        }
        names.push(name);
      }
      if (names.length > 0) this.saveUsers(users);
      for (const name of names) this.signIns.add('userAdded', who, by.name, name);
      return { invited, taken: names.length };
    });
  }

  /** How many seconds the session is still unlocked; 0 = password and code are asked first. */
  unlockedSeconds = (token: string): number => Math.ceil(this.unlockedFor(token) / 1000);

  /** A change of someone else; the sessions they had end. `next` = null takes them away. */
  private changeUser<T extends object>(
    who: Who,
    token: string,
    name: string,
    event: 'userInvited' | 'userRole' | 'userRemoved',
    next: (user: StoredUser) => StoredUser | null,
    result: () => T,
    signOut = true,
  ): T | LoginError {
    return this.whileUnlocked(token, (by): T | LoginError => {
      const users = this.invited();
      const user = users.find((u) => u.name === name);
      if (!user) return { error: 'unknownUser' };
      if (user.name === by.name) return { error: 'role' };
      this.saveUsers(users.flatMap((u) => (u === user ? (next(u) ?? []) : u)));
      if (signOut) this.endOf(user.id);
      this.signIns.add(event, who, by.name, name);
      return result();
    });
  }

  /** A new invitation: password, authenticator and recovery codes of before no longer count. */
  inviteAgain(who: Who, token: string, name: string): Invited | LoginError {
    const { code, invite } = this.invitation();
    // The first account has a file of its own. Until it is set up again it cannot sign in.
    if (name === FIRST_USER)
      return this.whileUnlocked(token, (by): Invited | LoginError => {
        const first = this.first();
        if (!first) return { error: 'unknownUser' };
        if (by.name === FIRST_USER) return { error: 'role' };
        this.save({
          ...{ ...EMPTY, id: random(), name, role: 'admin', rights: {}, invite },
          ...(first.shown && { shown: first.shown }),
        });
        this.endOf(first.id);
        this.signIns.add('userInvited', who, by.name, name);
        return { code, until: new Date(invite.until).toISOString() };
      });
    return this.changeUser(
      ...([who, token, name, 'userInvited'] as const),
      ({ role, rights, createdAt }) => ({
        ...{ ...EMPTY, id: random(), name, role, rights, createdAt, invite },
      }),
      () => ({ code, until: new Date(invite.until).toISOString() }),
    );
  }

  /** Counts at once, also where they are signed in: the rights are asked with every request. */
  setRights(
    who: Who,
    token: string,
    name: string,
    role: string,
    given: unknown,
  ): { ok: true } | LoginError {
    const rights = role === 'admin' ? {} : parseRights(given);
    if (!isRole(role) || !rights) return { error: 'role' };
    return this.changeUser(
      ...([who, token, name, 'userRole'] as const),
      (user) => ({ ...user, role, rights }),
      () => ({ ok: true }),
      false,
    );
  }

  removeUser(who: Who, token: string, name: string): { ok: true } | LoginError {
    return this.changeUser(
      ...([who, token, name, 'userRemoved'] as const),
      () => null,
      () => ({ ok: true }),
    );
  }

  changePassword(
    who: Who,
    token: string,
    proof: Proof,
    next: string,
    repeat: string,
  ): Promise<{ ok: true } | LoginError> {
    return this.attempt(
      who,
      async () => {
        const wrong = notAllowed(next, repeat);
        if (wrong) return wrong;
        const proven = await this.prove(this.bySession(token), proof);
        if (!proven) return { error: 'login' };
        const salt = randomBytes(16).toString('base64url');
        this.renew({ ...proven.stored, salt, hash: await derive(next, salt) }, token);
        this.signIns.add('password', who, proven.stored.name);
        return { ok: true };
      },
      this.bySession(token)?.name,
    );
  }

  /** The secret for another authenticator; the old one stays until the new one is proven. */
  beginMove(who: Who, token: string, proof: Proof): Promise<{ secret: string } | LoginError> {
    return this.attempt(
      who,
      async () => {
        if (!(await this.prove(this.bySession(token), proof))) return { error: 'login' };
        const secret = newSecret();
        this.moves.set(key(token), { secret, until: this.now() + PENDING_MS });
        return { secret };
      },
      this.bySession(token)?.name,
    );
  }

  finishMove(who: Who, token: string, code: string): Promise<{ ok: true } | LoginError> {
    return this.attempt(
      who,
      async () => {
        const stored = this.bySession(token);
        const move = this.moves.get(key(token));
        if (!stored || !move || move.until <= this.now()) return { error: 'expired' };
        const step = matchCode(move.secret, code, this.now());
        if (step === null) return { error: 'code' };
        this.renew({ ...stored, secret: move.secret }, token);
        this.usedStep.set(stored.name, step);
        this.signIns.add('authenticator', who, stored.name);
        return { ok: true };
      },
      this.bySession(token)?.name,
    );
  }

  /** New recovery codes; those of before no longer count. They are shown only this once. */
  makeRecoveryCodes(
    who: Who,
    token: string,
    proof: Proof,
  ): Promise<{ codes: string[] } | LoginError> {
    return this.attempt(
      who,
      async () => {
        const proven = await this.prove(this.bySession(token), proof);
        if (!proven) return { error: 'login' };
        const codes = Array.from({ length: RECOVERY_CODES }, newCode);
        const madeAt = new Date(this.now()).toISOString();
        this.save({
          ...proven.stored,
          recovery: { madeAt, codes: codes.map((c) => key(letters(c))) },
        });
        this.signIns.add('codes', who, proven.stored.name);
        return { codes };
      },
      this.bySession(token)?.name,
    );
  }

  /**
   * Signs out the session `id`, or every other one of the same account. An administrator can end
   * those of others too, one by one.
   */
  endOthers(who: Who, token: string, id: string | null) {
    const own = key(token);
    const by = this.bySession(token);
    if (!by) return;
    const gone = [...this.sessions].filter(
      ([k, s]) =>
        k !== own &&
        (id === null
          ? s.login === by.id
          : s.id === id && (by.role === 'admin' || s.login === by.id)),
    );
    for (const [k] of gone) this.sessions.delete(k);
    if (gone.length > 0) this.signIns.add('ended', who, by.name);
  }

  /** First step of the setup: whoever knows the setup code may go on, for a quarter of an hour. */
  begin(who: Who, code: string): Promise<{ pending: string } | LoginError> {
    return this.attempt(who, async () => {
      if (this.exists || !same(letters(code), letters(setupCode(this.dataDir))))
        return { error: 'setupCode' };
      return { pending: this.setUp('') };
    });
  }

  /** The same for someone who was invited, with their name and the code they got. */
  join(who: Who, name: string, code: string): Promise<{ pending: string } | LoginError> {
    return this.attempt(who, async () => {
      const user = this.openInvitation(name);
      // Compared in any case, so a wrong name takes as long.
      const right = same(user?.invite?.code ?? '', key(letters(code)));
      return user && right ? { pending: this.setUp(user.name) } : { error: 'invitation' };
    });
  }

  private openInvitation(name: string): StoredUser | undefined {
    if (!this.exists) return undefined;
    const first = this.first();
    const all = [...(first?.invite ? [{ ...first, createdAt: '' }] : []), ...this.invited()];
    const wanted = fold(name);
    return all.find(
      (u) =>
        (fold(u.name) === wanted || (u.shown && fold(u.shown) === wanted)) &&
        u.invite &&
        u.invite.until > this.now(),
    );
  }

  private setUp(user: string): string {
    const pending = random();
    // One secret for the whole setup: a page loaded again shows the code already scanned.
    this.pending.set(pending, {
      ...{ secret: newSecret(), stored: null, until: this.now() + PENDING_MS, user },
    });
    while (this.pending.size > MAX_PENDING) this.pending.delete(this.pending.keys().next().value!);
    return pending;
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
    if (!p || p.until <= this.now()) return null;
    // An invitation that was taken back or used meanwhile no longer counts.
    return (p.user ? this.openInvitation(p.user) : !this.exists) ? p : null;
  }

  /** The secret of a setup that is under way, to show its page again after a wrong code. */
  pendingSecret(pending: string): string | null {
    return this.underWay(pending)?.stored?.secret ?? null;
  }

  finish(who: Who, pending: string, code: string): Promise<LoginResult> {
    return this.attempt(who, async () => {
      const under = this.underWay(pending);
      const stored = under?.stored;
      if (!stored) return { error: 'expired' };
      const step = matchCode(stored.secret, code, this.now());
      if (step === null) return { error: 'code' };
      if (under.user === FIRST_USER) {
        const first = this.first()!;
        this.save({
          ...{ ...stored, name: FIRST_USER, role: 'admin', rights: {} },
          ...(first.shown && { shown: first.shown }),
        });
        this.pending.delete(pending);
        this.usedStep.set(FIRST_USER, step);
        this.signIns.add('setup', who);
        return { session: this.start(stored.id, who) };
      }
      if (under.user) {
        this.saveUsers(
          this.invited().map(({ invite, ...u }) =>
            u.name === under.user ? { ...u, ...stored } : { ...u, ...(invite && { invite }) },
          ),
        );
        this.pending.delete(pending);
        this.usedStep.set(under.user, step);
        this.signIns.add('setup', who, under.user);
        return { session: this.start(stored.id, who) };
      }
      this.save({ ...stored, name: FIRST_USER, role: 'admin', rights: {} });
      try {
        unlinkSync(join(this.dataDir, 'setup-code'));
      } catch {
        // Already gone.
      }
      this.pending.clear();
      this.usedStep.set(FIRST_USER, step);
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
    /** Signed in already, they prove once more who they are: no stranger at the door. */
    by = '',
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
        'error' in result &&
        ['login', 'setupCode', 'invitation', 'code'].includes((result as LoginError).error);
      if (wrong) {
        this.signIns.add(by ? 'notUnlocked' : 'failed', who, by);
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
