// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { slowAgain } from './cephNumbers.ts';
import { storageTrends, type DaySummary, type Trend, type TrendPoint } from './readHistory.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * When something will be full if it goes on as in the last weeks. The middle one of all the
 * slopes between two days counts, so one large copy or a night of clearing out does not turn it
 * around. Without a clear direction there is no date. Pure.
 */

const DAY_MS = 86_400_000;
/** Further back it was another cluster. */
const WINDOW_DAYS = 90;
const MIN_SPAN_DAYS = 14;
const MIN_POINTS = 7;
/** So many of the slopes have to go up; else it only wavers. */
const CLEAR = 0.65;
/** Beyond, a date says nothing. */
const FAR_DAYS = 730;
/** So early somebody has to know: time to order and to install disks. */
export const WARN_DAYS = 60;

const at = (p: TrendPoint) => Date.parse(p.day) / DAY_MS;

/** Days until the value reaches 100 %; null when there is no clear growth. */
export function daysUntilFull(all: readonly TrendPoint[], minSpan = MIN_SPAN_DAYS): number | null {
  const last = all.at(-1);
  if (!last) return null;
  const points = all.filter((p) => at(last) - at(p) <= WINDOW_DAYS);
  if (points.length < MIN_POINTS || at(last) - at(points[0]!) < minSpan) return null;
  if (last.value >= 100) return 0;
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i++)
    for (let k = i + 1; k < points.length; k++) {
      const days = at(points[k]!) - at(points[i]!);
      // Neighbouring days say little about a trend.
      if (days >= 3) slopes.push((points[k]!.value - points[i]!.value) / days);
    }
  if (slopes.length === 0) return null;
  slopes.sort((a, b) => a - b);
  if (slopes.filter((s) => s > 0).length < slopes.length * CLEAR) return null;
  const slope = slopes[Math.floor(slopes.length / 2)]!;
  if (slope <= 0) return null;
  const days = Math.floor((100 - last.value) / slope);
  return days <= FAR_DAYS ? days : null;
}

/** An SSD tells its wear in whole percent, so it takes longer to see where it goes. */
export const daysUntilWorn = (t: Trend): number | null => daysUntilFull(t.points, 45);

/** “in 12 days”, “in about 4 months”: no more precise than it is. */
export function inDays(days: number, locale: Locale): string {
  const t = MESSAGES[locale].engine.forecast;
  if (days < 1) return t.now;
  if (days < 45) return t.days(days);
  return t.months(Math.round(days / 30.4));
}

/** The storages that will be full soon, the first one first, and disks of Ceph that stay slow. */
export function forecastLines(days: DaySummary[], locale: Locale): CheckLine[] {
  const t = MESSAGES[locale].engine.forecast;
  const slow = slowAgain(days).map((o) => ({
    state: 'fail' as const,
    help: 'osdSlow' as const,
    key: `slow:osd.${o.id}`,
    text: t.slowDisk(`osd.${o.id}`, o.host, o.slow, o.reads),
  }));
  const full = storageTrends(days)
    .flatMap((trend) => {
      const left = daysUntilFull(trend.points);
      // Storages that are gone keep their old points.
      const current = trend.points.at(-1)?.day === days.at(-1)?.day;
      return current && left !== null && left <= WARN_DAYS ? [{ trend, left }] : [];
    })
    .sort((a, b) => a.left - b.left)
    .map(({ trend, left }) => ({
      state: 'fail' as const,
      help: 'filling' as const,
      key: `forecast:${trend.key}`,
      text: t.full([trend.host, trend.name].filter(Boolean).join(' '), Math.round(trend.points.at(-1)!.value), inDays(left, locale)), // prettier-ignore
    }));
  return [...slow, ...full];
}
