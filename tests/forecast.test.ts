// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { daysUntilFull, forecastLines, inDays } from '../src/engine/forecast.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import type { DaySummary } from '../src/engine/readHistory.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';

const START = Date.parse('2026-09-01');
const day = (i: number) => new Date(START + i * 86_400_000).toISOString().slice(0, 10);
const points = (n: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({ day: day(i), value: value(i) }));

describe('when something is full', () => {
  it('goes by the steady growth', () => {
    expect(daysUntilFull(points(30, (i) => 50 + i * 0.5))).toBe(71);
    expect(daysUntilFull(points(30, () => 100))).toBe(0);
  });

  it('is not turned around by one large copy, nor by clearing out one night', () => {
    const jump = daysUntilFull(points(40, (i) => 40 + i * 0.5 + (i > 36 ? 15 : 0)))!;
    // From where it is now, at the rate it always had.
    expect(jump).toBeGreaterThan(40);
    expect(jump).toBeLessThan(60);
    const dip = daysUntilFull(points(40, (i) => 60 + i * 0.5 - (i === 20 ? 30 : 0)))!;
    expect(dip).toBeGreaterThan(35);
    expect(dip).toBeLessThan(45);
  });

  it('has no date without a clear direction, enough days or a near end', () => {
    expect(daysUntilFull([])).toBeNull();
    expect(daysUntilFull(points(6, (i) => 50 + i * 5))).toBeNull();
    expect(daysUntilFull(points(12, (i) => 50 + i))).toBeNull();
    expect(daysUntilFull(points(60, (i) => 70 + 5 * Math.sin(i)))).toBeNull();
    expect(daysUntilFull(points(60, () => 90))).toBeNull();
    expect(daysUntilFull(points(60, (i) => 90 - i * 0.2))).toBeNull();
    expect(daysUntilFull(points(60, (i) => 10 + i * 0.01))).toBeNull();
  });

  it('forgets what was long ago', () => {
    // It shrank for months and grows since eight weeks.
    const turned = points(200, (i) => (i < 140 ? 90 - i * 0.3 : 48 + (i - 140) * 0.6));
    expect(daysUntilFull(turned)).not.toBeNull();
  });

  it('is no more precise than it is', () => {
    expect(inDays(0, 'en')).toBe('now');
    expect(inDays(1, 'en')).toBe('in 1 day');
    expect(inDays(30, 'de')).toBe('in 30 Tagen');
    expect(inDays(125, 'en')).toBe('in about 4 months');
  });
});

const nights = (used: (i: number) => number, n = 30): DaySummary[] =>
  Array.from({ length: n }, (_, i) => ({
    ...{ day: day(i), at: `${day(i)}T02:30:00Z`, hosts: [], disks: [], guests: [] },
    storages: ['pve1', 'pve2'].flatMap((host) => [
      { host, id: 'ceph', type: 'rbd', usedBytes: used(i), totalBytes: 100 },
      { host, id: 'local', type: 'dir', usedBytes: 20, totalBytes: 100 },
    ]),
  }));

describe('the warning', () => {
  it('comes once for a shared storage, and only in time', () => {
    expect(
      forecastLines(
        nights((i) => 60 + i),
        'en',
      ).map((l) => l.text),
    ).toEqual(['ceph is 89 % full, and completely in 11 days if it goes on like this.']);
    expect(
      forecastLines(
        nights((i) => 40 + i * 0.3),
        'en',
      ),
    ).toEqual([]);
    expect(forecastLines([], 'en')).toEqual([]);
  });

  it('forgets a storage that is gone', () => {
    const days = nights((i) => 60 + i);
    days.at(-1)!.storages = [];
    expect(forecastLines(days, 'en')).toEqual([]);
  });

  it('is in the nightly email', () => {
    const raw = fakeCluster();
    for (const s of raw) s.collectedAt = '2026-09-30T02:30:00Z';
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const at = new Date('2026-09-30T03:00:00Z');
    const report = (days?: DaySummary[]) =>
      nightReport(r.project, at, 'en', (d) => d, days).problems.map((p) => p.key);
    expect(report(nights((i) => 60 + i))).toContain('forecast:ceph');
    expect(report()).not.toContain('forecast:ceph');
  });
});
