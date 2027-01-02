// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../i18n/dates.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { LiveGuest } from '../model/serverFacts.ts';
import type { MemoryFull } from './guestSizing.ts';
import type { GuestKills } from './swapState.ts';

/** When the memory of a guest was full and what was killed for it, in words. Pure. */

export const timeOf = (at: string, locale: Locale) =>
  new Date(at).toLocaleString(TEXT_DATES[locale], { dateStyle: 'medium', timeStyle: 'short' });

export function memoryText(full: MemoryFull, guest: LiveGuest, locale: Locale): string {
  const M = MESSAGES[locale];
  const t = M.guests.list.gaps;
  if (full.days === null || !full.at) return t.ramOnceUndated;
  const num = (n: number) => M.common.num(String(Math.round(n * 10) / 10));
  const when = full.days > 1 ? t.ramFullDays(full.days, timeOf(full.at, locale)) : t.ramFullOnce(timeOf(full.at, locale)); // prettier-ignore
  const since = full.sinceGb === undefined ? '' : ` ${t.ramSince(num(full.sinceGb), num(guest.memoryGb))}`; // prettier-ignore
  return `${when}${since}${full.needsMore ? ` ${t.ramMore}` : ''}`;
}

export function killedText({ count, last, logged }: GuestKills, locale: Locale): string {
  const t = MESSAGES[locale].guests.list.gaps;
  if (!last) return logged ? `${t.killed(count)} ${t.killedNoLog}` : t.killed(count);
  const text = t.killedLast(count, last.process, timeOf(last.at, locale));
  return last.limit === 'guest' ? text : `${text} ${t.killedBy[last.limit]}`;
}
