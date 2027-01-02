// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import * as zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  fetchMakerList,
  type KeptMakerList,
  markMinors,
  redHatFixes,
  rpmFixes,
  suseFixes,
} from '../service/makerLists.ts';
import { unzstdHere } from '../service/zstd.ts';
import { type PackageList, packageLists } from '../src/engine/installedPackages.ts';
import { type MakerFix, makerOf } from '../src/engine/makers.ts';
import { checkMachine, type SecurityLists } from '../src/engine/securityCheck.ts';
import { updatesUntil } from '../src/engine/systemSupport.ts';

/** RHEL, Fedora, SLES and openSUSE. Compared by hand with oscap, dnf and the lists of their makers. */

const NOW = Date.parse('2026-12-24T10:00:00Z');
const machine = { kind: 'device' as const, node: 'x', name: 'x', system: 'x' };
const none: SecurityLists = { debian: {}, debianSources: {}, makers: {}, advisories: [], attacked: new Set(), likely: new Map() }; // prettier-ignore
const listOf = (ID: string, VERSION_ID: string, list: string, uname = '') =>
  packageLists({ packages: [{ ID, VERSION_ID, ...(uname ? { vm: true, uname } : {}) }], rpm: [{ list }] } as never)![0]!; // prettier-ignore
const look = (l: PackageList, fixes: MakerFix[], kind: 'device' | 'container' = 'device') => {
  const by = new Map<string, MakerFix[]>();
  for (const f of fixes) for (const n of f.names) by.set(n, [...(by.get(n) ?? []), f]);
  return checkMachine({ ...machine, kind }, l, { ...none, makers: { [makerOf(l)!.key]: { fixes: by } } }); // prettier-ignore
};
const says = (l: PackageList, fixes: MakerFix[]) =>
  look(l, fixes).findings.flatMap((f) => f.holes.map((h) => `${h.id} ${f.package} ${f.state}`));

describe('zstd', () => {
  const native = zlib as unknown as { zstdCompressSync?: (b: Buffer, o?: object) => Buffer };
  const hex = (s: string) => Buffer.from(s.replace(/ /g, ''), 'hex');

  it('unpacks plain and repeated blocks, one frame after the other', () => {
    // “abc” as it is, then 5 times “x”, with something to skip in between.
    const plain = hex('28b52ffd 20 03 190000 616263');
    const repeated = hex('28b52ffd 20 05 2b0000 78');
    const skip = hex('502a4d18 02000000 ffff');
    expect(unzstdHere(Buffer.concat([plain, skip, repeated]), 100).toString()).toBe('abcxxxxx');
  });

  it.runIf(native.zstdCompressSync)('gives what Node gives', () => {
    const text = Array.from({ length: 4000 }, (_, i) => `<package name="p${(i * 7919) % 613}" version="1.${i % 97}"/>`).join('\n'); // prettier-ignore
    const noise = Buffer.from(
      Array.from({ length: 5000 }, (_, i) => (i * i * 31 + (i >> 3)) & 255),
    );
    for (const data of [
      Buffer.from(text),
      noise,
      Buffer.concat([noise, Buffer.from(text), noise]),
      Buffer.alloc(300_000, 7),
      Buffer.from('ab'),
    ])
      // prettier-ignore
      for (const level of [1, 3, 12, 19]) {
        const packed = native.zstdCompressSync!(data, { params: { 100: level } });
        expect(unzstdHere(packed, 1e7).equals(data)).toBe(true);
      }
  });

  it('refuses what is damaged, cut off or too large', () => {
    for (const b of [
      '28b52ffd',
      '28b52ffd 20 03 190000 61',
      '1f8b0800',
      '28b52ffd 20 03 1d0000 616263',
    ])
      expect(() => unzstdHere(hex(b), 100), b).toThrow('zstd');
    expect(() => unzstdHere(hex('28b52ffd 20 05 2b0000 78'), 4)).toThrow('too large');
  });
});

describe('Fedora', () => {
  const xml = `<updates><update status="stable" type="security" version="2.0"><id>FEDORA-2026-e75b8af47a</id><title>caddy-2.10.2-10.fc44</title><summary>caddy-2.10.2-10.fc44 security update</summary>
    <references><reference href="x" id="2492864" type="bugzilla" title="CVE-2026-52845 caddy: Remote client [fedora-all]"/><reference href="x" id="2492865" type="bugzilla" title="Update to 2.10"/></references>
    <pkglist><collection short="F44"><name>x</name><package name="caddy" version="2.10.2" release="10.fc44" epoch="0" arch="x86_64" src="x"><filename>a</filename></package><package name="caddy-debuginfo" version="2.10.2" release="10.fc44" epoch="0" arch="x86_64" src="x"></package></collection></pkglist></update></updates>`;

  it('names the holes in the titles of its tracker', () => {
    expect(rpmFixes(xml)).toEqual([
      { id: 'FEDORA-2026-e75b8af47a', title: 'caddy-2.10.2-10.fc44 security update', cves: ['CVE-2026-52845'], fixed: '0:2.10.2-10.fc44', names: ['caddy'] }, // prettier-ignore
    ]);
  });

  it('counts its own packages, and the kernel as it runs', () => {
    const l = listOf('fedora', '44', 'caddy 0:2.10.2-9.fc44 caddy 0:2.10.2-9.fc44 - Fedora_Project\nkernel-core 0:7.3.10-200.fc44 kernel 0:7.3.10-200.fc44 - Fedora_Project\nkernel-core 0:7.3.12-200.fc44 kernel 0:7.3.12-200.fc44 - Fedora_Project\nvlc 0:3-1.fc44 vlc 0:3-1.fc44 - RPM_Fusion', '7.3.10-200.fc44.x86_64'); // prettier-ignore
    const kernel = { id: 'FEDORA-2026-1', title: '', cves: [], fixed: '0:7.3.11-200.fc44', names: ['kernel-core'] }; // prettier-ignore
    const got = look(l, [...rpmFixes(xml), kernel]);
    expect(got.findings.map((f) => [f.package, f.state])).toEqual([
      ['caddy', 'update'],
      ['linux', 'restart'],
    ]);
    expect(got.elsewhere).toEqual(['vlc']);
    expect(got.findings[0]!.holes[0]!.url).toBe('https://bodhi.fedoraproject.org/updates/FEDORA-2026-e75b8af47a'); // prettier-ignore
  });

  it('after its end it is fetched from the archive', async () => {
    const asked: string[] = [];
    const many = `<updates>${Array.from({ length: 30 }, (_, i) => xml.replace(/<\/?updates>/g, '').replace('e75b8af47a', String(i))).join('')}</updates>`; // prettier-ignore
    const get = (url: string) => {
      asked.push(url);
      if (!url.includes('/archive/')) return Promise.reject(new Error('answer 404'));
      return Promise.resolve(Buffer.from(url.endsWith('repomd.xml') ? '<data type="updateinfo"><location href="repodata/a-updateinfo.xml.zst"/></data>' : many)); // prettier-ignore
    };
    expect((await fetchMakerList('fedora', '42', get)).fixes).toHaveLength(30);
    expect(asked.at(-1)).toBe('https://dl.fedoraproject.org/pub/archive/fedora/linux/updates/42/Everything/x86_64/repodata/a-updateinfo.xml.zst'); // prettier-ignore
  });
});

describe('RHEL', () => {
  const notice = (n: string, day: string, cves: string[], ...released_packages: string[]) => ({ RHSA: `RHSA-2026:${n}`, severity: 'important', released_on: `${day}T01:00:00Z`, CVEs: cves, released_packages }); // prettier-ignore

  it('takes its packages apart, with the minor version and the stream', () => {
    const got = redHatFixes(
      [
        notice('1', '2026-12-01', ['CVE-2026-0001'], 'openssl-1:3.5.10-1.el9_9.src', 'openssl-libs-1:3.5.10-1.el9_9.x86_64', 'openssl-libs-1:3.5.10-1.el9_9.s390x', 'openssl-debuginfo-1:3.5.10-1.el9_9.x86_64', 'openssl-libs-1:3.5.10-1.el10_3.x86_64'), // prettier-ignore
        notice('2', '2026-12-02', ['CVE-2026-0002'], 'nodejs-1:26.15.1-2.module+el9.9.0+25661+8685f9e9.x86_64::nodejs:26'), // prettier-ignore
        // The last number is a counter, not RHEL 9.2.
        notice('3', '2026-12-03', ['CVE-2026-0003'], 'foo-0:1.0.10-6.el9.2.noarch'),
        // Of other products, though the first package could be one of RHEL.
        notice('4', '2026-12-04', ['CVE-2026-0004'], 'cri-tools-0:1.31.1-3.el9.x86_64', 'podman-4:5.2-1.rhaos4.18.el9.x86_64'), // prettier-ignore
        notice('5', '2026-12-05', ['CVE-2026-0005'], 'python3-django-0:4-1.el9ap.noarch'),
        { RHSA: 'x' },
      ],
      '9',
    );
    expect(got).toEqual([
      { id: 'RHSA-2026:1', title: 'Important: openssl-libs', cves: ['CVE-2026-0001'], fixed: '1:3.5.10-1.el9_9', names: ['openssl-libs'], minor: 9, day: '2026-12-01' }, // prettier-ignore
      { id: 'RHSA-2026:2', title: 'Important: nodejs', cves: ['CVE-2026-0002'], fixed: '1:26.15.1-2.module+el9.9.0+25661+8685f9e9', names: ['nodejs'], module: 'nodejs:26', minor: 9, day: '2026-12-02' }, // prettier-ignore
      { id: 'RHSA-2026:3', title: 'Important: foo', cves: ['CVE-2026-0003'], fixed: '0:1.0.10-6.el9.2', names: ['foo'], day: '2026-12-03' }, // prettier-ignore
    ]);
  });

  type Dated = MakerFix & { day: string };
  const fix = (id: string, name: string, fixed: string, minor: number | undefined, day: string, ...cves: string[]): Dated => ({ id, title: '', cves, fixed, names: [name], day, ...(minor === undefined ? {} : { minor }) }); // prettier-ignore
  /** 9.9 is there since its fifth notice, on 15 November. */
  const since = Array.from({ length: 5 }, (_, i) => fix(`G${i}`, `g${i}`, '0:1-1.el9_9', 9, `2026-11-1${i + 1}`)); // prettier-ignore

  it('knows which notices are only for those who stay on an older one', () => {
    const marked = markMinors([
      ...since,
      fix('before', 'curl', '0:7-1.el9_8', 8, '2026-10-01', 'C1'),
      fix('special', 'curl', '0:7-2.el9_8', 8, '2026-12-01', 'C2'),
      fix('normal', 'curl', '0:7-3.el9_9', 9, '2026-12-01', 'C2'),
      // Built for 9.8, but there is none for 9.9: meant for all.
      fix('both', 'nspr', '0:4-8.el9_8', 8, '2026-12-01', 'C3'),
      // The normal one does not name its version.
      fix('gmp-special', 'gmp', '0:6-11.el9_8.1', 8, '2026-12-01', 'C4'),
      fix('gmp', 'gmp', '0:6-11.el9', undefined, '2026-12-02', 'C4'),
    ]);
    expect(marked.filter((f) => f.eus).map((f) => f.id)).toEqual(['special', 'gmp-special']);
  });

  it('tells each minor version what is for it', () => {
    const fixes = markMinors([
      ...since,
      fix('old', 'curl', '0:7-1.el9_8', 8, '2026-10-01', 'C1'),
      fix('eus', 'curl', '0:7-1.el9_8.5', 8, '2026-12-01', 'C2'),
      fix('new', 'curl', '0:7-3.el9_9', 9, '2026-12-01', 'C2'),
    ]);
    const on = (version: string, v: string) => says(listOf('rhel', version, `curl 0:${v} curl 0:${v} - Red_Hat,_Inc.`), fixes); // prettier-ignore
    expect(on('9.9', '7-2.el9_9')).toEqual(['new curl update']);
    // What was made for 9.8 only is no alarm on 9.9.
    expect(on('9.9', '7-3.el9_9')).toEqual([]);
    expect(on('9.8', '7-0.el9_8').sort()).toEqual(['new curl update', 'old curl update']);
    // One who stays on 9.8 has its own repair.
    expect(on('9.8', '7-1.el9_8.5')).toEqual([]);
  });

  it('a stream only gets its own, and other products are not counted', () => {
    const l = listOf('rhel', '9.9', 'nodejs 1:20.1-1.module+el9.9.0+1 nodejs 1:20.1-1 nodejs:20 Red_Hat,_Inc.\nhtop 0:3-1.el9 htop 0:3-1.el9 - Fedora_Project'); // prettier-ignore
    const node = (stream: string, v: string) => ({ ...fix(`N${stream}`, 'nodejs', `1:${v}-1`, 9, '2026-12-01', 'C'), module: `nodejs:${stream}` }); // prettier-ignore
    const got = look(l, [node('20', '20.2'), node('26', '26.1')]);
    expect(got.findings.flatMap((f) => f.holes.map((h) => h.id))).toEqual(['N20']);
    expect(got.elsewhere).toEqual(['htop']);
  });

  it('fetches everything once, then only what is new', async () => {
    const asked: string[] = [];
    const all = Array.from({ length: 120 }, (_, i) => notice(String(i), '2026-11-20', [`CVE-2026-1${i}`], `p${i}-0:1-1.el9_9.x86_64`)); // prettier-ignore
    let answer: unknown = all;
    const get = (url: string) => (asked.push(url), Promise.resolve(Buffer.from(JSON.stringify(answer)))); // prettier-ignore
    const first = await fetchMakerList('rhel', '9', get, null, NOW);
    expect(asked).toEqual([expect.stringContaining('after=2022-05-01&per_page=5000&page=1')]);
    expect(first).toMatchObject({ until: '2026-11-20', wholeAt: NOW });
    // One was corrected, one is new.
    answer = [notice('7', '2026-11-20', ['CVE-2026-17'], 'p7-0:1-2.el9_9.x86_64'), notice('900', '2026-12-20', ['CVE-2026-1900'], 'p-0:1-1.el9_9.x86_64')]; // prettier-ignore
    const next: KeptMakerList = await fetchMakerList('rhel', '9', get, first, NOW + 24 * 3600_000);
    expect(asked[1]).toContain('after=2026-11-06');
    expect(next.fixes).toHaveLength(121);
    expect(next.fixes.filter((f) => f.id === 'RHSA-2026:7').map((f) => f.fixed)).toEqual(['0:1-2.el9_9']); // prettier-ignore
    expect(next.until).toBe('2026-12-20');
    answer = [];
    await expect(fetchMakerList('rhel', '9', get, null, NOW)).rejects.toThrow('expected');
    await expect(fetchMakerList('rhel', '99', get, null, NOW)).rejects.toThrow('not known');
  });
});

describe('SLES and openSUSE', () => {
  const definition = (title: string, refs: string, tests: string[]) =>
    `<definition id="d" version="1" class="patch">\n<title>${title}</title>\n${refs}\n<criteria operator="AND">\n<criterion test_ref="t:sys" comment="SLES is installed"/>\n${tests.map((t) => `<criterion test_ref="t:${t}" comment="x"/>`).join('\n')}\n</criteria>\n</definition>`; // prettier-ignore
  const cve = (n: number) => `<reference ref_id="CVE-2026-000${n}" ref_url="x" source="CVE"/>`;
  const part = (n: string, name: string, version: string) => ({
    test: `<rpminfo_test id="t:${n}" version="1" comment="x">\n<object object_ref="o:${n}"/>\n${version && `<state state_ref="s:${n}"/>`}\n</rpminfo_test>`, // prettier-ignore
    object: `<rpminfo_object id="o:${n}" version="1">\n<name>${name}</name>\n</rpminfo_object>`,
    state: version && `<rpminfo_state id="s:${n}" version="1">\n<evr datatype="evr_string" operation="less than">${version}</evr>\n</rpminfo_state>`, // prettier-ignore
  });
  const parts = [part('sys', 'sles-release', ''), part('1', 'libopenssl3', '0:3.1.4-150600.5.9.1'), part('2', 'openssl-3', '0:3.1.4-150600.5.9.1'), part('3', 'vim', '0:9.1-2.1')]; // prettier-ignore
  const oval = [
    '<oval_definitions>',
    definition('Security update for openssl-3 (Important)', `${cve(1)}\n<reference ref_id="SUSE-SU-2026:1291-1" ref_url="x" source="SUSE-SU"/>\n${cve(2)}`, ['1', '2']), // prettier-ignore
    definition('vim-9.1-2.1 on GA media (Moderate)', `${cve(3)}\n${cve(4)}`, ['3']),
    ...parts.flatMap((p) => [p.test, p.object, p.state]),
    '</oval_definitions>',
  ].join('\n');
  const inParts = async function* (text: string, size = 100) {
    for (let i = 0; i < text.length; i += size) yield await Promise.resolve(Buffer.from(text.slice(i, i + size))); // prettier-ignore
  };

  it('its rules lead from a notice to the packages', async () => {
    const update = { id: 'SUSE-SU-2026:1291-1', title: 'Security update for openssl-3 (Important)', cves: ['CVE-2026-0001', 'CVE-2026-0002'], fixed: '0:3.1.4-150600.5.9.1', names: ['libopenssl3', 'openssl-3'] }; // prettier-ignore
    for (const size of [7, 100, 1e6])
      expect(await suseFixes(inParts(oval, size))).toEqual([update]);
    // Tumbleweed only has those without a notice.
    expect((await suseFixes(inParts(oval), true)).slice(1)).toEqual([
      { id: 'CVE-2026-0003', title: '', cves: ['CVE-2026-0003'], fixed: '0:9.1-2.1', names: ['vim'] }, // prettier-ignore
      { id: 'CVE-2026-0004', title: '', cves: ['CVE-2026-0004'], fixed: '0:9.1-2.1', names: ['vim'] }, // prettier-ignore
    ]);
    await expect(suseFixes(inParts(oval.slice(0, -40)))).rejects.toThrow('expected');
  });

  it('its kernel lacks the last number, and its firmware counts', () => {
    const suse = (n: string, v: string, vendor = 'SUSE_LLC_httpswww.suse.com') => `${n} 0:${v} ${n} 0:${v} - ${vendor}`; // prettier-ignore
    const l = (uname: string) => listOf('sles', '15.7', [suse('kernel-default', '6.4.0-150700.53.22.1'), suse('kernel-default', '6.4.0-150700.53.28.1'), suse('kernel-firmware-intel', '20250206-1.1'), suse('mine', '1-1', 'obs_somebody')].join('\n'), uname); // prettier-ignore
    const fixes = [
      { id: 'K', title: '', cves: ['CVE-2026-0009'], fixed: '0:6.4.0-150700.53.25.1', names: ['kernel-default'] }, // prettier-ignore
      { id: 'F', title: '', cves: ['CVE-2026-0008'], fixed: '0:20250206-2.1', names: ['kernel-firmware-intel'] }, // prettier-ignore
    ];
    expect(says(l('6.4.0-150700.53.22-default'), fixes).sort()).toEqual(['F kernel-firmware-intel update', 'K linux restart']); // prettier-ignore
    expect(says(l('6.4.0-150700.53.28-default'), fixes)).toEqual(['F kernel-firmware-intel update']); // prettier-ignore
    expect(look(l('6.17.4-2-pve'), fixes).elsewhere).toEqual(['linux 6.17.4-2-pve', 'mine']);
    expect(look(l('6.4.0-150700.53.22-default'), fixes).findings[0]!.holes[0]!.url).toContain('suse.com/security/cve/CVE-2026-000'); // prettier-ignore
  });
});

it('a database nobody could read from outside is no image without packages', () => {
  const empty = (kind: 'container' | 'device') =>
    look(listOf('rhel', '8.10', ''), [], kind).unknown;
  expect(empty('container')).toBe('database');
  expect(empty('device')).toBe('packages');
});

it('knows until when they get updates', () => {
  expect(updatesUntil('rhel', '9.9')).toBe('2032-05-31');
  expect(updatesUntil('sles', '15.6')).toBe('2025-12-31');
  expect(updatesUntil('sles', '15.7')).toBe('2031-07-31');
});
