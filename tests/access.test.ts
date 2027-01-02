// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accessApi } from '../service/access.ts';
import { Login, resetLogin, setupCode, type Proof } from '../service/login.ts';
import { browserOf, plainAddress, SignIns, type Who } from '../service/signIns.ts';
import { codeAt, stepOf } from '../service/totp.ts';
import type { AccessState, SignInRecord } from '../src/lib/serviceTypes.ts';
import { failedLately, phoneLost } from '../src/lib/signIns.ts';

const PASSWORD = 'correct horse battery';
const NEXT = 'another horse battery';
const HERE: Who = { address: '192.0.2.10', browser: 'Firefox, macOS' };
const THERE: Who = { address: '192.0.2.20', browser: 'Chrome, Windows' };

describe('the page “Settings”', { timeout: 60_000 }, () => {
  let dir = '';
  let now = 0;
  let login: Login;
  let secret = '';
  /** The current code of the authenticator; every use needs the next time step. */
  const code = (of = secret) => {
    now += 30_000;
    return codeAt(of, stepOf(now));
  };
  const proof = (password = PASSWORD, c = code()): Proof => ({ password, code: c });
  const enter = async (who = HERE, p = proof()) => {
    const r = await login.signIn(who, p);
    if (!('session' in r)) throw new Error(r.error);
    return r.session;
  };
  const file = () => readFileSync(join(dir, 'login.json'), 'utf8');

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-access-'));
    now = Date.UTC(2026, 11, 23);
    login = new Login(dir, () => now);
    const begun = await login.begin(HERE, setupCode(dir));
    const pending = 'pending' in begun ? begun.pending : '';
    const chosen = await login.choose(HERE, pending, PASSWORD, PASSWORD);
    secret = 'secret' in chosen ? chosen.secret : '';
    await login.finish(HERE, pending, code());
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('changes the password only with the old one and a code, and signs out the others', async () => {
    const here = await enter();
    const there = await enter(THERE);
    const change = (p: Proof, next = NEXT, repeat = next) =>
      login.changePassword(HERE, here, p, next, repeat);
    expect(await change(proof(), 'short')).toEqual({ error: 'short' });
    expect(await change(proof(), NEXT, 'other')).toEqual({ error: 'different' });
    expect(await change(proof('wrong password'))).toEqual({ error: 'login' });
    expect(await change(proof(PASSWORD, '000000'))).toEqual({ error: 'login' });
    expect([login.valid(here), login.valid(there)]).toEqual([true, true]);

    expect(await change(proof())).toEqual({ ok: true });
    expect([login.valid(here), login.valid(there)]).toEqual([true, false]);
    expect(file()).not.toContain(NEXT);
    expect(await login.signIn(THERE, proof(PASSWORD))).toEqual({ error: 'login' });
    // The authenticator is the same.
    expect(login.valid(await enter(THERE, proof(NEXT)))).toBe(true);
  });

  it('moves to another authenticator, and keeps the old one until the new one is proven', async () => {
    const here = await enter();
    const there = await enter(THERE);
    expect(await login.beginMove(HERE, here, proof('wrong password'))).toEqual({ error: 'login' });
    const begun = await login.beginMove(HERE, here, proof());
    const next = 'secret' in begun ? begun.secret : '';
    expect(next).toMatch(/^[A-Z2-7]{32}$/);
    expect(await login.finishMove(HERE, here, '000000')).toEqual({ error: 'code' });
    // Of another session, or of the old one: no.
    expect(await login.finishMove(THERE, there, code(next))).toEqual({ error: 'expired' });
    expect(file()).toContain(secret);
    expect(login.valid(await enter())).toBe(true);

    expect(await login.finishMove(HERE, here, code(next))).toEqual({ ok: true });
    expect(login.valid(there)).toBe(false);
    expect(await login.signIn(HERE, proof(PASSWORD, code(secret)))).toEqual({ error: 'login' });
    expect(login.valid(await enter(HERE, proof(PASSWORD, code(next))))).toBe(true);
  });

  it('gives a quarter of an hour for the other authenticator', async () => {
    const here = await enter();
    const begun = await login.beginMove(HERE, here, proof());
    now += 16 * 60_000;
    const c = code('secret' in begun ? begun.secret : '');
    expect(await login.finishMove(HERE, here, c)).toEqual({ error: 'expired' });
  });

  it('takes each recovery code once, only with the password, and keeps none in plain text', async () => {
    const here = await enter();
    const made = await login.makeRecoveryCodes(HERE, here, proof());
    const codes = 'codes' in made ? made.codes : [];
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/);
      expect(file()).not.toContain(c);
      expect(file()).not.toContain(c.replaceAll('-', ''));
    }
    // A wrong password does not spend it.
    expect(await login.signIn(THERE, proof('wrong password', codes[0]))).toEqual({
      error: 'login',
    });
    const typed = codes[0]!.toLowerCase().replaceAll('-', ' ');
    expect(await login.signIn(THERE, proof(PASSWORD, typed))).toMatchObject({ recovery: true });
    expect(await login.signIn(THERE, proof(PASSWORD, codes[0]))).toEqual({ error: 'login' });
    expect(login.access(here).recovery.left).toBe(7);
    // They stay with another password, and also allow the changes on the page.
    await login.changePassword(HERE, here, proof(PASSWORD, codes[1]), NEXT, NEXT);
    expect(login.access(here).recovery.left).toBe(6);
    expect(await login.signIn(THERE, proof(NEXT, codes[2]))).toMatchObject({ recovery: true });
    // New ones replace them.
    await login.makeRecoveryCodes(HERE, here, proof(NEXT));
    expect(await login.signIn(THERE, proof(NEXT, codes[3]))).toEqual({ error: 'login' });
    expect(statSync(join(dir, 'login.json')).mode & 0o077).toBe(0);
  });

  it('makes an address wait after five wrong tries, here as at the login', async () => {
    const here = await enter();
    for (let i = 0; i < 5; i++)
      await login.changePassword(HERE, here, proof('wrong password'), NEXT, NEXT);
    // Even the right ones, and at the login too.
    now -= 30_000;
    expect(await login.makeRecoveryCodes(HERE, here, proof())).toEqual({
      error: 'locked',
      minutes: 1,
    });
    expect(await login.signIn(HERE, proof())).toEqual({ error: 'locked', minutes: 1 });
    // The session itself goes on.
    expect(login.valid(here)).toBe(true);
  });

  it('shows who is signed in, and signs out one or all others', async () => {
    const here = await enter();
    const there = await enter(THERE);
    const third = await enter({ address: '192.0.2.30', browser: '' });
    const { sessions } = login.access(here);
    // The one of the setup is still there, too.
    expect(sessions.map((s) => [s.address, s.current])).toEqual([
      ['192.0.2.30', false],
      ['192.0.2.20', false],
      ['192.0.2.10', true],
      ['192.0.2.10', false],
    ]);
    // What the page gets is good for nothing but this list.
    for (const token of [here, there, third])
      expect(JSON.stringify(login.access(here))).not.toContain(token);
    login.endOthers(HERE, here, sessions[1]!.id);
    expect([here, there, third].map((s) => login.valid(s))).toEqual([true, false, true]);
    login.endOthers(HERE, here, sessions[2]!.id);
    expect(login.valid(here)).toBe(true);
    login.endOthers(HERE, here, null);
    expect([here, there, third].map((s) => login.valid(s))).toEqual([true, false, false]);
  });

  it('keeps who signed in and failed over a restart, but nothing that was typed', async () => {
    const here = await enter();
    for (let i = 0; i < 3; i++) await login.signIn(THERE, proof('typed by mistake', '123456'));
    const events = (l: Login) =>
      l.access(here).records.map((r) => [r.event, r.address, r.count ?? 1]);
    const expected = [
      ['failed', '192.0.2.20', 3],
      ['in', '192.0.2.10', 1],
      ['setup', '192.0.2.10', 1],
    ];
    expect(events(login)).toEqual(expected);
    // Without a session only the file tells.
    const fromFile = () =>
      new SignIns(dir, () => now).list().map((r) => [r.event, r.address, r.count ?? 1]);
    expect(new Login(dir, () => now).access('').records).toEqual([]);
    expect(fromFile()).toEqual(expected);
    const kept = readFileSync(join(dir, 'sign-ins.json'), 'utf8');
    expect(kept).not.toMatch(/typed|123456/);
    expect(statSync(join(dir, 'sign-ins.json')).mode & 0o077).toBe(0);
    // Also over a forgotten login.
    resetLogin(dir);
    expect(fromFile()).toEqual(expected);
  });

  it('answers the page without ending its session, and gives nothing else away', async () => {
    const here = await enter();
    const ask = async (path: string, body: unknown = null) => {
      const text = body === null ? null : typeof body === 'string' ? body : JSON.stringify(body);
      const context = { login, session: here, who: HERE, host: 'strataprox.example' };
      const r = await accessApi({ ...context, certificates: null, settings: null }, path, text);
      return r && [r.status, JSON.parse(String(r.body)) as unknown];
    };
    const [status, state] = (await ask(''))! as [number, AccessState];
    expect([status, state.passwordMin, state.recovery]).toEqual([
      ...[200, 12],
      { left: 0, madeAt: null },
    ]);
    expect(JSON.stringify(state)).not.toContain(secret);
    // 401 would tell the page that it is signed out.
    expect(await ask('password', { password: 'x', code: '1', next: NEXT, repeat: NEXT })).toEqual([
      ...[400, { error: 'login' }],
    ]);
    const move = (await ask('authenticator', proof()))![1] as { key: string; uri: string };
    expect(move.uri).toBe(
      `otpauth://totp/StrataProx:strataprox.example?secret=${move.key}&issuer=StrataProx`,
    );
    expect(await ask('recovery', {})).toEqual([400, { error: 'login' }]);
    expect(await ask('recovery', '{')).toEqual([400, { error: 'input' }]);
    expect(await ask('recovery', 'null')).toEqual([400, { error: 'login' }]);
    expect(await ask('nothing', {})).toBeNull();
    expect(await ask('password')).toBeNull();
  });
});

describe('the list of sign-ins', () => {
  it('does not let failed attempts push out who was signed in', () => {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-signins-'));
    try {
      let now = Date.UTC(2026, 11, 23);
      const list = new SignIns(dir, () => now);
      list.add('in', HERE);
      for (let i = 0; i < 120; i++) {
        now += 1000;
        list.add('failed', { address: `198.51.100.${i % 250}`, browser: '' });
      }
      expect(list.list()).toHaveLength(51);
      expect(list.list().at(-1)!.event).toBe('in');
      // A file that is broken does not stop the service.
      writeFileSync(join(dir, 'sign-ins.json'), '{"records":');
      expect(new SignIns(dir).list()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('names browsers and addresses as people know them', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)'; // prettier-ignore
    expect(browserOf(`${mac} Chrome/140.0.0.0 Safari/537.36`)).toBe('Chrome, macOS');
    expect(browserOf(`${mac} Chrome/140.0.0.0 Safari/537.36 Edg/140.0`)).toBe('Edge, macOS');
    expect(browserOf(`${mac} Version/26.0 Safari/605.1.15`)).toBe('Safari, macOS');
    expect(browserOf('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('Firefox, Linux'); // prettier-ignore
    expect(browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1')).toBe('Safari, iPhone'); // prettier-ignore
    expect(browserOf('<script>curl</script>')).toBe('');
    expect(plainAddress('::ffff:192.0.2.7')).toBe('192.0.2.7');
    expect(plainAddress('2001:db8::1')).toBe('2001:db8::1');
  });

  it('counts the failed attempts since the sign-in before, and sees a lost phone', () => {
    const r = (event: SignInRecord['event'], count?: number): SignInRecord => ({
      ...{ at: '2026-12-23T10:00:00Z', event, address: '192.0.2.1', browser: '' },
      ...(count ? { count } : {}),
    });
    expect(failedLately([r('in'), r('failed', 4), r('failed'), r('in'), r('failed', 9)])).toBe(5);
    expect(failedLately([r('failed'), r('in'), r('setup')])).toBe(1);
    expect(failedLately([])).toBe(0);
    expect(phoneLost([r('failed'), r('recovery'), r('in')])).toBe(true);
    expect(phoneLost([r('authenticator'), r('recovery')])).toBe(false);
    expect(phoneLost([r('in'), r('recovery')])).toBe(false);
  });
});
