// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'; // prettier-ignore
import { createServer as createTls } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Channels, requestOf, type Message } from '../service/channels.ts';
import { deedOf } from '../service/deeds.ts';
import type { Night } from '../service/nightText.ts';
import { mayAsk } from '../service/roles.ts';
import { certificate } from '../service/tls.ts';
import type { ChannelKind, ServiceServer } from '../src/lib/serviceTypes.ts';
import { asked } from './asked.ts';

/** Made up here: this token opens nothing. */
const TOKEN = 'only-for-this-test';
const dir = mkdtempSync(join(tmpdir(), 'strataprox-channels-'));
const cert = certificate(dir, ['localhost']);
const got: { url: string; headers: IncomingHttpHeaders; body: Record<string, unknown> }[] = [];
let status = 200;
let location = '';
const take = (q: IncomingMessage, r: ServerResponse) => {
  let body = '';
  q.on('data', (c: Buffer) => (body += c.toString()));
  q.on('end', () => {
    got.push({ url: q.url!, headers: q.headers, body: JSON.parse(body) as Record<string, unknown> }); // prettier-ignore
    r.writeHead(status, location ? { location } : {}).end('internal secret of that server');
  });
};
const server = createServer(take);
const secure = createTls({ cert: cert.cert, key: cert.key }, take);
const portOf = (s: Pick<Server, 'address'>) => (s.address() as AddressInfo).port;
const at = (path = '') => `http://localhost:${portOf(server)}${path}`;

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, 'localhost', r));
  await new Promise<void>((r) => secure.listen(0, 'localhost', r));
});
afterAll(() => {
  server.close();
  secure.close();
  rmSync(dir, { recursive: true, force: true });
});

let log: string[] = [];
let data = '';
let channels: Channels;
beforeEach(() => {
  got.length = 0;
  log = [];
  status = 200;
  location = '';
  data = mkdtempSync(join(dir, 'data-'));
  channels = new Channels(data, (l) => log.push(l));
});
const draft = (kind: ChannelKind, more: object = {}) => ({
  ...{ id: null, kind, name: 'Phone', url: at(), token: TOKEN, topic: kind === 'ntfy' ? 'lab' : '' }, // prettier-ignore
  ...{ when: 'new', says: 'all', locale: 'en' },
  ...more,
});

describe('what each service is sent', () => {
  const message: Message = { title: 'StrataProx: 2 problems', text: 'pve1 <b> & @everyone', wrong: true, counts: { problems: 2, due: 0, ready: 0 } }; // prettier-ignore
  const of = (kind: ChannelKind, more: Partial<Message> = {}, url = 'https://x.example/hook') => {
    const r = requestOf({ kind, url, token: TOKEN, topic: 'lab' }, { ...message, ...more });
    return { ...r, body: JSON.parse(r.body) as Record<string, never> };
  };

  it('is what it documents', () => {
    expect(of('gotify', {}, 'https://x.example/gotify/')).toEqual({ url: 'https://x.example/gotify/message', headers: { 'X-Gotify-Key': TOKEN }, body: { title: message.title, message: message.text, priority: 8 } }); // prettier-ignore
    expect(of('ntfy', {}, 'https://ntfy.sh/')).toEqual({ url: 'https://ntfy.sh', headers: { Authorization: `Bearer ${TOKEN}` }, body: { topic: 'lab', title: message.title, message: message.text, priority: 4 } }); // prettier-ignore
    expect(of('apprise').body).toEqual({ title: message.title, body: message.text, type: 'warning', format: 'text' }); // prettier-ignore
    expect(of('slack')).toEqual({ url: 'https://x.example/hook', headers: {}, body: { text: 'StrataProx: 2 problems\n\npve1 &lt;b&gt; &amp; @everyone' } }); // prettier-ignore
    expect(of('discord').body).toMatchObject({ allowed_mentions: { parse: [] } });
    expect(of('webhook').body).toMatchObject({ source: 'strataprox', wrong: true, counts: { problems: 2 } }); // prettier-ignore
  });

  it('is never longer than it takes, and never half a letter', () => {
    const text = 'Lücke ä\n'.repeat(3000);
    const ntfy = of('ntfy', { text }).body.message as unknown as string;
    expect(Buffer.byteLength(ntfy)).toBeLessThanOrEqual(4096);
    expect(ntfy).not.toContain('\uFFFD');
    expect(ntfy.endsWith('…')).toBe(true);
    expect((of('discord', { text }).body.content as unknown as string).length).toBeLessThanOrEqual(2000); // prettier-ignore
  });
});

describe('sending', () => {
  it('reaches the service, over https too', async () => {
    const id = channels.save(draft('gotify'));
    expect(await channels.test(id)).toEqual({ ok: true });
    expect(got[0]).toMatchObject({ url: '/message', headers: { 'x-gotify-key': TOKEN }, body: { title: 'StrataProx: test message' } }); // prettier-ignore
    expect(channels.list()[0]!.last).toMatchObject({ ok: true });
    const url = `https://localhost:${portOf(secure)}/hook`;
    expect(await channels.test(channels.save(draft('webhook', { url })))).toMatchObject({ ok: false, kind: 'certificate' }); // prettier-ignore
    const trusting = new Channels(data, () => {}, { ca: cert.cert });
    expect(await trusting.test(trusting.save(draft('webhook', { url })))).toEqual({ ok: true });
  });

  it.each([
    [401, 'denied'],
    [403, 'denied'],
    [404, 'notFound'],
    [424, 'refused'],
    [500, 'refused'],
  ])('says what %i means, and nothing the other one answered', async (code, kind) => {
    status = code;
    const r = await channels.test(channels.save(draft('gotify')));
    expect(r).toEqual({ ok: false, kind, detail: `HTTP ${code}` });
    expect(channels.unsent()).toMatchObject([{ name: 'Phone' }]);
    status = 200;
    await channels.test(channels.list()[0]!.id);
    expect(channels.unsent()).toEqual([]);
  });

  it('goes nowhere else when it is sent on: the token would go along', async () => {
    status = 307;
    location = at('/elsewhere');
    expect(await channels.test(channels.save(draft('gotify')))).toMatchObject({ kind: 'refused' });
    expect(got.map((g) => g.url)).toEqual(['/message']);
  });

  it('says when nobody is there', async () => {
    const id = channels.save(draft('gotify', { url: 'http://localhost:1' }));
    expect(await channels.test(id)).toMatchObject({ ok: false, kind: 'connect' });
  });
});

describe('the settings', () => {
  it('give neither token nor secret address back, and say neither in the log', async () => {
    const secret = at('/services/T0/very-secret');
    channels.save(draft('slack', { url: secret }));
    status = 500;
    const id = channels.save(draft('webhook', { url: secret, name: 'Two' }));
    await channels.test(id);
    const seen = JSON.stringify(channels.list()) + log.join('\n');
    expect(seen).not.toContain('very-secret');
    expect(seen).not.toContain(TOKEN);
    expect(channels.list()[0]).toMatchObject({ where: `localhost:${portOf(server)}`, hasToken: false }); // prettier-ignore
    expect(statSync(join(data, 'channels.json')).mode & 0o777).toBe(0o600);
    const given = { ...draft('slack', { url: secret }), id };
    expect(JSON.stringify(deedOf(asked({ channels }), '/api/channels', given))).toBe('{"event":"channelChanged","about":"Phone"}'); // prettier-ignore
  });

  it('keep what is not entered again, but no token for another server', async () => {
    const id = channels.save(draft('gotify'));
    channels.save({ ...draft('gotify'), id, token: null, name: 'Other name' });
    await channels.test(id);
    expect(got.at(-1)!.headers['x-gotify-key']).toBe(TOKEN);
    expect(channels.list()).toMatchObject([{ name: 'Other name' }]);
    const other = { ...draft('gotify'), id, token: null, url: 'https://evil.example' };
    expect(() => channels.save(other)).toThrow('mailPassword');
    // Another kind takes over neither the address nor the token.
    expect(() => channels.save({ ...draft('webhook'), id, token: null, url: null })).toThrow('input'); // prettier-ignore
  });

  it.each([
    { url: 'ftp://x.example' },
    { url: 'file:///etc/passwd' },
    { url: 'https://user:secret@x.example' },
    { url: 'nonsense' },
    { url: null },
    { name: '' },
    { name: 'a\u0000b' },
    { kind: 'pigeon' },
    { token: 'a\r\nX-Other: b' },
    { kind: 'ntfy', topic: 'a/b' },
  ])('refuse %j', (more) => {
    expect(() => channels.save({ ...draft('webhook'), ...more })).toThrow('input');
    expect(channels.list()).toEqual([]);
  });

  it('are at most ten, and gone when removed', () => {
    for (let i = 0; i < 10; i++) channels.save(draft('gotify'));
    expect(() => channels.save(draft('gotify'))).toThrow('input');
    for (const { id } of channels.list()) channels.remove(id);
    expect(readFileSync(join(data, 'channels.json'), 'utf8')).toBe('[]');
    expect(() => channels.remove('x')).toThrow('notFound');
  });

  it('are for administrators only', async () => {
    const ask = async (path: string, body: object | null = null) => {
      const r = await api(asked({ channels }), path, new URLSearchParams(), body && JSON.stringify(body)); // prettier-ignore
      return { status: r!.status, body: JSON.parse(String(r!.body)) as Record<string, never> };
    };
    const { body } = await ask('/api/channels', draft('gotify'));
    expect((await ask('/api/channels/test', { id: body.id })).body).toEqual({ ok: true });
    expect((await ask('/api/channels')).body.channels).toHaveLength(1);
    expect((await ask('/api/channels/remove', { id: body.id })).status).toBe(200);
    for (const p of ['/api/channels', '/api/channels/test', '/api/channels/remove'])
      expect([mayAsk('member', true, p), mayAsk('member', false, p)]).toEqual([false, false]);
  });
});

describe('after the nightly read', () => {
  const night = (project: string, problems: string[]): Night => ({
    ...{ id: project, project, due: [], stalled: [], ready: [], done: [] },
    problems: problems.map((text) => ({ key: text, text })),
  });
  const failing: ServiceServer = {
    ...{ id: 'a', address: '192.0.2.11', fingerprint: '', reading: false, outdated: false },
    ...{ last: null, error: { at: '', kind: 'denied', detail: '' } },
  };

  it('tells what is new once, to each in its language', async () => {
    channels.save(draft('gotify'));
    channels.save(draft('webhook', { locale: 'de', when: 'always' }));
    const run = (p: string[]) => channels.night([], () => [night('Lab', p)]);
    await run(['pve1 is full']);
    expect(got).toHaveLength(2);
    expect(got[0]!.body).toMatchObject({ title: 'StrataProx: 1 problem' });
    expect(got[0]!.body.message).toContain('- pve1 is full');
    expect(got[1]!.body.title).toContain('1 Problem');
    await run(['pve1 is full']);
    expect(got).toHaveLength(3);
    // Solved and back again: that is news.
    await run([]);
    await run(['pve1 is full']);
    expect(got).toHaveLength(6);
  });

  it('is told again tomorrow when it did not get through, and only there', async () => {
    channels.save(draft('gotify'));
    status = 500;
    await channels.night([], () => [night('Lab', ['x'])]);
    status = 200;
    await channels.night([], () => [night('Lab', ['x'])]);
    await channels.night([], () => [night('Lab', ['x'])]);
    expect(got).toHaveLength(2);
  });

  it('names nobody when only how much is wanted', async () => {
    channels.save(draft('webhook', { says: 'counts' }));
    await channels.night([failing], () => [night('Nordlicht', ['pve1 is full']), night('Two', [])], (p) => `of ${p}`); // prettier-ignore
    const sent = JSON.stringify(got[0]!.body);
    expect(sent).toContain('2 problems');
    expect(sent).not.toMatch(/Nordlicht|pve1|192\.0\.2|of Two/);
  });
});
