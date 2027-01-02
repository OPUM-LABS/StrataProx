// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import { hasAny, OWN_CUSTOMER, type Rights } from './rights.ts';
import type { CustomerState, UserRole } from './serviceTypes.ts';

/** What a customer is called; the own one has a name only when somebody gave it one. */
export const customerName = (c: { id: string; name: string }, t: Messages): string =>
  c.name || (c.id === OWN_CUSTOMER ? t.projects.customers.own : c.id);

/** The same with the number in front, where one is chosen from a list. */
export const customerLabel = (
  c: { id: string; name: string; number?: string | undefined },
  t: Messages,
): string => [c.number, customerName(c, t)].filter(Boolean).join(' · ');

/** What somebody may do, in one line. Pure. */
export function rightsText(
  role: UserRole,
  rights: Rights,
  customers: readonly Pick<CustomerState, 'id' | 'name' | 'projects'>[],
  t: Messages,
): string {
  const r = t.service.access.users.rights;
  if (role === 'admin') return t.service.access.users.roles.admin.title;
  if (!hasAny(rights)) return r.nothing;
  const named = customers.flatMap((c) => {
    const given = rights.customers?.[c.id];
    return given ? [`${customerName(c, t)}: ${r.levels[given]}`] : [];
  });
  const projects = customers.flatMap((c) =>
    c.projects.flatMap((p) => {
      const given = rights.projects?.[p.id];
      return given ? [`${p.name}: ${r.levels[given]}`] : [];
    }),
  );
  return [...(rights.all ? [`${r.all}: ${r.levels[rights.all]}`] : []), ...named, ...projects].join(
    ' · ',
  );
}
