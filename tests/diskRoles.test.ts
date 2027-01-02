// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { changeLog, logLines } from '../src/engine/changeLog.ts';
import { provenSteps } from '../src/engine/changeChecks.ts';
import { againstDisk, diskRoles, diskRulesOf, swapNews } from '../src/engine/diskRoles.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { objections } from '../src/engine/objections.ts';
import { fillBlanks } from '../src/lib/blanks.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ChangeSchema, type Repair } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What Marek and Vreni did with the disks in round 28: every mistake of a hand with a screwdriver. */

const START = '2027-01-01T12:00:00.000Z';
const LATER = '2027-01-01T13:00:00.000Z';
type Disk = ServerFacts['disks'][number];

const p = (() => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const made = structuredClone(r.project);
  const disk = (name: string, serial: string, used = true): Disk => ({ ...made.servers['1']!.disks[0]!, name, serial, used }); // prettier-ignore
  for (const [k, f] of Object.entries(made.servers)) {
    f.disks = [disk('sda', `BOOT-${k}1`), disk('sdb', `BOOT-${k}2`), disk('nvme0n1', `CEPH-${k}1`), disk('nvme1n1', `CEPH-${k}2`), disk('nvme2n1', `CEPH-${k}3`), disk('sdc', `TANK-${k}1`), disk('sdd', `TANK-${k}2`), disk('sde', `ODD-${k}1`)]; // prettier-ignore
    const on = (kind: 'system' | 'ceph' | 'zfs', name: string, disks: string[]) => ({ kind, name, storages: [], disks }); // prettier-ignore
    f.diskUse = [on('system', 'rpool', ['sda', 'sdb']), on('ceph', 'Ceph', ['nvme0n1', 'nvme1n1', 'nvme2n1']), { ...on('zfs', 'tank', ['sdc', 'sdd']), layout: 'mirror' }]; // prettier-ignore
    f.zfs = [{ name: 'rpool', known: true, well: true } as never, { name: 'tank', well: true } as never]; // prettier-ignore
  }
  return made;
})();

const begun = (repair: Repair) =>
  ChangeSchema.parse({ name: 'Disk', startedAt: START, before: p.config, guests: p.guests, repair, had: p.servers[String(repair.node)]!.disks.map((d) => d.serial), disksWere: diskRoles(p.servers[String(repair.node)]), osdsWere: p.servers['1']!.cephCluster!.osds.filter((o) => o.host === `pve${repair.node}`).map((o) => o.id) }); // prettier-ignore
/** A disk goes out, another one comes into its slot; `use` = it carries what the old one did. */
const swapped = (node: number, name: string, serial: string, use = false) => {
  const servers = structuredClone(p.servers);
  for (const f of Object.values(servers)) {
    f.collectedAt = LATER;
    f.live.cephHealth = 'HEALTH_OK';
  }
  const f = servers[String(node)]!;
  f.disks = f.disks.map((d) => (d.name === name ? { ...d, serial, used: use } : d));
  if (!use) f.diskUse = f.diskUse!.map((u) => ({ ...u, disks: u.disks.filter((d) => d !== name) }));
  return servers;
};
const proven = (repair: Repair, servers: typeof p.servers) => {
  const change = begun(repair);
  const plan = buildChangePlan(p.config, change, 'en', servers, undefined, p.guests);
  return provenSteps(plan, change, p.config, servers, () => false, Date.parse(LATER), 'en', p.guests); // prettier-ignore
};
const news = (repair: Repair, servers: typeof p.servers) =>
  swapNews(begun(repair), servers[String(repair.node)], 'en');

describe('what a field takes', () => {
  const ask = (repair: Repair, blank: string, text: string, given = {}) =>
    againstDisk(blank, text, diskRulesOf(begun(repair), `pve${repair.node}`, p.servers)!, given, 'en'); // prettier-ignore
  const boot: Repair = { kind: 'boot-disk', node: 1 };
  const osd: Repair = { kind: 'osd', node: 1 };
  const pool: Repair = { kind: 'pool-disk', node: 1, pool: 'tank' };

  it('the new disk is none that was there, in use, or in another server', () => {
    for (const r of [boot, osd, pool])
      for (const old of ['ata-SSD_BOOT-11', 'nvme-X_CEPH-12', 'ata-X_TANK-11', 'ata-X_ODD-11'])
        expect(ask(r, 'NEW-DISK', old), old).toContain('not the new one');
    expect(ask(boot, 'NEW-DISK', 'ata-X_ODD-21')).toContain('is in pve2');
    expect(ask(boot, 'NEW-DISK', '/dev/sdb')).toContain('by-id');
    expect(ask(boot, 'NEW-DISK', 'ata-X_BRANDNEW1')).toBe('');
  });
  it('the healthy and the failed one are two disks of the system', () => {
    expect(ask(boot, 'HEALTHY-DISK', 'ata-X_BOOT-11')).toBe('');
    expect(ask(boot, 'HEALTHY-DISK', 'ata-X_ODD-11')).toContain('nobody knows');
    expect(ask(boot, 'OLD-PARTITION', 'sdb3', { 'HEALTHY-DISK': 'ata-X_BOOT-11' })).toBe('');
    expect(ask(boot, 'OLD-PARTITION', 'sda3', { 'HEALTHY-DISK': 'ata-X_BOOT-11' })).toContain('both fields'); // prettier-ignore
    expect(ask(boot, 'OLD-PARTITION', 'sdc1')).toContain('pool tank');
  });
  it('the disk that goes out is one of this pool', () => {
    expect(ask(pool, 'OLD-DISK', 'sdc1')).toBe('');
    expect(ask(pool, 'OLD-DISK', 'sda3')).toContain('the system');
    // Of one that is missing, the pool only knows a number.
    expect(ask(pool, 'OLD-DISK', '1234567890123456789')).toBe('');
  });
  it('the number is that of a Ceph disk of this server, in both ways to write it', () => {
    const osds = p.servers['1']!.cephCluster!.osds;
    const here = osds.find((o) => o.host === 'pve1')!.id;
    const there = osds.find((o) => o.host === 'pve2')!.id;
    expect([ask(osd, 'ID', String(here)), ask(osd, 'ID', `osd.${here}`)]).toEqual(['', '']);
    expect(ask(osd, 'ID', String(there))).toContain('pve2');
    expect(ask(osd, 'ID', '99')).toContain('no osd.99');
    expect(fillBlanks('ceph osd out <ID>', { ID: 'osd.5' })).toBe('ceph osd out 5');
  });
});

describe('a replacement', () => {
  it('of a boot disk is not done while the new one is empty', () => {
    const r: Repair = { kind: 'boot-disk', node: 1 };
    const empty = swapped(1, 'sdb', 'NEW-BOOT');
    expect(proven(r, empty)).not.toContain('change.repair.pve1.boot');
    expect(news(r, empty).wrong.join()).toContain('NEW-BOOT');
    const change = begun(r);
    const step = buildChangePlan(p.config, change, 'en', empty, undefined, p.guests).change.find((s) => s.id === 'change.repair.pve1.boot')!; // prettier-ignore
    expect(objections([step], () => true, change, p.config, empty, 'en', p.guests)[step.key]).toContain('NEW-BOOT'); // prettier-ignore
    expect(proven(r, swapped(1, 'sdb', 'NEW-BOOT', true))).toContain(
      'change.repair.pve1.boot.copy',
    );
    // Whether it starts from the new one no read tells.
    expect(proven(r, swapped(1, 'sdb', 'NEW-BOOT', true))).not.toContain('change.repair.pve1.boot');
  });
  it('of a Ceph disk is followed step by step', () => {
    const r: Repair = { kind: 'osd', node: 1 };
    const steps = (
      edit: (osds: { id: number; host: string; up: boolean; in: boolean }[]) => unknown,
      servers = structuredClone(p.servers),
    ) => {
      // prettier-ignore
      for (const f of Object.values(servers)) {
        f.collectedAt = LATER;
        f.live.cephHealth = 'HEALTH_OK';
        if (f.cephCluster) f.cephCluster.osds = edit(structuredClone(f.cephCluster.osds)) as never;
      }
      return proven(r, servers).flatMap((k) => /\.osd(?:\.(\w+))?$/.exec(k)?.[1] ?? []);
    };
    const first = p.servers['1']!.cephCluster!.osds.find((o) => o.host === 'pve1')!.id;
    expect(steps((x) => x)).toEqual([]);
    expect(steps((x) => x.map((o) => (o.id === first ? { ...o, in: false } : o)))).toEqual(['out']); // prettier-ignore
    expect(steps((x) => x.filter((o) => o.id !== first))).toEqual(['out', 'destroy']);
    expect(steps((x) => x.filter((o) => o.id !== first), swapped(1, 'nvme0n1', 'NEW-CEPH'))).toEqual(['out', 'destroy', 'swap']); // prettier-ignore
  });
  it('notices when a disk with unknown data went out instead', () => {
    for (const r of [
      { kind: 'osd', node: 1 },
      { kind: 'pool-disk', node: 1, pool: 'tank' },
    ] as Repair[]) {
      // prettier-ignore
      const servers = swapped(1, 'sde', 'NEW-DATA');
      expect(news(r, servers).wrong.join(), r.kind).toMatch(/ODD-11.*put it back/);
      expect(proven(r, servers).filter((k) => k.startsWith('change.repair.'))).toEqual([]);
    }
  });
  it('of a pool disk is followed step by step', () => {
    const r: Repair = { kind: 'pool-disk', node: 1, pool: 'tank' };
    const steps = (servers: typeof p.servers) => proven(r, servers).flatMap((k) => /pool\.(\w+)$/.exec(k)?.[1] ?? []); // prettier-ignore
    const same = structuredClone(p.servers);
    for (const f of Object.values(same)) f.collectedAt = LATER;
    expect(steps(same)).toEqual([]);
    expect(news(r, same).next).toContain('swap it');
    expect(steps(swapped(1, 'sdc', 'NEW-TANK'))).toEqual(['find', 'swap']);
    expect(steps(swapped(1, 'sdc', 'NEW-TANK', true))).toEqual(['find', 'swap', 'replace', 'wait']);
  });
  it('never calls the old Ceph disk the new one once it is out of Ceph', () => {
    const r: Repair = { kind: 'osd', node: 1 };
    const line = (servers: typeof p.servers) => buildChangePlan(p.config, begun(r), 'en', servers, undefined, p.guests).change.find((s) => s.id === 'change.repair.pve1.osd')!.commands!.split('\n').find((l) => l.includes('osd create'))!; // prettier-ignore
    expect(line(swapped(1, 'nvme0n1', 'CEPH-11'))).toContain('<NEW-DISK>');
    expect(line(swapped(1, 'nvme0n1', 'NEW-CEPH'))).toMatch(/\/dev\/nvme0n1 .*NEW-CEPH/);
  });
  it('stands in the history with both disks', () => {
    const entry = { ...changeLog(p.config, begun({ kind: 'osd', node: 1 }), LATER, 0), disks: { out: ['nvme0n1, CEPH-11'], in: ['nvme0n1, NEW-CEPH'] } }; // prettier-ignore
    expect(logLines(entry, 'en').join()).toMatch(/Out: .*CEPH-11.*In: .*NEW-CEPH/);
    expect(logLines(entry, 'de').join()).toMatch(/Heraus: .*CEPH-11.*Hinein: .*NEW-CEPH/);
  });
});
