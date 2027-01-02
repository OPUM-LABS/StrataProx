// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Projects } from '../service/projects.ts';
import { backupServerLines, offsiteCopy, storedLines } from '../src/engine/backupState.ts';
import { newestBackup, storedBackups } from '../src/engine/storedBackups.ts';
import { factsOf, readBackupServer, readCollectorFile } from '../src/engine/collector.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { provenTasks } from '../src/engine/readTasks.ts';
import { readiness } from '../src/engine/readiness.ts';
import { ownServers } from '../src/lib/connectedServers.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { StoredBackups } from '../src/model/backupFacts.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import { ServerFactsSchema, type LiveGuest, type ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = Date.parse('2026-12-23T08:00:00Z');
const S = NOW / 1000;
const DAY = 86_400;
const guest = (id: number, more: Partial<StoredBackups['guests'][number]> = {}) => ({
  ...{ id, count: 3, newest: S - 0.3 * DAY, verified: true, lastGood: S - 0.3 * DAY, damaged: 0 },
  ...more,
});
const live = (id: number, backup = true) =>
  ({ id, name: `g${id}`, node: 'pve1', check: { backup } }) as unknown as LiveGuest;
const read = (guests: StoredBackups['guests'], type = 'pbs') =>
  [{ host: 'pve1', stored: [{ storage: 'pbs1', type, guests }] }] as unknown as ServerFacts[];
const lines = (guests: StoredBackups['guests'], on = [live(100), live(200)], type?: string) =>
  storedLines(on, read(guests, type), NOW, 'en').map((l) => `${l.state}: ${l.text}`);

describe('the backups of the guests', () => {
  it('are well when each is fresh and checked', () => {
    expect(lines([guest(100), guest(200)])).toEqual([
      'pass: The newest backup of all 2 guests is younger than 8 days.',
      'pass: The backup server has checked a backup of all 2 guests that have one and found it sound.',
    ]);
  });

  it('are named when one is missing, too old, damaged or never checked', () => {
    expect(lines([guest(100)]).join()).toContain('fail: In a backup job, but no backup is there: g200 (200)'); // prettier-ignore
    expect(lines([guest(100), guest(200, { newest: S - 12.5 * DAY })]).join()).toContain('fail: The newest backup is too old: g200 (200): 10 Dec 2026'); // prettier-ignore
    const damaged = lines([guest(100), guest(200, { verified: false, damaged: 1 })]);
    expect(damaged.join()).toContain('fail: The backup server found damage in the newest backup of: g200'); // prettier-ignore
    expect(damaged.join()).not.toContain('found it sound');
    expect(lines([guest(100), guest(200, { verified: null, lastGood: null })]).join()).toContain('unknown: The backup server has not checked a backup lately of: g200'); // prettier-ignore
    // Only the very first one of today is still to be checked, and nobody says that it is sound.
    const first = lines([guest(100), guest(200, { count: 1, verified: null, lastGood: null })]);
    expect(first.join()).toContain('pass: The first backup is new, the backup server checks it with its next run: g200'); // prettier-ignore
    expect(first.join()).toContain('a backup of 1 of 2 guests and found it sound');
  });

  it('raise no alarm about a guest that got into its job after the last run', () => {
    const at = (joined: Record<string, string>, end: number) =>
      storedLines(
        [live(100), live(200)],
        read([guest(100)]).map((f) => ({ ...f, backups: [{ guest: null, ok: true, start: end - 60, end }] })) as unknown as ServerFacts[], // prettier-ignore
        ...([NOW, 'en', '02:00', joined] as const),
      ).map((l) => `${l.state}: ${l.text}`);
    const joined = { '200': new Date(NOW - 3_600_000).toISOString() };
    expect(at(joined, S - 0.3 * DAY).join()).toContain('pass: In a backup job since a short while, the first backup comes with its next run: g200'); // prettier-ignore
    expect(at(joined, S - 0.3 * DAY).join()).not.toContain('fail');
    // The job ran since, and there is still none.
    expect(at(joined, S - 60).join()).toContain('fail: In a backup job, but no backup is there: g200'); // prettier-ignore
    expect(at({}, S - 0.3 * DAY).join()).toContain('fail: In a backup job, but no backup is there: g200'); // prettier-ignore
  });

  it('are named when there is none and nobody told of a job either', () => {
    const unknown = { ...live(300), check: undefined } as unknown as LiveGuest;
    expect(lines([guest(100)], [live(100), unknown]).join()).toContain('fail: No backup of g300 (300) was found'); // prettier-ignore
    expect(lines([guest(100), guest(300)], [live(100), unknown]).join()).not.toContain('No backup');
  });

  it('say nothing of a check where nothing checks, and of guests without a job', () => {
    const plain = lines([guest(100, { verified: null, lastGood: null })], [live(100)], 'dir');
    expect(plain).toEqual(['pass: The newest backup of the guest is younger than 8 days.']);
    expect(lines([guest(100)], [live(100), live(300, false)]).join()).not.toContain('300');
    expect(storedLines([live(100)], [{ host: 'x' } as never], NOW, 'en')).toEqual([]);
  });

  it('count once though every server lists them, and the newest wins', () => {
    const at = (host: string, newest: number, storage = 'pbs1', day = '2027-01-02', type = 'dir') =>
      ({
        host,
        collectedAt: day,
        stored: [{ storage, type, guests: [guest(100, { newest })] }],
      }) as never;
    const all = storedBackups([at('pve1', 5), at('pve2', 9), at('pve3', 7, 'nas')])!;
    expect(all.map((s) => s.guests.length)).toEqual([1, 1]);
    expect(newestBackup(all, 100)).toMatchObject({ newest: 9, storage: 'pbs1' });
    expect(newestBackup(all, 1)).toBeNull();
    // A shared one is told by the newest read: that of a server that died since knows backups that
    // are gone, and hid that the last night's is missing (round 29).
    const shared = storedBackups([at('pve2', 9, 'pbs1', '2027-01-01', 'pbs'), at('pve1', 5, 'pbs1', '2027-01-02', 'pbs')])!; // prettier-ignore
    expect(newestBackup(shared, 100)).toMatchObject({ newest: 5 });
  });
});

/** The answers of a backup server as the collector passes them on. */
const pbs = (change: (b: Raw) => void = () => {}): Raw => {
  const ok = (more: Raw = {}) => ({
    ...{ store: 'store1', schedule: 'daily', remote: false },
    ...{ 'last-run-state': 'OK', 'last-run-endtime': S - DAY / 2 },
    ...more,
  });
  const backupServer = {
    version: 'proxmox-backup-server 4.2.16-1 running version: 4.2.16',
    usage: [{ store: 'store1', total: 8e12, used: 3e12 }],
    jobs: {
      sync: [ok({ id: 's1', remote: true, 'sync-direction': 'push' })],
      verify: [ok({ id: 'v1' })],
      prune: [ok({ id: 'p1' })],
      gc: [ok()],
    },
  };
  change(backupServer);
  return {
    ...{ strataprox: 'collector', version: 1, collectedAt: new Date(NOW - 3e6).toISOString() },
    system: { hostname: 'bkp1', pveversion: null },
    network: {
      nics: [{ name: 'eno1', speed: '1000', max: '1000', state: 'up' }],
      links: null,
    },
    ...{ storage: {}, cluster: {}, checks: {} },
    operations: { backupServer },
  };
};
const facts = (change?: (b: Raw) => void) => readBackupServer(pbs(change))!;
const about = (change?: (b: Raw) => void) =>
  backupServerLines(facts(change), NOW, 'en').map((l) => `${l.state}: ${l.text}`);

describe('the backup server', () => {
  it('has room, checks its backups and copies them elsewhere', () => {
    expect(facts()).toMatchObject({ host: 'bkp1', version: '4.2.16-1' });
    expect(about()).toEqual([
      'pass: bkp1: the datastore store1 has room (38 % used).',
      'pass: bkp1: all 4 jobs ended well.',
      'pass: bkp1: the copy to another server is up to date.',
    ]);
  });

  it('says what is wrong', () => {
    expect(about((b) => (b.usage[0].used = 7.4e12)).join()).toContain('fail: bkp1: the datastore store1 is 93 % full'); // prettier-ignore
    expect(about((b) => (b.usage[0].error = 'gone')).join()).toContain('does not answer');
    expect(about((b) => (b.jobs.verify = [])).join()).toContain('fail: bkp1: no job checks the stored backups'); // prettier-ignore
    const failed = about((b) => (b.jobs.sync[0]['last-run-state'] = 'connection refused'));
    expect(failed.join()).toContain(
      'fail: bkp1: the copy job of the datastore store1 failed the last time',
    );
    const never = about((b) => {
      delete b.jobs.verify[0]['last-run-state'];
      delete b.jobs.verify[0]['last-run-endtime'];
    });
    expect(never.join()).toContain('unknown: bkp1: the check of the backups in store1 has never run'); // prettier-ignore
    // One that is switched off is no job.
    expect(about((b) => (b.jobs.verify[0].disable = true)).join()).toContain('no job checks');
  });

  it('knows a copy elsewhere, and does not claim that there is none', () => {
    const of = (change?: (b: Raw) => void) => offsiteCopy(facts(change), S);
    expect(of()).toBe('ok');
    expect(of((b) => (b.jobs.sync[0]['last-run-state'] = 'error'))).toBe('failed');
    expect(of((b) => (b.jobs.sync[0]['last-run-endtime'] = S - 30 * DAY))).toBe('old');
    expect(of((b) => (b.jobs.sync[0].remote = false))).toBe('none');
    expect(offsiteCopy(undefined, S)).toBe('none');
  });

  it('is no server of the cluster, though its name ends in a number', () => {
    const [item] = readCollectorFile(JSON.stringify(pbs()));
    expect(item!.parse).toEqual({ ok: false, error: 'backupServer' });
    expect(item!.backup!.host).toBe('bkp1');
    // One that is both stays in the cluster and tells about its backups too.
    const both = pbs();
    both.system.pveversion = 'pve-manager/9.1.2/abc (running kernel: 6.17)';
    const [two] = readCollectorFile(JSON.stringify(both));
    expect([two!.parse.ok, two!.backup?.host]).toEqual([true, 'bkp1']);
  });
});

const project = (): ProjectData => {
  const raw = fakeCluster((s: Raw) => {
    s.collectedAt = new Date(NOW - 3e6).toISOString();
    s.operations = {
      ...s.operations,
      backups: [{ end: S - DAY / 3, guest: null, result: 'ok' }],
      stored: [
        {
          storage: 'backup1',
          type: 'pbs',
          guests: [100, 101, 200].map((id) => guest(id)),
        },
      ],
    };
  });
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  r.project.follows = '0123456789abcdef';
  return r.project;
};

describe('in a project', () => {
  it('shows with the health of the cluster, and proves the monthly look', () => {
    const p = project();
    expect(ServerFactsSchema.safeParse(p.servers['1']).success).toBe(true);
    p.backupServer = facts();
    expect(problemsOf(operationOf(p, NOW, 'en'))).toEqual([]);
    expect(provenTasks(p.config, p.servers, NOW, 'en', p.backupServer)).toContain('operate.pbs-check'); // prettier-ignore
    expect(provenTasks(p.config, p.servers, NOW)).not.toContain('operate.pbs-check');
    p.backupServer = facts((b) => (b.jobs.verify = []));
    expect(problemsOf(operationOf(p, NOW, 'en')).map((l) => l.key)).toEqual(['noverify']);
    // An old read of it proves nothing.
    expect(operationOf(p, NOW + 5 * DAY * 1000, 'en').backups.map((l) => l.key)).not.toContain('noverify'); // prettier-ignore
    expect(ProjectDataSchema.safeParse(p).success).toBe(true);
    const again = parseProjectFile(serializeProject(p));
    expect(again.ok && again.project.backupServer?.host).toBe('bkp1');
    expect(sharedProject(p, { servers: true }).backupServer).toBeUndefined();
  });

  it('counts for “Ready for a loss?”', () => {
    const p = project();
    const item = (id: string) =>
      readiness(p, { now: NOW, service: true }).find((i) => i.id === id)!;
    expect(item('guests').state).toBe('ok');
    p.servers['1']!.stored![0]!.guests.pop();
    for (const n of ['2', '3']) p.servers[n]!.stored = [];
    // In a job, but without any backup: gone after a loss like one that is in none.
    expect(item('guests').state).toBe('missing');
    expect(item('guests').why).toBeUndefined();
    expect(item('guests').names).toHaveLength(1);
    p.backupServer = facts();
    expect(item('offsite').state).toBe('ok');
    p.backupServer = facts((b) => (b.jobs.sync[0]['last-run-state'] = 'x'));
    expect(item('offsite')).toMatchObject({ state: 'missing', why: 'copyFailed' });
  });

  it('gets the nightly read of the backup server by its own connection', () => {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-pbs-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    const projects = new Projects(
      dir,
      () => {},
      () => NOW,
    );
    const p = project();
    p.followsBackup = 'fedcba9876543210';
    const id = '11111111-1111-4111-8111-111111111111';
    projects.save(id, null, serializeProject(p));
    expect(projects.takeRead('fedcba9876543210', JSON.stringify(pbs()))).toEqual([id]);
    const saved = parseProjectFile(projects.get(id).text);
    expect(saved.ok && saved.project.backupServer?.host).toBe('bkp1');
    expect(saved.ok && Object.keys(saved.project.servers)).toEqual(['1', '2', '3']);
  });

  it('knows its backup server among the connections by the address of the design', () => {
    const p = project();
    p.config.backup.pbsAddress = '192.0.2.60';
    const s = (address: string) => ({
      ...{ id: 'x', address },
      last: { at: '', name: 'bkp1', servers: 1, failed: 0, backup: true },
    });
    expect(ownServers([s('192.0.2.60')], p).own).toHaveLength(1);
    expect(ownServers([s('192.0.2.61')], p).own).toHaveLength(0);
    expect(ownServers([s('192.0.2.61')], { ...p, followsBackup: 'x' }).own).toHaveLength(1);
  });
});

describe('the collector', SCRIPT_TEST, () => {
  it(
    'sums up the backups by guest, with the size of the newest and without notes',
    SCRIPT_TEST,
    () => {
      const text = runCollectorSandbox();
      expect(text).not.toContain('S3cret');
      const f = factsOf(JSON.parse(text) as never);
      expect(f.stored).toEqual([
        {
          storage: 'backup',
          type: 'pbs',
          guests: [
            { id: 100, count: 2, newest: 1766365200, verified: false, lastGood: 1766278800, damaged: 1, bytes: 9 }, // prettier-ignore
            { id: 200, count: 1, newest: 1766365300, verified: null, lastGood: null, damaged: 0, bytes: 9 }, // prettier-ignore
          ],
        },
      ]);
      expect(readBackupServer(JSON.parse(text) as never)).toBeUndefined();
    },
  );
});
