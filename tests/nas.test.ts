// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { mayAsk } from '../service/roles.ts';
import { fetchNasList, type KeptNas } from '../service/nasLists.ts';
import { Security } from '../service/security.ts';
import { Servers } from '../service/servers.ts';
import { checkNas, compareNumbers, qnapFixes, qnapRows } from '../src/engine/nasCheck.ts';
import {
  type NasNotice,
  qnapNotices,
  synologyFeed,
  synologyPage,
  trueNasHoles,
} from '../src/engine/nasNotices.ts';
import {
  type NasFacts,
  nasByHand,
  nasFactsOf,
  nasKeyLine,
  nasSetup,
} from '../src/engine/nasRead.ts';
import { isWhole } from '../src/engine/securitySummary.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITest';
const none = { attacked: new Set<string>(), likely: new Map<string, number>() };
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), 'strataprox-nas-'));
  dirs.push(d);
  return d;
};
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** The line of the key against files as a NAS has them, below a folder of its own. */
function show(files: Record<string, string>): string {
  const root = temp();
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
  // As sshd takes it out of the list of keys.
  const line = /command="((?:[^"\\]|\\.)*)"/.exec(nasKeyLine(KEY))![1]!.replaceAll('\\"', '"');
  const moved = line.replace(/(?<=[ ])\/(etc|var|proc|mnt)/g, `${root}/$1`);
  return execFileSync('sh', ['-c', moved]).toString();
}

describe('what the key on a NAS shows', SCRIPT_TEST, () => {
  const info = (p: string, name: string, version: string, maker: string) =>
    `package="${p}"\nversion="${version}"\ndisplayname="${name}"\nmaintainer="${maker}"\nadminurl="S3cret"\n`;

  it('Synology: the version as its advisories write it, and the apps', () => {
    const text = show({
      'etc.defaults/VERSION': 'majorversion="7"\nminorversion="2"\nproductversion="7.2.2"\nbuildnumber="72806"\nsmallfixnumber="3"\n', // prettier-ignore
      'var/packages/HyperBackup/INFO': info('HyperBackup', 'Hyper Backup', '4.1.2-4032', 'Synology Inc.'), // prettier-ignore
      'var/packages/ContainerManager/INFO': info('ContainerManager', 'Container Manager', '24.0.2-1535', 'Synology Inc.'), // prettier-ignore
      'var/packages/Tailscale/INFO': info('Tailscale', 'Tailscale', '1.58', 'Tailscale, Inc.'),
    });
    expect(text).not.toContain('S3cret');
    const got = nasFactsOf(text)!;
    expect(got.host).not.toBe('');
    expect(got.facts).toMatchObject({ maker: 'synology', system: 'DSM', version: '7.2.2-72806-3', docker: true }); // prettier-ignore
    expect(got.facts.apps).toEqual([
      { name: 'Container Manager', version: '24.0.2-1535' },
      { name: 'Hyper Backup', version: '4.1.2-4032' },
      { name: 'Tailscale', version: '1.58', foreign: true },
    ]);
    // Real files of 7.0.1 and 5.2.
    const dsm = (v: string) => nasFactsOf(show({ 'etc.defaults/VERSION': v }))!.facts.version;
    expect(dsm('major="7"\nminor="0"\nmicro="1"\nproductversion="7.0.1"\nbuildnumber="42218"\nsmallfixnumber="0"\n')).toBe('7.0.1-42218'); // prettier-ignore
    expect(dsm('majorversion="5"\nminorversion="2"\nbuildnumber="5565"\nsmallfixnumber="0"')).toBe('5.2-5565'); // prettier-ignore
  });

  it('QNAP: only the lines about the version out of a file with passwords', () => {
    const files = {
      'etc/config/uLinux.conf': '[System]\nModel = TS-X73\nVersion = 5.2.8\nBuild Number = 20251216\nNumber = 3350\nAdmin Password = S3cret\n[Samba]\nVersion = 4\nPassword = S3cret\n[Network]\nVersion = 9.9.9\n', // prettier-ignore
      'etc/config/qpkg.conf': '[QuMagie]\nDisplay_Name = QuMagie\nVersion = 2.8.0\nAuthor = QNAP Systems, Inc.\nShell = S3cret\n[container-station]\nVersion = 3.1\nAuthor = QNAP Systems, Inc.\n[Plex]\nDisplay_Name = Plex\nVersion = 1.4\nAuthor = Plex Inc\n', // prettier-ignore
      'proc/mounts': 'x / ext4\n',
    };
    const text = show(files);
    expect(text).not.toContain('S3cret');
    const { facts } = nasFactsOf(text)!;
    expect(facts).toMatchObject({ system: 'QTS', version: '5.2.8.3350 build 20251216', docker: true }); // prettier-ignore
    expect(facts.apps).toEqual([
      { name: 'QuMagie', version: '2.8.0' },
      { name: 'container-station', version: '3.1' },
      { name: 'Plex', version: '1.4', foreign: true },
    ]);
    expect(nasFactsOf(show({ ...files, 'proc/mounts': 'zpool1 / zfs rw\n' }))!.facts.system).toBe('QuTS hero'); // prettier-ignore
    // Newer ones keep the folder from others: the version is told elsewhere, the apps are not.
    const closed = nasFactsOf(show({ 'etc/default_config/uLinux.conf': '[System]\nVersion = h5.3.1\nBuild Number = 20250912\n' }))!; // prettier-ignore
    expect(closed.facts).toMatchObject({ system: 'QuTS hero', version: '5.3.1 build 20250912', apps: null }); // prettier-ignore
  });

  it('TrueNAS, also when its file has no end of the line', () => {
    const nas = (v: string, more = {}) => nasFactsOf(show({ 'etc/version': v, ...more }))!.facts;
    expect(nas('25.10.9', { 'mnt/.ix-apps/x': '' })).toEqual({ maker: 'truenas', system: 'TrueNAS', version: '25.10.9', apps: null, docker: true }); // prettier-ignore
    expect(nas('TrueNAS-SCALE-24.04.2\n').version).toBe('24.04.2');
    expect(nas('TrueNAS-13.0-U6.1 (3a5a)\n')).toMatchObject({ system: 'TrueNAS CORE', version: '13.0-U6.1' }); // prettier-ignore
  });

  it('nothing else is taken for a NAS, nor half an answer', () => {
    expect(nasFactsOf(show({ 'etc/hosts': 'x' }))).toBeNull();
    expect(nasFactsOf('strataprox-nas-1\nnas\n=synology\nproductversion="7.2"\n')).toBeNull();
    expect(() => nasKeyLine('ssh-ed25519 AAAA" evil')).toThrow();
  });

  it('typed in by hand it is the same, however it was copied', () => {
    const by = (s: string, v: string) => nasByHand(s, v)?.version ?? null;
    expect(by('DSM', 'DSM 7.2.2-72806 Update 9')).toBe('7.2.2-72806-9');
    expect(by('QTS', 'QTS 5.2.8.3350 (2025/12/16)')).toBe('5.2.8.3350 build 20251216');
    expect(by('QuTS hero', 'h5.2.8.3350 Build 20251216')).toBe('5.2.8.3350 build 20251216');
    expect(by('TrueNAS', 'TrueNAS-SCALE-24.04.2')).toBe('24.04.2');
    expect(by('TrueNAS CORE', 'TrueNAS-13.0-U6.8')).toBe('13.0-U6.8');
    for (const v of ['7.2', '', 'x', '7.2.2-72806; rm']) expect(by('DSM', v)).toBeNull();
  });
});

// ------------------------------------------------------------------ the advisories

const page = (id: string, title: string, rows: string[][], more = '') =>
  `<h1>Synology-SA-${id} ${title}</h1><p>Publish Time: 2026-09-18 16:17:35 UTC+8</p><p>Last Updated: 2026-09-18 16:17:35 UTC+8</p>${more}
   <table><tr><th>Product</th><th>Severity</th><th>Fixed Release Availability</th></tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const synology = (rows: string[][], id = '26:13') =>
  synologyPage(page(id, 'DSM', rows, 'CVE-2026-13684 CVE-2026-13684'), `Synology_SA_${id.replace(':', '_')}`)!; // prettier-ignore

describe('Synology', () => {
  const facts = (version: string, apps: NasFacts['apps'] = null): NasFacts => ({ maker: 'synology', system: 'DSM', version, apps, docker: false }); // prettier-ignore
  const look = (n: NasNotice[], version: string, apps: NasFacts['apps'] = null) =>
    checkNas(facts(version, apps), { synology: n }, none, NOW);
  const says = (n: NasNotice, version: string, apps: NasFacts['apps'] = null) => {
    const r = look([n], version, apps);
    return r.look.length > 0 ? 'look' : r.findings.map((f) => `${f.package} ${f.state} ${f.fixed ?? ''}`.trim()).join() || 'fine'; // prettier-ignore
  };

  it('its feed and its pages are read, and a page that looks different is not guessed at', () => {
    expect(synologyFeed('<item><title>Synology-SA-26:25 PHP</title><link>https://www.synology.com/en-global/support/security/Synology_SA_26_25</link><pubDate>Tue, 22 Dec 2026 10:41:55 +0800</pubDate></item><item></item>')).toEqual([{ key: 'Synology_SA_26_25', id: 'Synology-SA-26:25', day: '2026-12-22' }]); // prettier-ignore
    expect(synology([['DSM 7.3', 'Critical', 'Upgrade to 7.3.2-86009-4 or above.']])).toEqual({
      ...{ id: 'Synology-SA-26:13', title: 'DSM', day: '2026-09-18', cves: ['CVE-2026-13684'] },
      url: 'https://www.synology.com/en-global/security/advisory/Synology_SA_26_13',
      rows: [{ product: 'DSM 7.3', severity: 'Critical', fix: 'Upgrade to 7.3.2-86009-4 or above.' }], // prettier-ignore
    });
    expect(synologyPage('<h1>Synology-SA-26:13 DSM</h1>', 'Synology_SA_26_13')).toBeNull();
    expect(synologyPage(page('26:14', 'x', [['a', 'b', 'c']]), 'Synology_SA_26_13')).toBeNull();
    expect(synologyPage(page('25:06', 'x', [], 'requires no customer action'), 'Synology_SA_25_06')).toMatchObject({ none: true }); // prettier-ignore
  });

  it('DSM: each release has its own repair, and the build counts, not the number before it', () => {
    const n = synology([
      ['DSM 7.4', 'Critical', 'Upgrade to 7.4-90075 or above.'],
      ['DSM 7.3', 'Critical', 'Upgrade to 7.3.2-86009-4 or above.'],
      ['DSM 7.2.2', 'Critical', 'Upgrade to 7.2.2-72806-9 or above.'],
      ['DSM 7.2.1', 'Critical', 'Upgrade to 7.2.1-69057-12 or above.'],
      ['DSM 7.1', 'Not affected', 'N/A'],
      ['DSM 6.2', 'Critical', 'Will not fix'],
    ]);
    expect(says(n, '7.3-81180')).toBe('DSM update 7.3.2-86009-4');
    expect(says(n, '7.3.2-86009-3')).toBe('DSM update 7.3.2-86009-4');
    for (const v of ['7.3.2-86009-4', '7.3.2-86009-11', '7.4-90075', '7.2.1-69057-12', '7.1.1-42962']) expect(says(n, v), v).toBe('fine'); // prettier-ignore
    expect(says(n, '7.2.2-72806')).toBe('DSM update 7.2.2-72806-9');
    // 7.2 itself gets it only by way of 7.2.1.
    expect(says(n, '7.2-64570-4')).toBe('DSM newer 7.2.1-69057-12');
    expect(says(n, '6.2.4-25556')).toBe('DSM newer 7.2.1-69057-12');
    const open = synology([['DSM 7.3', 'Important', 'Ongoing']]);
    expect(says(open, '7.3-81180')).toBe('DSM waiting');
    expect(says(synology([['DSM 7.3', 'Important', 'See the notes']]), '7.3-81180')).toBe('look');
    const two = synology([['DSM 7.2', 'Critical', 'Upgrade to 7.2.2-72806-10 or above. Upgrade to 7.2.1-69057-13 or above.']]); // prettier-ignore
    expect(says(two, '7.2.1-69057-13')).toBe('fine');
    expect(says(two, '7.2.2-72806-3')).toBe('DSM update 7.2.2-72806-10');
  });

  it('apps go by their name, and by the DSM they run on', () => {
    const app = (name: string, version: string) => [{ name, version }];
    const n = synology([
      ['Synology Calendar', 'Critical', 'Upgrade to 3.0.4-21435 or above. (DSM 7.2 or above) Upgrade to 2.4.8-10948 or above. (DSM 7.0 – 7.1) Upgrade to 2.4.8-0948 or above. (DSM 6.2)'], // prettier-ignore
      ['Chat Server for DSM 7.2.2', 'Important', 'Upgrade to 2.4.5-22148 or above.'],
      ['Safe Access for SRM 1.3', 'Important', 'Upgrade to 1.3.1-0329 or above.'],
    ]);
    expect(says(n, '7.2.2-72806', app('Synology Calendar', '3.0.1-1'))).toBe('Synology Calendar update 3.0.4-21435'); // prettier-ignore
    expect(says(n, '7.1.1-42962', app('Synology Calendar', '2.4.8-10948'))).toBe('fine');
    expect(says(n, '7.1.1-42962', app('Synology Calendar', '2.4.7-10900'))).toBe('Synology Calendar update 2.4.8-10948'); // prettier-ignore
    expect(says(n, '7.2.2-72806', app('Synology Chat Server', '2.4.4-1'))).toBe('Synology Chat Server update 2.4.5-22148'); // prettier-ignore
    expect(says(n, '7.3-81180', app('Synology Chat Server', '2.4.4-1'))).toBe('fine');
    expect(says(n, '7.2.2-72806', app('Safe Access', '1.0'))).toBe('fine');
  });

  it('a line of versions the maker names no more is no longer whole', () => {
    const old = { ...synology([['DSM 7.0', 'Low', 'Upgrade to 7.0.1-42218-7 or above.']]), day: '2024-12-03' }; // prettier-ignore
    const quiet = look([old], '7.0.1-42218-7');
    expect(quiet).toMatchObject({ findings: [], quietSince: '2024-12-03' });
    expect(look([old], '7.9-99999').quietSince).toBe('');
    expect(look([{ ...old, day: '2026-12-01' }], '7.0.1-42218-7').quietSince).toBeUndefined();
    const m = { kind: 'device', node: 'n', name: 'n', system: '', docker: false } as const;
    expect(isWhole({ ...m, ...quiet })).toBe(false);
  });

  it('what is from others is named, unless Synology itself writes about it', () => {
    const n = synology([['Plex Media Server for DSM 7.3', 'Important', 'Upgrade to 1.43-72 or above.']]); // prettier-ignore
    const r = look([n], '7.3-81180', [{ name: 'Plex Media Server', version: '1.41-72', foreign: true }, { name: 'Tailscale', version: '1', foreign: true }]); // prettier-ignore
    expect(r.elsewhere).toEqual(['Tailscale']);
    expect(r.checked).toBe(2);
    expect(r.findings.map((f) => f.package)).toEqual(['Plex Media Server']);
  });
});

describe('QNAP', () => {
  const item = (summary: string, over = {}) =>
    qnapNotices(JSON.stringify({ items: [{ bulletin_id: 'QSA-26-18', title: 'Vulnerabilities in QTS', severity: 'Critical', status: 'Resolved', cve_list: 'CVE-2026-1111', last_update_date: '2026-10-30', summary, ...over }] }))[0]!; // prettier-ignore
  const table = (rows: string) => item(`Bad.&nbsp;Affected ProductFixed Version${rows}&nbsp;RecommendationTo secure QTS 9.9.9 …`); // prettier-ignore
  const says = (n: NasNotice, system: string, version: string, app?: [string, string]) => {
    const apps = app ? [{ name: app[0], version: app[1] }] : null;
    const r = checkNas({ maker: 'qnap', system, version, apps, docker: false }, { qnap: [n] }, none, NOW); // prettier-ignore
    return r.look.length > 0 ? 'look' : r.findings.map((f) => `${f.package} ${f.state} ${f.fixed ?? ''}`.trim()).join() || 'fine'; // prettier-ignore
  };

  it('its table comes without cells, and is taken apart again', () => {
    const n = table('QTS 5.2.xQTS 5.2.8.3350 build 20251216 and laterQuTS hero h5.3.xQuTS hero h5.3.2.3354 build 20251225 and later'); // prettier-ignore
    expect(says(n, 'QTS', '5.2.8.3332 build 20251128')).toBe(
      'QTS update 5.2.8.3350 build 20251216',
    );
    expect(says(n, 'QTS', '5.2.8.3350 build 20251216')).toBe('fine');
    // Its number is not told by every NAS, but the day is.
    expect(says(n, 'QTS', '5.2.8 build 20251215')).toBe('QTS update 5.2.8.3350 build 20251216');
    expect(says(n, 'QuTS hero', '5.3.1.3250 build 20250912')).toBe('QuTS hero update 5.3.2.3354 build 20251225'); // prettier-ignore
    // Another line that is looked after, and not affected.
    expect(says(n, 'QuTS hero', '5.2.8.3350 build 20251216')).toBe('fine');
  });

  it('the newer form, with a column for how it stands', () => {
    const n = item('Affected products The following … Affected product Status Fixed version QTS 6.1.0 Resolved QTS 6.1.0.3656 build 20261023QTS 5.2.11 and earlier Fixing QuTS hero h5.3.x ResolvedQuTS hero h6.0.2.3656 build 20261023 Mitigation x'); // prettier-ignore
    expect(says(n, 'QTS', '6.1.0.3600 build 20261001')).toBe(
      'QTS update 6.1.0.3656 build 20261023',
    );
    expect(says(n, 'QTS', '5.2.9.3499 build 20260601')).toBe('QTS waiting');
    expect(says(n, 'QuTS hero', '5.3.1.3250 build 20250912')).toBe('QuTS hero newer 6.0.2.3656 build 20261023'); // prettier-ignore
  });

  it('the old form names only what is repaired', () => {
    const n = item('We have already fixed the vulnerability in the following operating system versions: QTS 5.0.1.2346 build 20230322 and laterQTS 4.3.6.2441 build 20230621 and laterQTS 4.3.4.2451 build 20230621 and later RecommendationTo …'); // prettier-ignore
    expect(says(n, 'QTS', '5.0.1.2277 build 20230112')).toBe(
      'QTS update 5.0.1.2346 build 20230322',
    );
    expect(says(n, 'QTS', '4.3.4.2451 build 20230621')).toBe('fine');
    expect(says(n, 'QTS', '4.3.4.2400 build 20230101')).toBe(
      'QTS update 4.3.4.2451 build 20230621',
    );
    const app = item('fixed this vulnerability in the following versions of Music Station:QTS 4.5.2: Music Station 5.3.16 and laterQTS 4.3.6: Music Station 5.2.10 and laterRecommendation', { title: 'x' }); // prettier-ignore
    expect(says(app, 'QTS', '4.3.6.1 build 20200101', ['Music Station', '5.2.10'])).toBe('fine');
    expect(says(app, 'QTS', '5.2.8.3350 build 20251216', ['Music Station', '5.3.15'])).toBe('Music Station update 5.3.16'); // prettier-ignore
    expect(qnapFixes(app.list!, 'QTS')).toBeNull();
  });

  it('apps, also between what was looked at and the repair', () => {
    const n = table('Hyper Data Protector 2.2.xHyper Data Protector 2.3.1.455 and laterQsync Central 5.0.xQsync Central 5.0.0.4 (2026/01/20) and laterFile Station 5 version 5.5.xFile Station 5 version 5.5.6.5190 and later'); // prettier-ignore
    const on = (name: string, v: string) => says(n, 'QTS', '5.2.9.3499 build 20260601', [name, v]);
    expect(on('Hyper Data Protector', '2.3.0')).toBe('Hyper Data Protector update 2.3.1.455');
    expect(on('Hyper Data Protector', '2.3.1.455')).toBe('fine');
    expect(on('File Station 5', '5.5.6.5018')).toBe('File Station 5 update 5.5.6.5190');
    expect(on('Qsync', '1.0')).toBe('fine');
    // Older than everything that was looked at: not said to be well.
    expect(on('Qsync Central', '4.5.0.1')).toBe('look');
    expect(qnapRows('Download Station 5.10.x (for QTS 5.2.1)Download Station 5.10.0.305 (2025/09/16) and later', 'QTS')).toBeNull(); // prettier-ignore
  });

  it('without a version it is one to read, for as long as it is young', () => {
    const n = item('All QNAP x86-based NAS models.', { title: 'Vulnerability in Linux Kernel' });
    expect(says(n, 'QTS', '6.1.0.3656 build 20261023')).toBe('look');
    expect(says({ ...n, day: '2024-01-01' }, 'QTS', '6.1.0.3656 build 20261023')).toBe('fine');
    expect(says(item('x', { severity: 'Not Affected' }), 'QTS', '6.1.0.3656')).toBe('fine');
  });
});

describe('TrueNAS', () => {
  const hole = (reference: string, impacted: string, fixed: string, risk: string) => ({ reference, component: 'openssh', description: 'd', productVersionImpacted: impacted, productVersionResolvedIn: fixed, truenasSecurityRisk: risk }); // prettier-ignore
  const truenas = trueNasHoles(
    JSON.stringify([
      hole('CVE-2026-0001', '25.10.9', '25.10.10', 'Low'),
      hole('CVE-2026-0002', '25.10.9', '27.0.2', 'High'),
      hole('CVE-2026-0003', '25.10.9', 'Pending (kernel 6.18.66)', 'Critical'),
      hole('CVE-2026-0004', '25.10.9', '', 'Low'),
      hole('CVE-2026-0005', '25.10.9', '', 'False Positive'),
      hole('CVE-2026-0006', '25.10.9', '25.10.8', 'High'),
      hole('CVE-2026-0007', '25.10.10', '', 'False Positive'),
      hole('CVE-2026-0008', 'CORE-13.0-U5.3', 'CORE-13.0-U6.2', 'None'),
    ]),
  );
  const look = (version: string, system = 'TrueNAS') =>
    checkNas({ maker: 'truenas', system, version, apps: null, docker: false }, { truenas }, none, NOW); // prettier-ignore

  it('has a list for each version, and what it calls a false alarm is none', () => {
    const r = look('25.10.9');
    expect(r.findings.map((f) => [f.state, f.fixed, f.holes.map((h) => h.id.slice(-1)).join('')])).toEqual([['update', '25.10.10', '1'], ['newer', '27.0.2', '2'], ['waiting', undefined, '36']]); // prettier-ignore
    expect(r.minor).toBe(1);
    expect(look('25.10.10')).toMatchObject({ findings: [], minor: 0, checked: 1 });
    expect(look('13.0-U5.3', 'TrueNAS CORE').findings[0]).toMatchObject({ state: 'update', fixed: '13.0-U6.2' }); // prettier-ignore
  });

  it('about a version that is not in it nobody can say anything', () => {
    expect(look('24.10.2.4')).toMatchObject({ unknown: 'release', findings: [] });
  });
});

it('versions are compared as numbers', () => {
  expect(compareNumbers('7.3.2-86009-11', '7.3.2-86009-4')).toBe(1);
  expect(compareNumbers('2.8', '2.8.0')).toBe(0);
  expect(compareNumbers('13.0-U5.3', '13.0-U6.2')).toBe(-1);
});

// ------------------------------------------------------------------ the service

describe('the lists of the makers', () => {
  const buffer = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x));

  it('Synology: every page once, and again only while it can change', async () => {
    const asked: string[] = [];
    let now = NOW;
    const key = (i: number) => `Synology_SA_${20 + Math.floor(i / 50) + 1}_${String((i % 50) + 1).padStart(2, '0')}`; // prettier-ignore
    const day = (i: number) => new Date(NOW - i * 7 * 24 * 3600_000).toUTCString();
    const feed = Array.from({ length: 120 }, (_, i) => `<item><link>https://x/${key(i)}</link><pubDate>${day(i)}</pubDate></item>`).join(''); // prettier-ignore
    const get = (url: string) => {
      asked.push(url);
      const k = /Synology_SA_(\d+)_(\d+)$/.exec(url);
      return Promise.resolve(buffer(!k ? feed : page(`${k[1]}:${k[2]}`, 'x', k[2] === '07' ? [] : [['DSM 7.3', 'Low', k[2] === '30' ? 'Ongoing' : 'N/A']]))); // prettier-ignore
    };
    const first = (await fetchNasList('synology', get, null, now)) as Extract<KeptNas, { maker: 'synology' }>; // prettier-ignore
    expect(asked).toHaveLength(121);
    // One that nobody can read is kept as such.
    expect(first.pages[key(6)]!.notice).toMatchObject({ unread: true });
    asked.length = 0;
    now += 8 * 24 * 3600_000;
    await fetchNasList('synology', get, first, now);
    // The feed, the young ones, and those without a repair so far.
    expect(asked.length).toBeGreaterThan(3);
    expect(asked.length).toBeLessThan(12);
    await expect(fetchNasList('synology', () => Promise.resolve(buffer('<html>')), null, now)).rejects.toThrow('different'); // prettier-ignore
  });

  it('never mistakes something else for a list without holes', async () => {
    for (const maker of ['qnap', 'truenas'] as const)
      for (const answer of [[], { items: [] }])
        await expect(fetchNasList(maker, () => Promise.resolve(buffer(answer)), null, NOW)).rejects.toThrow(); // prettier-ignore
  });
});

describe('a NAS in the service', SCRIPT_TEST, () => {
  it('without a way in: typed in, kept, and never read', async () => {
    const dir = temp();
    const servers = new Servers(dir, () => undefined, { now: () => NOW });
    const id = servers.enterNas('', 'Archiv 2', 'DSM', '7.2.2-72806 Update 3');
    expect(servers.state().servers).toMatchObject([{ id, address: 'Archiv 2', machine: true, nas: true, manual: true, fingerprint: '', last: { name: 'Archiv 2' } }]); // prettier-ignore
    await servers.read(id, []);
    expect(servers.state().servers[0]!.error).toBeNull();
    expect(() => servers.enterNas('', 'Archiv 2', 'DSM', '7.2.2-72806')).toThrow('known');
    expect(() => servers.enterNas('', '<b>', 'DSM', '7.2.2-72806')).toThrow('input');
    expect(() => servers.enterNas('', 'x', 'DSM', '7.2.2')).toThrow('version');
    expect(servers.enterNas(id, '', 'DSM', '7.3.2-86009-6')).toBe(id);
    expect(JSON.parse(servers.newest(id).toString())).toMatchObject({ strataprox: 'nas', nas: { version: '7.3.2-86009-6' } }); // prettier-ignore
    expect(mayAsk('member', false, '/api/servers/nas')).toBe(false);

    // Before its list is there, nothing is said to be well.
    const security = new Security(dir, () => undefined, servers, { fetch: () => Promise.reject(new Error('offline')), now: () => NOW }); // prettier-ignore
    security.switch(true);
    await security.check(id);
    const report = security.state(id).report!;
    expect(report.machines).toMatchObject([{ kind: 'device', nas: 'synology', name: 'Archiv 2', system: 'DSM 7.3.2-86009-6', unknown: 'list', noApps: true }]); // prettier-ignore
    security.switch(false);
  });

  it('the block adds its key once, and to no folder others can write to', () => {
    const home = join(temp(), 'admin');
    const etc = temp();
    mkdirSync(join(home, '.ssh'), { recursive: true });
    chmodSync(home, 0o755);
    const keys = join(home, '.ssh/authorized_keys');
    writeFileSync(keys, 'ssh-ed25519 AAAAOther me@laptop');
    mkdirSync(join(etc, 'config'));
    const script = nasSetup(KEY).replaceAll('/etc/config', join(etc, 'config'));
    const run = (text = script) =>
      spawnSync('sh', ['-c', text], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    for (let i = 0; i < 2; i++) expect(run().stdout).toContain('can see the versions');
    expect(readFileSync(keys, 'utf8')).toBe(`ssh-ed25519 AAAAOther me@laptop\n${nasKeyLine(KEY).replaceAll('/etc/config', join(etc, 'config'))}\n`); // prettier-ignore
    chmodSync(home, 0o777);
    expect(run()).toMatchObject({ status: 5, stdout: 'strataprox-no homeOpen\n' });
    rmSync(home, { recursive: true });
    expect(run().stdout).toBe('strataprox-no home\n');
    expect(run(nasSetup(KEY)).stdout).toBe('strataprox-no nas\n');
  });
});
