// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../../i18n/messages.ts';
import type { Service } from '../../model/schema.ts';
import { startOrder } from '../services.ts';
import { table, text, type Context } from './context.ts';
import type { Block } from './model.ts';

/** `erp-db1 → erp-app`, by the names on the servers. */
export function guestNames({ live, project }: Context, service: Service): string {
  const name = (id: number) =>
    live?.guests.find((g) => g.id === id)?.name ||
    project.guests?.find((g) => g.id === id)?.name ||
    '';
  return service.guests.map((id) => (name(id) ? `${name(id)} (${id})` : String(id))).join(' → ');
}

/** The services in the order they start; `people`: with whom to call. */
export function serviceTable(c: Context, people: boolean): Block[] {
  const all = startOrder(c.project.services ?? []);
  if (all.length === 0) return [];
  const t = MESSAGES[c.locale].engine.report.services;
  const names = new Map(all.map((s) => [s.id, s.name]));
  return [
    text(t.intro),
    table(
      people ? t.headPeople : t.head,
      all.map((s, i) => [
        String(i + 1),
        [{ text: s.name, bold: true }],
        guestNames(c, s) || '–',
        s.needs.map((id) => names.get(id)).filter(Boolean).join(', ') || '–', // prettier-ignore
        // Room to write it in by hand.
        ...(people ? [s.contact || '\u00a0'] : []),
      ]),
    ),
  ];
}
