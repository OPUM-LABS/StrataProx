// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchFirewallList, firewallListsOf } from '../service/firewallLists.ts';
import { Servers } from '../service/servers.ts';
import { checkFirewall, type FirewallLists, offerOf } from '../src/engine/firewallCheck.ts';
import { freeBsdHole, opnNotices, pfFiles, pfNotice } from '../src/engine/firewallNotices.ts';
import { firewallByHand, type FirewallFacts, firewallFactsOf, firewallKeyLine, firewallName, ipFireRemoval, ipFireSetup } from '../src/engine/firewallRead.ts'; // prettier-ignore
import { euPage, euRange } from '../src/engine/euvd.ts';
import { UNIFI } from '../src/engine/unifi.ts';
import { comparePkg } from '../src/engine/packageVersion.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = Date.parse('2026-12-24');
const NONE = { attacked: new Set<string>(), likely: new Map<string, number>() };

describe('the order of versions of pkg', () => {
  it.each([
    ['1.2', '1.10', -1],
    ['1.0_1', '1.0', 1],
    ['1.0,1', '2.0', 1],
    ['3.50.4_2,1', '3.54.0,1', -1],
    ['26.7.10p2', '26.7.10', 1],
    ['26.7.10p2', '26.7.10p10', -1],
    ['26.1.11_10', '26.1.11', 1],
    ['1.0alpha3', '1.0', -1],
    ['1.0pl1', '1.0', -1],
    ['1.0a', '1.0', 1],
    ['10.2.p1_1,1', '10.6.p1,1', -1],
    ['1.0', '1.0.0', 0],
    ['2.*', '2.0', -1],
    ['1.0rc1', '1.0beta4', 1],
  ])('%s and %s', (a, b, order) => {
    expect([comparePkg(a, b), comparePkg(b, a) || 0]).toEqual([order, -order || 0]);
  });
});

const vuln = (n: number, names: string[], ranges: string, more = '') => freeBsdHole(`<vuln vid="${String(n).padStart(8, '0')}-ff71-11f1-9ce2-901b0e9408dc"><topic>x &amp;
  y</topic><affects><package>${names.map((x) => `<name>${x}</name>`).join('')}${ranges}</package></affects><references>${more}</references><dates><entry>2026-12-0${(n % 9) + 1}</entry></dates>`)!; // prettier-ignore
const base = (n: number, name: string, p: number) =>
  vuln(n, [name], `<range><ge>15.1</ge><lt>15.1_${p}</lt></range>`, `<freebsdsa>SA-26:${n}.x</freebsdsa>`); // prettier-ignore
const freebsd = [
  vuln(1, ['unbound'], '<range><lt>1.26.3</lt></range>', '<cvename>CVE-2026-1111</cvename>'),
  vuln(2, ['openssl', 'openssl35'], '<range><ge>3.5.0,1</ge><lt>3.5.9,1</lt></range>', '<cvename>CVE-2026-2222</cvename><cvename>CVE-2026-2223</cvename>'), // prettier-ignore
  vuln(3, ['python313'], '<range><ge>0</ge></range>'),
  base(4, 'FreeBSD-kernel', 7),
  base(5, 'FreeBSD', 8),
  base(6, 'FreeBSD-kernel', 6),
];
const ghsa = (n: number, day: string, ...parts: [string, string | null][]) => ({
  ...{ ghsa_id: `GHSA-aaaa-bbbb-000${n}`, state: 'published', summary: `Hole ${n}`, cve_id: n === 1 ? 'CVE-2026-7001' : null }, // prettier-ignore
  published_at: `${day}T10:00:00Z`,
  vulnerabilities: parts.map(([a, b]) => ({ vulnerable_version_range: a, patched_versions: b })),
});
const opnsense = opnNotices(
  JSON.stringify([
    ghsa(1, '2026-11-11', ['<= 26.7.8, 26.10', '26.7.9, 26.10.0p1']),
    ghsa(2, '2026-12-08', ['<= 26.7.10', null]),
    ghsa(3, '2026-08-12', ['>= 26.7.1', '26.7.2']),
    ghsa(4, '2026-06-02', ['<= 26.1.8', '26.1.9'], ['<= 26.4_14', '26.4_20']),
    { ...ghsa(5, '2026-12-08', ['<= 99.1', null]), withdrawn_at: '2026-12-09' },
  ]),
)!;
const facts = (more: Partial<FirewallFacts> = {}): FirewallFacts => ({
  ...{ maker: 'opnsense', edition: 'community', version: '26.7.8_2' },
  ...{ running: '15.1-RELEASE-p5', kernel: '15.1-RELEASE-p6', base: '15.1-RELEASE-p6' },
  packages: [
    { name: 'opnsense', version: '26.7.8_2' },
    { name: 'unbound', version: '1.26.1' },
    { name: 'openssl35', version: '3.5.8,1' },
    { name: 'python313', version: '3.13.18' },
    { name: 'os-acme-client', version: '4.1' },
  ],
  ...more,
});
const lists = (core = '26.7.11p3', more: FirewallLists = {}): FirewallLists => ({
  ...{ freebsd, opnsense },
  offers: { '26.7': new Map([['opnsense', core], ['unbound', '1.26.2'], ['openssl35', '3.5.9,1'], ['python313', '3.13.18_1']]) }, // prettier-ignore
  ...more,
});
const said = (f: FirewallFacts, l: FirewallLists) => {
  const got = checkFirewall(f, l, NONE, NOW);
  return {
    ...got,
    lines: got.findings.map((x) => `${x.package} ${x.installed} ${x.state} ${x.fixed ?? '-'} ${x.holes.map((h) => h.id).join(' ')}`), // prettier-ignore
  };
};

describe('OPNsense', () => {
  it('its own code, its packages and the FreeBSD below, each with what can be done', () => {
    const got = said(facts(), lists());
    expect(got.lines).toEqual([
      'OPNsense 26.7.8_2 update 26.7.9 CVE-2026-7001 GHSA-aaaa-bbbb-0002',
      // Offered is an older one than the repaired one.
      'unbound 1.26.1 waiting - CVE-2026-1111',
      'openssl35 3.5.8,1 update 3.5.9,1 VuXML 00000002',
      'python313 3.13.18 waiting - VuXML 00000003',
      'FreeBSD 15.1-RELEASE-p6 update 15.1-RELEASE-p8 FreeBSD-SA-26:5.x',
      'FreeBSD kernel 15.1-RELEASE-p5 update 15.1-RELEASE-p7 FreeBSD-SA-26:4.x',
      'FreeBSD kernel 15.1-RELEASE-p5 restart 15.1-RELEASE-p6 FreeBSD-SA-26:6.x',
    ]);
    expect(got).toMatchObject({ checked: 5, elsewhere: ['os-acme-client'], look: [] });
    expect([got.noBase, got.noApps, got.quietSince]).toEqual([undefined, undefined, undefined]);
    expect(got.findings[2]!.holes[0]).toMatchObject({ title: 'x & y', cves: ['CVE-2026-2222', 'CVE-2026-2223'] }); // prettier-ignore
  });

  it('on the newest version nothing is said to be repairable, and an advisory without a repair is one to read', () => {
    const got = said(facts({ version: '26.7.11p3', running: '15.1-RELEASE-p8', kernel: '15.1-RELEASE-p8', base: '15.1-RELEASE-p8' }), lists()); // prettier-ignore
    expect(got.lines.filter((l) => !/^(?:unbound|openssl|python)/.test(l))).toEqual([]);
    expect(got.look.map((l) => l.id)).toEqual(['GHSA-aaaa-bbbb-0002']);
  });

  it('each edition goes by its own versions', () => {
    const own = (version: string) => {
      const got = said(facts({ version, edition: 'business', packages: null }), { freebsd: [], opnsense }); // prettier-ignore
      return [got.lines, got.look.map((l) => l.id)];
    };
    expect(own('26.10')).toEqual([['OPNsense 26.10 update 26.10.0p1 CVE-2026-7001'], ['GHSA-aaaa-bbbb-0002']]); // prettier-ignore
    expect(own('26.10.0p1')[0]).toEqual([]);
    expect(own('26.4_6')[0]).toEqual(['OPNsense 26.4_6 newer 26.10.0p1 CVE-2026-7001', 'OPNsense 26.4_6 update 26.4_20 GHSA-aaaa-bbbb-0004']); // prettier-ignore
  });

  it('an old line of versions needs the next one', () => {
    const old = facts({ version: '26.1.11_10', packages: [{ name: 'unbound', version: '1.24.2' }], running: '14.3-RELEASE-p16', kernel: '14.3-RELEASE-p16', base: '14.3-RELEASE-p16' }); // prettier-ignore
    const got = said(old, lists('', { offers: { '26.1': new Map([['opnsense', '26.1.11_10'], ['unbound', '1.24.2']]) } })); // prettier-ignore
    expect(got.lines).toEqual([
      'OPNsense 26.1.11_10 newer 26.7.9 CVE-2026-7001 GHSA-aaaa-bbbb-0002',
      'unbound 1.24.2 newer 1.26.3 CVE-2026-1111',
    ]);
    // Its FreeBSD is named no more: that is no good sign.
    expect(got.quietSince).toBe('');
  });

  it('nothing is said without the lists, and a test version is named', () => {
    expect(said(facts(), { freebsd }).unknown).toBe('list');
    expect(said(facts(), { opnsense }).unknown).toBe('list');
    const got = said(facts({ edition: 'development', version: '27.1.b_317' }), lists());
    expect(got.elsewhere).toEqual(['OPNsense 27.1.b_317', 'os-acme-client']);
    expect(got.lines.some((l) => l.startsWith('OPNsense'))).toBe(false);
  });

  it('only what everybody can have is looked up as an offer', () => {
    expect(offerOf(facts())).toEqual({ line: '26.7', abi: '15' });
    expect(offerOf(facts({ edition: 'business', version: '26.10' }))).toBeNull();
    expect(offerOf(facts({ version: '../x' }))).toBeNull();
    expect(offerOf(facts({ base: '', running: '' }))).toBeNull();
  });
});

const file = (affects: string, corrected: string, day = '2026-08-13') => `-----BEGIN PGP SIGNED MESSAGE-----
pfSense-SA-26_00.webgui                                     Security Advisory

Topic:          Something in the
                web interface

Announced:      ${day}
CVE ID:         CVE-2026-4444
Affects:        ${affects.replaceAll('\n', '\n                ')}
Corrected:      ${corrected.replaceAll('\n', '\n                ')}

0.   Revision History

Affects:        everything
`; // prettier-ignore
const BOTH = 'pfSense Plus software versions < 26.07\npfSense CE software versions <= 2.8.1';
const pf = (id: string, ...args: Parameters<typeof file>) => pfNotice(file(...args), `pfSense-SA-${id}`); // prettier-ignore
const pfsense = [
  pf('26_01.webgui', BOTH, '2026-06-17 18:12:06 UTC (pfSense Plus master, 26.10)\n2026-06-17 19:49:14 UTC (pfSense Plus plus-RELENG_26_07, 26.07)\n2026-06-17 18:12:06 UTC (pfSense CE master, 2.9.0)'), // prettier-ignore
  pf('26_02.webgui', 'pfSense Plus software versions <= 26.07\npfSense CE software versions <= 2.9.0', '2026-11-05 18:23:51 UTC'), // prettier-ignore
  pf('26_03.packages', 'pfSense Plus software versions < 26.07 containing\npfSense-Status_Monitoring-php85 base package < 1.9\npfSense CE software versions <= 2.8.1 containing\npfSense-Status_Monitoring-php83 base package < 1.8_10', 'x'), // prettier-ignore
  pf('24_06.sshguard', 'pfSense Plus software version 24.03 installed or upgraded before\nAugust 22, 2024.', 'x'), // prettier-ignore
  pf('18_02.webgui', 'pfSense software version 2.3.x <= 2.3.5-p1, 2.4.x <= 2.4.2-p1', 'x', '2018-01-29'), // prettier-ignore
  pf('14_01.snort', 'Snort package version <= 2.9.5.5 pkg v.3.0.2', 'x', '2014-02-11'),
];

describe('pfSense', () => {
  it('the head of an advisory is read, not its prose', () => {
    expect(pfsense[0]).toEqual({
      ...{ id: 'pfSense-SA-26_01.webgui', title: 'Something in the web interface', day: '2026-08-13' }, // prettier-ignore
      ...{ url: 'https://docs.netgate.com/downloads/pfSense-SA-26_01.webgui.asc', cves: ['CVE-2026-4444'] }, // prettier-ignore
      affects: [
        { edition: 'plus', op: '<', version: '26.07' },
        { edition: 'ce', op: '<=', version: '2.8.1' },
      ],
      fixed: { ce: ['2.9.0'], plus: ['26.10', '26.07'] },
    });
    expect(pfsense[2]!.affects[1]).toMatchObject({ edition: 'ce', with: { name: 'pfSense-Status_Monitoring-php83', before: '1.8_10' } }); // prettier-ignore
    expect(pfsense.map((n) => n.unread)).toEqual([undefined, undefined, undefined, undefined, undefined, true]); // prettier-ignore
    expect(pfFiles('<a href="/downloads/pfSense-SA-26_41.webgui.asc">x</a><a href="/downloads/pfSense-SA-26_41.webgui.asc">')).toEqual(['pfSense-SA-26_41.webgui']); // prettier-ignore
  });

  const of = (version: string, packages: FirewallFacts['packages'] = null) => {
    const got = said({ ...firewallByHand('pfSense', version)!, packages }, { freebsd, pfsense });
    return [got.lines, got.look.map((l) => l.id.slice(11))] as const;
  };
  it('CE and Plus go by their own versions; what has no version yet waits', () => {
    expect(of('2.8.1')).toEqual([['pfSense 2.8.1 update 2.9.0 pfSense-SA-26_01.webgui', 'pfSense 2.8.1 waiting - pfSense-SA-26_02.webgui'], ['26_03.packages']]); // prettier-ignore
    expect(of('2.9.0')).toEqual([['pfSense 2.9.0 waiting - pfSense-SA-26_02.webgui'], []]);
    expect(of('26.03')[0]).toEqual(['pfSense 26.03 update 26.07 pfSense-SA-26_01.webgui', 'pfSense 26.03 waiting - pfSense-SA-26_02.webgui']); // prettier-ignore
    expect(of('26.07')).toEqual([['pfSense 26.07 waiting - pfSense-SA-26_02.webgui'], []]);
    expect(of('24.03')[1]).toEqual(['26_03.packages', '24_06.sshguard']);
    expect(of('2.4.2-p1')[0][0]).toContain('18_02');
    expect(of('2.4.3')[0].join()).not.toContain('18_02');
  });

  it('a hole in a part counts by the version of the part; its FreeBSD is not checked, and that is said', () => {
    const part = (version: string) => of('2.8.1', [{ name: 'pfSense-Status_Monitoring-php83', version }]); // prettier-ignore
    expect(part('1.8_9')[0].join()).toContain('26_03');
    expect(part('1.8_10')).toEqual([expect.not.arrayContaining([expect.stringContaining('26_03')]), []]); // prettier-ignore
    const got = said({ ...firewallByHand('pfSense', '2.9.0')!, base: '16.0-CURRENT', kernel: '16.0-CURRENT', packages: [{ name: 'unbound', version: '1.26.1' }] }, { freebsd, pfsense }); // prettier-ignore
    expect(got).toMatchObject({ noBase: true });
    expect(got.lines).toContain('unbound 1.26.1 waiting - CVE-2026-1111');
  });
});

describe('IPFire and UniFi', () => {
  it.each([
    ['0 <5.1.31', { from: '', op: '<', version: '5.1.31' }],
    // The repaired version twice: everything before it.
    ['10.1.89 <10.1.89', { from: '', op: '<', version: '10.1.89' }],
    ['8.4.62 ≤8.4.62', { from: '', op: '<=', version: '8.4.62' }],
    ['3.3.22 ≤3.4.31', { from: '3.3.22', op: '<=', version: '3.4.31' }],
    ['patch: 3.21.27', { from: '', op: '<', version: '3.21.27' }],
    ['versions prior to 2.27', { from: '', op: '<', version: '2.27' }],
    ['0 <2.29 (Core Update 198)', { from: '', op: '<', version: '2.29-core198' }],
    ['0 <2.19 Core Update 101', { from: '', op: '<', version: '2.19-core101' }],
    ['IPFire 2.21 - Core Update 127', { from: '', op: '=', version: '2.21-core127' }],
    ['EdgeOS v1.9.1 and prior', null],
    ['', null],
  ])('%s', (text, range) => {
    expect(euRange(text)).toEqual(range);
  });

  const item = (n: number, ...affects: [string, string][]) => ({
    ...{
      id: `EUVD-2026-${n}`,
      description: `Hole\n ${n}`,
      datePublished: 'Sep 22, 2026, 6:49:39 PM',
    },
    ...{ aliases: `GHSA-aaaa-bbbb-cccc\nCVE-2026-${n}\n`, references: 'https://community.ui.com/releases/Bulletin-069/07e3\n' }, // prettier-ignore
    enisaIdProduct: affects.map(([name, v]) => ({ product: { name }, product_version: v })),
  });
  const page = (...items: object[]) => euPage(JSON.stringify({ total: items.length, items }))!;
  const both = (
    firmware: Record<string, string>,
    newest: string,
    ...items: object[]
  ): FirewallLists => ({
    // prettier-ignore
    unifi: { notices: page(...items).notices, newest: firmware },
    ipfire: { notices: page(...items).notices, newest },
  });
  const all = both(
    { 'unifi-dream/UDMPRO': '6.0.19', 'unifi-controller/debian': '10.6.111' },
    '2.29-core207',
    item(3001, ['Dream Machines', '0 <5.1.31'], ['Dream Wall', '0 <5.1.40']),
    item(3002, ['UDM-Pro', '0 <5.1.15'], ['UniFi OS', '3.1.13 ≤3.1.13']),
    item(3003, ['UniFi Network Application', '10.5.0 <10.5.67']),
    item(3004, ['UniFi Network Application', '10.6.111 ≤10.6.111']),
    item(3005, ['IPFire', '0 <2.29 (Core Update 198)']),
    item(3006, ['IPFire', 'IPFire 2.29 - Core Update 205']),
    item(3007, ['Dream Machines', 'some']),
  );
  const of = (system: string, version: string, l = all) => {
    const got = said(firewallByHand(system, version)!, l);
    return { ...got, look: got.look.map((x) => x.id) };
  };

  it('a report is read with its versions, and links to the bulletin of the maker', () => {
    expect(page(item(3001, ['Dream Machines ', '0 <5.1.31']))).toEqual({
      ...{ total: 1, ids: ['EUVD-2026-3001'] },
      notices: [
        {
          ...{ id: 'CVE-2026-3001', title: 'Hole 3001', day: '2026-09-22', cves: ['CVE-2026-3001'] }, // prettier-ignore
          url: 'https://community.ui.com/releases/Bulletin-069/07e3',
          affects: [{ product: 'dream machines', from: '', op: '<', version: '5.1.31' }],
        },
      ],
    });
    expect(euPage('{"message":"no"}')).toBeNull();
  });

  it('a device of UniFi goes by its own names only', () => {
    const pro = 'UniFi Dream Machine Pro';
    expect(of(pro, '5.1.12')).toMatchObject({
      lines: [`${pro} 5.1.12 update 5.1.31 CVE-2026-3001 CVE-2026-3002`],
      ...{ newest: '6.0.19', noApps: true, look: ['CVE-2026-3007'], checked: 1 },
    });
    expect(of(pro, '5.1.31').lines).toEqual([]);
    expect(of(pro, '6.0.19').newest).toBeUndefined();
  });

  it('an application too: with no repair out it waits, and an unclear start is one to read', () => {
    expect(of('UniFi Network', '10.6.111').lines).toEqual(['UniFi Network 10.6.111 waiting - CVE-2026-3004']); // prettier-ignore
    expect(of('UniFi Network', '10.5.60').lines).toEqual(['UniFi Network 10.5.60 update 10.5.67 CVE-2026-3003', 'UniFi Network 10.5.60 waiting - CVE-2026-3004']); // prettier-ignore
    expect(of('UniFi Network', '9.0.1').look).toEqual(['CVE-2026-3003']);
    expect(of('UniFi Network', '9.0.1').noApps).toBeUndefined();
  });

  it('of IPFire the core update counts, and that most is not known is said', () => {
    expect(of('IPFire', '2.29 Core Update 197')).toMatchObject({
      lines: [
        'IPFire 2.29 Core Update 197 update 2.29 Core Update 198 CVE-2026-3005 CVE-2026-3006',
      ],
      ...{ newest: '2.29 Core Update 207', noList: true },
    });
    expect(of('IPFire', '2.29 Core Update 206')).toMatchObject({ lines: [], look: ['CVE-2026-3006'] }); // prettier-ignore
    expect(of('IPFire', '2.29 Core Update 207').newest).toBeUndefined();
    expect(of('IPFire', '2.29 Core Update 207', {}).unknown).toBe('list');
  });

  it('each thing of UniFi can be entered, and has a place of its own', () => {
    expect(new Set(UNIFI.map((u) => u.name)).size).toBe(UNIFI.length);
    expect(new Set(UNIFI.map((u) => u.firmware)).size).toBe(UNIFI.length);
    for (const u of UNIFI) {
      expect(firewallName(firewallByHand(u.name, 'v5.1.31')!)).toBe(`${u.name} 5.1.31`);
      expect(u.reported.every((x) => x === x.toLowerCase())).toBe(true);
    }
    expect(firewallByHand('UniFi Network', '10.6')).toBeNull();
    expect(firewallByHand('IPFire', '2.29')).toBeNull();
    expect(firewallName(firewallByHand('IPFire', 'IPFire 2.29 (x86_64) - Core Update 207')!)).toBe('IPFire 2.29 Core Update 207'); // prettier-ignore
  });

  it('the pages of a search are put together, and one that lacks some is no list', async () => {
    const items = Array.from({ length: 130 }, (_, i) => item(4000 + i, ['IPFire', '0 <2.29 (Core Update 198)'])); // prettier-ignore
    const get =
      (n: number, web = '<h1>IPFire 2.29 - Core Update 207</h1>') =>
      (url: string) => {
        const at = Number(/page=(\d+)/.exec(url)?.[1] ?? 0) * 100;
        return Promise.resolve(Buffer.from(url.includes('euvd') ? JSON.stringify({ total: 130, items: items.slice(0, n).slice(at, at + 100) }) : web)); // prettier-ignore
      };
    const got = await fetchFirewallList('ipfire', get(130), null, NOW);
    expect(got).toMatchObject({ kind: 'ipfire', newest: '2.29-core207' });
    expect(firewallListsOf([got]).ipfire!.notices).toHaveLength(130);
    await expect(fetchFirewallList('ipfire', get(120), null, NOW)).rejects.toThrow('expected');
    await expect(fetchFirewallList('ipfire', get(130, 'x'), null, NOW)).rejects.toThrow('download page'); // prettier-ignore
    await expect(fetchFirewallList('unifi', get(130, '{}'), null, NOW)).rejects.toThrow('expected');
  });
});

describe('what a firewall tells', () => {
  const KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
  const answer = (own: string) => `strataprox-firewall-1\nfw1.example.com\n${own}\n=running\n15.1-RELEASE-p6\n=kernel\n15.1-RELEASE-p7\n=base\n15.1-RELEASE-p7\n=packages\nunbound 1.26.1\nsqlite3 3.50.4_2,1\nodd name here\n=end\n`; // prettier-ignore
  const OPN = '=opnsense\n    "CORE_NAME": "opnsense",\n    "CORE_PKGVERSION": "26.7.10p2",';

  it('is read, and only when it is complete', () => {
    expect(firewallFactsOf(answer(OPN))).toEqual({
      host: 'fw1.example.com',
      facts: {
        ...{ maker: 'opnsense', edition: 'community', version: '26.7.10p2' },
        ...{ running: '15.1-RELEASE-p6', kernel: '15.1-RELEASE-p7', base: '15.1-RELEASE-p7' },
        packages: [
          { name: 'unbound', version: '1.26.1' },
          { name: 'sqlite3', version: '3.50.4_2,1' },
        ],
      },
    });
    expect(firewallFactsOf(answer(OPN).replace('=end\n', ''))).toBeNull();
    expect(firewallFactsOf(answer('=opnsense'))).toBeNull();
    expect(firewallKeyLine(KEY)).toContain('done; echo; echo =end');
    const own = (text: string) => firewallName(firewallFactsOf(answer(`=opnsense\n${text}`))!.facts); // prettier-ignore
    expect(own('=pfsense\n2.4.4-RELEASE\n\n=patch\n3')).toBe('pfSense CE 2.4.4-p3');
    expect(own('=pfsense\n26.07-RELEASE\n\n=patch\n0')).toBe('pfSense Plus 26.07');
    expect(own('=pfsense\n26.10-DEVELOPMENT\n=patch')).toBe('pfSense 26.10-DEVELOPMENT');
  });

  it('can be typed in, as its page writes it', () => {
    const typed = (s: string, v: string) => {
      const f = firewallByHand(s, v);
      return f && firewallName(f);
    };
    expect(typed('OPNsense', 'OPNsense 26.7.11p3-amd64')).toBe('OPNsense 26.7.11p3');
    expect(typed('OPNsense', '26.10.0p1')).toBe('OPNsense Business 26.10.0p1');
    expect(typed('pfSense', '2.8.1-RELEASE')).toBe('pfSense CE 2.8.1');
    expect(typed('pfSense', '2.4.4-RELEASE-p3')).toBe('pfSense CE 2.4.4-p3');
    expect(typed('pfSense', 'pfSense Plus 26.03.1')).toBe('pfSense Plus 26.03.1');
    for (const [s, v] of [['OPNsense', '7.2.2'], ['OPNsense', '27.1.b'], ['pfSense', 'x'], ['TrueNAS', '26.7.1']]) expect(typed(s!, v!)).toBeNull(); // prettier-ignore
  });

  // `csh` is what OPNsense starts commands with; it knows no `2>`, and `!` is special to it.
  it.each(['/bin/sh', '/bin/csh'].filter((s) => existsSync(s)))(
    'the line for the key runs with %s',
    SCRIPT_TEST,
    (shell) => {
      // prettier-ignore
      const line = firewallKeyLine(KEY);
      const command = /^restrict,command="((?:[^"\\]|\\.)*)" ssh-ed25519 A+ strataprox-firewall$/.exec(line)![1]!.replaceAll('\\"', '"'); // prettier-ignore
      expect(command).not.toContain('!');
      const { stdout, stderr } = spawnSync(shell, ['-c', command], { encoding: 'utf8' });
      expect(stderr).toBe('');
      expect(stdout).toMatch(/^strataprox-firewall-1\n[\s\S]*=packages\n[\s\S]*=end\n$/);
    },
  );
  it(
    'the block for IPFire keeps the other keys, and can be run again and undone',
    SCRIPT_TEST,
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'spx-ipf-'));
      try {
        const here = (s: string) =>
          s.replaceAll('/root', dir).replace('/opt/pakfire ]', `${dir} ]`);
        const run = (s: string) => spawnSync('sh', { input: here(s), encoding: 'utf8' });
        const keys = join(dir, '.ssh/authorized_keys');
        expect(run(ipFireSetup(KEY))).toMatchObject({ status: 0, stderr: '' });
        writeFileSync(keys, `ssh-rsa AAAA somebody\n${readFileSync(keys, 'utf8')}`);
        expect(run(ipFireSetup(KEY)).status).toBe(0);
        const lines = readFileSync(keys, 'utf8').trim().split('\n');
        expect([lines.length, lines[0]]).toEqual([2, 'ssh-rsa AAAA somebody']);
        const command = /command="((?:[^"\\]|\\.)*)"/.exec(lines[1]!)![1]!;
        expect(spawnSync('sh', ['-c', command], { encoding: 'utf8' }).stdout).toMatch(/^strataprox-firewall-1\n[\s\S]*=end\n$/); // prettier-ignore
        expect(run(ipFireRemoval()).status).toBe(0);
        expect(readFileSync(keys, 'utf8')).toBe('ssh-rsa AAAA somebody\n');
        const other = spawnSync('sh', { input: ipFireSetup(KEY).replaceAll('/root', dir), encoding: 'utf8' }); // prettier-ignore
        expect(other).toMatchObject({ status: 5, stdout: 'strataprox-no ipfire\n' });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
  it('IPFire tells its version in two places', () => {
    const own = (release: string, core: string) => firewallFactsOf(`strataprox-firewall-1\nfw\n=ipfire\n${release}\n\n=core\n${core}\n\n=end\n`)?.facts.version; // prettier-ignore
    expect(own('IPFire 2.29 (x86_64) - core207', '207')).toBe('2.29-core207');
    expect(own('IPFire 2.27 (x86_64) - Core-Update 165', '')).toBe('2.27-core165');
    expect(own('IPFire 2.29 (x86_64)', '')).toBeUndefined();
  });
  it('takes no other key', () => {
    expect(() => firewallKeyLine('ssh-rsa AAAA')).toThrow();
  });
});

describe('in the service', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('a firewall is kept as one, also entered by hand, and its keys are left alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-fw-'));
    dirs.push(dir);
    const servers = new Servers(dir, () => undefined, {} as never);
    const id = servers.enterNas('', 'edge', 'pfSense', '2.8.1-RELEASE');
    const of = (x: string) => servers.state().servers.find((s) => s.id === x)!;
    expect(of(id)).toMatchObject({ firewall: true, manual: true, machine: true, last: { name: 'edge' } }); // prettier-ignore
    expect(of(id).nas).toBeUndefined();
    expect(JSON.parse(servers.newest(id).toString())).toMatchObject({ strataprox: 'firewall', firewall: { maker: 'pfsense', edition: 'ce', version: '2.8.1', packages: null } }); // prettier-ignore
    expect(() => servers.enterNas(id, '', 'pfSense', 'new')).toThrow('version');
    servers.enterNas(id, '', 'TrueNAS', '25.10.9');
    expect([of(id).nas, of(id).firewall]).toEqual([true, undefined]);

    const box = servers.enterNas('', 'gateway', 'UniFi Cloud Gateway Ultra', '5.1.31');
    expect(of(box)).toMatchObject({ firewall: true, system: 'UniFi Cloud Gateway Ultra' });
    const fire = servers.add('192.0.2.2:222', `ssh-ed25519 ${'A'.repeat(68)}`, 'ipfire');
    expect(of(fire)).toMatchObject({ firewall: true, ipfire: true, signIn: 'root' });

    const read = servers.add('192.0.2.1', `ssh-ed25519 ${'A'.repeat(68)}`, 'firewall');
    expect(of(read)).toMatchObject({ firewall: true, signIn: 'strataprox' });
    expect(() => servers.reconnect(read, 'x')).toThrow('input');
  });

  it('a list that is cut off or looks different is none', async () => {
    const get = (text: string) => () => Promise.resolve(Buffer.from(text));
    const fetched = (key: string, text: string) => fetchFirewallList(key, get(text), null, NOW);
    await expect(fetched('opnsense', '[]')).rejects.toThrow('look different');
    await expect(fetched('opnsense', '{"message":"limit"}')).rejects.toThrow('look different');
    await expect(fetched('pfsense', '<html>')).rejects.toThrow('look different');
    await expect(fetched('opnsense-../x-15', '')).rejects.toThrow('no such list');
    await expect(fetched('freebsd', 'no bzip2')).rejects.toThrow();
    await expect(fetched('opnsense-26.7-15', 'no zstd')).rejects.toThrow();
  });

  it('the files of Netgate are fetched once, young ones again after a week', async () => {
    const names = Array.from({ length: 120 }, (_, i) => `pfSense-SA-${i < 118 ? '20' : '26'}_${String(i).padStart(2, '0')}.webgui`); // prettier-ignore
    let asked = 0;
    const get = (url: string) => {
      if (!url.endsWith('.asc')) return Promise.resolve(Buffer.from(names.map((n) => `<a href="/downloads/${n}.asc">`).join(''))); // prettier-ignore
      asked++;
      return Promise.resolve(Buffer.from(file(BOTH, 'x', /SA-26/.test(url) ? '2026-12-20' : '2020-01-17'))); // prettier-ignore
    };
    const first = await fetchFirewallList('pfsense', get, null, NOW);
    expect(asked).toBe(120);
    expect(firewallListsOf([first, null]).pfsense).toHaveLength(120);
    await fetchFirewallList('pfsense', get, first, NOW + 24 * 3600_000);
    expect(asked).toBe(120);
    await fetchFirewallList('pfsense', get, first, NOW + 8 * 24 * 3600_000);
    expect(asked).toBe(122);
  });
});
