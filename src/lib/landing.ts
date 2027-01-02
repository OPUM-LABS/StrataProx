// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { OWN_CUSTOMER, type Customer } from './rights.ts';
import type { Route } from './routes.ts';

/** The page of somebody who opens StrataProx without the address of one. Pure. */
export function landingPage(p: {
  /** Nobody has put anything into a project yet. */
  first: boolean;
  /** As on the page “Customers” (`countedCustomers`). */
  customers: number;
  /** Without the states kept from before a change. */
  projects: readonly string[];
  /** The open project, and where it opens. */
  open: { id: string; home: Route };
}): Route {
  // Whoever looks after several wants to know first who needs them.
  if (p.customers > 1) return { view: 'customers' };
  if (p.first) return { view: 'start' };
  return p.projects.length === 1 && p.projects[0] === p.open.id
    ? p.open.home
    : { view: 'projects' };
}

/** The customers there are to look at: the own one only once it has a name or a project. */
export const countedCustomers = <C extends Customer>(
  all: readonly C[],
  hasProjects: (id: string) => boolean,
): C[] =>
  all.length === 1
    ? [...all]
    : all.filter((c) => c.id !== OWN_CUSTOMER || c.name !== '' || hasProjects(c.id));
