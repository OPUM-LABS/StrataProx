// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Projects } from '../service/projects.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { provenTasks } from '../src/engine/readTasks.ts';
import { completeTasks, nightReport } from '../src/lib/nightly.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { entryTexts } from '../src/lib/taskLog.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

/** Local noon, so that the day is the same in every time zone. */
const NOW = new Date(2026, 11, 22, 12, 0);
const seconds = NOW.getTime() / 1000;
const raw = (s: Raw) => {
  s.collectedAt = new Date(NOW.getTime() - 3_600_000).toISOString();
  s.checks.corosync = 'nodeid:          2:	connected';
  s.operations.backups = [{ end: seconds - 9 * 3600, guest: null, result: 'ok' }];
  s.operations.firewall = { status: 'Status: enabled/running', host: null };
  for (const n of s.storage.cephOsdTree.nodes)
    if (n.type === 'osd') Object.assign(n, { status: 'up', reweight: 1 });
  s.storage.cephDf.stats = { total_bytes: 100, total_used_raw_bytes: 20 };
};
/** A cluster of which every proof can be given; `change` spoils it. */
const read = (change: (f: ServerFacts, i: number) => void = () => {}) =>
  Object.fromEntries(
    fakeCluster(raw).map((s, i) => {
      const f = factsOf(s as never);
      const wear = { used: 5, hours: 8000, written: 1e13, healthy: true, errors: 0, recent: null };
      f.disks = f.disks.map((d) => ({ ...d, rotational: false, wear }));
      f.zfs = [{ name: 'rpool', well: true }];
      change(f, i);
      return [String(i + 1), f];
    }),
  ) as Record<string, ServerFacts>;
const project = (() => {
  const r = importCluster(fakeCluster(raw) as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  return r.project;
})();
const { config } = project;
const proven = (change?: Parameters<typeof read>[0], now = NOW) =>
  provenTasks(config, read(change), now.getTime());
const FOUR = [
  ...['operate.backup-check', 'operate.ceph-health'],
  ...['operate.disk-health', 'operate.capacity'],
];

describe('what a read proves', () => {
  it('proves all of it on a healthy cluster', () => {
    expect(proven()).toEqual([...FOUR, 'operate.firewall-on']);
  });

  it.each<[string, string, (f: ServerFacts, i: number) => void]>([
    ['a failed job three days ago', 'backup-check', (f, i) => i === 1 && void f.backups!.push({ end: seconds - 3 * 86_400, guest: null, result: 'failed' })], // prettier-ignore
    ['a job with warnings', 'backup-check', (f) => void (f.backups![0]!.result = 'warnings')],
    ['only a backup of one guest', 'backup-check', (f) => void (f.backups![0]!.guest = 99_999)],
    ['a guest in no job', 'backup-check', (f) => void (f.guests.list![0]!.check!.backup = false)],
    ['no answer about backups', 'backup-check', (f) => void delete f.backups],
    ['a warning of Ceph', 'ceph-health', (f) => void (f.live.cephHealth = 'HEALTH_WARN')],
    ['too little room in Ceph', 'ceph-health', (f) => void (f.cephCluster!.usedRatio = 0.95)],
    ['room in Ceph not read', 'ceph-health', (f) => void delete f.cephCluster!.usedRatio],
    ['a hard disk that sleeps', 'disk-health', (f, i) => i === 2 && void Object.assign(f.disks[0]!, { rotational: true, asleep: true })], // prettier-ignore
    ['a disk that tells nothing', 'disk-health', (f) => void (f.disks[0]!.wear = null)],
    ['an SSD with errors', 'disk-health', (f) => void (f.disks[0]!.wear = { ...f.disks[0]!.wear!, errors: 2 })], // prettier-ignore
    ['a worn SSD', 'disk-health', (f) => void (f.disks[0]!.wear = { ...f.disks[0]!.wear!, used: 97 })], // prettier-ignore
    ['a degraded pool', 'disk-health', (f) => void (f.zfs = [{ name: 'rpool', well: false }])],
    ['guests that need too much', 'capacity', (f) => f.guests.list!.forEach((g) => Object.assign(g, { running: true, memoryGb: 9000 }))], // prettier-ignore
    ['one firewall that is off', 'firewall-on', (f, i) => i === 1 && void (f.firewall!.on = false)],
    ['a firewall that is not read', 'firewall-on', (f) => void delete f.firewall],
  ])('leaves it to a person: %s', (_, id, change) => {
    const got = proven(change);
    expect(got).not.toContain(`operate.${id}`);
    // The others are not touched by it.
    expect(got.length).toBe(4);
  });

  it('counts an OSD that is out for Ceph and for the disks', () => {
    const got = proven((f) => void (f.cephCluster!.osds[0]!.in = false));
    expect(got).toEqual(['operate.backup-check', 'operate.capacity', 'operate.firewall-on']);
  });

  it('proves nothing from an old read, or without one of the servers', () => {
    expect(proven(undefined, new Date(NOW.getTime() + 2 * 86_400_000))).toEqual([]);
    const { 2: _gone, ...some } = read();
    expect(_gone).toBeDefined();
    expect(provenTasks(config, some, NOW.getTime())).toEqual([]);
  });
});

const with_ = (p: Partial<ProjectData> = {}): ProjectData => ({
  ...project,
  servers: read(),
  ...p,
});
const tasks = (p: ProjectData | null) => (p?.taskLog ?? []).map((e) => e.task).sort();

describe('tasks that a read completes', () => {
  it('are those that are due or never had a date, once', () => {
    const next = completeTasks(with_(), NOW)!;
    expect(tasks(next)).toEqual([...FOUR].sort());
    expect(next.routinesDone!['operate.ceph-health']).toBe('2026-12-22');
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(next))).success).toBe(true);
    expect(completeTasks(next, NOW)).toBeNull();
    // Weekly ones a week later, not the monthly one of the disks.
    const later = new Date(2026, 11, 29, 12, 0);
    const servers = read((f) => {
      f.collectedAt = later.toISOString();
      f.backups![0]!.end = later.getTime() / 1000 - 3600;
    });
    const week = completeTasks({ ...next, servers }, later)!;
    expect(tasks(week).filter((t, i, all) => all.indexOf(t) !== i)).toEqual([
      'operate.backup-check',
      'operate.ceph-health',
    ]);
  });

  it('leave alone what a person found wrong, does by hand or switched off', () => {
    const entry = { title: '', day: '2026-12-01', who: 'Anna', note: 'osd.4 is slow' };
    const c = structuredClone(config);
    c.operations.adjusted = {
      'operate.disk-health': { byHand: true },
      'operate.capacity': { off: true },
    };
    const next = completeTasks(
      with_({
        config: c,
        routinesDone: { 'operate.ceph-health': '2026-12-01' },
        taskLog: [{ ...entry, task: 'operate.ceph-health', result: 'problem' }],
      }),
      NOW,
    )!;
    expect(tasks(next)).toEqual(['operate.backup-check', 'operate.ceph-health']);
    expect(next.taskLog!.filter((e) => e.by === 'read').map((e) => e.task)).toEqual([
      'operate.backup-check',
    ]);
  });

  it('tick the firewall of a cluster built with StrataProx, and say when it is off again', () => {
    const c = structuredClone(config);
    c.meta.running = false;
    const next = completeTasks(
      with_({ config: c, checklistState: { 'cluster.create': true } }),
      NOW,
    )!;
    expect(next.checklistState['operate.firewall-on']).toBe(true);
    const off = read((f, i) => i === 1 && void (f.firewall!.on = false));
    const says = (p: ProjectData) =>
      problemsOf(operationOf(p, NOW.getTime(), 'en')).map((l) => l.text);
    expect(says({ ...next, servers: off })).toEqual(['The firewall is off: pve2']);
    // Off everywhere, and nobody ever switched it on: no fault.
    const all = read((f) => void (f.firewall!.on = false));
    expect(says({ ...next, servers: all })).toEqual(['The firewall is off: pve1, pve2, pve3']);
    expect(says(with_({ servers: all }))).toEqual([]);
    expect(says(with_({ servers: read((f) => void (f.zfs![0]!.well = false)) }))).toHaveLength(3);
  });

  it('read in the language of the reader, as done by StrataProx', () => {
    const [e] = completeTasks(with_(), NOW)!.taskLog!;
    expect(entryTexts(e!, 'en')).toMatchObject({ title: 'Check the backups', who: 'StrataProx' });
    expect(entryTexts(e!, 'de').title).toBe('Backups prüfen');
  });
});

describe('the service and the page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-night-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const ID = '00000000-0000-4000-8000-000000000001';
  const FOLLOWS = '0123456789abcdef';

  it('come to the same project from the same read', () => {
    const projects = new Projects(dir, () => {}, () => NOW.getTime()); // prettier-ignore
    const start: ProjectData = { ...project, follows: FOLLOWS };
    projects.save(ID, null, serializeProject(start, NOW));
    const text = JSON.stringify({
      ...{ strataprox: 'collector-bundle', version: 1, name: 'prod', errors: [] },
      servers: fakeCluster(raw),
    });
    expect(projects.takeRead(FOLLOWS, text)).toEqual([ID]);
    // The same read again changes nothing.
    expect(projects.takeRead(FOLLOWS, text)).toEqual([]);

    const data: Record<string, string> = {};
    const store = createProjectStore(
      {
        getItem: (k) => data[k] ?? null,
        setItem: (k, v) => void (data[k] = v),
        removeItem: (k) => void delete data[k],
      },
      () => NOW,
    );
    store.getState().loadProject(start);
    fakeCluster(raw).forEach((s, i) => store.getState().storeServer(i + 1, factsOf(s as never)));
    store.getState().completeByRead();
    const mine = serializeProject(pickProjectData(store.getState()), NOW);
    const of = (t: string) => (JSON.parse(t) as { project: unknown }).project;
    expect(store.getState().taskLog!.length).toBeGreaterThan(0);
    expect(of(mine)).toEqual(of(projects.get(ID).text));
    // So a page that saves on the older revision is in no conflict.
    const { revision } = projects.get(ID);
    expect(projects.save(ID, revision - 1, mine)).toMatchObject({ revision });
    const other = mine.replace('"name": "prod"', '"name": "other"');
    expect(other).not.toBe(mine);
    expect(projects.save(ID, revision - 1, other)).toHaveProperty('conflict');

    const [night] = projects.nightReports('en');
    expect(night).toMatchObject({ id: ID, project: config.meta.name });
    expect(night!.done).toContain('Check the backups');
  });

  it('name a failed backup the same way every night', () => {
    const at = (hours: number) =>
      nightReport(
        with_({ servers: read((f) => void Object.assign(f.backups![0]!, { result: 'failed', end: seconds - hours * 3600 })) }), // prettier-ignore
        ...([NOW, 'en', (d: string) => d] as const),
      ).problems;
    expect(at(5)[0]!.text).not.toBe(at(30)[0]!.text);
    expect(at(5).map((p) => p.key)).toEqual(at(30).map((p) => p.key));
  });
});
