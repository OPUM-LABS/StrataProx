// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../src/i18n/messages.ts';
import type { Locale } from '../src/i18n/types.ts';
import { showDay } from '../src/lib/days.ts';
import { endsDue, endState, endText } from '../src/lib/fileEnds.ts';
import { localDay } from '../src/lib/routines.ts';
import type { Customers } from './customers.ts';
import type { FileStore } from './fileStore.ts';
import type { Night } from './nightText.ts';
import type { Projects } from './projects.ts';

/**
 * Adds the contracts and warranties that end to what the projects say at night. One that belongs
 * to a customer and to no project stands under the customer: its `id` is then theirs.
 */
export function withFileEnds(
  nights: readonly Night[],
  { files, customers, projects }: { files: FileStore; customers: Customers; projects: Projects },
  locale: Locale,
  now = new Date(),
): Night[] {
  const today = localDay(now);
  const out = nights.map((n) => ({ ...n, due: [...n.due] }));
  const ids = new Set(projects.ids());
  for (const f of endsDue(files.list(), today)) {
    if (!customers.has(f.customer) || (f.project && !ids.has(f.project))) continue;
    const id = f.project ?? f.customer;
    let night = out.find((n) => n.id === id);
    if (!night) {
      const project = f.project ? projects.nameOf(f.project) : MESSAGES[locale].files.title;
      night = { id, project, problems: [], due: [], stalled: [], ready: [], done: [] };
      out.push(night);
    }
    const day = showDay(f.until!, locale === 'de' ? 'de-CH' : 'en-GB');
    night.due.push({
      // Said again once it is over.
      key: `file:${f.id}:${f.until}:${endState(f, today)}`,
      text: `${f.name} · ${endText(f, today, locale, day)}`,
    });
  }
  return out;
}

/** Whose a report is: of the customer of a project, or of a customer itself. */
export const ofNight =
  (customers: Customers) =>
  (id: string): ReturnType<Customers['ofProject']> =>
    customers.has(id) ? id : customers.ofProject(id);
