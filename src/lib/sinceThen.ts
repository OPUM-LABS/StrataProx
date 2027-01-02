// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readCollectorFile } from '../engine/collector.ts';
import { forecastLines } from '../engine/forecast.ts';
import { applyRead } from '../engine/applyRead.ts';
import { type DaySummary } from '../engine/readHistory.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';
import { operationOf, problemsOf } from './operation.ts';
import { localDay } from './routines.ts';

/**
 * What is new since the day before: the kept read of that day is looked at with the same rules as
 * the newest one. What was wrong then already is known; the rest comes first in the morning. Pure.
 */

/** The same as long as it is the same matter, whatever its text counts. */
const matterOf = (l: CheckLine): string => l.key ?? l.text;

/** The last kept day before the one of the newest read; null = there is none to compare with. */
export function dayBefore(days: readonly DaySummary[], readAt: string): string | null {
  if (!readAt) return null;
  const day = localDay(new Date(readAt));
  return days.findLast((d) => d.day < day)?.day ?? null;
}

/** What was wrong on an earlier day; null = its read tells nothing about this cluster. */
export function mattersThen(
  project: ProjectData,
  /** The read of that day, as the collector printed it. */
  text: string,
  day: string,
  days: readonly DaySummary[],
  locale: Locale,
): ReadonlySet<string> | null {
  const at = Math.max(0, ...readCollectorFile(text).flatMap(({ parse }) => parse.ok ? [Date.parse(parse.value.collectedAt) || 0] : [])); // prettier-ignore
  if (at === 0) return null;
  const then = operationOf(applyRead(project, text) ?? project, at, locale);
  const nights = forecastLines(days.filter((d) => d.day <= day), locale); // prettier-ignore
  return new Set([...problemsOf(then), ...nights].map(matterOf));
}

/** The lines with a mark on what was not there then, which comes first. */
export function withFresh(
  lines: readonly CheckLine[],
  then: ReadonlySet<string> | null,
): CheckLine[] {
  if (!then) return [...lines];
  const marked = lines.map((l) => (then.has(matterOf(l)) ? l : { ...l, fresh: true as const }));
  return [...marked.filter((l) => l.fresh), ...marked.filter((l) => !l.fresh)];
}
