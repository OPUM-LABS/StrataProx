// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
/** The prune of Proxmox Backup Server (`mark_selections` in pbs-datastore/src/prune.rs). */
function pruned(list: Date[], r: Retention): Date[] {
  const week = (d: Date) => {
    const t = new Date(d);
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const start = Date.UTC(t.getUTCFullYear(), 0, 1);
    return `${t.getUTCFullYear()}-${Math.ceil(((t.getTime() - start) / 86_400_000 + 1) / 7)}`;
  };
  const period: Record<keyof Retention, (d: Date) => string> = {
    last: (d) => d.toISOString(),
    daily: (d) => d.toISOString().slice(0, 10),
    weekly: week,
    monthly: (d) => d.toISOString().slice(0, 7),
    yearly: (d) => d.toISOString().slice(0, 4),
  };
  const kept = new Set<Date>();
  const gone = new Set<Date>();
  for (const level of ['last', 'daily', 'weekly', 'monthly', 'yearly'] as const) {
    const covered = new Set([...kept].map(period[level]));
    const taken = new Set<string>();
    if (r[level] === 0) continue;
    for (const d of list) {
      const id = period[level](d);
      if (kept.has(d) || gone.has(d) || covered.has(id)) continue;
      if (taken.has(id)) gone.add(d);
      else {
        if (taken.size >= r[level]) break;
        taken.add(id);
        kept.add(d);
      }
    }
  }
  return list.filter((d) => kept.has(d));
}
const step = (c: ProjectConfig, id: string) =>
  generateChecklist(c, planNetwork(c)).find((s) => s.id === id);

describe('retention span', () => {
  it('counts backups kept and how far back they reach', () => {
    expect(retentionSpan(keep({ daily: 7 }))).toEqual({ points: 7, days: 6, most: 6 });
    // The levels add up: the weeklies come after the dailies.
    expect(retentionSpan(keep({ daily: 14, weekly: 4 }))).toEqual({
      points: 18,
      days: 35,
      most: 41,
    });
    // Its yearly one can be the last day of the year before, or nearly a year older.
    expect(retentionSpan(DEFAULT_RETENTION)).toMatchObject({ points: 25 });
    expect(retentionSpan(keep({ last: 3, daily: 13 }))).toMatchObject({ points: 16, days: 15 });
    expect(retentionSpan(keep({}))).toEqual({ points: 0, days: 0, most: 0 });
  });

  it('is what Proxmox Backup Server keeps, over four years of daily backups', () => {
    for (const r of [
      DEFAULT_RETENTION,
      keep({ daily: 7, weekly: 4 }),
      keep({ last: 3, daily: 7, monthly: 3 }),
    ]) {
      // prettier-ignore
      const { points, days, most } = retentionSpan(r);
      let list: Date[] = [];
      for (let i = 0; i < 365 * 4; i++) {
        const now = new Date(Date.UTC(2022, 0, 1, 21) + i * 86_400_000);
        list = pruned([now, ...list], r);
        if (i < 365 * 3) continue;
        expect(list).toHaveLength(points);
        const back = (list[0]!.getTime() - list.at(-1)!.getTime()) / 86_400_000;
        expect(back).toBeGreaterThanOrEqual(days);
        // The one kept of a month can be the last Sunday in it.
        expect(back).toBeLessThanOrEqual(most + 7);
      }
    }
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
    // 7 dailies + 4 weeklies after them: 4 × (1 − 0.98^7) = 4 × 0.131874.
    const s = backupSize(
      withBackup({ dataTb: 10, changeRatePct: 2, retention: keep({ daily: 7, weekly: 4 }) }),
    )!;
    expect(s.storedTb).toBeCloseTo(10 * (1 + 6 * 0.02 + 4 * (1 - 0.98 ** 7)), 6);
    expect(s.storedTb).toBeCloseTo(16.475, 2);
  });

  it('the default retention on 10 TB at 2 %', () => {
    // 13 × 0.02 + 4 × 0.131874 + 6 × 0.454516 + 0.99937 = 0.26 + 0.527496 + 2.727096 + 0.99937.
    const s = backupSize(withBackup({ dataTb: 10, changeRatePct: 2 }))!;
    expect(s.storedTb).toBeCloseTo(55.14, 2);
    expect(s.diskTb).toBeCloseTo(68.92, 2);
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
    expect(step(withBackup({ dataTb: 10 }), 'backup.pbs-install')!.detail).toContain('about 69 TB');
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
    // Default retention on 10 TB: at most 55 TB stored and 69 TB planned, usually 29 TB.
    const at = (disk: number) =>
      evaluate(withBackup({ dataTb: 10, pbsDiskTb: disk })).findings.find(
        (f) => f.ruleId === 'backup.datastore-size',
      )?.severity;
    expect(at(0)).toBeUndefined();
    expect(at(70)).toBeUndefined();
    // What is only possible is worth a line; what is likely is a warning.
    expect(at(60)).toBe('info');
    expect(at(25)).toBe('warning');
    expect(at(20)).toBe('critical');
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
