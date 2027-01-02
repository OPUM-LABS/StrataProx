// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withGuestLoad } from '../src/engine/guestLoad.ts';
import { describe, expect, it } from 'vitest';
import { backupGuests, datastoreNow } from '../src/engine/backupGuests.ts';
import { backupDataTb, backupSize } from '../src/engine/backupSize.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { BackupJob, ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const GIB = 2 ** 30;
/** The invented cluster: guests 100 (32 GB), 101 (64 GB) and 200 (8 GB) on Ceph. */
const project = (usedGb: number | null = null) => {
  const servers = fakeCluster((s) => {
    const pbs = /^pbs: (\S+)/m.exec(s.storage.storageCfg)![1];
    s.checks.storageStatus = [
      { storage: 'ceph_vms', type: 'rbd', active: 1, ...(usedGb === null ? {} : { total: 9e12, used: usedGb * GIB }) }, // prettier-ignore
      { storage: pbs, type: 'pbs', active: 1, total: 5e12, used: 2e12 },
    ];
  });
  const r = importCluster(servers as never, createDefaultProject());
  if (!r.ok) throw new Error('not imported');
  return r.project;
};
const tb = (gb: number) => Math.round((gb * GIB) / 1e9) / 1000;
const job = (j: Partial<BackupJob>): BackupJob => ({
  ...{ schedule: '21:00', storage: '', all: false, guests: [], pool: '', node: '' },
  retention: null,
  ...j,
});

describe('what the backups hold', () => {
  it('is the disks of the guests in the jobs', () => {
    const p = project();
    expect(backupGuests(p)).toEqual({ count: 3, left: 0, diskTb: tb(104), dataTb: tb(104), measured: false }); // prettier-ignore
    p.config.backup.jobs = [job({ guests: [100, 200] })];
    expect(backupGuests(p)).toMatchObject({ count: 2, left: 1, diskTb: tb(40) });
    p.config.backup.jobs = [job({ all: true, guests: [101] })];
    expect(backupGuests(p)).toMatchObject({ count: 2, left: 1, diskTb: tb(40) });
    // Two jobs with the same guest hold it once.
    p.config.backup.jobs = [job({ guests: [100] }), job({ guests: [100, 101] })];
    expect(backupGuests(p)).toMatchObject({ count: 2, diskTb: tb(96) });
    // A job to another storage is not on the backup server.
    const [first] = Object.values(p.servers);
    first!.storages.push({ id: 'usb', type: 'dir' });
    p.config.backup.jobs = [job({ all: true, storage: 'usb' })];
    expect(backupGuests(p)).toMatchObject({ count: 0, left: 3, dataTb: 0 });
  });

  it('leaves out drafts and disks that no backup has', () => {
    const p = project();
    const web = p.guests.find((g) => g.id === 100)!;
    web.disks = [
      { storage: '', sizeGb: 500, path: '', backup: false },
      { storage: '', sizeGb: 10, path: '', backup: true },
    ];
    expect(backupGuests(p)?.diskTb).toBe(tb(114));
    web.draft = true;
    expect(backupGuests(p)).toMatchObject({ count: 2, diskTb: tb(72) });
    expect(backupGuests({ ...p, guests: [] })).toBeNull();
  });

  it('counts what is in use, where the storage says how full it is', () => {
    expect(backupGuests(project(52))).toMatchObject({ measured: true, diskTb: tb(104), dataTb: tb(52) }); // prettier-ignore
    // Snapshots can take more than the disks have.
    expect(backupGuests(project(400))).toMatchObject({ measured: true, dataTb: tb(104) });
  });

  it('is what the estimate goes by, unless a number was entered', () => {
    const p = project(52);
    const { dataTb } = backupGuests(p)!;
    p.config.backup.dataTb = 0;
    // Counted with the design: every page, the order list and the papers read the same number.
    p.config = withGuestLoad(p.config, p.guests, p.servers);
    expect(backupDataTb(p.config)).toBe(dataTb);
    expect(backupSize(p.config)?.dataTb).toBe(dataTb);
    p.config.backup.dataTb = 7;
    expect(backupDataTb(p.config)).toBe(7);
  });

  it('says how full the datastore is', () => {
    expect(datastoreNow(project())).toMatchObject({ usedTb: 2, totalTb: 5 });
    expect(datastoreNow(createDefaultProject())).toBeNull();
  });
});

describe('the rating of the backup', () => {
  it('never gets worse by another copy or by encryption', () => {
    const designs: ProjectConfig[] = [
      createDefaultConfig(),
      ...SAMPLES.slice(0, 3).map((s) => s.build(new Date(0)).config),
      project().config,
    ];
    for (const base of designs)
      for (const running of [false, true])
        for (const pbsPlacement of ['dedicated', 'vm', 'remote'] as const) {
          const score = (offsiteCopy: boolean, encrypt: boolean): number => {
            const c = structuredClone(base);
            if (running) c.meta.running = true;
            Object.assign(c.backup, { solution: 'pbs', pbsPlacement, offsiteCopy, encrypt });
            return evaluate(c).score;
          };
          const none = score(false, false);
          const [copy, key, both] = [score(true, false), score(false, true), score(true, true)];
          for (const one of [copy, key]) {
            expect(one).toBeGreaterThanOrEqual(none);
            expect(both).toBeGreaterThanOrEqual(one);
          }
        }
  });
});
