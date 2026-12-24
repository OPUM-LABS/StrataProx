/// <reference types="node" />
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { mayAsk } from '../service/roles.ts';
import { Security } from '../service/security.ts';
import { eachHole, type Fetch } from '../service/securityLists.ts';
import { withoutAccepted } from '../src/engine/securityAccept.ts';
import { securityRows } from '../src/engine/securityReport.ts';
import type { SecurityState } from '../src/lib/serviceTypes.ts';
import type { SecurityReport } from '../src/model/securityFacts.ts';

const ID = '0123456789abcdef';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('the long list of Debian', () => {
  const data = { 'a"b': { 'CVE-1': { x: '}{"\\' } }, openssl: { 'CVE-2': { r: { s: [1, { t: 'ü' }] } }, 'CVE-3': {} } }; // prettier-ignore
  const inParts = async function* (size: number) {
    const all = Buffer.from(JSON.stringify(data));
    for (let i = 0; i < all.length; i += size) yield all.subarray(i, i + size);
  };

  it('is read the same however it is cut', async () => {
    for (const size of [1, 2, 3, 7, 1000]) {
      const got: Record<string, Record<string, unknown>> = {};
      const n = await eachHole(inParts(size), () => true, (p, h, e) => ((got[p] ??= {})[h] = e)); // prettier-ignore
      expect([n, got], String(size)).toEqual([2, data]);
    }
  });

  it('gives only the packages that are asked for, and refuses half a list', async () => {
    const got: string[] = [];
    await eachHole(inParts(5), (p) => p === 'openssl', (_, h) => got.push(h)); // prettier-ignore
    expect(got).toEqual(['CVE-2', 'CVE-3']);
    const half = async function* () {
      yield Buffer.from('{"openssl":{"CVE-2":{');
    };
    await expect(eachHole(half(), () => true, () => undefined)).rejects.toThrow('not complete'); // prettier-ignore
  });
});

const tracker = () => {
  const releases = (fixed: string) => ({ releases: { trixie: { status: 'resolved', urgency: 'low', fixed_version: fixed } } }); // prettier-ignore
  const holes = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`CVE-2026-10${i + 10}`, releases('3.5.4-1')])); // prettier-ignore
  return JSON.stringify({
    ...Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`p${i}`, {}])),
    openssl: holes,
  });
};
const forum = (thread: string) =>
  `<a href="/threads/${thread}/page-1"></a><article data-content="post-5"><div class="bbWrapper">Subject: PSA-2026-00148-1: Escape<br />Advisory date: 2026-12-23<br />Packages: pve-qemu-kvm<br />Details: x<br />Fixed in:<br />- pve-qemu-kvm &gt;= 11.1.3-5</div><div class="js-selectToQuoteEnd"></div></article>`;

/** The internet, as far as it is asked. */
function internet(broken: RegExp | null = null) {
  const asked: string[] = [];
  const fetch: Fetch = (url) => {
    asked.push(url);
    if (broken?.test(url)) return Promise.reject(new Error('answer 503'));
    const text = url.includes('security-tracker')
      ? tracker()
      : url.includes('Sources.gz')
        ? `Package: openssl\n${Array.from({ length: 10_001 }, (_, i) => `Package: s${i}\n`).join('')}`
        : url.includes('forum')
          ? forum(/threads\/([^/]+)/.exec(url)![1]!)
          : url.includes('cisa')
            ? JSON.stringify({ vulnerabilities: Array.from({ length: 600 }, (_, i) => ({ cveID: `CVE-2026-${1010 + i}` })) }) // prettier-ignore
            : `cve,epss\nCVE-2026-1011,0.5\n${Array.from({ length: 60_000 }, () => `${Math.random()}\n`).join('')}`; // prettier-ignore
    return Promise.resolve({ body: Readable.from([gzipSync(text)]), gzip: true });
  };
  return { fetch, asked };
}
const read = {
  strataprox: 'collector-bundle',
  servers: [
    {
      collectedAt: '2026-12-24T02:30:00Z',
      system: { hostname: 'pve1', kernel: '7.0.14-30-pve' },
      guests: [
        { vmid: 100, type: 'qemu', name: 'erp', node: 'pve1', status: 'running' },
        { vmid: 101, type: 'qemu', name: 'off', node: 'pve1', status: 'stopped' },
        { vmid: 200, type: 'lxc', name: 'dns', node: 'pve1', status: 'running' },
      ],
      packages: [
        { ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', kind: 'dpkg', list: 'pve-qemu-kvm 11.1.3-4 pve-qemu-kvm 11.1.3-4' }, // prettier-ignore
        { id: 200, ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', kind: 'dpkg', list: 'libssl3 3.5.1-1 openssl 3.5.1-1' }, // prettier-ignore
      ],
    },
    { collectedAt: '2026-12-24T02:30:00Z', system: { hostname: 'pve2' } },
  ],
};
function service(net = internet()) {
  const dir = mkdtempSync(join(tmpdir(), 'spx-sec-'));
  dirs.push(dir);
  const given = { read };
  let now = Date.parse('2026-12-24T03:00:00Z');
  const last = { at: '2026-12-24T02:31:00Z', name: 'prod', servers: 2, failed: 0 };
  const servers = {
    newest: () => Buffer.from(JSON.stringify(given.read)),
    state: () => ({ servers: [{ id: ID, last }] }) as never,
  };
  const security = new Security(dir, () => undefined, servers, {
    fetch: net.fetch,
    now: () => now,
  });
  const ask = async (path: string, body: object | null = null) =>
    api({ servers, deployments: null, projects: null, security } as never, path, new URLSearchParams(), body && JSON.stringify(body)); // prettier-ignore
  return Object.assign(given, {
    dir,
    security,
    last,
    ask,
    net,
    wait: (hours: number) => (now += hours * 3600_000),
  });
}

describe('the search for known holes', () => {
  it('does nothing, and asks nobody, until it is switched on', async () => {
    const s = service();
    await s.security.night();
    expect(s.net.asked).toEqual([]);
    expect(s.security.state(ID)).toMatchObject({ on: false, report: null });
    expect((await s.ask(`/api/security/${ID}/check`, {}))!.status).toBe(409);
  });

  it('compares every machine, and names those it could not look into', async () => {
    const s = service();
    await s.ask('/api/security', { on: true });
    await s.security.check(ID);
    const state = JSON.parse(String((await s.ask(`/api/security/${ID}`))!.body)) as SecurityState;
    expect(state).toMatchObject({ on: true, fresh: true, working: false });
    const { machines, unread, readAt } = state.report!;
    expect(readAt).toBe('2026-12-24T02:30:00Z');
    expect(
      machines.map((m) => [
        m.name,
        m.system,
        m.unknown,
        m.findings.map((f) => `${f.package} ${f.fixed} ${f.holes.length}`),
      ]),
    ).toEqual([
      // prettier-ignore
      ['pve1', 'Debian 13', undefined, ['pve-qemu-kvm 11.1.3-5 1']],
      ['dns', 'Debian 13', undefined, ['openssl 3.5.4-1 20']],
      ['pve2', '', 'packages', []],
    ]);
    expect(machines[1]!.findings[0]!.holes[0]).toMatchObject({ id: 'CVE-2026-1011', attacked: true, likely: 0.5 }); // prettier-ignore
    expect(unread).toEqual([{ id: 100, name: 'erp', kind: 'vm', node: 'pve1', why: 'agent' }]);
  });

  it('never sends what is installed: only the whole lists are asked for', async () => {
    const s = service();
    s.security.switch(true);
    await s.security.check(ID);
    expect(s.net.asked.length).toBeGreaterThan(5);
    for (const url of s.net.asked) expect(url).not.toMatch(/openssl|qemu-kvm|pve1|dns/);
  });

  it('fetches the lists once a day, and sees when a result is out of date', async () => {
    const s = service();
    s.security.switch(true);
    await s.security.check(ID);
    const first = s.net.asked.length;
    await s.security.check(ID);
    expect(s.net.asked).toHaveLength(first);
    s.last.at = '2026-12-25T02:31:00Z';
    expect(s.security.state(ID)).toMatchObject({ fresh: false });
    expect(s.security.state(ID).report).not.toBeNull();
    s.wait(24);
    await s.security.night();
    expect(s.net.asked.length).toBeGreaterThan(first);
    expect(s.security.state(ID).fresh).toBe(true);
  });

  it('says that a list is missing instead of finding nothing', async () => {
    const s = service(internet(/security-tracker/));
    s.security.switch(true);
    await s.security.check(ID);
    const { report, lists } = s.security.state(ID);
    expect(lists.debian).toEqual({ at: null, error: 'answer 503' });
    expect(report!.machines.map((m) => m.unknown)).toEqual(['list', 'list', 'packages']);
  });

  it('leaves nothing behind when it is switched off', async () => {
    const s = service();
    s.security.switch(true);
    await s.security.check(ID);
    s.security.switch(false);
    expect(readdirSync(join(s.dir, 'security'))).toEqual([]);
    expect(existsSync(join(s.dir, 'security.json'))).toBe(true);
    expect(s.security.state(ID).report).toBeNull();
  });

  it('may be looked at by everybody, compared by editors, switched by administrators', () => {
    const look = `/api/security/${ID}`;
    expect([mayAsk('viewer', true, look), mayAsk('viewer', false, `${look}/check`)]).toEqual([true, false]); // prettier-ignore
    expect([mayAsk('editor', false, `${look}/check`), mayAsk('editor', false, '/api/security')]).toEqual([true, false]); // prettier-ignore
  });
});

describe('containers of Docker', () => {
  const app = (name: string, image: string, list: string, more: object = {}) => ({ id: 200, app: 'abc', name, image, ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', kind: 'dpkg', list, ...more }); // prettier-ignore
  const old = 'libssl3 3.5.1-1 openssl 3.5.1-1';
  const machines = async (apps: object[]) => {
    const s = service();
    const [first, second] = structuredClone(read).servers;
    const packages = [first!.packages![0], { ...first!.packages![1], docker: true }, ...apps];
    s.read = { ...read, servers: [{ ...first!, packages }, second!] } as never;
    s.security.switch(true);
    await s.security.check(ID);
    return s.security.state(ID).report!.machines;
  };

  it('are machines of their own, the same ones only once', async () => {
    const all = await machines([app('web-2', 'nginx:1', old), app('web-1', 'nginx:1', old), app('db', 'postgres:17', 'bash 5 bash 5'), { id: 200, app: 'def', name: 'go', image: 'x/go:1' }]); // prettier-ignore
    const apps = all.filter((m) => m.kind === 'app');
    expect(
      apps.map((m) => [m.id, m.inside, m.name, m.image, m.findings.length, m.unknown]),
    ).toEqual([
      // prettier-ignore
      [200, 'dns', 'web-1, web-2', 'nginx:1', 1, undefined],
      [200, 'dns', 'db', 'postgres:17', 0, undefined],
      [200, 'dns', 'go', 'x/go:1', 0, 'image'],
    ]);
    expect(all.find((m) => m.kind === 'container')!.docker).toBe(false);
  });

  it('that were not read are said not to be', async () => {
    expect((await machines([])).find((m) => m.kind === 'container')!.docker).toBe(true);
  });

  it('on the server itself are not taken for the server', async () => {
    const all = await machines([app('web', 'nginx:1', old, { id: undefined })]);
    expect(all.filter((m) => m.kind === 'server').map((m) => m.name)).toEqual(['pve1', 'pve2']);
    expect(all.find((m) => m.kind === 'app')).toMatchObject({ node: 'pve1', inside: '', name: 'web' }); // prettier-ignore
  });
});

describe('what is decided', () => {
  const start = async () => {
    const s = service();
    s.security.switch(true);
    await s.security.check(ID);
    const state = () => s.security.state(ID);
    const accept = (more: object = {}) =>
      s.ask(`/api/security/${ID}/accept`, { package: 'openssl', hole: 'CVE-2026-1011', reason: 'only inside', waiting: false, days: 30, ...more }); // prettier-ignore
    const open = () => {
      const now = new Date(s.wait(0)).toISOString();
      const { report, accepted } = state();
      return withoutAccepted(report!, accepted, now);
    };
    return { ...s, state, accept, open };
  };
  const holesOf = (r: SecurityReport) => r.machines.flatMap((m) => m.findings.flatMap((f) => f.holes.map((h) => h.id))); // prettier-ignore

  it('counts no more until its day, then again', async () => {
    const s = await start();
    expect(holesOf(s.open().report)).toContain('CVE-2026-1011');
    expect((await s.accept())!.status).toBe(200);
    expect(holesOf(s.open().report)).not.toContain('CVE-2026-1011');
    expect(s.open().taken[0]).toMatchObject({ accepted: { reason: 'only inside', by: '' }, machines: [{ id: 200 }] }); // prettier-ignore
    // The report itself keeps everything.
    expect(holesOf(s.state().report!)).toContain('CVE-2026-1011');
    s.wait(31 * 24);
    expect(holesOf(s.open().report)).toContain('CVE-2026-1011');
  });

  it('is taken back, and outlasts switching off', async () => {
    const s = await start();
    await s.accept();
    await s.accept({ reason: 'another one' });
    expect(s.state().accepted.map((a) => a.reason)).toEqual(['another one']);
    s.security.switch(false);
    expect(s.state().accepted).toEqual([]);
    s.security.switch(true);
    const { key } = s.state().accepted[0]!;
    expect((await s.ask(`/api/security/${ID}/take-back`, { key: 'x' }))!.status).toBe(404);
    expect((await s.ask(`/api/security/${ID}/take-back`, { key }))!.status).toBe(200);
    expect(s.state().accepted).toEqual([]);
    s.security.forget(ID);
    expect(readdirSync(s.dir).filter((f) => f.includes(ID))).toEqual([]);
  });

  it('needs a reason and a day, and somebody who may change something', async () => {
    const s = await start();
    for (const bad of [{ reason: ' ' }, { days: 0 }, { days: 9999 }, { hole: '' }, { package: 7 }])
      expect((await s.accept(bad))!.status, JSON.stringify(bad)).toBe(400);
    for (const what of ['accept', 'take-back']) {
      expect(mayAsk('viewer', false, `/api/security/${ID}/${what}`)).toBe(false);
      expect(mayAsk('editor', false, `/api/security/${ID}/${what}`)).toBe(true);
    }
  });

  it('one without a fix comes back as soon as there is one', () => {
    const hole = { id: 'CVE-1', title: '', url: '' };
    const report = (state: 'waiting' | 'update') =>
      ({ machines: [{ name: 'a', findings: [{ package: 'x', installed: '1', state, from: 'debian', holes: [hole] }] }] }) as unknown as SecurityReport; // prettier-ignore
    const accepted = [{ key: 'k', package: 'x', hole: 'CVE-1', reason: 'r', waiting: true, at: '2026-12-01', until: '2027-12-01', by: '' }]; // prettier-ignore
    const now = '2026-12-24';
    expect(withoutAccepted(report('waiting'), accepted, now).taken).toHaveLength(1);
    expect(withoutAccepted(report('update'), accepted, now).taken).toEqual([]);
    expect(withoutAccepted(report('update'), [{ ...accepted[0]!, waiting: false }], now).taken).toHaveLength(1); // prettier-ignore
  });

  it('knows since when a hole is there, and how it stood before', async () => {
    const s = await start();
    const first = '2026-12-24T03:00:00.000Z';
    const since = () => new Set(s.state().report!.machines.flatMap((m) => m.findings.flatMap((f) => f.holes.map((h) => h.since)))); // prettier-ignore
    expect(since()).toEqual(new Set([first]));
    expect(s.state().report).toMatchObject({ first });
    expect(s.state().report!.before).toBeUndefined();
    s.wait(8 * 24);
    await s.security.check(ID);
    expect(since()).toEqual(new Set([first]));
    expect(s.state().report!.before).toMatchObject({ day: '2026-12-24', attacked: 20 });
  });

  it('goes into the mail once, the attacked ones first', async () => {
    const s = await start();
    const lines = s.security.urgent(ID, 'en');
    expect(lines[0]!.key).toMatch(/^hole:openssl:CVE-2026-10/);
    expect(lines[0]!.text).toMatch(
      /^CVE-2026-10\d\d \(openssl\) · used in attacks · dns \(200\) · Update it$/,
    );
    expect(lines.filter((l) => l.text)).toHaveLength(16);
    expect(lines.find((l) => l.text.startsWith('And '))!.text).toBe(`And ${lines.length - 15} more, on the page “Security”.`); // prettier-ignore
    const n = lines.length;
    await s.accept();
    expect(s.security.urgent(ID, 'de')).toHaveLength(n - 1);
    s.security.switch(false);
    expect(s.security.urgent(ID, 'en')).toEqual([]);
  });

  it('is a table with a row for each', async () => {
    const s = await start();
    await s.accept();
    const { report, accepted } = s.state();
    const { header, rows } = securityRows([report!], accepted, 'en', '2026-12-25T00:00:00Z');
    expect(rows.every((r) => r.length === header.length)).toBe(true);
    expect(rows).toHaveLength(holesOf(report!).length);
    const row = rows.find((r) => r[9] === 'CVE-2026-1011')!;
    expect(row.slice(0, 9)).toEqual(['dns', 200, 'pve1', '', 'Debian 13', 'openssl', '3.5.1-1', 'Update it', '3.5.4-1']); // prettier-ignore
    expect(row.slice(11, 16)).toEqual(['yes', 50, '2026-12-24', '2027-01-23', 'only inside']);
  });
});
