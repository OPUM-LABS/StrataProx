// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecureContext, createServer as createTlsServer, TLSSocket } from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { NightMail } from '../service/mail.ts';
import type { Night } from '../service/nightText.ts';
import { headerText } from '../service/smtp.ts';
import { certificate } from '../service/tls.ts';
import type { ServiceServer } from '../src/lib/serviceTypes.ts';
import { asked } from './asked.ts';

/** Made up here: this password opens nothing. */
const SECRET = 'only-for-this-test';
const dir = mkdtempSync(join(tmpdir(), 'strataprox-mail-'));
const cert = certificate(join(dir), ['localhost']);

interface Mail {
  to: string[];
  text: string;
  subject: string;
  encrypted: boolean;
}
const got: Mail[] = [];
/** Every line the server heard in the clear. */
let clear: string[] = [];
let offers = { starttls: true, auth: 'AUTH PLAIN LOGIN', refuse: '' };

/** A small mail server. */
function serve(socket: Socket, encrypted: boolean, greet = true) {
  const say = (s: string) => socket.write(`${s}\r\n`);
  let buffer = '';
  let to: string[] = [];
  let data: string[] | null = null;
  let login: string[] | null = null;
  socket.on('error', () => {});
  if (greet) say('220-hello\r\n220 test');
  const check = (user: string, password: string) =>
    say(user === 'planner' && password === SECRET ? '235 ok' : '535 5.7.8 wrong');
  const onLine = (line: string) => {
    if (data) {
      if (line !== '.') return void data.push(line);
      const all = data.join('\n');
      const [head = '', body = ''] = all.split('\n\n');
      const words = /^Subject: (.*(?:\n .*)*)/m.exec(head)![1]!;
      const subject = words.replace(/\n /g, '').replace(/=\?UTF-8\?B\?(.*?)\?=/g, (_, b: string) => Buffer.from(b, 'base64').toString()); // prettier-ignore
      got.push({ to, subject, encrypted, text: Buffer.from(body, 'base64').toString() });
      data = null;
      return say('250 queued');
    }
    if (!encrypted) clear.push(line);
    if (login) {
      login.push(Buffer.from(line, 'base64').toString());
      if (login.length < 2) return say('334 UGFzc3dvcmQ6');
      const [user, password] = login as [string, string];
      login = null;
      return check(user, password);
    }
    const word = line.split(' ')[0]!.toUpperCase();
    if (word === 'EHLO')
      return say(
        [
          '250-test',
          ...(offers.starttls && !encrypted ? ['250-STARTTLS'] : []),
          ...(offers.auth && encrypted ? [`250-${offers.auth}`] : []),
          '250 SIZE 100000',
        ].join('\r\n'),
      );
    if (word === 'STARTTLS') {
      say('220 go');
      socket.off('data', onData);
      return serve(
        new TLSSocket(socket, {
          isServer: true,
          secureContext: createSecureContext({ cert: cert.cert, key: cert.key }),
        }),
        true,
        false,
      );
    }
    if (line === 'AUTH LOGIN') {
      login = [];
      return say('334 VXNlcm5hbWU6');
    }
    if (word === 'AUTH') {
      const [, user = '', password = ''] = Buffer.from(line.split(' ')[2]!, 'base64').toString().split('\0'); // prettier-ignore
      return check(user, password);
    }
    if (word === 'RCPT') {
      if (offers.refuse && line.includes(offers.refuse)) return say('550 no such user');
      to = [...to, /<(.*)>/.exec(line)![1]!];
    }
    if (word === 'DATA') {
      data = [];
      return say('354 go');
    }
    if (word === 'QUIT') return void socket.end('221 bye\r\n');
    return say('250 ok');
  };
  const onData = (c: Buffer) => {
    buffer += c.toString();
    for (let i = buffer.indexOf('\r\n'); i >= 0; i = buffer.indexOf('\r\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      onLine(line);
    }
  };
  socket.on('data', onData);
}

const plain = createServer((s) => serve(s, false));
const secure = createTlsServer({ cert: cert.cert, key: cert.key }, (s) => serve(s, true));
const odd = createServer((s) => {
  s.on('error', () => {});
  s.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});
const portOf = (s: Server) => (s.address() as AddressInfo).port;
beforeAll(async () => {
  for (const s of [plain, secure, odd]) await new Promise<void>((r) => s.listen(0, 'localhost', r));
});
afterAll(() => {
  for (const s of [plain, secure, odd]) s.close();
  rmSync(dir, { recursive: true, force: true });
});

const log: string[] = [];
const settings = (more: Record<string, unknown> = {}) => ({
  ...{ host: 'localhost', port: portOf(plain), security: 'starttls', user: 'planner' },
  ...{ password: SECRET, from: 'strataprox@example.com', to: ['admin@example.com'] },
  ...{ when: 'new', locale: 'en' },
  ...more,
});
const mailer = (more?: Record<string, unknown>, trusted = true) => {
  const m = new NightMail(mkdtempSync(join(dir, 'data-')), (l) => log.push(l), trusted ? { ca: cert.cert } : {}); // prettier-ignore
  m.save(settings(more));
  return m;
};

describe('sending', () => {
  it('signs in only after STARTTLS, and to every recipient', async () => {
    clear = [];
    const m = mailer({ to: ['admin@example.com', 'team@example.com'] });
    expect(await m.test()).toEqual({ ok: true });
    expect(got.at(-1)).toMatchObject({
      ...{ encrypted: true, subject: 'StrataProx: test email' },
      to: ['admin@example.com', 'team@example.com'],
    });
    expect(clear.map((l) => l.split(' ')[0])).toEqual(['EHLO', 'STARTTLS']);
    expect(m.state().last).toMatchObject({ ok: true });
  });

  it('works with TLS from the start, with AUTH LOGIN, and in the clear without a login', async () => {
    expect(await mailer({ port: portOf(secure), security: 'tls' }).test()).toEqual({ ok: true });
    offers = { ...offers, auth: 'AUTH LOGIN' };
    expect(await mailer().test()).toEqual({ ok: true });
    offers = { ...offers, auth: 'AUTH PLAIN LOGIN' };
    const open = mailer({ security: 'none', user: '', password: null, locale: 'de' });
    expect(await open.test()).toEqual({ ok: true });
    expect(got.at(-1)).toMatchObject({ encrypted: false, subject: 'StrataProx: Test-E-Mail' });
  });

  it('says why it did not work, and sends no password where it is not safe', async () => {
    const kind = async (more: Record<string, unknown>, trusted = true) => {
      const r = await mailer(more, trusted).test();
      return r.ok ? 'ok' : r.kind;
    };
    expect(await kind({ password: 'other' })).toBe('login');
    clear = [];
    // A certificate nobody vouches for, and a server that takes the encryption away.
    expect(await kind({}, false)).toBe('certificate');
    offers = { ...offers, starttls: false };
    expect(await kind({})).toBe('noTls');
    offers = { ...offers, starttls: true, refuse: 'gone@' };
    expect(clear.some((l) => l.startsWith('AUTH'))).toBe(false);
    expect(await kind({ to: ['gone@example.com'] })).toBe('refused');
    // The others get it all the same, and it is said who does not.
    const some = mailer({ to: ['admin@example.com', 'gone@example.com', 'team@example.com'] });
    expect(await some.test()).toEqual({ ok: true, refused: ['gone@example.com'] });
    expect(got.at(-1)!.to).toEqual(['admin@example.com', 'team@example.com']);
    expect([some.state().last?.ok, some.unsent()]).toEqual([true, []]);
    offers = { ...offers, refuse: '' };
    expect(await kind({ port: portOf(odd) })).toBe('answer');
    expect(await kind({ port: 1 })).toBe('connect');
    expect(log.join('\n')).not.toMatch(/only-for-this-test|example\.com/);
  });

  it('writes long subjects of any language in short words', () => {
    const s = 'StrataProx: ä 3 Probleme, 12 Aufgaben fällig, und noch mehr Wörter für die Zeile';
    const lines = headerText(s).split('\r\n');
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.trim().length).toBeLessThanOrEqual(75);
    expect(headerText('a\r\nBcc: x@example.com' + 'ä')).not.toMatch(/Bcc/);
  });
});

describe('the settings', () => {
  it('keep the password for the service alone', async () => {
    const data = mkdtempSync(join(dir, 'keep-'));
    const m = new NightMail(data, () => {}, { ca: cert.cert });
    expect(m.state()).toEqual({ settings: null, hasPassword: false, last: null });
    m.save(settings());
    expect(m.state().hasPassword).toBe(true);
    expect(JSON.stringify(m.state())).not.toContain(SECRET);
    expect(statSync(join(data, 'mail.json')).mode & 0o777).toBe(0o600);
    // Kept for the same account; another server would get it, so it is asked for again.
    m.save(settings({ password: null, to: ['other@example.com'] }));
    expect(await m.test()).toEqual({ ok: true });
    expect(() => m.save(settings({ password: null, host: 'mail.example.org' }))).toThrow('mailPassword'); // prettier-ignore
    expect(() => m.save(settings({ password: null, user: 'someone' }))).toThrow('mailPassword');
    m.off();
    expect(m.state().settings).toBeNull();
    expect(() => readFileSync(join(data, 'mail.json'))).toThrow();
  });

  it.each([
    { to: [] },
    { to: ['a@example.com>\r\nRCPT TO:<b@example.com'] },
    { from: 'no address' },
    { host: 'mail server' },
    { port: 0 },
    { security: 'none' },
    { user: 'a\0b' },
  ])('refuse %j', (more) => {
    const m = new NightMail(mkdtempSync(join(dir, 'bad-')), () => {});
    expect(() => m.save(settings(more))).toThrow('input');
  });

  it('are reached over the API', async () => {
    const mail = new NightMail(mkdtempSync(join(dir, 'api-')), () => {}, { ca: cert.cert });
    const ask = async (path: string, body: unknown = null) => {
      const r = await api(asked({ mail }), path, new URLSearchParams(), body === null ? null : JSON.stringify(body)); // prettier-ignore
      return { status: r!.status, body: JSON.parse(String(r!.body)) as Record<string, unknown> };
    };
    expect((await ask('/api/mail/test', {})).status).toBe(404);
    expect((await ask('/api/mail', settings({ password: null }))).body.error).toBe('mailPassword');
    expect((await ask('/api/mail', settings())).status).toBe(200);
    expect((await ask('/api/mail')).body).toMatchObject({ hasPassword: true });
    expect((await ask('/api/mail/test', {})).body).toEqual({ ok: true });
    expect((await ask('/api/mail/off', {})).status).toBe(200);
    expect((await ask('/api/mail')).body.settings).toBeNull();
  });
});

describe('after the nightly read', () => {
  const server = (error: ServiceServer['error'] = null): ServiceServer => ({
    ...{ id: 'a', address: '192.0.2.11', fingerprint: '', reading: false, outdated: false, error },
    last: { at: '', name: 'prod', servers: 3, failed: 0 },
  });
  const night = (more: Partial<Night> = {}): Night => ({
    ...{
      id: 'p1',
      project: 'Büro',
      problems: [],
      due: [],
      stalled: [],
      ready: [],
      done: ['Check Ceph'],
    },
    ...more,
  });
  const bad = { key: 'backup:pve1', text: 'pve1: the last backup failed (5 hours ago)' };

  it('writes when something is new, and not again for the same', async () => {
    const m = mailer();
    const before = got.length;
    await m.night([server()], () => [night()]);
    expect(got.length).toBe(before);
    await m.night([server()], () => [night({ problems: [bad] })]);
    expect(got.at(-1)!.subject).toBe('StrataProx: 1 problem');
    expect(got.at(-1)!.text).toContain(
      '== Büro ==\r\n\r\nWrong:\r\n- pve1: the last backup failed',
    );
    expect(got.at(-1)!.text).toContain('Completed by the read:\r\n- Check Ceph');
    await m.night([server()], () => [night({ problems: [{ ...bad, text: 'later' }] })]);
    expect(got.length).toBe(before + 1);
    // Gone and back again is new.
    await m.night([server()], () => [night()]);
    await m.night([server()], () => [night({ problems: [bad] })]);
    expect(got.length).toBe(before + 2);
  });

  it('tells once what would be missing after a loss, and again when it is open anew', async () => {
    const m = mailer();
    const before = got.length;
    const ready = [
      { key: 'ready:key:missing', text: 'The key of the backups, on paper: missing' },
      { key: 'ready:file:old', text: 'A rescue file outside the cluster: out of date' },
    ];
    await m.night([server()], () => [night({ ready })]);
    expect(got.at(-1)!.subject).toBe('StrataProx: 2 open points for a loss');
    expect(got.at(-1)!.text).toContain(
      'Not ready for a loss yet:\r\n- The key of the backups, on paper: missing',
    );
    expect(got.at(-1)!.text).not.toContain('All is well');
    await m.night([server()], () => [night({ ready })]);
    await m.night([server()], () => [night({ ready: ready.slice(0, 1) })]);
    expect(got.length).toBe(before + 1);
    await m.night([server()], () => [night({ ready })]);
    expect(got.length).toBe(before + 2);
  });

  it('writes when a server could not be read, and tries again when the mail failed', async () => {
    const m = mailer();
    const before = got.length;
    const failed = [server({ at: '', kind: 'unreachable', detail: '' })];
    offers = { ...offers, starttls: false };
    await m.night(failed, () => []);
    expect(got.length).toBe(before);
    expect(m.state().last).toMatchObject({ ok: false, kind: 'noTls' });
    offers = { ...offers, starttls: true };
    await m.night(failed, () => []);
    expect(got.at(-1)!.text).toContain('Not read tonight:\r\n- prod: no connection.');
  });

  it('writes every night if asked to, and never without settings', async () => {
    const m = mailer({ when: 'always' });
    const before = got.length;
    await m.night([server()], () => [night()]);
    await m.night([server()], () => [night()]);
    expect(got.length).toBe(before + 2);
    expect(got.at(-1)!.subject).toBe('StrataProx: all is well');
    m.off();
    await m.night([server()], () => [night({ problems: [bad] })]);
    expect(got.length).toBe(before + 2);
  });
});
