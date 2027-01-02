// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Projects } from '../service/projects.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { COLLECTOR_VERSION } from '../src/engine/collectorScript.ts';
import { applyRead } from '../src/engine/applyRead.ts';
import {
  changesBetween,
  dayOf,
  ssdTrends,
  storageRole,
  storageTrends,
  summarize,
  type DaySummary,
} from '../src/engine/readHistory.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const wear = (used: number) => ({
  smart_status: { passed: true },
  power_on_time: { hours: 9000 },
  serial_number: 'ignored',
  nvme_smart_health_information_log: {
    critical_warning: 0,
    percentage_used: used,
    data_units_written: 2_000_000,
    media_errors: 0,
  },
});

/** A read of the whole cluster, as the service gets it. */
const bundle = (change: (s: Raw, i: number) => void = () => {}) =>
  JSON.stringify({
    strataprox: 'collector-bundle',
    version: COLLECTOR_VERSION,
    name: 'pve1',
    servers: fakeCluster((s, i) => {
      s.storage.smart = [{ name: 'nvme0n1', data: wear(10 + i) }];
      s.checks.storageStatus = [
        { storage: 'local', type: 'dir', active: 1, total: 100e9, used: 40e9 + i },
      ];
      change(s, i);
    }),
    errors: [],
  });

describe('the history of nightly reads', () => {
  it('names the day by local time', () => {
    expect(dayOf(new Date(2027, 0, 2, 0, 5))).toBe('2027-01-02');
  });

  it('keeps what changes slowly: versions, SSD wear, space and guests', () => {
    const day = summarize(bundle(), new Date(2027, 0, 2, 2, 30));
    expect(day.day).toBe('2027-01-02');
    expect(day.hosts.map((h) => [h.host, h.pve])).toEqual([
      ['pve1', '9.1.2'],
      ['pve2', '9.1.2'],
      ['pve3', '9.1.2'],
    ]);
    expect(day.disks).toHaveLength(3);
    expect(day.disks[1]).toMatchObject({ host: 'pve2', name: 'nvme0n1', used: 11, errors: 0 });
    expect(day.storages[2]).toEqual({
      host: 'pve3',
      id: 'local',
      type: 'dir',
      usedBytes: 40e9 + 2,
      totalBytes: 100e9,
    });
    // Each guest once, though every server lists them all; templates are no guests.
    expect(day.guests.map((g) => g.id)).toEqual([100, 101, 200]);
  });

  it('gives nothing for a file that is no read', () => {
    expect(summarize('not json', new Date())).toMatchObject({ hosts: [], disks: [], guests: [] });
  });

  it('puts the facts of its servers into a project, and nothing else', () => {
    const imported = importCluster(JSON.parse(bundle()).servers, newProject());
    if (!imported.ok) throw new Error(imported.error);
    const project = imported.project;
    expect(applyRead(project, bundle())).toBeNull();

    const next = applyRead(
      project,
      bundle((s, i) => {
        if (i === 1) s.storage.smart = [{ name: 'nvme0n1', data: wear(30) }];
      }),
    );
    expect(next).not.toBeNull();
    expect(next!.config).toBe(project.config);
    expect(next!.servers['1']).toBe(project.servers['1']);
    const disk = (p: typeof project) => p.servers['2']!.disks.find((d) => d.name === 'nvme0n1');
    expect(disk(next!)?.wear?.used).toBe(30);
    expect(disk(project)?.wear?.used).toBe(11);
  });

  it('updates the projects that follow a server, one version for all nights', () => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-history-'));
    try {
      const store = new Projects(dir);
      const imported = importCluster(JSON.parse(bundle()).servers, newProject());
      if (!imported.ok) throw new Error(imported.error);
      const server = '0123456789abcdef';
      const id = '11111111-2222-4333-8444-555555555555';
      const other = '11111111-2222-4333-8444-666666666666';
      store.save(id, null, serializeProject({ ...imported.project, follows: server }));
      store.save(other, null, serializeProject(imported.project));
      const night = (used: number) =>
        store.takeRead(
          server,
          bundle((s, i) => {
            if (i === 0) s.storage.smart = [{ name: 'nvme0n1', data: wear(used) }];
          }),
        );
      const used = (p: string) => {
        const parsed = parseProjectFile(store.get(p).text);
        if (!parsed.ok) throw new Error('unreadable');
        return parsed.project.servers['1']!.disks.find((d) => d.name === 'nvme0n1')?.wear?.used;
      };

      expect(night(10)).toEqual([]);
      expect(night(20)).toEqual([id]);
      expect(used(id)).toBe(20);
      expect(used(other)).toBe(10);
      expect(night(21)).toEqual([id]);
      expect(night(22)).toEqual([id]);
      // The nights replace each other; the version before them stays.
      expect(store.revisions(id).map((r) => [r.revision, r.byRead ?? false])).toEqual([[1, false]]);
      expect(store.list().projects.find((p) => p.id === id)).toMatchObject({
        revision: 4,
        byRead: true,
      });
      expect(store.takeRead('fedcba9876543210', bundle())).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const day = (d: string, more: Partial<DaySummary> = {}): DaySummary => ({
    day: d,
    at: `${d}T02:30:00Z`,
    hosts: [],
    disks: [],
    storages: [],
    guests: [],
    ...more,
  });
  const disk = (written: number, used = 5, serial = 'A1', errors: number | null = 0) => ({
    host: 'pve1',
    serial,
    model: 'NVMe',
    name: 'nvme0n1',
    used,
    written,
    errors,
  });

  it('follows each SSD by its serial, with the GB written per day', () => {
    const trends = ssdTrends([
      day('2027-01-01', { disks: [disk(100e9)] }),
      day('2027-01-02', { disks: [disk(150e9)] }),
      // A day without a read: the rate is spread over both.
      day('2027-01-04', { disks: [disk(250e9, 6, 'A1', 2), disk(1e9, 0, 'B2')] }),
      // A new SSD in the slot of the first one.
      day('2027-01-05', { disks: [disk(2e9, 0, 'C3')] }),
    ]);
    expect(trends.map((t) => t.key)).toEqual(['pve1/A1', 'pve1/B2', 'pve1/C3']);
    expect(trends[0]!.perDay).toEqual([
      { day: '2027-01-02', value: 50 },
      { day: '2027-01-04', value: 50 },
    ]);
    expect(trends[0]!.points.map((p) => p.value)).toEqual([5, 5, 6]);
    expect(trends[0]!.errors).toEqual({ first: 0, last: 2 });
    expect(trends[2]!.perDay).toEqual([]);
  });

  it('shows a shared storage once and a local one per server', () => {
    const store = (host: string, id: string, type: string, used: number) => ({
      host,
      id,
      type,
      usedBytes: used,
      totalBytes: 200,
    });
    const trends = storageTrends([
      day('2027-01-01', {
        storages: [store('pve1', 'local', 'dir', 20), store('pve2', 'local', 'dir', 40)].concat([
          store('pve1', 'ceph', 'rbd', 100),
          store('pve2', 'ceph', 'rbd', 100),
        ]),
      }),
      day('2027-01-02', { storages: [store('pve1', 'ceph', 'rbd', 110)] }),
    ]);
    expect(
      trends.map((t) => [t.key, t.points.map((p) => Math.round(p.value * 100) / 100)]),
    ).toEqual([
      ['ceph', [50, 55]],
      ['pve1/local', [10]],
      ['pve2/local', [20]],
    ]);
  });

  it('puts Ceph first and the servers in their order, and says what each storage is', () => {
    const store = (host: string, id: string, type: string) => ({
      ...{ host, id, type, usedBytes: 1, totalBytes: 200 },
    });
    const of = (host: string) => [
      store(host, 'local', 'dir'),
      store(host, 'vm-pool', 'rbd'),
      store(host, 'local-zfs', 'zfspool'),
      store(host, 'pbs', 'pbs'),
    ];
    const trends = storageTrends([
      day('2027-01-01', { storages: ['pve10', 'pve1', 'pve2'].flatMap(of) }),
    ]);
    expect(trends.map((t) => [t.key, storageRole(t)])).toEqual([
      ['vm-pool', 'ceph'],
      ['pbs', 'backup'],
      ...['pve1', 'pve2', 'pve10'].flatMap((h) => [
        [`${h}/local`, 'systemFiles'],
        [`${h}/local-zfs`, 'system'],
      ]),
    ]);
    // One of its own: nobody knows better than its type.
    expect(storageRole({ name: 'fast', kind: 'zfspool' })).toBeNull();
    expect(storageRole({ name: 'local', kind: 'nfs' })).toBe('nas');
  });

  it('tells which guests came, went and moved, and which versions changed', () => {
    const g = (id: number, node: string) => ({ id, name: `g${id}`, type: 'vm' as const, node });
    const host = (h: string, pve: string, kernel: string) => ({ host: h, pve, kernel });
    expect(
      changesBetween(
        day('2027-01-01', {
          hosts: [host('pve1', '9.0.1', '6.14.8-2-pve'), host('pve2', '9.0.1', '6.14.8-2-pve')],
          guests: [g(100, 'pve1'), g(101, 'pve1'), g(102, 'pve2')],
        }),
        day('2027-01-09', {
          hosts: [host('pve1', '9.1.2', '6.17.2-1-pve'), host('pve3', '9.1.2', '6.17.2-1-pve')],
          guests: [g(100, 'pve1'), g(102, 'pve3'), g(103, 'pve3')],
        }),
      ),
    ).toEqual({
      added: [g(103, 'pve3')],
      removed: [g(101, 'pve1')],
      moved: [{ guest: g(102, 'pve3'), from: 'pve2' }],
      versions: [
        { host: 'pve1', what: 'pve', from: '9.0.1', to: '9.1.2' },
        { host: 'pve1', what: 'kernel', from: '6.14.8-2-pve', to: '6.17.2-1-pve' },
      ],
      serversGone: ['pve2'],
      serversNew: ['pve3'],
    });
  });
});
