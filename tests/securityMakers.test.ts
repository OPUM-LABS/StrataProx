// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { unbzip2 } from '../service/bzip2.ts';
import { alpineFixes, rightStreams, rpmFixes, ubuntuFixes } from '../service/makerLists.ts';
import { type PackageList, packageLists } from '../src/engine/installedPackages.ts';
import { type MakerFix, makerOf } from '../src/engine/makers.ts';
import { compareApk, compareRpm } from '../src/engine/packageVersion.ts';
import { checkMachine, type SecurityLists } from '../src/engine/securityCheck.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const sign = (pairs: string, compare: (a: string, b: string) => number) =>
  pairs
    .trim()
    .split('\n')
    .flatMap((l) => {
      const [a, what, b] = l.trim().split(' ') as [string, string, string];
      const is = { '-1': '<', '0': '=', '1': '>' }[String(compare(a, b) + 0)];
      return is === what && compare(b, a) + 0 === -compare(a, b) + 0 ? [] : [`${l.trim()}, not ${is}`]; // prettier-ignore
    });

describe('versions', () => {
  // Each line as the real `apk version -t` answers; checked with 3400 more by hand.
  it('of Alpine are ordered as apk does', () => {
    expect(
      sign(
        `1.36.1-r28 < 1.36.1-r31
         1.1.1k-r0 < 1.1.1l-r0
         3.0_rc1-r0 < 3.0-r0
         3.0_p1-r0 > 3.0-r0
         3.0_git20240101 > 3.0
         1.05 < 1.1
         1.10 > 1.9
         2.0 < 2.0.1
         2.0-r0 > 2.0
         1.2_alpha < 1.2_beta1
         007-r1 = 7-r1`,
        compareApk,
      ),
    ).toEqual([]);
  });

  it('of rpm are ordered as rpm does', () => {
    expect(
      sign(
        `0:2.3.1-3.el9 < 0:2.4.0-1.el9_8
         1:1.0-1 > 0:9.0-1
         0:1.0~rc1-1 < 0:1.0-1
         0:1.0^git1-1 > 0:1.0-1
         0:1.0^git1-1 < 0:1.0.1-1
         0:1.0a-1 > 0:1.0-1
         0:1.a-1 < 0:1.1-1
         0:5.14.0-427.16.1.el9_4 < 0:5.14.0-503.el9
         2.0-1 = 0:2.00-1
         0:1_0-1 = 0:1.0-1`,
        compareRpm,
      ),
    ).toEqual([]);
  });
});

describe('bzip2', () => {
  const file = Buffer.from(
    'QlpoOTFBWSZTWRRjsBAAAB//////////////////////////////////////////////sADmWkAAAAABMAAAAmNCYAAAAAAAAJgAABMATAAAAAAAAmAABMAAAABokwAEwABMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAClQEwCZMAAmmAmAAABGJgEwJgAjAAAACYjAmAAAAmTCZMAAAAAAjTBGTIMBMAMYMDhASFBYYGhweICIkJigqLC4wMjQ2ODo8PkBCREZIS/gmJygpKissLS4vMDEyM0A1Njc4OTo7PD0+P/yBQQAoyIYMEIiL+kZHSElKS0xNTk9QUVJTVFVWV1hZWltcXV5fYGFlZjsvaABAEIGcIABCC1aTIIAgCEAkEIAhAJ+v2NTW2Nrc3uDi5Obo6uzu8PL11gRX0AX0QAB+f4CBgoOEhfbDQ8R7vfExUXGRsd8I+QkZKTlJWWl5iZmpucnZ6foKGio6SlpqeoqaqrrK2ur7CxsrO0tba3uLkBdLt3eXt9f4GDhYeJi42PkZP+ysvMzc7P0NHS09TV1tfY2drb3N3e3+Dh4uPk5ebn6Onq6+zt7u/w8fLz9PX29/g+/nzBfX0B+xdyRThQkBRjsBABCWmg5MUFZJlNZJooCNAAAAoGADgGIACAAIhhoMAcCmF3JFOFCQJooCNA=',
    'base64',
  );
  const all = async (data: Uint8Array) => {
    const parts: Buffer[] = [];
    for await (const b of unbzip2(data)) parts.push(b);
    return Buffer.concat(parts);
  };

  it('is unpacked, also several in a row', async () => {
    const want = Buffer.concat([
      Buffer.from(`<a>${'x'.repeat(700)}${'abcab'.repeat(90)}`),
      Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
      Buffer.from('</a>second'),
    ]);
    expect((await all(file)).equals(want)).toBe(true);
  });

  it('is refused when it is cut off or changed', async () => {
    await expect(all(file.subarray(0, 200))).rejects.toThrow('bzip2');
    const wrong = Buffer.from(file);
    wrong[150]! ^= 4;
    await expect(all(wrong)).rejects.toThrow('bzip2');
    await expect(all(Buffer.from('PK something'))).rejects.toThrow('bzip2');
  });
});

describe('the lists of the makers', () => {
  it('Alpine: by version, without what never was a hole', () => {
    const pkg = { name: 'openssl', secfixes: { '3.5.1-r0': ['CVE-2026-1111 XSA-1', 'XSA-2'], '0': ['CVE-2026-2222'] } }; // prettier-ignore
    expect(alpineFixes(JSON.stringify({ packages: [{ pkg }] }))).toEqual([
      { id: 'CVE-2026-1111', title: '', cves: ['CVE-2026-1111'], fixed: '3.5.1-r0', names: ['openssl'] }, // prettier-ignore
      { id: 'XSA-2', title: '', cves: [], fixed: '3.5.1-r0', names: ['openssl'] },
    ]);
  });

  it('Ubuntu: from the notice over the test to the names and the version', async () => {
    const oval = `<oval_definitions>
      <definition id="d1" class="patch">
        <title>USN-1-1 -- a &amp; b vulnerabilities</title>
        <reference source="USN" ref_id="USN-1-1" ref_url="x" />
        <reference source="CVE" ref_id="CVE-2026-1111" ref_url="x" />
        <criterion test_ref="t1" comment="a source package in noble, is affected and has been fixed (note: '1.2')." />
        <criterion test_ref="t2" comment="b source package in esm-apps/noble, is affected and has been fixed (note: '3~esm1')." />
        <criterion test_ref="t0" comment="Is kernel 'linux' running?" />
        <criterion test_ref="t3" comment="'linux' kernel in noble was vulnerable but has been fixed (note: '6.8.0-35.35')." />
      </definition>
      <linux-def:dpkginfo_test id="t1" version="1">
        <linux-def:object object_ref="o1" />
        <linux-def:state state_ref="s1" />
      </linux-def:dpkginfo_test>
      <linux-def:dpkginfo_test id="t2" version="1">
        <linux-def:object object_ref="o2" />
        <linux-def:state state_ref="s2" />
      </linux-def:dpkginfo_test>
      <unix-def:uname_test id="t0" version="1">
        <unix-def:object object_ref="o0" />
        <unix-def:state state_ref="s0" />
      </unix-def:uname_test>
      <ind-def:variable_test id="t3" version="1">
        <ind-def:state state_ref="s3" />
      </ind-def:variable_test>
      <linux-def:dpkginfo_object id="o1" version="1">
        <linux-def:name var_ref="v1" var_check="at least one" />
      </linux-def:dpkginfo_object>
      <linux-def:dpkginfo_object id="o2" version="1">
        <linux-def:name var_ref="v2" var_check="at least one" />
      </linux-def:dpkginfo_object>
      <linux-def:dpkginfo_state id="s1" version="1">
        <linux-def:evr datatype="debian_evr_string" operation="less than">1:1.2</linux-def:evr>
      </linux-def:dpkginfo_state>
      <linux-def:dpkginfo_state id="s2" version="1">
        <linux-def:evr datatype="debian_evr_string" operation="less than">3~esm1</linux-def:evr>
      </linux-def:dpkginfo_state>
      <unix-def:uname_state id="s0" version="1">
        <unix-def:os_release operation="pattern match">6\\.8\\.0\\-\\d+(\\-generic)</unix-def:os_release>
      </unix-def:uname_state>
      <ind-def:variable_state id="s3" version="1">
        <ind-def:value datatype="debian_evr_string" operation="less than">0:6.8.0-35</ind-def:value>
      </ind-def:variable_state>
      <constant_variable id="v1" version="1">
        <value>liba1</value>
        <value>a</value>
      </constant_variable>
      <constant_variable id="v2" version="1">
        <value>b</value>
      </constant_variable>
      </oval_definitions>`;
    const inParts = async function* () {
      const all = Buffer.from(oval);
      for (let i = 0; i < all.length; i += 97) yield await Promise.resolve(all.subarray(i, i + 97));
    };
    const about = { id: 'USN-1-1', title: 'a & b vulnerabilities', cves: ['CVE-2026-1111'] };
    expect(await ubuntuFixes(inParts())).toEqual([
      { ...about, fixed: '1:1.2', names: ['liba1', 'a'] },
      { ...about, fixed: '3~esm1', names: ['b'], pro: true },
      { ...about, fixed: '0:6.8.0-35', names: ['linux'], kernel: '6\\.8\\.0\\-\\d+(\\-generic)' },
    ]);
  });

  const notice = (id: string, title: string, stream: string, type = 'security') =>
    `<update from="x" status="final" type="${type}" version="2"><id>${id}</id><title>${title}</title>
     <references><reference href="x" id="CVE-2026-1111" type="cve"/><reference href="x" id="RHSA-1" type="self"/></references>
     <pkglist><collection short="x"><name>x</name>${stream && `<module name="nodejs" stream="${stream}" version="9" context="1" arch="x86_64"/>`}
     <package name="nodejs" version="18.2" release="1" epoch="1" arch="x86_64" src="x"><filename>a</filename></package>
     <package name="nodejs" version="18.2" release="1" epoch="1" arch="aarch64" src="x"></package>
     <package arch="noarch" name="nodejs-docs" version="18.2" release="1" epoch="1" src="x"></package></collection></pkglist></update>`;

  it('AlmaLinux and Rocky Linux: only security, with the stream', () => {
    expect(
      rpmFixes(
        `<updates>${notice('A-1', 'Important: nodejs:18 update', '18')}${notice('A-2', 'x', '', 'bugfix')}</updates>`,
      ),
    ).toEqual([
      // prettier-ignore
      { id: 'A-1', title: 'Important: nodejs:18 update', cves: ['CVE-2026-1111'], fixed: '1:18.2-1', names: ['nodejs', 'nodejs-docs'], module: 'nodejs:18' }, // prettier-ignore
    ]);
  });

  it('a notice in the wrong stream goes to the one its title names', () => {
    const f = (id: string, title: string, module?: string) => ({ id, title, cves: [], fixed: '1', names: ['a'], ...(module ? { module } : {}) }); // prettier-ignore
    const got = rightStreams([
      f('1', 'Important: nodejs:22 security update', 'nodejs:18'),
      // This one also lies in the right stream, so the other is one too many.
      f('2', 'Important: nodejs:18 security update', 'nodejs:18'),
      f('2', 'Important: nodejs:18 security update', 'nodejs:20'),
      f('3', 'Important: npm security update', 'nodejs:18'),
      f('4', 'Important: bash security update'),
    ]);
    expect(got.map((g) => [g.id, g.module])).toEqual([
      ['1', 'nodejs:22'],
      ['2', 'nodejs:18'],
      ['3', 'nodejs:18'],
      ['4', undefined],
    ]);
  });
});

describe('machines with these systems', () => {
  const machine = { kind: 'container' as const, id: 200, node: 'pve1', name: 'web', system: 'x' };
  const none: SecurityLists = { debian: {}, debianSources: {}, makers: {}, advisories: [], attacked: new Set(['CVE-2026-1111']), likely: new Map() }; // prettier-ignore
  const of = (ID: string, VERSION_ID: string, list: string, VERSION_CODENAME = '') =>
    packageLists({ packages: [{ id: 200, ID, VERSION_ID, VERSION_CODENAME, kind: ID === 'alpine' ? 'apk' : 'dpkg', list }] } as never)![0]!; // prettier-ignore
  const fix = (names: string[], fixed: string, more: Partial<MakerFix> = {}): MakerFix => ({ id: 'N-1', title: 'n', cves: ['CVE-2026-1111'], fixed, names, ...more }); // prettier-ignore
  const listOf = (known: string[] | null, ...fixes: MakerFix[]) => ({
    fixes: new Map(fixes.flatMap((f) => f.names.map((n) => [n, [f]] as const))),
    ...(known ? { known: new Set(known) } : {}),
  });

  it('are told apart by what they say themselves, and nothing else gets into an address', () => {
    const key = (os: string, version: string, codename = '') => makerOf(of(os, version, '', codename))?.key; // prettier-ignore
    expect(key('alpine', '3.22.1')).toBe('alpine-3.22');
    expect(key('alpine', '3.23_alpha20250612')).toBeUndefined();
    expect(key('ubuntu', '24.04', 'noble')).toBe('ubuntu-noble');
    expect(key('ubuntu', '24.04', '../../x')).toBeUndefined();
    expect(key('almalinux', '9.3')).toBe('almalinux-9');
    expect(key('rocky', '10')).toBe('rocky-10');
    expect(key('almalinux', '8.10')).toBe('almalinux-8');
    expect(key('rhel', '9.9')).toBe('rhel-9');
    expect(key('fedora', '44')).toBe('fedora-44');
    expect(key('sles_sap', '15.7')).toBe('suse-15.7');
    expect(key('opensuse-leap', '16.0')).toBe('opensuse-16.0');
    expect(key('opensuse-tumbleweed', '20261221')).toBe('opensuse-tumbleweed');
    expect(key('fedora', 'rawhide')).toBeUndefined();
    expect(key('sles', '15')).toBeUndefined();
    expect(key('centos', '9')).toBeUndefined();
    expect(key('constructor', '9')).toBeUndefined();
  });

  it('Alpine goes by the source, Ubuntu by what is installed', () => {
    const apk = of('alpine', '3.22.0', 'libssl3 3.5.0-r0 openssl 3.5.0-r0\nmine 1-r0 mine 1-r0');
    const a = checkMachine(machine, apk, { ...none, makers: { 'alpine-3.22': listOf(['libssl3'], fix(['openssl'], '3.5.1-r0', { id: 'CVE-2026-1111' })) } }); // prettier-ignore
    expect(a.findings).toMatchObject([{ package: 'openssl', state: 'update', fixed: '3.5.1-r0', from: 'alpine', holes: [{ id: 'CVE-2026-1111', attacked: true }] }]); // prettier-ignore
    expect(a.elsewhere).toEqual(['mine']);
    expect(a.onlyFixed).toBe(true);

    const deb = of('ubuntu', '24.04', 'libssl3t64 3.0.13-0ubuntu3 openssl 3.0.13-0ubuntu3\nbash 5.2-1~ppa1 bash 5.2-1~ppa1\nvim 9 vim 9\nlinux-libc-dev 6 linux 6', 'noble'); // prettier-ignore
    const u = checkMachine(machine, deb, { ...none, makers: { 'ubuntu-noble': listOf(['libssl3t64', 'bash', 'vim', 'linux-libc-dev'], fix(['libssl3t64'], '3.0.13-0ubuntu3.1'), fix(['vim'], '9~esm1'), fix(['bash'], '9'), fix(['linux-libc-dev'], '7')) } }); // prettier-ignore
    expect(u.findings.map((f) => f.package)).toEqual(['openssl']);
    expect(u.findings[0]!.holes[0]!.cves).toEqual(['CVE-2026-1111']);
    expect(u.elsewhere).toEqual(['bash']);
  });

  it('what only Ubuntu Pro has is said so', () => {
    const got = checkMachine(machine, of('ubuntu', '24.04', 'vim 9 vim 9', 'noble'), { ...none, makers: { 'ubuntu-noble': listOf(['vim'], fix(['vim'], '9.1~esm1', { pro: true })) } }); // prettier-ignore
    expect(got.findings[0]).toMatchObject({ state: 'pro', fixed: '9.1~esm1' });
  });

  it('a stream of AlmaLinux only gets its own notices', () => {
    const raw = { packages: [{ id: 200, ID: 'almalinux', VERSION_ID: '9.5' }], rpm: [{ id: 200, list: 'nodejs 1:18.1-1 nodejs 1:18.1-1 nodejs:18 AlmaLinux\nacl 0:2.3-1 acl 0:2.3-1 - AlmaLinux\nhtop 0:3-1 htop 0:3-1 - Fedora_Project' }] }; // prettier-ignore
    const list = packageLists(raw as never)![0]!;
    expect(list.kind).toBe('rpm');
    const look = (...f: MakerFix[]) =>
      checkMachine(machine, list, { ...none, makers: { 'almalinux-9': listOf(null, ...f) } });
    expect(look(fix(['nodejs'], '1:22.1-1', { module: 'nodejs:22' })).findings).toEqual([]);
    expect(look(fix(['nodejs'], '1:18.2-1', { module: 'nodejs:18' })).findings).toHaveLength(1);
    expect(look(fix(['nodejs'], '1:20.2-1')).findings).toEqual([]);
    expect(look(fix(['acl'], '0:2.4-1')).findings).toHaveLength(1);
    expect(look().elsewhere).toEqual(['htop']);
  });

  it('a kernel of their own counts as it runs', () => {
    const vm = (ID: string, VERSION_ID: string, uname: string, list: string) =>
      packageLists({ packages: [{ id: 200, vm: true, ID, VERSION_ID, uname, ...(ID === 'alpine' ? { kind: 'apk', list } : {}) }], rpm: ID === 'alpine' ? [] : [{ id: 200, list }] } as never)![0]!; // prettier-ignore
    const look = (l: PackageList, key: string, fixed: string, name: string) => {
      const m = checkMachine(machine, l, { ...none, makers: { [key]: listOf(ID(l) ? ['linux-virt', 'linux-lts'] : null, fix([name], fixed)) } }); // prettier-ignore
      return m.elsewhere.length > 0 ? m.elsewhere : m.findings.map((f) => `${f.package} ${f.installed} ${f.state} ${f.fixed}`); // prettier-ignore
    };
    const ID = (l: PackageList) => l.os === 'alpine';
    const apk = (uname: string, v: string) => vm('alpine', '3.22.1', uname, `linux-virt ${v} linux-lts ${v}`); // prettier-ignore
    const alpine = (l: PackageList) => look(l, 'alpine-3.22', '6.12.50-r0', 'linux-lts');
    expect(alpine(apk('6.12.43-0-virt', '6.12.43-r0'))).toEqual(['linux 6.12.43-r0 update 6.12.50-r0']); // prettier-ignore
    expect(alpine(apk('6.12.43-0-virt', '6.12.123-r0'))).toEqual(['linux 6.12.43-r0 restart 6.12.50-r0']); // prettier-ignore
    expect(alpine(apk('6.12.123-0-virt', '6.12.123-r0'))).toEqual([]);
    expect(alpine(apk('6.17.4-2-pve', '6.12.43-r0'))).toEqual(['linux 6.17.4-2-pve']);

    const el = (uname: string, ...v: string[]) =>
      vm('almalinux', '9.6', uname, v.map((x) => `kernel-core 0:${x} kernel 0:${x} - AlmaLinux`).join('\n')); // prettier-ignore
    const alma = (l: PackageList) => look(l, 'almalinux-9', '0:5.14.0-570.12.1.el9_6', 'kernel-core'); // prettier-ignore
    const old = '5.14.0-503.11.1.el9_5';
    const now = '5.14.0-570.12.1.el9_6';
    expect(alma(el(`${old}.x86_64`, old))).toEqual([`linux 0:${old} update 0:${now}`]);
    expect(alma(el(`${old}.x86_64`, old, now))).toEqual([`linux 0:${old} restart 0:${now}`]);
    expect(alma(el(`${now}.aarch64`, old, now))).toEqual([]);
    expect(alma(el('6.18.1-1.el9.elrepo.x86_64', now))).toEqual(['linux 6.18.1-1.el9.elrepo.x86_64']); // prettier-ignore
  });

  it('without its list nothing is said to be well', () => {
    expect(checkMachine(machine, of('alpine', '3.22.0', 'a 1-r0 a 1-r0'), none).unknown).toBe('list'); // prettier-ignore
    expect(checkMachine(machine, of('almalinux', '9.5', ''), none).unknown).toBe('database');
  });
});

/** Python can take a database from memory since 3.11, which every Proxmox VE since 8 has. */
const python = (() => {
  try {
    return execFileSync('python3', ['-I', '-c', 'import sqlite3; print(hasattr(sqlite3.Connection, "deserialize"))']).toString().trim() === 'True'; // prettier-ignore
  } catch {
    return false;
  }
})();
describe('the collector', () => {
  it.runIf(python).each([true, 'suse'] as const)(
    'reads the database of rpm in a container (%s)',
    SCRIPT_TEST,
    (rpm) => {
      // prettier-ignore
      const raw = JSON.parse(runCollectorSandbox(['--stdout'], { cluster: true, rpm })) as Record<string, never>; // prettier-ignore
      expect(raw.rpm).toEqual([
        { id: 200, list: 'acl 0:2.3.1-3.el9 acl 0:2.3.1-3.el9 - AlmaLinux\nnodejs 1:18.1-1 nodejs 1:18.1-1 nodejs:18 Some_One_(x)' }, // prettier-ignore
      ]);
    },
  );
});
