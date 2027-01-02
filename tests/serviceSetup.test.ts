// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accessApi, type AccessContext } from '../service/access.ts';
import { Login, setupCode } from '../service/login.ts';
import { gatewayOf, isZone, ServiceSettings } from '../service/settings.ts';
import { certificateProblem, Certificates } from '../service/tls.ts';
import { codeAt, stepOf } from '../service/totp.ts';
import { firstSteps, sameClock, stepsLeft } from '../src/lib/firstSteps.ts';
import type { AccessState } from '../src/lib/serviceTypes.ts';

const PASSWORD = 'correct horse battery';
const dir = mkdtempSync(join(tmpdir(), 'strataprox-setup-'));
const read = (name: string) => readFileSync(join(dir, name), 'utf8');

/** A certificate as an authority would give it, for `name`. */
function make(file: string, name: string, days = 90) {
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
      ...['-days', String(days), '-subj', `/O=Example Authority/CN=${name}`],
      ...['-addext', `subjectAltName=DNS:${name},IP:192.0.2.5`],
      ...['-keyout', join(dir, `${file}.key`), '-out', join(dir, `${file}.crt`)],
    ],
    { stdio: 'ignore' },
  );
}

beforeAll(() => {
  make('a', 'strataprox.example.com');
  make('b', 'other.example.com');
  execFileSync(
    'openssl',
    [
      ...['pkcs8', '-topk8', '-in', join(dir, 'a.key'), '-passout', 'pass:x'],
      ...['-out', join(dir, 'locked.key')],
    ],
    { stdio: 'ignore' },
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a certificate of one’s own', { timeout: 60_000 }, () => {
  it('is looked at before it is taken', () => {
    const [cert, key] = [read('a.crt'), read('a.key')];
    expect(certificateProblem(cert, key)).toBeNull();
    // Chain behind it, or everything in one file.
    expect(certificateProblem(`${cert}\n${read('b.crt')}`, key)).toBeNull();
    expect(certificateProblem(`${key}\n${cert}`, `${key}\n${cert}`)).toBeNull();
    expect(certificateProblem('', key)).toBe('certificate');
    expect(certificateProblem('hello', key)).toBe('certificate');
    expect(certificateProblem(cert, 'hello')).toBe('key');
    expect(certificateProblem(cert, read('locked.key'))).toBe('encrypted');
    expect(certificateProblem(cert, read('b.key'))).toBe('mismatch');
    expect(certificateProblem(cert, key, Date.now() + 91 * 24 * 3600_000)).toBe('ended');
    expect(certificateProblem(cert, key, Date.now() - 24 * 3600_000)).toBe('ended');
  });

  it('is changed on the page while the service runs, only once unlocked with password and code', async () => {
    const data = join(dir, 'data');
    let now = Date.now();
    const login = new Login(data, () => now);
    const who = { address: '192.0.2.10', browser: '' };
    const begun = await login.begin(who, setupCode(data));
    const pending = 'pending' in begun ? begun.pending : '';
    const chosen = await login.choose(who, pending, PASSWORD, PASSWORD);
    const secret = 'secret' in chosen ? chosen.secret : '';
    const code = () => {
      now += 30_000;
      return codeAt(secret, stepOf(now));
    };
    const entered = await login.finish(who, pending, code());
    const session = 'session' in entered ? entered.session : '';

    const logs: string[] = [];
    const certificates = new Certificates(data, [], (l) => logs.push(l));
    const { cert: first, key: firstKey } = certificates.current;
    const server = createServer({ cert: first, key: firstKey });
    certificates.onChange = ({ cert, key }) => server.setSecureContext({ cert, key });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    /** What a browser gets that connects now. */
    const shown = () =>
      new Promise<string>((resolve, reject) => {
        const { port } = server.address() as AddressInfo;
        const s = connect({ port, host: '127.0.0.1', rejectUnauthorized: false }, () => {
          resolve(s.getPeerCertificate().fingerprint256);
          s.destroy();
        });
        s.on('error', reject);
      });
    const context: AccessContext = {
      ...{ login, certificates, session, who },
      ...{ settings: null, host: 'strataprox.example.com' },
    };
    const ask = async (path: string, body?: object) => {
      const r = await accessApi(context, path, body ? JSON.stringify(body) : null);
      return [r!.status, JSON.parse(String(r!.body)) as unknown];
    };
    const state = async () => ((await ask(''))[1] as AccessState).certificate!;
    try {
      const before = await state();
      expect(before).toMatchObject({ selfMade: true, covers: false });
      expect(before.names).toContain('localhost');
      expect(await shown()).toBe(before.fingerprint);

      const files = { cert: read('a.crt'), key: read('a.key') };
      const proof = () => ({ password: PASSWORD, code: code() });
      // The right files, and even the right proof with them: it has to be unlocked first.
      expect(await ask('certificate', { ...files, ...proof() })).toEqual([
        400,
        { error: 'unlock' },
      ]);
      const wrong = { password: 'wrong password', code: code() };
      expect(await ask('unlock', wrong)).toEqual([400, { error: 'login' }]);
      expect(await ask('certificate', files)).toEqual([400, { error: 'unlock' }]);
      expect(await ask('unlock', proof())).toEqual([200, { ok: true }]);
      const mixed = { cert: files.cert, key: read('b.key') };
      expect(await ask('certificate', mixed)).toEqual([400, { error: 'mismatch' }]);
      expect(existsSync(join(data, 'tls.crt'))).toBe(false);
      expect(await shown()).toBe(before.fingerprint);

      expect(await ask('certificate', files)).toEqual([200, {}]);
      const after = await state();
      expect(after).toMatchObject({
        ...{ selfMade: false, covers: true, issuer: 'Example Authority' },
        names: ['strataprox.example.com', '192.0.2.5'],
      });
      expect(await shown()).toBe(after.fingerprint);
      expect(after.fingerprint).not.toBe(before.fingerprint);
      expect(statSync(join(data, 'tls.key')).mode & 0o077).toBe(0);
      expect(certificates.state('192.0.2.5').covers).toBe(true);
      expect(certificates.state('192.0.2.6').covers).toBe(false);
      // Also after a restart.
      expect(new Certificates(data, [], () => {}).current.fingerprint).toBe(after.fingerprint);

      expect(await ask('certificate/forget', {})).toEqual([200, {}]);
      expect(existsSync(join(data, 'tls.key'))).toBe(false);
      // The same as before: the browsers know it.
      expect(await shown()).toBe(before.fingerprint);
      expect(logs.join()).not.toContain('PRIVATE');
    } finally {
      server.close();
    }
  });
});

describe('what StrataProx keeps about itself', () => {
  it('takes only time zones that exist, and keeps them with the first steps', () => {
    const data = join(dir, 'settings');
    mkdirSync(data);
    const applied: string[] = [];
    const fresh = () => new ServiceSettings(data, (z) => applied.push(z));
    const s = fresh();
    expect([applied, s.steps]).toEqual([[], { backup: false, hidden: false }]);
    for (const bad of ['', 'Mars/Base', '../etc/passwd', 'Europe/Zurich; ls', 'x'.repeat(99)])
      expect(s.setZone(bad), bad).toBe(false);
    expect(isZone('UTC')).toBe(true);
    expect(s.setZone('Europe/Zurich')).toBe(true);
    s.setSteps({ backup: true });
    s.setSteps({ hidden: true });
    expect(fresh().steps).toEqual({ backup: true, hidden: true });
    expect(applied).toEqual(['Europe/Zurich', 'Europe/Zurich']);
    writeFileSync(join(data, 'settings.json'), '{"zone":"Mars/Base","backup":"yes"');
    expect(fresh().steps).toEqual({ backup: false, hidden: false });
  });

  it('knows the address of Docker’s own network', () => {
    const routes =
      'Iface\tDestination\tGateway \tFlags\neth0\t00000000\t010012AC\t0003\neth0\t000012AC\t00000000\t0001\n';
    expect(gatewayOf(routes)).toBe('172.18.0.1');
    expect(gatewayOf('Iface\tDestination\tGateway\n')).toBeNull();
  });
});

describe('the first steps', () => {
  const state = (over: Partial<AccessState> = {}) =>
    ({
      ...{ recovery: { left: 0, madeAt: null }, zone: 'UTC' },
      ...{ steps: { backup: false, hidden: false }, certificate: { selfMade: true } },
      ...over,
    }) as AccessState;
  const open = (s: AccessState, here = 'Europe/Zurich') =>
    firstSteps(s, here).flatMap((x) => (x.done ? [] : [x.id]));

  it('are done as they show, and end without the optional one', () => {
    expect(open(state())).toEqual(['recovery', 'zone', 'backup', 'certificate']);
    expect(stepsLeft(firstSteps(state(), 'Europe/Zurich'))).toBe(3);
    const done = state({
      // Used up later: the page says so then, but it was done once.
      recovery: { left: 0, madeAt: '2026-12-23T10:00:00Z' },
      ...{ zone: 'Europe/Berlin', steps: { backup: true, hidden: false } },
    });
    expect(open(done)).toEqual(['certificate']);
    expect(stepsLeft(firstSteps(done, 'Europe/Zurich'))).toBe(0);
    expect(firstSteps(state({ steps: { backup: false, hidden: true } }))).toEqual([]);
  });

  it('compares clocks, not names, over the whole year', () => {
    expect(sameClock('Europe/Zurich', 'Europe/Berlin')).toBe(true);
    expect(sameClock('UTC', 'Europe/Zurich')).toBe(false);
    // The same in winter only.
    expect(sameClock('UTC', 'Europe/London')).toBe(false);
    expect(sameClock('Mars/Base', 'Europe/London')).toBe(false);
  });
});

describe('the end of install.sh', () => {
  const script = readFileSync('service/install.sh', 'utf8');
  /** The last part, with a data folder and addresses of its own. */
  const ending = (files: string[], update: boolean) => {
    const data = mkdtempSync(join(dir, 'end-'));
    for (const f of files) writeFileSync(join(data, f), f === 'setup-code' ? 'AAAA-BBBB' : 'x');
    const part = script.slice(script.indexOf('# What to do now, in this order.'));
    expect(part).toContain('Set up the login');
    return execFileSync(
      'bash',
      [
        '-c',
        `set -euo pipefail\nDATA='${data}'\nUPDATE=${update ? 1 : ''}\nhostname() { echo '192.0.2.5 2001:db8::5'; }\nopenssl() { echo 'sha256 Fingerprint=AA:BB'; }\n${part}`,
      ],
      { encoding: 'utf8' },
    );
  };

  it('says what to do, in order: open, compare, set up', () => {
    const text = ending(['self-signed.crt', 'setup-code'], false);
    expect(text).toContain('is installed and runs');
    expect(text.match(/^\d\. .*/gm)!.map((l) => l.slice(0, 14))).toEqual([
      ...['1. Open it in ', '2. The browser', '3. Set up the '],
    ]);
    expect(text).toContain('https://192.0.2.5:8443');
    expect(text).not.toContain('2001:db8');
    for (const x of ['AA:BB', 'AAAA-BBBB', 'strataprox setup-code']) expect(text).toContain(x);
  });

  it('does not stop on a new container, and says so if it does stop', () => {
    const run = (from: string, to: string, more = '') => {
      const part = script.slice(script.indexOf(from), script.indexOf(to));
      // Settings of a container that has none yet.
      const code = part.replaceAll('/etc/default/strataprox', join(dir, 'none', 'strataprox'));
      return execFileSync('bash', ['-c', `MODE=\n${code}\n${more}`], {
        ...{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      });
    };
    expect(run('mode=$MODE', 'if [ "$mode" = deploy ]', 'echo "mode: ${mode:-read}"')).toBe(
      'mode: read\n',
    );
    const head = 'set -euo pipefail';
    expect(() => run(head, 'HERE=', 'false')).toThrow(/stopped at line \d+: false/);
  });

  it('says after an update that the login is as before', () => {
    const text = ending(['tls.crt', 'login.json'], true);
    expect(text).toContain('is updated and runs');
    // With a certificate of one's own there is nothing to compare.
    expect(text).not.toContain('fingerprint');
    expect(text).toMatch(/^2\. Sign in as before/m);
  });
});
