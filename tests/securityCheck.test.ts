// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readCollectorFile } from '../src/engine/collector.ts';
import { type PackageList, packageLists } from '../src/engine/installedPackages.ts';
import { compareDeb } from '../src/engine/packageVersion.ts';
import {
  type Advisory,
  newestAdvisories,
  readAdvisoryPage,
} from '../src/engine/proxmoxAdvisories.ts';
import {
  advisoriesToLookAt,
  checkMachine,
  debianHole,
  type SecurityLists,
} from '../src/engine/securityCheck.ts';
import { byPackage, sortMachines, summarizeSecurity } from '../src/engine/securitySummary.ts';
import { allowCommand } from '../src/engine/allowVms.ts';
import { ubuntuKernel } from '../src/engine/guestKernel.ts';
import { canRestart, processorHoles, staleFacts } from '../src/engine/staleFacts.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

describe('versions of Debian packages', () => {
  it('come in the order of dpkg', () => {
    // Each pair as `dpkg --compare-versions a lt b` answers with yes.
    for (const [a, b] of [
      ['1.0~rc1-1', '1.0-1'],
      ['3.5.1-1', '3.5.4-1~deb13u2'],
      ['2.36-9+deb12u3', '2.36-9+deb12u15'],
      ['1.0-1~deb13u1', '1.0-1'],
      ['1.0-1', '1.0-1+b1'],
      ['9.9', '1:0.1'],
      ['1.9', '1.10'],
      ['1.0', '1.0a'],
      ['1.0a', '1.0+'],
      ['11.1.3-4', '11.1.3-5'],
    ]) {
      expect(compareDeb(a!, b!), `${a} ${b}`).toBeLessThan(0);
      expect(compareDeb(b!, a!), `${b} ${a}`).toBeGreaterThan(0);
    }
    for (const [a, b] of [
      ['1.0', '1.0-0'],
      ['1.00', '1.0'],
      ['0:1.0', '1.0'],
    ])
      // prettier-ignore
      expect(compareDeb(a!, b!), `${a} ${b}`).toBe(0);
  });
});

/** A page of the forum, as far as it is read. */
const THREAD = 'some-thread.149331';
const page = (posts: string[], last = 1) =>
  `<html><a href="/threads/${THREAD}/page-${last}">${last}</a>${posts
    .map(
      (p, i) =>
        `<article data-content="post-${i + 1}"><div class="bbWrapper">${p.replaceAll('\n', '<br />\n').replaceAll('>=', '&gt;=')}</div><div class="js-selectToQuoteEnd">&nbsp;</div></article>`,
    )
    .join('')}</html>`;
const post = (id: string, fixed: string, more = '') =>
  `<b>Subject: ${id}: Something &amp; more\u200b</b>\nAdvisory date: 2026-12-23\nPackages: pve-manager, qemu-server\nDetails:\nIt is bad, see version 1.2.\n${more}${fixed}\nReferences:\n- CVE-2026-1111\n- https://example.com/old >= 9`;
const read = (fixed: string) => readAdvisoryPage(page([post('PSA-2026-00001-1', fixed)]), THREAD)!.advisories[0]!; // prettier-ignore

describe('the advisories of Proxmox', () => {
  it('are read from the page, with the link to the post', () => {
    const p = readAdvisoryPage(page(['Welcome', post('PSA-2026-00148-1', 'Fixed in:\n- pve-qemu-kvm >= 11.1.3-5')], 7), THREAD)!; // prettier-ignore
    expect(p.pages).toBe(7);
    expect(p.advisories).toEqual([
      {
        id: 'PSA-2026-00148-1',
        title: 'Something & more',
        date: '2026-12-23',
        url: `https://forum.proxmox.com/threads/${THREAD}/post-2`,
        cves: ['CVE-2026-1111'],
        fixes: [{ package: 'pve-qemu-kvm', version: '11.1.3-5' }],
        packages: ['pve-manager', 'qemu-server'],
      },
    ]);
    expect(readAdvisoryPage('<html>Sign in</html>', THREAD)).toBeNull();
  });

  it('have their versions in many ways', () => {
    const fixes = (text: string) => read(text).fixes.map((f) => `${f.package} ${f.version}${f.release ? ` ${f.release}` : ''}`); // prettier-ignore
    expect(fixes('Fixed: qemu-server >= 8.3.2, libpve-storage-perl >= 8.3.0')).toEqual(['qemu-server 8.3.2', 'libpve-storage-perl 8.3.0']); // prettier-ignore
    expect(fixes('Fixed in:\n- proxmox-backup-client(-static), proxmox-backup-file-restore >= 4.2.6-1')).toEqual(['proxmox-backup-client 4.2.6-1', 'proxmox-backup-client-static 4.2.6-1', 'proxmox-backup-file-restore 4.2.6-1']); // prettier-ignore
    expect(fixes('Fixed:\n- pve-manager 9.1.5 (PVE 9.x)\n- pve-manager 8.4.17 (PVE 8.x)')).toEqual(['pve-manager 9.1.5 trixie', 'pve-manager 8.4.17 bookworm']); // prettier-ignore
    expect(fixes('Fixed in:\n- pmg-gui (>= 5.2.4)')).toEqual(['pmg-gui 5.2.4']);
    expect(fixes('Fixed:\nFor Debian Trixie based releases, like Proxmox VE 9:\n- Package proxmox-kernel-6.14.11-2-pve-signed in version 6.14.11-2\nFor Debian Bookworm based releases:\n- Package proxmox-kernel-6.14.8-3-bpo12-pve-signed in version 6.14.8-3~bpo12+1')).toEqual(['proxmox-kernel-6.14 6.14.11-2 trixie', 'proxmox-kernel-6.14 6.14.8-3 bookworm']); // prettier-ignore
    expect(fixes('Fixed in: proxmox-kernel-7.0.14-25-pve(-signed)')).toEqual(['proxmox-kernel-7.0 7.0.14-25']); // prettier-ignore
  });

  it('that no program can read have no fix, and are to be looked at', () => {
    const a = read('Fixed: The likelihood was greatly reduced with version three.');
    expect(a.fixes).toEqual([]);
    const list = { packages: [{ name: 'qemu-server' }] } as PackageList;
    expect(advisoriesToLookAt([a], [list])).toEqual([a]);
    expect(advisoriesToLookAt([a], [{ ...list, packages: [] }])).toEqual([]);
  });

  it('count in their newest version only', () => {
    const [a, b] = ['PSA-2026-00019-1', 'PSA-2026-00019-2'].map((id) => ({ id, date: '2026-05-08' }) as Advisory); // prettier-ignore
    expect(newestAdvisories([b!, a!])).toEqual([b]);
  });
});

const entry = (more: object, release = 'trixie') => ({
  description: 'A hole',
  releases: { [release]: { status: 'resolved', urgency: 'not yet assigned', fixed_version: '2.0-1', ...more } }, // prettier-ignore
});
describe('the tracker of Debian', () => {
  it('says what is fixed, open or minor', () => {
    expect(debianHole('CVE-1', entry({}), 'trixie')).toMatchObject({
      fixed: '2.0-1',
      minor: false,
    });
    const open = debianHole('CVE-1', entry({ status: 'open', fixed_version: undefined }), 'trixie');
    expect(open).toMatchObject({ minor: false });
    expect(open!.fixed).toBeUndefined();
    expect(debianHole('CVE-1', entry({ status: 'open', nodsa: 'Minor issue' }), 'trixie')).toMatchObject({ minor: true }); // prettier-ignore
  });

  it('is silent about what does not concern the release', () => {
    for (const e of [
      entry({ fixed_version: '0' }),
      entry({ urgency: 'unimportant' }),
      entry({ status: 'undetermined' }),
      entry({}, 'sid'),
      {},
      null,
    ])
      // prettier-ignore
      expect(debianHole('CVE-1', e, 'trixie')).toBeNull();
  });
});

const lists = (more: Partial<SecurityLists> = {}): SecurityLists => ({
  debian: {
    trixie: new Map([
      ['openssl', [
        { id: 'CVE-2026-1', title: 'a', fixed: '3.5.2-1', minor: false },
        { id: 'CVE-2026-2', title: 'b', fixed: '3.5.4-1~deb13u2', minor: false },
        { id: 'CVE-2026-3', title: 'c', minor: false },
        { id: 'CVE-2026-4', title: 'd', minor: true },
      ]],
      ['linux', [{ id: 'CVE-2026-5', title: 'e', minor: false }]],
      ['corosync', [{ id: 'CVE-2026-6', title: 'f', fixed: '9', minor: false }]],
    ]),
  }, // prettier-ignore
  debianSources: { trixie: new Set(['openssl', 'linux', 'corosync', 'bash']) },
  makers: {},
  advisories: [],
  attacked: new Set(),
  likely: new Map(),
  ...more,
});
const list = (...packages: string[]): PackageList => ({
  ...{ os: 'debian', version: '13', codename: 'trixie', kind: 'dpkg', docker: false },
  packages: packages.map((p) => {
    const [name = '', version = '', source = name, sourceVersion = version] = p.split(' ');
    return { name, version, source, sourceVersion };
  }),
});
const at = { kind: 'server' as const, node: 'pve1', name: 'pve1', system: 'Debian 13' };
const check = (l: PackageList, x = lists(), kernel = '') => checkMachine({ ...at, kernel }, l, x);
const short = (m: ReturnType<typeof check>) => m.findings.map((f) => `${f.package} ${f.state} ${f.fixed ?? '-'} ${f.holes.map((h) => h.id.slice(-5)).join(',')}`); // prettier-ignore
const advisory = (n: number, ...fixes: string[]): Advisory => ({
  ...{ id: `PSA-2026-0000${n}-1`, title: 't', date: '2026-12-01', url: 'u', cves: [`CVE-2026-9${n}`], packages: [] }, // prettier-ignore
  fixes: fixes.map((f) => {
    const [name = '', version = '', release] = f.split(' ');
    return { package: name, version, ...(release ? { release } : {}) };
  }),
});

describe('a machine', () => {
  it('needs the highest fix of a package, and waits for what has none', () => {
    const m = check(list('libssl3t64 3.5.1-1 openssl 3.5.1-1', 'openssl 3.5.1-1', 'bash 5.2'));
    expect(short(m)).toEqual([
      'openssl update 3.5.4-1~deb13u2 026-2,026-1',
      'openssl waiting - 026-3',
    ]);
    expect(m).toMatchObject({ checked: 3, minor: 1, elsewhere: [] });
    expect(short(check(list('openssl 3.5.4-1~deb13u2')))).toEqual(['openssl waiting - 026-3']);
  });

  it('is not measured by the list of Debian for what Proxmox builds', () => {
    expect(check(list('corosync 3.1.9-pve2')).findings).toEqual([]);
    expect(short(check(list('corosync 3.1.9-2')))).toHaveLength(1);
  });

  it('has no holes of a kernel it only has the headers of', () => {
    expect(check(list('linux-libc-dev 6.12 linux')).findings).toEqual([]);
    // One of Debian that is left over beside the one of Proxmox does not run.
    const image = list('linux-image-6.12.1-amd64 6.12 linux');
    const at = (kernel: string) => checkMachine({ kind: 'server', node: 'pve1', name: 'pve1', system: 'x', kernel }, image, lists()); // prettier-ignore
    expect(short(at('7.0.14-30-pve'))).toEqual([]);
    expect(short(at('6.12.1-amd64'))).toHaveLength(1);
  });

  it('names what nobody has a list for', () => {
    const m = check(list('bash 5.2', 'plexmediaserver 1.42', 'openssl 3.5.1-1+0~2026+debian13~1.gbp+sury')); // prettier-ignore
    expect(m.elsewhere).toEqual(['openssl', 'plexmediaserver']);
    expect(m.checked).toBe(1);
  });

  it('says why it could not be checked, and never that all is well', () => {
    const alpine = { ...list('musl 1'), os: 'alpine', codename: '' };
    expect(check(alpine).unknown).toBe('system');
    expect(check({ ...list('bash 5'), version: '10', codename: 'buster' }).unknown).toBe('old');
    expect(check({ ...list('bash 5'), version: '15', codename: 'duke' }).unknown).toBe('system');
    expect(check(list()).unknown).toBe('packages');
    expect(check(list('bash 5'), lists({ debianSources: {} })).unknown).toBe('list');
  });

  it('puts what is used in attacks first, then what is likely', () => {
    const x = lists({ attacked: new Set(['CVE-2026-1']), likely: new Map([['CVE-2026-2', 0.7]]) });
    const [f] = check(list('openssl 3.5.1-1'), x).findings;
    expect(f!.holes.map((h) => [h.id, h.attacked, h.likely])).toEqual([
      ['CVE-2026-1', true, undefined],
      ['CVE-2026-2', undefined, 0.7],
    ]);
  });
});

describe('the packages of Proxmox', () => {
  const psa = (a: Advisory, l: PackageList, kernel = '') => short(check(l, lists({ advisories: [a] }), kernel)); // prettier-ignore

  it('are measured by the fix for their own major version', () => {
    const a = advisory(1, 'pve-manager 9.1.5', 'pve-manager 8.4.17');
    expect(psa(a, list('pve-manager 9.1.4'))).toEqual(['pve-manager update 9.1.5 00001']);
    expect(psa(a, list('pve-manager 9.1.5'))).toEqual([]);
    expect(psa(a, list('pve-manager 8.4.17'))).toEqual([]);
    expect(psa(a, list('pve-manager 7.4.1'))).toEqual(['pve-manager newer 8.4.17 00001']);
    expect(psa(advisory(1, 'pve-manager 8.4.17'), list('pve-manager 9.0.0'))).toEqual([]);
    expect(psa(advisory(1, 'x-pve 1.2 bookworm'), list('x-pve 1.1'))).toEqual([]);
    // Repaired in a later release only: this one stays open.
    expect(psa(advisory(1, 'x-pve 1.2 forky'), list('x-pve 1.1'))).toEqual([
      'x-pve newer 1.2 00001',
    ]);
  });

  it('of the kernel counts what runs', () => {
    const a = advisory(2, 'proxmox-kernel-7.0 7.0.14-25', 'proxmox-kernel-6.17 6.17.13-7');
    const kernels = (...v: string[]) => list(...v.map((x) => `proxmox-kernel-${x}-pve-signed ${x} pve-kernel ${x}`)); // prettier-ignore
    expect(psa(a, kernels('7.0.14-24'), '7.0.14-24-pve')).toEqual(['proxmox-kernel update 7.0.14-25 00002']); // prettier-ignore
    expect(psa(a, kernels('7.0.14-24', '7.0.14-30'), '7.0.14-24-pve')).toEqual(['proxmox-kernel restart 7.0.14-30 00002']); // prettier-ignore
    expect(psa(a, kernels('7.0.14-30'), '7.0.14-30-pve')).toEqual([]);
    expect(psa(a, kernels('6.17.13-7'), '6.17.13-7-pve')).toEqual([]);
    // Its series got no fix any more; one that came later has it from the start.
    expect(psa(a, kernels('6.14.11-9'), '6.14.11-9-pve')).toEqual(['proxmox-kernel newer 6.17.13-7 00002']); // prettier-ignore
    expect(psa(a, kernels('7.3.1-1'), '7.3.1-1-pve')).toEqual([]);
  });
});

describe('the whole of it', () => {
  const machines = () => {
    const x = lists({ attacked: new Set(['CVE-2026-1']) });
    const guest = (id: number, l: PackageList) => checkMachine({ kind: 'container', id, node: 'pve1', name: `g${id}`, system: 'x' }, l, x); // prettier-ignore
    return [
      guest(1, list('bash 5')),
      guest(2, { ...list('musl 1'), os: 'alpine' }),
      guest(3, list('openssl 3.5.4-1~deb13u2')),
      guest(4, list('openssl 3.5.1-1')),
      check(list('openssl 3.5.2-1')),
    ];
  };

  it('has the machines with something to do on top', () => {
    expect(sortMachines(machines()).map((m) => m.name)).toEqual(['g4', 'pve1', 'g3', 'g2', 'g1']);
  });

  it('counts packages, machines and what was not looked at', () => {
    const unread = [{ id: 9, name: 'vm', kind: 'vm' as const, node: 'pve1' }];
    expect(
      summarizeSecurity([
        { at: '', readAt: '', machines: machines(), unread, oldVms: [], look: [] },
      ]),
    ).toEqual({
      // prettier-ignore
      attacked: { holes: 1, machines: 1 },
      repair: { packages: 1, machines: 2 },
      waiting: { packages: 1, machines: 3 },
      unknown: 2,
      checked: 4,
    });
  });

  it('is the same by package', () => {
    expect(byPackage(machines()).map((p) => [p.package, p.state, p.machines.length])).toEqual([
      ['openssl', 'update', 2],
      ['openssl', 'waiting', 3],
    ]);
  });
});

describe('a VM', () => {
  const vm = { kind: 'vm' as const, id: 100, node: 'pve1', name: 'erp', system: 'x' };
  const kernels = (...versions: string[]) =>
    versions.map((v) => `linux-image-${v}-amd64 ${v} linux-signed-amd64 ${v}`).join('\n');
  /** As the kernels of Debian 12 and 13 have it: the compiler comes first, with a version too. */
  const banner = (v: string) =>
    `Linux version 6.12.43+deb13-amd64 (debian-kernel@lists.debian.org) (x86_64-linux-gnu-gcc-14 (Debian 14.2.0-19) 14.2.0, GNU ld (GNU Binutils for Debian) 2.44) #1 SMP PREEMPT_DYNAMIC Debian ${v} (2025-08-27)`;
  const debian = (running: string, ...installed: string[]): PackageList =>
    packageLists({ packages: [{ id: 100, vm: true, ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', kind: 'dpkg', kernel: running && banner(running), list: `bash 5.2-1 bash 5.2-1\n${kernels(...installed)}` }] } as never)![0]!; // prettier-ignore
  const look = (l: PackageList) =>
    checkMachine(vm, l, {
      ...{ debianSources: { trixie: new Set(['bash', 'linux', 'linux-signed-amd64']) } },
      ...{ makers: {}, advisories: [], attacked: new Set(), likely: new Map() },
      debian: { trixie: new Map([['linux', [{ id: 'CVE-1', title: '', fixed: '6.12.48-1', minor: false }, { id: 'CVE-2', title: '', minor: false }, { id: 'CVE-3', title: '', minor: true }]]]) }, // prettier-ignore
    }).findings.map((f) => [f.package, f.installed, f.state, f.holes[0]!.id]);

  it('is judged by the kernel that runs', () => {
    const waiting = (v: string) => ['linux', v, 'waiting', 'CVE-2'];
    expect(look(debian('6.12.43-1', '6.12.43-1'))).toEqual([['linux', '6.12.43-1', 'update', 'CVE-1'], waiting('6.12.43-1')]); // prettier-ignore
    expect(look(debian('6.12.43-1', '6.12.43-1', '6.12.48-1'))).toEqual([['linux', '6.12.43-1', 'restart', 'CVE-1'], waiting('6.12.43-1')]); // prettier-ignore
    expect(look(debian('6.12.48-1', '6.12.43-1', '6.12.48-1'))).toEqual([waiting('6.12.48-1')]);
    // Not told: the newest that is installed.
    expect(look(debian('', '6.12.43-1', '6.12.48-1'))).toEqual([waiting('6.12.48-1')]);
    expect(look(debian('6.16.3-1~bpo13+1', '6.16.3-1~bpo13+1'))).toEqual([]);
    expect(look(debian(''))).toEqual([]);
  });

  it('names a kernel nobody has a list for', () => {
    const others = (l: PackageList) =>
      checkMachine(vm, l, { ...{ debianSources: { trixie: new Set(['bash', 'linux', 'linux-signed-amd64']) }, makers: {}, advisories: [], attacked: new Set<string>(), likely: new Map<string, number>() }, debian: { trixie: new Map() } }).elsewhere; // prettier-ignore
    expect(others(debian('6.12.43-1', '6.12.43-1'))).toEqual([]);
    for (const v of ['6.16.3-1~bpo13+1', '1:6.12.47-1+rpt1'])
      expect(others(debian(v))).toEqual(['linux 6.12.43+deb13-amd64']);
    const own = { ...debian('', '6.12.43-1'), kernel: 'Linux version 6.18.1 (me@home) (gcc (Debian 14.2.0-19) 14.2.0) #3 SMP Mon Dec 7 10:00:00 UTC 2026' }; // prettier-ignore
    expect(others(own)).toEqual(['linux 6.18.1']);
  });

  it('of Ubuntu too, by the pattern in the notice', () => {
    const fix = { id: 'USN-1', title: '', cves: [], fixed: '0:6.8.0-50', names: ['linux'], kernel: '6\\.8\\.0\\-\\d+(\\-generic|\\-generic\\-64k)' }; // prettier-ignore
    const ask = (uname: string, ...installed: string[]) =>
      ubuntuKernel({ uname, packages: installed.map((v) => ({ name: `linux-image-${v}` })) } as never, fix)?.state; // prettier-ignore
    expect(ask('6.8.0-40-generic', '6.8.0-40-generic')).toBe('update');
    expect(ask('6.8.0-40-generic', '6.8.0-40-generic', '6.8.0-51-generic')).toBe('restart');
    expect(ask('6.8.0-50-generic')).toBeUndefined();
    expect(ask('6.8.0-1015-aws')).toBeUndefined();
    expect(ask('6.11.0-17-generic')).toBeUndefined();
    expect(ask('', '6.8.0-40-generic')).toBe('update');
    expect(ubuntuKernel({ uname: '6.8.0-40-generic', packages: [] } as never, { ...fix, kernel: '(?=a)*' })).toBeNull(); // prettier-ignore
  });

  it('that tells nothing says why', () => {
    const of = (failed: string, list = '') => packageLists({ packages: [{ id: 1, vm: true, ID: 'debian', VERSION_ID: '13', VERSION_CODENAME: 'trixie', failed, list }] } as never)![0]!; // prettier-ignore
    const why = (l: PackageList) => checkMachine(vm, l, { debian: {}, debianSources: {}, makers: {}, advisories: [], attacked: new Set(), likely: new Map() }).unknown; // prettier-ignore
    expect(['agent', 'refused', 'missing'].map((f) => why(of(f)))).toEqual(['agent', 'refused', 'files']); // prettier-ignore
  });

  it('gets its tag without losing the others', () => {
    const run = (tags: string) =>
      execFileSync('bash', ['-c', `qm() { if [ "$1" = config ]; then printf 'name: x\\n${tags}'; else echo "$@"; fi; }; ${allowCommand([100, 112])}`]).toString(); // prettier-ignore
    expect(run('tags: a;b\\n')).toBe('set 100 --tags a;b;strataprox-packages\nset 112 --tags a;b;strataprox-packages\n'); // prettier-ignore
    expect(run('')).toContain('set 100 --tags ;strataprox-packages\n');
  });
});

describe('a list that is too large', () => {
  it('is cut, says so, and does not take for ever', () => {
    const raw = (list: string, more: object = {}) => packageLists({ packages: [{ id: 1, ID: 'debian', VERSION_ID: '13', list, ...more }] } as never)![0]!; // prettier-ignore
    const many = raw(Array.from({ length: 30_000 }, (_, i) => `x${i} 1.${i} chromium 1.${i}`).join('\n')); // prettier-ignore
    expect(new Set(many.packages.map((p) => p.sourceVersion)).size).toBe(50);
    expect(many.cut).toBe(true);
    expect(raw('bash 5 bash 5').cut).toBeUndefined();
    expect(raw('bash 5 bash 5\n.build-deps 1 x 1').cut).toBeUndefined();
    expect(raw('bash 5 bash 5\nb<a>d 5 bash 5').cut).toBe(true);
    expect(raw('bash 5 bash 5', { cut: true }).cut).toBe(true);
  });
});

describe('what still runs', () => {
  it('is told by server, container and VM', () => {
    const root = {
      stale: [
        { unit: 'ssh', files: ['libssl.so.3'] },
        { unit: 'nginx', files: ['libssl.so.3', 'libc.so.6'], id: 200, type: 'container' },
        { unit: 'dbus', files: ['libc.so.6'], id: 200, type: 'container' },
        { unit: 'a\\x2db; rm', files: ['x'], id: 201, type: 'container' },
        { unit: 'kvm', files: ['qemu-system-x86_64'], id: 100, type: 'vm' },
      ],
    };
    const s = staleFacts(root as never)!;
    expect(s.server).toEqual([{ unit: 'ssh', files: ['libssl.so.3'] }]);
    expect(s.containers.get(200)!.map((u) => [u.unit, canRestart(u)])).toEqual([['nginx', true], ['dbus', false]]); // prettier-ignore
    // What cannot stand in a command is not offered in one.
    expect(s.containers.get(201)!.map(canRestart)).toEqual([false]);
    expect(s.vms).toEqual([100]);
    expect(staleFacts({})).toBeNull();
  });
});

describe('the processor', () => {
  const cpu = (list: Record<string, string>, mitigations = '', fields = 'AuthenticAMD') =>
    processorHoles({ cpuHoles: { list, mitigations }, system: { cpu: { lscpu: [{ data: fields }] } } } as never, packagesOf('bash 5')); // prettier-ignore
  const packagesOf = (...p: string[]) => list(...p);

  it('is judged by the words of its kernel', () => {
    const words = { meltdown: 'Not affected', spectre_v2: 'Mitigation: Retpolines; SMT vulnerable', mds: 'Vulnerable: Clear CPU buffers attempted, no microcode', itlb_multihit: 'KVM: Vulnerable' }; // prettier-ignore
    expect(cpu(words)!.open.map((h) => h.id)).toEqual(['mds', 'itlb_multihit']);
    expect(cpu(words, 'auto,nosmt')!.off).toBe(false);
    expect(cpu(words, 'off')!.off).toBe(true);
    expect(processorHoles({}, undefined)).toBeUndefined();
  });

  it('misses its microcode only on real hardware of a known maker', () => {
    const none = (fields: string, ...p: string[]) => processorHoles({ cpuHoles: { list: { a: '' } }, system: { cpu: { lscpu: [{ field: 'x', data: fields }] } } } as never, packagesOf(...p))!.noMicrocode; // prettier-ignore
    expect(none('AuthenticAMD', 'bash 5')).toBe(true);
    expect(none('AuthenticAMD', 'amd64-microcode 3')).toBe(false);
    expect(none('GenuineIntel', 'amd64-microcode 3')).toBe(true);
    expect(none('ARM', 'bash 5')).toBe(false);
    const vm = { cpuHoles: { list: { a: '' } }, system: { cpu: { lscpu: [{ field: 'Vendor ID:', data: 'GenuineIntel' }, { field: 'Hypervisor vendor:', data: 'KVM' }] } } }; // prettier-ignore
    expect(processorHoles(vm as never, packagesOf('bash 5'))!.noMicrocode).toBe(false);
  });
});

describe('the collector', () => {
  it('lists the packages of the server and its containers, and nothing else about them', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    expect(readCollectorFile(text)[0]!.parse.ok).toBe(true);
    expect(packageLists(JSON.parse(text) as never)!.filter((l) => !l.vm && !l.app)).toEqual([
      {
        ...{ os: 'debian', version: '13', codename: 'trixie', kind: 'dpkg', docker: false },
        packages: [
          { name: 'bash', version: '5.2.37-2+b10', source: 'bash', sourceVersion: '5.2.37-2' },
          { name: 'bsdutils', version: '1:2.41.5-0+deb13u1', source: 'util-linux', sourceVersion: '2.41.5-0+deb13u1' }, // prettier-ignore
        ],
      },
      {
        ...{ id: 200, os: 'debian', version: '12', codename: 'bookworm', kind: 'apk', docker: true },
        packages: [{ name: 'libcrypto3', version: '3.5.1-r0', source: 'openssl', sourceVersion: '3.5.1-r0' }], // prettier-ignore
      },
    ]);
  });

  it('sees services with replaced files, and what the kernel says of the processor', SCRIPT_TEST, () => {
    const raw = JSON.parse(runCollectorSandbox(['--stdout'], { cluster: true })) as Record<string, never>; // prettier-ignore
    expect(raw.stale).toEqual([
      { unit: 'ssh', files: ['libcrypto.so.3'] },
      { unit: 'nginx', files: ['libssl.so.3'], id: 200, type: 'container' },
      { unit: 'kvm', files: ['qemu-system-x86_64'], id: 100, type: 'vm' },
    ]);
    expect(raw.cpuHoles).toEqual({
      list: { mds: 'Vulnerable: no microcode', meltdown: 'Not affected' },
      mitigations: 'off',
    });
  });

  it('reads what runs in Docker and Podman, with the name and the image', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    const apps = packageLists(JSON.parse(text) as never)!.filter((l) => l.app);
    expect(apps.map((l) => [l.id, l.app!.name, l.app!.image, l.os, l.codename, l.packages.map((p) => `${p.source} ${p.version}`)])).toEqual([ // prettier-ignore
      [200, 'web', 'ghcr.io/x/web:1', 'alpine', '', ['musl 1.2.5-r10']],
      [200, 'api', 'ghcr.io/x/api:1', 'debian', 'bookworm', ['openssl 3.0.11-1', 'tzdata 2026a-0+deb12u1']], // prettier-ignore
      [200, 'db', 'docker.io/library/postgres:17', '', '', []],
    ]);
  });

  it('is not to be flooded by a container, and says what it left out', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true, hostile: true });
    expect(text.length).toBeLessThan(8e6);
    const all = packageLists(JSON.parse(text) as never)!;
    const inside = all.find((l) => l.id === 200 && !l.app)!;
    expect(inside.cut).toBe(true);
    expect(inside.packages.length).toBeLessThanOrEqual(20_000);
    // What it writes about others stays in its own list.
    expect(all.filter((l) => l.packages.some((p) => p.name === 'forged')).map((l) => l.id)).toEqual([200]); // prettier-ignore
    expect(all[0]!.cut).toBeUndefined();
    // Of 400 containers of Docker 300 are read, and the others get their share.
    expect(all[0]!.appsLeft).toBe(103);
    expect(all.some((l) => l.app?.name === 'web')).toBe(true);
  });

  it('looks into a VM only when it carries the tag', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    const vms = packageLists(JSON.parse(text) as never)!.filter((l) => l.vm);
    expect(vms).toEqual([
      {
        ...{ id: 100, vm: true, os: 'debian', version: '13', codename: 'trixie', kind: 'dpkg' },
        ...{ docker: false, uname: '6.12.43+deb13-amd64' },
        kernel: 'Linux version 6.12.43+deb13-amd64 (debian-kernel@lists.debian.org) (x86_64-linux-gnu-gcc-14 (Debian 14.2.0-19) 14.2.0, GNU ld (GNU Binutils for Debian) 2.44) #1 SMP PREEMPT_DYNAMIC Debian 6.12.43-1 (2025-08-27)', // prettier-ignore
        packages: [{ name: 'bash', version: '5.2-1', source: 'bash', sourceVersion: '5.2-1' }],
      },
    ]);
  });

  it('of an older version tells nothing', () => {
    expect(packageLists({})).toBeNull();
  });
}); // prettier-ignore
