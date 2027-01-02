// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { keyLabel } from '../engine/whatChanged.ts';
import type { Messages } from '../i18n/messages.ts';
import { csvFile } from './csv.ts';
import { kindOf, type JournalEntry, type JournalKind } from './journalEvents.ts';
import { FIRST_USER, type DeployStep, type RoundStep } from './serviceTypes.ts';

/** The log of who did what, as the page and its table say it. Pure. */

/** So many settings are named before “and 5 more”. */
const NAMED = 6;

/** What happened, in one sentence. */
export function entryText(e: JournalEntry, t: Messages): string {
  const say = (t.journal.events as Record<string, (a: string, d: string) => string>)[e.event];
  // One of a newer version.
  if (!say) return e.event;
  // What it was about left with the customer.
  const lost = e.gone ? '…' : '';
  const about = e.about ?? e.projectName ?? lost;
  if (e.event === 'script') {
    const step = t.service.activity.steps[e.detail as DeployStep] ?? e.detail ?? lost;
    return say(about, e.dry ? `${step} (${t.journal.dry})` : step);
  }
  if (e.event === 'roundStep') {
    const step = (e.detail ?? '').split('.').at(-1) as RoundStep;
    return say(about, t.journal.steps[step] ?? (step || lost));
  }
  return say(about, e.detail ?? lost);
}

/** More about it: the settings that were changed, or the rights that were given; '' = nothing. */
export function entryMore(e: JournalEntry, t: Messages, all = false): string {
  const j = t.journal;
  if (e.role === 'admin') return t.service.access.users.roles.admin.title;
  if (e.rights) {
    const levels = t.service.access.users.rights.levels;
    return e.rights.length === 0
      ? j.noRights
      : e.rights
          .map((r) => {
            const own =
              r.customer === 'own' && r.name === 'own' ? t.projects.customers.own : r.name;
            return `${own || j.all}: ${levels[r.right]}`;
          })
          .join(' · ');
  }
  if (!e.keys) return '';
  const names = [...new Set(e.keys.map((k) => keyLabel(k, t)))];
  const left = names.length - NAMED;
  return all || left <= 0 ? names.join(', ') : `${names.slice(0, NAMED).join(', ')}, ${j.more(left)}`; // prettier-ignore
}

export const whoOf = (user: string, first: string, t: Messages): string =>
  !user ? t.journal.nobody : user === FIRST_USER ? first || user : user;

/** `customer` '' = without one that has a name. */
export const customerOf = (e: JournalEntry, t: Messages): string =>
  e.gone ? t.journal.gone : (e.customerName ?? '');

export interface JournalChoice {
  /** null = all of them; `user` '' = nobody was signed in. */
  user: string | null;
  customer: string | null;
  kind: JournalKind | null;
  refused: boolean;
  text: string;
}
export const EVERYTHING: JournalChoice = {
  ...{ user: null, customer: null, kind: null, refused: false, text: '' },
};

export function chosen(
  entries: readonly JournalEntry[],
  c: JournalChoice,
  first: string,
  t: Messages,
): JournalEntry[] {
  const words = c.text.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (c.user !== null && e.user !== c.user) return false;
    if (c.customer !== null && e.customer !== c.customer) return false;
    if (c.kind && kindOf(e.event) !== c.kind) return false;
    if (c.refused && !e.refused) return false;
    if (words.length === 0) return true;
    const all = [
      ...[entryText(e, t), entryMore(e, t, true), whoOf(e.user, first, t), e.user],
      ...[customerOf(e, t), e.projectName, e.address, e.browser],
    ]
      .join(' ')
      .toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

/** `2026-12-25 14:05:09` by the clock of the reader: a spreadsheet can sort it. */
export function stamp(at: string): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; // prettier-ignore
}

export function journalCsv(entries: readonly JournalEntry[], first: string, t: Messages): string {
  const j = t.journal;
  return csvFile(
    j.csv,
    entries.map((e) => [
      ...[stamp(e.at), e.until ? stamp(e.until) : '', e.count ?? 1, whoOf(e.user, first, t)],
      [entryText(e, t), entryMore(e, t, true)].filter(Boolean).join(': '),
      ...[e.refused ? j.yes : '', customerOf(e, t), e.projectName ?? '', e.address, e.browser],
    ]),
  );
}
