// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  daysToFull,
  dedupOf,
  growthOf,
  guestBackups,
  ownDatastore,
  serverSettings,
  withServerSettings,
} from '../src/engine/backupServerView.ts';
import { datastoreNow } from '../src/engine/backupGuests.ts';
import { backupServerLines, offsiteCopy } from '../src/engine/backupState.ts';
import { readBackupServer } from '../src/engine/collector.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { openQuestions } from '../src/engine/confirm.ts';
import { BackupServerFactsSchema, type BackupServerFacts } from '../src/model/backupFacts.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const AT = '2026-12-24T12:00:00.000Z';
const S = Date.parse(AT) / 1000;
const DAY = 86_400;
type Job = BackupServerFacts['jobs'][number];
const keep = (k: Partial<NonNullable<Job['keep']>>) => ({
  ...{ last: 0, hourly: 0, daily: 0, weekly: 0, monthly: 0, yearly: 0 },
  ...k,
});
const job = (kind: Job['kind'], more: Partial<Job> = {}): Job => ({
  ...{ kind, id: kind, store: 'store1', remote: false, schedule: '02:00', end: S - DAY, ok: true },
  ...more,
});
const facts = (more: Partial<BackupServerFacts> = {}): BackupServerFacts => ({
  ...{ collectedAt: AT, host: 'bkp1', version: '4.1.2' },
  datastores: [
    {
      ...{ name: 'store1', totalBytes: 5e12, usedBytes: 2e12, failed: false },
      ...{ fullAt: S + 100 * DAY, indexBytes: 47e12, diskBytes: 2e12 },
    },
  ],
  jobs: [job('prune', { keep: keep({ daily: 14, weekly: 4 }) }), job('verify'), job('gc')],
  ...more,
});
const running = (change: (c: ProjectConfig) => void = () => {}): ProjectConfig => {
  const c = createDefaultConfig();
  c.meta.running = true;
  c.meta.unread = ['read.retention', 'backup.no-offsite'];
  Object.assign(c.backup, { solution: 'pbs', offsiteCopy: false, pbsDiskTb: 5 });
  change(c);
  return c;
};

describe('the numbers of the backup server', () => {
  it('say how long the space lasts and what deduplication saves', () => {
    const [d] = facts().datastores;
    expect(dedupOf(d!)).toBeCloseTo(23.5);
    expect(daysToFull(d!, AT)).toBeCloseTo(100);
    expect(growthOf(d!, AT)).toBeCloseTo(3e10);
    // A date in the past is how it says that nothing grows.
    expect(daysToFull({ ...d!, fullAt: S - DAY }, AT)).toBe('never');
    expect(daysToFull({ ...d!, fullAt: S + 9000 * DAY }, AT)).toBe('never');
    const young = { ...d! };
    delete young.fullAt;
    expect([daysToFull(young, AT), growthOf(young, AT)]).toEqual([null, null]);
    expect(dedupOf({ ...d!, diskBytes: 0 })).toBeNull();
  });

  it('are those of the datastore of the design', () => {
    const c = running();
    const other = { name: 'usb', totalBytes: 1e12, usedBytes: 1, failed: false };
    expect(ownDatastore(c, facts())?.name).toBe('store1');
    expect(ownDatastore(c, facts({ datastores: [other] }))?.name).toBe('usb');
    expect(
      ownDatastore(c, facts({ datastores: [other, { ...other, name: 'nas' }] })),
    ).toBeUndefined();
    // The newer one of two reads counts.
    expect(datastoreNow({ config: c, servers: {} }, facts())).toMatchObject({ usedTb: 2, at: AT });
  });

  it('warn in time, and when deleted backups never free their space', () => {
    const fails = (b: BackupServerFacts) =>
      backupServerLines(b, S * 1000, 'en').flatMap((l) => (l.state === 'fail' ? [l.key] : []));
    expect(fails(facts())).toEqual([]);
    const soon = facts();
    soon.datastores[0]!.fullAt = S + 20 * DAY;
    expect(fails(soon)).toEqual(['filling:store1']);
    soon.datastores[0]!.fullAt = S - 20 * DAY;
    expect(fails(soon)).toEqual([]);
    expect(fails(facts({ jobs: [job('verify'), job('gc', { schedule: '' })] }))).toEqual(['nogc:store1']); // prettier-ignore
  });
});

describe('the settings of the backup server', () => {
  it('go into the design, and are confirmed then', () => {
    const c = running();
    const b = facts();
    b.jobs.push(job('sync', { remote: true, push: true }));
    expect(openQuestions(c)).toEqual(expect.arrayContaining(['retention', 'offsite']));
    const there = serverSettings(c, b);
    expect(there).toEqual({
      retention: { last: 0, daily: 14, weekly: 4, monthly: 0, yearly: 0 },
      offsite: true,
    });
    const next = withServerSettings(c, there);
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    expect(next.backup).toMatchObject({ offsiteCopy: true, retention: { daily: 14, weekly: 4 } });
    for (const id of ['retention', 'offsite'] as const) expect(openQuestions(next)).not.toContain(id); // prettier-ignore
    expect(serverSettings(next, b)).toEqual({});
  });

  it('are taken from its name and size too', () => {
    const b = facts();
    Object.assign(b.datastores[0]!, { name: 'tank', totalBytes: 7.68e12 });
    for (const j of b.jobs) j.store = 'tank';
    const c = running();
    const next = withServerSettings(c, serverSettings(c, b));
    expect(next.backup).toMatchObject({ datastore: 'tank', pbsDiskTb: 7.68 });
    // A few GB more or less are the same disk.
    expect(serverSettings(running((x) => (x.backup.pbsDiskTb = 4.99)), facts()).sizeTb).toBeUndefined(); // prettier-ignore
  });

  it('say nothing where there is no clear answer', () => {
    const of = (jobs: Job[], change?: (c: ProjectConfig) => void) =>
      serverSettings(running(change), facts({ jobs })).retention;
    const daily = job('prune', { keep: keep({ daily: 3 }) });
    expect(of([daily])).toMatchObject({ daily: 3 });
    expect(of([daily, job('prune', { id: 'b', keep: keep({ last: 1 }) })])).toBeUndefined();
    expect(of([{ ...daily, part: true }])).toBeUndefined();
    expect(of([job('prune', { keep: keep({ hourly: 24 }) })])).toBeUndefined();
    // An older collector does not tell how many.
    expect(of([job('prune')])).toBeUndefined();
    // The jobs of Proxmox VE delete by themselves.
    const byJob = { ...{ schedule: '21:00', storage: '', all: true, guests: [], pool: '', node: '' }, retention: { last: 3, daily: 0, weekly: 0, monthly: 0, yearly: 0 } }; // prettier-ignore
    expect(of([daily], (c) => (c.backup.jobs = [byJob]))).toBeUndefined();
    // It was read from Proxmox VE, so that deletes: the longer times of the server are not true.
    expect(of([daily], (c) => (c.meta.unread = []))).toBeUndefined();
    // Unless its jobs say that they keep everything.
    const all = { ...byJob, retention: { ...byJob.retention, last: 0 } };
    expect(of([daily], (c) => { c.meta.unread = []; c.backup.jobs = [all]; })).toMatchObject({ daily: 3 }); // prettier-ignore
    // It deletes nothing: worth saying only while nobody knows who does.
    expect(of([])).toMatchObject({ last: 0, daily: 0 });
    expect(of([], (c) => (c.meta.unread = []))).toBeUndefined();
  });

  it('count a job that fetches as no copy elsewhere', () => {
    const b = facts({ jobs: [job('sync', { remote: true, push: false })] });
    expect(serverSettings(running(), b).offsite).toBeUndefined();
    expect(offsiteCopy(b, S)).toBe('none');
    b.jobs[0]!.push = true;
    expect(offsiteCopy(b, S)).toBe('ok');
  });

  it('are no change of the running cluster', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }); // prettier-ignore
    store.setState({ config: running() });
    store.getState().takeServerSettings(serverSettings(store.getState().config, facts()));
    expect(store.getState().config.backup.retention.daily).toBe(14);
    expect(store.getState().asRuns).toBeUndefined();
  });
});

describe('the backups of each guest', () => {
  it('are listed by size, also those of guests that are gone', () => {
    const raw = fakeCluster((s) => {
      s.operations = {
        ...s.operations,
        stored: [
          {
            storage: 'backup1',
            type: 'pbs',
            guests: [
              {
                id: 100,
                count: 3,
                newest: S,
                verified: true,
                lastGood: S,
                damaged: 0,
                bytes: 32e9,
              },
              {
                id: 101,
                count: 2,
                newest: S,
                verified: null,
                lastGood: null,
                damaged: 0,
                bytes: 64e9,
              },
              { id: 999, count: 1, newest: S, verified: null, lastGood: null, damaged: 0 },
            ],
          },
        ],
      };
    });
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { config, guests, servers } = r.project;
    const list = guestBackups(config, guests, servers)!;
    expect(list.map((g) => [g.id, g.bytes, g.gone])).toEqual([
      [101, 64e9, false],
      [100, 32e9, false],
      [999, null, true],
    ]);
    expect(list[1]).toMatchObject({ name: 'web', pbs: true, count: 3 });
    expect(guestBackups(config, guests, {})).toBeNull();
  });
});

describe('the collector on a backup server', SCRIPT_TEST, () => {
  it.each(['new', 'old'] as const)('reads a %s one without its secrets', SCRIPT_TEST, (pbs) => {
    const text = runCollectorSandbox(['--stdout'], { pbs });
    expect(text).not.toContain('S3cret');
    const b = readBackupServer(JSON.parse(text) as never)!;
    expect(BackupServerFactsSchema.safeParse(b).success).toBe(true);
    expect(b.datastores).toEqual([
      {
        ...{ name: 'store1', totalBytes: 5e12, usedBytes: 2e12, failed: false },
        ...{ fullAt: 1782000000, indexBytes: 47e12, diskBytes: 2e12 },
      },
    ]);
    const of = (kind: Job['kind']) => b.jobs.filter((j) => j.kind === kind);
    expect(of('prune').map((j) => [j.id, j.keep?.daily, j.keep?.last, j.part])).toEqual([
      ['keep', 14, 0, undefined],
      ['part', 0, 3, true],
    ]);
    // Copies that are sent away are only told when asked for.
    expect(of('sync').find((j) => j.id === 'in')?.ok).toBe(false);
    expect(of('sync').map((j) => [j.id, j.push])).toEqual(
      pbs === 'new' ? [['away', true], ['in', false]] : [['in', false]], // prettier-ignore
    );
  });
});
