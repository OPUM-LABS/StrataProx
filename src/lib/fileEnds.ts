// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { FILE_WARN, type FileInfo } from './fileTypes.ts';

/** Contracts and warranties that end: when to think of it, and what to say. Pure. */

export type EndState = 'ended' | 'soon' | 'later';
type Ending = Pick<FileInfo, 'id' | 'name' | 'until' | 'warn' | 'settled' | 'removed'>;

/** Has a day it ends on that nobody has dealt with. */
export const hasEnd = (f: Ending): boolean => !!f.until && !f.settled && !f.removed;

/** The day from which on it is a task. */
export function remindOn({ until, warn = FILE_WARN }: Pick<Ending, 'until' | 'warn'>): string {
  const day = new Date(`${until}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - warn);
  return day.toISOString().slice(0, 10);
}

export const endState = (f: Ending, today: string): EndState =>
  f.until! < today ? 'ended' : remindOn(f) <= today ? 'soon' : 'later';

/** Those that need somebody now, the first one to end first. */
export const endsDue = <T extends Ending>(files: readonly T[], today: string): T[] =>
  byEnd(files.filter((f) => hasEnd(f) && endState(f, today) !== 'later'));
export const byEnd = <T extends Ending>(files: readonly T[]): T[] =>
  [...files].sort((a, b) => a.until!.localeCompare(b.until!));

export const endText = (f: Ending, today: string, locale: Locale, day: string): string =>
  MESSAGES[locale].files.ends[endState(f, today) === 'ended' ? 'ended' : 'on'](day);
