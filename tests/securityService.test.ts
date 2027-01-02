// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
import { firewallByHand, firewallRoot } from '../src/engine/firewallRead.ts';
import { withoutAccepted } from '../src/engine/securityAccept.ts';
import { securityRows } from '../src/engine/securityReport.ts';
import { summarizeSecurity } from '../src/engine/securitySummary.ts';
import type { SecurityState } from '../src/lib/serviceTypes.ts';
import type { SecurityReport } from '../src/model/securityFacts.ts';
import { asked } from './asked.ts';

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
function service(net = internet(), patience = 20_000) {
  const dir = mkdtempSync(join(tmpdir(), 'spx-sec-'));
  dirs.push(dir);
  const given = { read };
  let now = Date.parse('2026-12-24T03:00:00Z');
  const last = { at: '2026-12-24T02:31:00Z', name: 'prod', servers: 2, failed: 0 };
  const list = [{ id: ID, last }];
  const servers = {
    newest: () => Buffer.from(JSON.stringify(given.read)),
    state: () => ({ servers: list }) as never,
  };
  const security = new Security(dir, () => undefined, servers, {
    fetch: net.fetch,
    now: () => now,
    patience,
  });
  const ask = async (path: string, body: object | null = null) =>
    api(asked({ servers, security }), path, new URLSearchParams(), body && JSON.stringify(body)); // prettier-ignore
  return Object.assign(given, {
    dir,
    servers: list,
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
    expect(unread).toEqual([{ id: 100, name: 'erp', kind: 'vm', node: 'pve1', why: 'agent' }, { id: 101, name: 'off', kind: 'vm', node: 'pve1', why: 'off' }]); // prettier-ignore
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
    expect([mayAsk('member', true, look), mayAsk('member', false, `${look}/check`)]).toEqual([true, true]); // prettier-ignore
    expect(mayAsk('member', false, '/api/security')).toBe(false);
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
      expect(mayAsk('member', false, `/api/security/${ID}/${what}`)).toBe(true);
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
    const lines = s.security.urgent([ID], 'en');
    expect(lines[0]!.key).toMatch(/^hole:openssl:CVE-2026-10/);
    expect(lines[0]!.text).toMatch(
      /^CVE-2026-10\d\d \(openssl\) · used in attacks · dns \(200\) · Update it$/,
    );
    expect(lines.filter((l) => l.text)).toHaveLength(16);
    expect(lines.find((l) => l.text.startsWith('And '))!.text).toBe(`And ${lines.length - 15} more, on the page “Security”.`); // prettier-ignore
    const n = lines.length;
    await s.accept();
    expect(s.security.urgent([ID], 'de')).toHaveLength(n - 1);
    s.security.switch(false);
    expect(s.security.urgent([ID], 'en')).toEqual([]);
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

describe('when something goes wrong', () => {
  const trixie = (id: number, list: string, more: object = {}) => ({ id, ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', kind: 'dpkg', list, ...more }); // prettier-ignore
  const withPackages = (s: ReturnType<typeof service>, ...more: object[]) => {
    const [first, second] = structuredClone(read).servers;
    s.read = { ...read, servers: [{ ...first!, packages: [...first!.packages!, ...more] }, second!] } as never; // prettier-ignore
  };
  const start = async (
    net = internet(),
    prepare: (s: ReturnType<typeof service>) => void = () => undefined,
  ) => {
    // prettier-ignore
    const s = service(net);
    prepare(s);
    s.security.switch(true);
    await s.security.check(ID);
    return { ...s, s, state: () => s.security.state(ID) };
  };

  it('a line that breaks in the middle ends the download, not the search', async () => {
    const good = internet();
    let broken = 0;
    const fetch: Fetch = (url) => {
      if (!url.includes('cisa')) return good.fetch(url);
      broken++;
      const half = gzipSync('x'.repeat(100_000)).subarray(0, 60);
      const body = new Readable({ read: () => undefined });
      body.push(half);
      setImmediate(() => body.destroy(new Error('aborted')));
      return Promise.resolve({ body, gzip: true });
    };
    const s = await start({ ...good, fetch });
    expect(broken).toBe(2);
    expect(s.state()).toMatchObject({ working: false, lists: { attacked: { at: null, error: 'aborted' } } }); // prettier-ignore
    expect(s.state().report!.missing).toEqual(['attacked']);
  });

  it('nothing of Proxmox looks well without its advisories', async () => {
    const s = await start(internet(/forum/), (x) => withPackages(x, trixie(201, 'bash 5 bash 5')));
    const { machines, missing } = s.state().report!;
    expect(missing).toEqual(['proxmox']);
    expect(machines.find((m) => m.name === 'pve1')!.noAdvisories).toBe(true);
    // One without packages of Proxmox lacks nothing.
    expect(machines.find((m) => m.id === 201)!.noAdvisories).toBeUndefined();
    expect(summarizeSecurity([s.state().report!]).unknown).toBeGreaterThanOrEqual(2);
    expect(s.security.urgent([ID], 'en').some((l) => l.key.startsWith('holes-lists'))).toBe(true);
  });

  it('a container with a strange name for its system spoils nothing', async () => {
    const strange = ['constructor', '__proto__', 'toString'].flatMap((x, i) => [
      trixie(300 + i, 'bash 5 bash 5', { VERSION_CODENAME: x }),
      trixie(310 + i, 'bash 5 bash 5', { VERSION_CODENAME: '', VERSION_ID: x }),
      trixie(320 + i, 'bash 5 bash 5', { ID: x, VERSION_ID: x }),
    ]);
    const s = await start(internet(), (x) => withPackages(x, ...strange));
    expect(s.state()).toMatchObject({ fresh: true });
    expect(s.state().broken).toBeUndefined();
    expect(s.state().report!.machines.filter((m) => (m.id ?? 0) >= 300).every((m) => m.unknown)).toBe(true); // prettier-ignore
    expect(s.state().report!.machines.find((m) => m.id === 200)!.findings).toHaveLength(1);
  });

  it('a newer version of a firewall without a list reaches the mail, once for each', async () => {
    const net = internet();
    let core = 207;
    const items = Array.from({ length: 20 }, (_, i) => ({ id: `EUVD-2026-${i}`, aliases: `CVE-2026-${5000 + i}`, enisaIdProduct: [{ product: { name: 'IPFire' }, product_version: '0 <2.29 (Core Update 198)' }] })); // prettier-ignore
    const s = service({
      ...net,
      fetch: (url) => {
        const text = url.includes('euvd') ? JSON.stringify({ total: 20, items }) : url.includes('ipfire') ? `IPFire 2.29 - Core Update ${core}` : null; // prettier-ignore
        return text === null ? net.fetch(url) : Promise.resolve({ body: Readable.from([Buffer.from(text)]), gzip: false }); // prettier-ignore
      },
    });
    s.read = firewallRoot('fw1', firewallByHand('IPFire', '2.29 Core Update 205')!, '2026-12-24T02:30:00Z') as never; // prettier-ignore
    s.security.switch(true);
    await s.security.check(ID);
    const lines = () => s.security.urgent([ID], 'en').filter((l) => l.key.startsWith('newest'));
    expect(lines()).toEqual([
      {
        key: 'newest:fw1:2.29 Core Update 207',
        text: 'fw1 · a newer version is out: 2.29 Core Update 207 · it has IPFire 2.29 Core Update 205',
      },
    ]);
    core = 205;
    s.wait(24);
    await s.security.check(ID);
    expect(lines()).toEqual([]);
  });

  it('attacks on makers of devices reach the page and the mail, without a server', async () => {
    const entry = (n: number, vendorProject: string, product: string) =>
      ({ cveID: `CVE-2026-${n}`, vendorProject, product, vulnerabilityName: 'x', dateAdded: '2026-12-20' }); // prettier-ignore
    const list = [
      ...Array.from({ length: 600 }, (_, i) => entry(1010 + i, 'Microsoft', 'Windows')),
      entry(9001, 'Fortinet', 'FortiOS'),
      entry(9002, 'Acme', 'Box'),
      { cveID: 'no number', vendorProject: 'Fortinet' },
    ];
    const net = internet();
    const s = service({
      ...net,
      fetch: (url) => url.includes('cisa.gov') ? Promise.resolve({ body: Readable.from([Buffer.from(JSON.stringify({ vulnerabilities: list }))]), gzip: false }) : net.fetch(url), // prettier-ignore
    });
    const device = { name: 'edge', maker: 'fortinet', makerName: '', model: 'FortiGate 60F', version: '7.4.2', every: 90 as const, looked: '2026-12-01' }; // prettier-ignore
    expect(s.security.attacks()).toEqual({ on: false, at: null, attacks: [] });
    expect(net.asked).toEqual([]);
    expect(s.security.urgent([], 'en', [device])).toEqual([]);
    s.security.switch(true);
    await s.security.night();
    const page = (names: string[] = []) => s.security.attacks(names).attacks.map((a) => a.id);
    expect(page()).toEqual(['CVE-2026-9001']);
    expect(page(['acme'])).toEqual(['CVE-2026-9001', 'CVE-2026-9002']);
    expect(s.security.attacks().at).not.toBeNull();
    const [line, ...more] = s.security.urgent([], 'en', [device]);
    expect(more).toEqual([]);
    expect(line).toEqual({
      key: 'attack:edge:CVE-2026-9001',
      text: 'CVE-2026-9001 · used in attacks · Fortinet FortiOS · see whether edge (Fortinet FortiGate 60F) is affected',
    });
    expect(s.security.urgent([], 'en', [{ ...device, known: ['CVE-2026-9001'] }])).toEqual([]);
    expect(mayAsk('member', true, '/api/security/attacks')).toBe(true);
  });

  it('the number beside the name of the page is that of the page', async () => {
    const s = await start();
    const { attacked, repair } = summarizeSecurity([s.state().report!]);
    expect(s.security.count([ID])).toEqual({ on: true, attacked: attacked.holes, repair: repair.packages, waiting: 0 }); // prettier-ignore
    expect(attacked.holes).toBeGreaterThan(0);
    expect(s.security.count(['fedcba9876543210'])).toEqual({
      on: true,
      attacked: 0,
      repair: 0,
      waiting: 1,
    });
    expect(mayAsk('member', true, '/api/security/count')).toBe(true);
    s.s.security.switch(false);
    expect(s.security.count([ID])).toEqual({ on: false, attacked: 0, repair: 0, waiting: 0 });
  });

  it('a comparison that fails is told, on the page and in the mail', async () => {
    const s = await start();
    s.s.read = undefined as never;
    s.wait(1);
    s.last.at = '2026-12-24T05:00:00Z';
    await s.security.check(ID);
    expect(s.state()).toMatchObject({ fresh: false, broken: expect.any(String) as string });
    expect(s.security.urgent([ID], 'en')[0]!.text).toContain('failed');
  });

  it('two servers at once share one download', async () => {
    const net = internet();
    const s = service(net);
    const other = 'fedcba9876543210';
    s.servers.push({ id: other, last: s.last });
    s.security.switch(true);
    await Promise.all([s.security.check(ID), s.security.check(other)]);
    expect(new Set(net.asked).size).toBe(net.asked.length);
    for (const id of [ID, other])
      expect(s.security.state(id)).toMatchObject({ fresh: true, lists: { debian: { at: expect.any(String) as string } } }); // prettier-ignore
    expect(readdirSync(join(s.dir, 'security')).filter((f) => f.endsWith('.part'))).toEqual([]);
  });

  it('a read that comes in meanwhile is compared too', async () => {
    const s = service();
    s.security.switch(true);
    const job = s.security.check(ID);
    withPackages(s, trixie(250, 'libssl3 3.5.1-1 openssl 3.5.1-1'));
    s.last.at = '2026-12-24T04:00:00Z';
    void s.security.check(ID);
    await job;
    const state = s.security.state(ID);
    expect(state.fresh).toBe(true);
    expect(state.report!.machines.some((m) => m.id === 250)).toBe(true);
  });

  it('names servers that could not be read, and guests that are off', async () => {
    const s = await start(internet(), (x) => (x.read = { ...read, errors: [{ host: 'pve3', error: 'x' }] } as never)); // prettier-ignore
    const { machines, unread } = s.state().report!;
    expect(machines.find((m) => m.name === 'pve3')).toMatchObject({ kind: 'server', unknown: 'unread' }); // prettier-ignore
    expect(unread.find((g) => g.id === 101)).toMatchObject({ name: 'off', why: 'off' });
  });

  it('switched off in the middle, it leaves nothing behind', async () => {
    const net = internet();
    const s = service(net);
    s.security.switch(true);
    const job = s.security.check(ID);
    await new Promise((r) => setTimeout(r, 5));
    const asked = net.asked.length;
    s.security.switch(false);
    await job;
    expect(net.asked.length).toBeLessThanOrEqual(asked + 1);
    expect(readdirSync(join(s.dir, 'security'))).toEqual([]);
  });

  // The second time not even the first list is there when it looks for the first time.
  it.each([0, 150])('a slow mirror holds up only its own machines (%i ms)', async (wait) => {
    const good = internet();
    let release = () => undefined as void;
    const gate = new Promise<void>((r) => (release = r));
    const fetch: Fetch = async (url) => {
      if (url.includes('alpine')) await gate;
      else await new Promise((r) => setTimeout(r, wait));
      return good.fetch(url);
    };
    const s = service({ ...good, fetch }, 30);
    withPackages(s, { id: 260, ID: 'alpine', VERSION_ID: '3.22.1', kind: 'apk', list: 'musl 1-r0 musl 1-r0' }); // prettier-ignore
    s.security.switch(true);
    const job = s.security.check(ID);
    for (let i = 0; i < 200 && !s.security.state(ID).report; i++) await new Promise((r) => setTimeout(r, 10)); // prettier-ignore
    const early = s.security.state(ID);
    expect(early).toMatchObject({ working: true, fresh: false });
    expect(early.report!.machines.find((m) => m.id === 200)!.findings).toHaveLength(1);
    expect(early.report!.machines.find((m) => m.id === 260)!.unknown).toBe('list');
    release();
    await job;
    expect(s.security.state(ID)).toMatchObject({ working: false, fresh: true });
  });

  it('two containers of Docker with one image do not become new each night', async () => {
    const app = (name: string, list: string) =>
      trixie(200, list, { app: name, name, image: 'x:1' });
    const s = await start(internet(), (x) => withPackages(x, app('a', 'libssl3 3.5.1-1 openssl 3.5.1-1'), app('b', 'bash 5 bash 5'))); // prettier-ignore
    const since = () => s.state().report!.machines.filter((m) => m.kind === 'app').flatMap((m) => m.findings.flatMap((f) => f.holes.map((h) => [h.since, h.initial]))); // prettier-ignore
    const first = since();
    expect(first.length).toBeGreaterThan(0);
    s.wait(24);
    await s.security.check(ID);
    expect(since()).toEqual(first);
  });
});
