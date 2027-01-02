// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { OWN_CUSTOMER, type Customer, type Right } from '../lib/rights.ts';
import { hasService, me } from '../lib/service.ts';
import { startFor, type StartValues } from '../model/startValues.ts';

/**
 * Whose the projects are and what whoever is signed in may do with each, as the service said with
 * the last look at the list: rights can change while a page is open. Without the service everything
 * is one's own.
 */
export interface Access {
  customers: (Customer & { right?: Right })[];
  /** By project; one that is missing is only in this browser, so it is one's own. */
  projects: Record<string, { right: Right; customer: string; number?: string; open: string[] }>;
  /** Who else may be there: people have names only then. */
  known: boolean;
  /** What new projects of every customer begin with. */
  start?: StartValues | undefined;
}

let access: Access = { customers: [], projects: {}, known: false };
/** For whom a new project is made, when somebody chose it. */
let chosen: string | null = null;
const listeners = new Set<() => void>();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const getAccess = (): Access => access;
export function setAccess(next: Access) {
  if (same(next, access)) return;
  access = next;
  listeners.forEach((l) => l());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useAccess = (): Access => useSyncExternalStore(subscribe, getAccess);

/** What they may do with a project; one they made here and nobody else has is theirs. */
export const rightOf = (id: string, a: Access = access): Right => a.projects[id]?.right ?? 'edit';

/** What a new project for this customer begins with. */
export const startValuesOf = (customer: string | null, a: Access = access): StartValues =>
  startFor(a.start, a.customers.find((c) => c.id === customer)?.start);

/** Customers for whom they may make a project. */
export const makesFor = (a: Access = access) => a.customers.filter((c) => c.right === 'edit');

/** Whether they may make projects at all: without the service, and before it answers, yes. */
export const mayMake = (a: Access = access): boolean =>
  !hasService || !a.known || me.role === 'admin' || makesFor(a).length > 0;

/** Whether they may make a copy of this project: it stays with the same customer. */
export const mayCopy = (
  id: string,
  a: Access = access,
  customer = a.projects[id]?.customer,
): boolean => {
  return customer ? makesFor(a).some((c) => c.id === customer) : mayMake(a);
};

/**
 * Chooses for whom the next project is made. It counts for the pages where one is made, and is
 * forgotten with them: the next project is no longer about this customer.
 */
export function workFor(customer: string | null) {
  chosen = customer;
}
/** For whom a new project is: as chosen, else as the open one, else the first possible. */
export function customerForNew(
  open: string,
  a: Access = access,
  own = a.projects[open]?.customer,
): string | null {
  const may = makesFor(a).map((c) => c.id);
  return [chosen, own, OWN_CUSTOMER].find((c) => c && may.includes(c)) ?? may[0] ?? null;
}
