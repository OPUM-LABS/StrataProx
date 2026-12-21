import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { backupSize, keepOptions, retentionSpan } from '../src/engine/backupSize.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { DEFAULT_RETENTION, ProjectConfigSchema } from '../src/model/schema.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { ProjectConfig, Retention } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const keep = (r: Partial<Retention>): Retention => ({
  last: 0,
  daily: 0,
  weekly: 0,
  monthly: 0,
  yearly: 0,
  ...r,
});
const withBackup = (b: Partial<ProjectConfig['backup']>) => {
  const c = cleanConfig();
  c.backup = { ...c.backup, ...b };
  return c;
};
const step = (c: ProjectConfig, id: string) =>
  generateChecklist(c, planNetwork(c)).find((s) => s.id === id);

describe('retention span', () => {
  it('counts backups kept and how far back they reach', () => {
    expect(retentionSpan(keep({ daily: 7 }))).toEqual({ points: 7, days: 7 });
    // 14 dailies already cover two weeks: 2 of the 4 weeklies are new.
    expect(retentionSpan(keep({ daily: 14, weekly: 4 }))).toEqual({ points: 16, days: 28 });
    // The default: 14 + 2 weekly + 5 monthly (one month is covered) + 0 yearly (covered).
    expect(retentionSpan(DEFAULT_RETENTION)).toEqual({ points: 21, days: 365 });
    expect(retentionSpan(keep({ last: 3 }))).toEqual({ points: 3, days: 3 });
    expect(retentionSpan(keep({}))).toEqual({ points: 0, days: 0 });
  });
});

describe('datastore size (hand-worked)', () => {
  it('7 dailies of 10 TB at 2 %: the full copy plus 6 days of change', () => {
    // 10 × (1 + 6 × 0.02) = 11.2 TB; ÷ 0.8 = 14 TB.
    const s = backupSize(
      withBackup({ dataTb: 10, changeRatePct: 2, retention: keep({ daily: 7 }) }),
    )!;
    expect(s.storedTb).toBeCloseTo(11.2, 6);
    expect(s.diskTb).toBeCloseTo(14, 6);
  });

  it('weeklies add the change of a week, not seven days of it', () => {
    // 7 dailies (span 7) + 4 weeklies of which 1 is covered: 3 × (1 − 0.98^7) = 3 × 0.131874.
    const s = backupSize(
      withBackup({ dataTb: 10, changeRatePct: 2, retention: keep({ daily: 7, weekly: 4 }) }),
    )!;
    expect(s.storedTb).toBeCloseTo(10 * (1 + 6 * 0.02 + 3 * (1 - 0.98 ** 7)), 6);
    expect(s.storedTb).toBeCloseTo(15.156, 2);
  });

  it('the default retention on 10 TB at 2 %', () => {
    // 13 × 0.02 + 2 × 0.131874 + 5 × 0.454516 = 0.26 + 0.263748 + 2.272581 = 2.796329.
    const s = backupSize(withBackup({ dataTb: 10, changeRatePct: 2 }))!;
    expect(s.storedTb).toBeCloseTo(37.963, 2);
    expect(s.diskTb).toBeCloseTo(47.454, 2);
  });

  it('a change never counts more than the data itself', () => {
    const s = backupSize(
      withBackup({ dataTb: 1, changeRatePct: 50, retention: keep({ yearly: 3 }) }),
    )!;
    expect(s.storedTb).toBeLessThanOrEqual(3);
    expect(s.storedTb).toBeCloseTo(3, 6);
  });

  it('falls back to Ceph’s planned data, and is unknown without data or retention', () => {
    const c = withBackup({ dataTb: 0 });
    c.storage.ceph.plannedDataTb = 5;
    expect(backupSize(c)!.dataTb).toBe(5);
    c.storage.ceph.plannedDataTb = 0;
    expect(backupSize(c)).toBeNull();
    expect(backupSize(withBackup({ dataTb: 5, retention: keep({}) }))).toBeNull();
  });
});

describe('generated backup steps', () => {
  it('prunes with the planned retention on the PBS and on the offsite copy', () => {
    expect(keepOptions(DEFAULT_RETENTION)).toBe(
      '--keep-daily 14 --keep-weekly 4 --keep-monthly 6 --keep-yearly 1',
    );
    const c = withBackup({ retention: keep({ last: 2, daily: 7 }), offsiteCopy: true });
    expect(step(c, 'backup.pbs-maintenance')!.commands).toContain(
      "prune-job create keep --store store1 --schedule '02:00' --keep-last 2 --keep-daily 7",
    );
    expect(step(c, 'backup.offsite')!.commands).toContain('--keep-last 2 --keep-daily 7');
    expect(step(c, 'backup.offsite')!.commands).toContain('DatastoreReader');
  });

  it('creates the job at the planned time, and encrypts when asked', () => {
    const c = withBackup({ schedule: 'mon..fri 22:30' });
    expect(step(c, 'backup.job')!.commands).toContain(
      "pvesh create /cluster/backup --schedule 'mon..fri 22:30' --storage pbs1 --all 1 --mode snapshot",
    );
    expect(step(c, 'backup.encryption')!.commands).toContain('--encryption-key autogen');
    expect(step(withBackup({ encrypt: false }), 'backup.encryption')).toBeUndefined();
    const order = generateChecklist(c, planNetwork(c)).map((s) => s.id);
    expect(order.indexOf('backup.encryption')).toBeLessThan(order.indexOf('backup.job'));
  });

  it('puts the estimate into the install step', () => {
    expect(step(withBackup({ dataTb: 10 }), 'backup.pbs-install')!.detail).toContain('about 47 TB');
    expect(step(withBackup({ dataTb: 0 }), 'backup.pbs-install')!.detail).toContain(
      'in the design',
    );
  });

  it('has no PBS steps for Veeam alone', () => {
    const c = withBackup({ solution: 'veeam' });
    expect(step(c, 'backup.job')).toBeUndefined();
    expect(step(c, 'backup.pbs-maintenance')).toBeUndefined();
  });
});

describe('backup rules', () => {
  const ids = (c: ProjectConfig) => evaluate(c).findings.map((f) => [f.ruleId, f.severity]);

  it('flags a retention under a month, and one that never prunes', () => {
    expect(ids(withBackup({ retention: keep({ daily: 14 }) }))).toContainEqual([
      'backup.short-retention',
      'warning',
    ]);
    const all = evaluate(withBackup({ retention: keep({}) })).findings.find(
      (f) => f.ruleId === 'backup.short-retention',
    );
    expect(all?.title).toBe('Nothing is ever pruned');
    expect(ids(withBackup({}))).not.toContainEqual(['backup.short-retention', 'warning']);
  });

  it('compares the estimate with the datastore when its size is given', () => {
    // Default retention on 10 TB: 38 TB stored, 47.5 TB planned.
    const at = (disk: number) =>
      evaluate(withBackup({ dataTb: 10, pbsDiskTb: disk })).findings.find(
        (f) => f.ruleId === 'backup.datastore-size',
      )?.severity;
    expect(at(0)).toBeUndefined();
    expect(at(50)).toBeUndefined();
    expect(at(40)).toBe('warning');
    expect(at(30)).toBe('critical');
  });

  it('still flags a missing offsite copy', () => {
    expect(ids(withBackup({ offsiteCopy: false }))).toContainEqual([
      'backup.no-offsite',
      'warning',
    ]);
  });

  it('older projects load with the default schedule and retention', () => {
    const old = structuredClone(createDefaultConfig()) as unknown as {
      backup: Record<string, unknown>;
    };
    for (const k of ['schedule', 'retention', 'encrypt', 'dataTb', 'changeRatePct', 'pbsDiskTb'])
      delete old.backup[k];
    const b = ProjectConfigSchema.parse(old).backup;
    expect(b.schedule).toBe('21:00');
    expect(b.retention).toEqual(DEFAULT_RETENTION);
    expect(b.encrypt).toBe(true);
  });
});
