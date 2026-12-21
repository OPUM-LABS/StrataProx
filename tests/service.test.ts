/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer, request, type Server } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readApp } from '../service/app.ts';
import { Login, resetLogin, setupCode } from '../service/login.ts';
import { createListener } from '../service/server.ts';
import { Projects } from '../service/projects.ts';
import { Servers } from '../service/servers.ts';
import { certificate } from '../service/tls.ts';
import { codeAt, matchCode, stepOf } from '../service/totp.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { SERVICE_MARK } from '../src/lib/appInfo.ts';

const PASSWORD = 'correct horse battery';
const TIMEOUT = { timeout: 60_000 };

describe('one-time codes', () => {
  // RFC 6238, appendix B, last six digits ("12345678901234567890" in base 32).
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [20000000000, '353130'],
  ])('at %i s', (seconds, code) => {
    expect(codeAt(secret, stepOf(seconds * 1000))).toBe(code);
    expect(matchCode(secret, code, seconds * 1000)).toBe(stepOf(seconds * 1000));
  });

  it('allows one step of clock difference and no used code', () => {
    const now = 1111111109_000;
    const step = stepOf(now);
    expect(matchCode(secret, codeAt(secret, step - 1), now)).toBe(step - 1);
    expect(matchCode(secret, codeAt(secret, step - 2), now)).toBeNull();
    expect(matchCode(secret, codeAt(secret, step), now, step)).toBeNull();
    expect(matchCode(secret, '', now)).toBeNull();
  });
});

describe('the self-hosted service', TIMEOUT, () => {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-'));
  const data = join(dir, 'data');
  let now = Date.UTC(2026, 11, 20);
  let server: Server;
  let origin = '';
  let ca = '';
  let secret = '';
  const logs: string[] = [];

  interface Answer {
    status: number;
    headers: IncomingHttpHeaders;
    body: string;
    cookie: string;
  }
  const ask = (
    method: string,
    path: string,
    {
      form,
      json,
      headers = {},
    }: { form?: Record<string, string>; json?: unknown; headers?: Record<string, string> } = {},
  ) =>
    new Promise<Answer>((resolve, reject) => {
      const req = request(`${origin}${path}`, {
        method,
        ca,
        headers: {
          accept: 'text/html',
          ...(method === 'POST' ? { origin } : {}),
          ...headers,
        },
      });
      req.on('error', reject);
      req.on('response', (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            cookie: (res.headers['set-cookie']?.[0] ?? '').split(';')[0]!,
          }),
        );
      });
      req.end(
        form ? new URLSearchParams(form).toString() : json ? JSON.stringify(json) : undefined,
      );
    });
  /** The current code; every use needs the next time step. */
  const nextCode = () => {
    now += 30_000;
    return codeAt(secret, stepOf(now));
  };
  const signIn = (password = PASSWORD, code = nextCode()) =>
    ask('POST', '/login', { form: { password, code } });

  beforeAll(async () => {
    const app = join(dir, 'app');
    mkdirSync(join(app, 'assets'), { recursive: true });
    writeFileSync(
      join(app, 'index.html'),
      '<!doctype html><html><head><script>1</script></head><body>the app</body></html>',
    );
    writeFileSync(join(app, 'assets/a.js'), '"x";'.repeat(1000));
    writeFileSync(join(app, 'sw.js'), '');
    const cert = certificate(data);
    ca = cert.cert;
    server = createServer(
      { cert: cert.cert, key: cert.key },
      createListener({
        login: new Login(data, () => now),
        app: readApp(app),
        servers: new Servers(data, (l) => logs.push(l)),
        projects: new Projects(data, (l) => logs.push(l)),
        deployments: null,
        log: (l) => logs.push(l),
      }),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('keeps its own certificate and lets nobody else read the key', () => {
    expect(certificate(data).cert).toBe(ca);
    expect(statSync(join(data, 'self-signed.key')).mode & 0o077).toBe(0);
  });

  it('gives out nothing but the setup at first', async () => {
    const r = await ask('GET', '/');
    expect([r.status, r.headers.location]).toEqual([303, '/setup']);
    const page = await ask('GET', '/setup', { headers: { 'accept-language': 'de-CH' } });
    expect(page.body).toContain('Anmeldung einrichten');
    expect(page.body).not.toContain(setupCode(data));
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('is set up only with the code from the log, a long password and the second factor', async () => {
    const setup = (code: string, password: string, repeat = password) =>
      ask('POST', '/setup', { form: { setup: code, password, repeat } });
    expect((await setup('AAAA-AAAA-AAAA-AAAA', PASSWORD)).body).toContain('setup code is wrong');
    expect((await setup(setupCode(data), 'short')).body).toContain('at least 12 characters');
    expect((await setup(setupCode(data), PASSWORD, 'other')).body).toContain('are different');

    const second = await setup(setupCode(data).toLowerCase().replaceAll('-', ''), PASSWORD);
    secret = second.body.match(/<span class="code">([A-Z2-7 ]+)</)![1]!.replaceAll(' ', '');
    const pending = second.body.match(/name="pending" value="([^"]+)"/)![1]!;
    const wrong = await ask('POST', '/setup/code', { form: { pending, code: '000000' } });
    expect(wrong.status).toBe(400);
    expect(wrong.body).toContain('name="pending"');

    const done = await ask('POST', '/setup/code', { form: { pending, code: nextCode() } });
    expect([done.status, done.headers.location]).toEqual([303, '/']);
    expect(done.headers['set-cookie']![0]).toMatch(
      /^__Host-strataprox=\S+; Path=\/; Secure; HttpOnly; SameSite=Strict$/,
    );
    const stored = readFileSync(join(data, 'login.json'), 'utf8');
    expect(stored).not.toContain(PASSWORD);
    expect(statSync(join(data, 'login.json')).mode & 0o077).toBe(0);
    expect((await ask('GET', '/setup')).headers.location).toBe('/login');
  });

  it('answers the same for every path without a session', async () => {
    for (const path of [
      '/',
      '/index.html',
      '/assets/a.js',
      '/nothing',
      '/api/session',
      '/api/servers',
    ]) {
      const r = await ask('GET', path, { headers: { accept: '*/*' } });
      expect([path, r.status, r.body]).toEqual([path, 401, '']);
      expect((await ask('GET', path)).headers.location).toBe('/login');
    }
    expect((await ask('POST', '/api/logout')).status).toBe(401);
    expect((await ask('POST', '/api/servers/scan')).status).toBe(401);
    expect((await ask('GET', '/', { headers: { cookie: '__Host-strataprox=x' } })).status).toBe(
      303,
    );
  });

  it('gives the app, marked as self-hosted and without the offline copy, after the login', async () => {
    const { cookie } = await signIn();
    const index = await ask('GET', '/', { headers: { cookie } });
    expect(index.body).toContain('the app');
    expect(index.body).toContain(`<meta name="${SERVICE_MARK}"`);
    expect(index.headers['content-security-policy']).toMatch(/script-src 'self' 'sha256-/);
    const script = await ask('GET', '/assets/a.js', {
      headers: { cookie, 'accept-encoding': 'gzip' },
    });
    expect(script.headers['content-encoding']).toBe('gzip');
    for (const path of ['/sw.js', '/../data/login.json', '/%2e%2e/data/login.json'])
      expect((await ask('GET', path, { headers: { cookie } })).status).toBe(404);

    expect((await ask('POST', '/api/logout', { headers: { cookie } })).status).toBe(204);
    expect((await ask('GET', '/', { headers: { cookie } })).status).toBe(303);
  });

  it('answers requests for servers only with a login, and checks what it is sent', async () => {
    const { cookie } = await signIn();
    const call = async (path: string, body?: unknown) => {
      const r = await ask(body === undefined ? 'GET' : 'POST', path, {
        headers: { cookie },
        ...(body === undefined ? {} : { json: body }),
      });
      return [r.status, r.body ? (JSON.parse(r.body) as unknown) : null];
    };
    expect(await call('/api/servers')).toEqual([
      200,
      {
        key: expect.stringMatching(/^ssh-ed25519 \S+$/) as string,
        schedule: { at: '02:30', keepDays: 90 },
        servers: [],
      },
    ]);
    expect(await call('/api/servers/schedule', { at: '4:00', keepDays: 30 })).toEqual([
      400,
      { error: 'input' },
    ]);
    expect(await call('/api/servers/schedule', { at: '04:00', keepDays: 30 })).toEqual([200, {}]);
    expect(await call('/api/servers/0123456789abcdef/history')).toEqual([
      404,
      { error: 'notFound' },
    ]);
    expect(await call('/api/servers/0123456789abcdef/history/2027-01-01')).toEqual([
      404,
      { error: 'notFound' },
    ]);
    const bad = (error: string) => ({ error });
    for (const address of ['', '-oProxyCommand=x', 'a b', 'root@a', 'a:99999', 'a;b'])
      expect(await call('/api/servers/scan', { address })).toEqual([400, bad('address')]);
    expect(await call('/api/servers', { address: 'a', hostKey: 'ssh-rsa x' })).toEqual([
      400,
      bad('input'),
    ]);
    expect(await call('/api/servers/0123456789abcdef/read', {})).toEqual([404, bad('notFound')]);
    expect(await call('/api/servers/0123456789abcdef/history/2027-01-01', {})).toEqual([404, null]);
    expect(await call('/api/servers/..%2f..%2flogin/read')).toEqual([404, null]);
    // Installed only to read.
    expect(await call('/api/deploy')).toEqual([404, null]);
    expect(await call('/api/deploy', {})).toEqual([404, null]);
  });

  it('keeps projects only with a login, and refuses a save based on an older revision', async () => {
    expect((await ask('GET', '/api/projects', { headers: { accept: '*/*' } })).status).toBe(401);
    expect((await ask('POST', '/api/projects/x', { json: {} })).status).toBe(401);
    const { cookie } = await signIn();
    const call = async (path: string, body?: unknown) => {
      const r = await ask(body === undefined ? 'GET' : 'POST', path, {
        headers: { cookie },
        ...(body === undefined ? {} : { json: body }),
      });
      return [r.status, r.body ? (JSON.parse(r.body) as unknown) : null];
    };
    const id = '0d5f3c1e-7a2b-4c3d-9e8f-123456789abc';
    const text = serializeProject(createDefaultProject());
    expect(await call(`/api/projects/${id}`, { base: null, text })).toEqual([200, { revision: 1 }]);
    expect(await call('/api/projects')).toEqual([
      200,
      {
        service: expect.stringMatching(/^[0-9a-f]{16}$/) as string,
        version: expect.any(String) as string,
        projects: [expect.objectContaining({ id, revision: 1 })],
      },
    ]);
    const other = createDefaultProject();
    other.config.meta.name = 'Other';
    const changed = serializeProject(other);
    expect(await call(`/api/projects/${id}`, { base: 1, text: changed })).toEqual([
      200,
      { revision: 2 },
    ]);
    expect(await call(`/api/projects/${id}`, { base: 1, text })).toEqual([
      409,
      { error: 'conflict', project: { id, revision: 2, text: changed } },
    ]);
    expect(await call(`/api/projects/${id}`, { base: 2, text: '{}' })).toEqual([
      400,
      { error: 'input' },
    ]);
    expect(await call('/api/projects/..%2f..%2flogin')).toEqual([404, null]);
    expect(await call(`/api/projects/${id}/revisions`)).toEqual([
      200,
      { revisions: [expect.objectContaining({ id, revision: 1, name: expect.any(String) })] },
    ]);
    expect(await call(`/api/projects/${id}/remove`, { base: 2 })).toEqual([200, { ok: true }]);
    expect(await call(`/api/projects/${id}`)).toEqual([404, { error: 'notFound' }]);
  });

  it('refuses a form of another site, and a code that was used', async () => {
    const code = nextCode();
    const form = { password: PASSWORD, code };
    const foreign = { origin: 'https://example.com' };
    expect((await ask('POST', '/login', { form, headers: foreign })).status).toBe(403);
    expect((await ask('POST', '/login', { form })).status).toBe(303);
    expect((await ask('POST', '/login', { form })).status).toBe(401);
    expect((await ask('POST', '/login', { form: { password: 'x'.repeat(20_000) } })).status).toBe(
      413,
    );
  });

  it('ends a session after 12 hours', async () => {
    const { cookie } = await signIn();
    const session = () => ask('GET', '/api/session', { headers: { cookie, accept: '*/*' } });
    now += 11.9 * 3600_000;
    expect((await session()).status).toBe(204);
    now += 0.2 * 3600_000;
    expect((await session()).status).toBe(401);
  });

  it('makes an address wait after five failed attempts, even when sent at once', async () => {
    const answers = await Promise.all(
      Array.from({ length: 7 }, () => signIn('wrong password', '1')),
    );
    expect(answers.map((a) => a.status).sort()).toEqual([401, 401, 401, 401, 401, 429, 429]);
    expect((await signIn()).status).toBe(429);
    now += 60_000;
    expect((await signIn()).status).toBe(303);
  });

  it('forgets login and sessions with reset-login, while it runs', async () => {
    const { cookie } = await signIn();
    const code = resetLogin(data);
    expect(code).toMatch(/^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);
    expect((await ask('GET', '/', { headers: { cookie } })).headers.location).toBe('/setup');
    expect((await signIn()).status).toBe(401);
  });

  it('never logs a password, a code or a session', () => {
    const all = logs.join('\n');
    expect(all).toContain('Signed in');
    for (const word of [PASSWORD, 'wrong password', secret]) expect(all).not.toContain(word);
  });
});
