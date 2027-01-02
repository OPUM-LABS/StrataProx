// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate, registry } from '../src/engine/rulesEngine.ts';
import { backupTimes, busiest, weakPoints } from '../src/engine/slowness.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { LiveGuest } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig, nodes } from './helpers.ts';

const imported = () => {
  const r = importCluster(fakeCluster(), createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const sheetOf = (config: ProjectConfig, locale: 'en' | 'de' = 'en') => {
  const p = { ...createDefaultProject(), config: structuredClone(config) };
  p.config.report.level = 'emergency';
  return reportMarkdown(buildReport(p, { locale }).report);
};
const slowPart = (md: string, title = 'Everything is slow') =>
  md.split(`\n### ${title}\n`)[1]!.split(/\n##/)[0]!;

/** Ceph on the same 10 GbE as everything else, with NVMe disks. */
const shared = () => {
  const c = cleanConfig(nodes(3));
  c.storage.primary = 'ceph';
  c.storage.dedicatedStorageNetwork = false;
  c.storage.ceph.media = 'nvme';
  c.network.nicGroups = [{ speed: '10G', count: 2 }];
  return c;
};

describe('everything is slow', () => {
  it('shows which servers, disks and guests a weak point means', () => {
    // Its texts say “The list shows …”.
    expect(readFileSync('src/components/operation/SlowHere.tsx', 'utf8')).toContain(
      '<FindingItems items={f.items} links />',
    );
  });

  it('knows the weak points of the cluster, also accepted ones', () => {
    const config = shared();
    const all = evaluate(config, {});
    const ids = weakPoints(all).map((f) => f.ruleId);
    expect(ids).toEqual(expect.arrayContaining(['ceph.dedicated-network', 'ceph.network-speed']));
    expect(ids).not.toContain('backup.slow-line');
    // The worst first.
    const rank = { critical: 0, warning: 1, info: 2 };
    const order = weakPoints(all).map((f) => rank[f.severity]);
    expect(order).toEqual([...order].sort());
    const accepted = all.findings.map((f) => ({ ...f, status: 'accepted' as const }));
    expect(weakPoints({ findings: accepted })).toHaveLength(ids.length);
  });

  it('names only rules that exist', () => {
    const known = new Set(registry.map((r) => r.id));
    for (const id of [
      'ceph.dedicated-network',
      'live.swap',
      'live.ram',
      'compute.ram-fit',
      'live.ssd-wear',
      'storage.capacity',
      'ceph.capacity',
      'live.swap-zfs',
    ])
      // prettier-ignore
      expect(known.has(id), id).toBe(true);
  });

  it('is on the sheet, with what fits the cluster and its weak points', () => {
    const ceph = slowPart(sheetOf(shared()));
    expect(ceph).toContain('`ceph osd perf`');
    expect(ceph).toContain('The backups start at: 21:00.');
    expect(ceph).toMatch(/Known weak points of this cluster: .*Ceph/);
    const c = cleanConfig({ storage: { primary: 'zfs-replication' }, backup: { solution: 'none' } }); // prettier-ignore
    const zfs = slowPart(sheetOf(c));
    expect(zfs).toContain('`zpool status`');
    expect(zfs).not.toMatch(/ceph|The backups start/i);
    expect(slowPart(sheetOf(shared(), 'de'), 'Alles ist langsam')).toContain('`vmstat 2 5`');
  });

  it('never takes the wait for disks as proof, as Proxmox VE can show it wrongly', () => {
    for (const locale of ['en', 'de'] as const) {
      const text = slowPart(sheetOf(shared(), locale), locale === 'en' ? undefined : 'Alles ist langsam'); // prettier-ignore
      expect(text).toMatch(/`wa` (aside|nicht beachten)/);
      expect(text).not.toMatch(/iowait|\/proc\/pressure|IO delay/i);
    }
  });

  it('tells when the backups of the cluster run', () => {
    const c = shared();
    expect(backupTimes(c)).toEqual(['21:00']);
    const job = { storage: '', all: true, guests: [], pool: '', node: '', retention: null };
    c.backup.jobs = ['22:30', 'sat 02:00', '22:30'].map((schedule) => ({ ...job, schedule }));
    expect(backupTimes(c)).toEqual(['22:30', 'sat 02:00']);
    c.backup.jobs = ['03:00', '02:00'].map((schedule) => ({ ...job, schedule }));
    expect(backupTimes(c)).toEqual(['02:00', '03:00']);
    delete c.backup.jobs;
    c.backup.solution = 'veeam';
    expect(backupTimes(c)).toEqual([]);
  });

  it('names the guests that needed the most CPU, the hungriest first', () => {
    const { servers = {} } = imported();
    const list = Object.values(servers).flatMap((f) => f.guests.list ?? []);
    const guests = [...new Map(list.map((g) => [g.id, g])).values()] as LiveGuest[];
    expect(guests.length).toBeGreaterThan(1);
    const [a, b] = guests as [LiveGuest, LiveGuest];
    for (const f of Object.values(servers)) delete f.guestUsage;
    expect(busiest(servers, guests)).toEqual([]);
    const use = (id: number, cpuHigh: number) => ({ id, days: 30, cpuPeak: 9, cpuHigh, memPeakGb: 1 }); // prettier-ignore
    Object.values(servers)[0]!.guestUsage = [use(a.id, 1.5), use(b.id, 3.2), use(99999, 8)];
    expect(busiest(servers, guests).map((x) => [x.guest.id, x.cores])).toEqual([
      [b.id, 3.2],
      [a.id, 1.5],
    ]);
    Object.values(servers)[0]!.guestUsage = [use(a.id, 0.4)];
    expect(busiest(servers, guests)).toEqual([]);
  });
});
