// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StartValues } from '../model/startValues.ts';
import type { CustomerFit } from './customerFit.ts';

/**
 * What someone who is no administrator may do (service/scope.ts checks it with every request). It is
 * given per customer and counts for all their projects and connections; a single project can be an
 * exception, in both directions. Pure.
 */

export const RIGHTS = ['view', 'edit'] as const;
export type Right = (typeof RIGHTS)[number];
/** `none` takes away what the customer, or “all”, would give. */
export type Given = Right | 'none';

export interface Rights {
  /** For every customer, those of the future among them; missing = for none by itself. */
  all?: Right;
  /** By customer. */
  customers?: Record<string, Given>;
  /** By project: the exceptions. */
  projects?: Record<string, Given>;
  /**
   * Somebody of the own team: also sees who did what and the notes among colleagues. An editor
   * always does, as they work with them.
   */
  team?: boolean;
}

/** The customer everything belongs to that nobody has given to another one. */
export const OWN_CUSTOMER = 'own';

export interface Customer {
  id: string;
  /** '' = the own one, as long as nobody named it. */
  name: string;
  /** Theirs alone (ownNumbers.ts); missing = from a StrataProx without numbers. */
  number?: string | undefined;
  /** Names the version of their logo; missing = there is none. */
  logo?: string | undefined;
  /** How their clusters get along. */
  fit?: CustomerFit | undefined;
  /** What their new projects begin with, where that is not as for all. */
  start?: StartValues | undefined;
}

const right = (g: Given | undefined, otherwise: Right | null): Right | null =>
  g === undefined ? otherwise : g === 'none' ? null : g;

export const customerRight = (r: Rights, customer: string): Right | null =>
  right(r.customers?.[customer], r.all ?? null);

export const projectRight = (r: Rights, project: string, customer: string): Right | null =>
  right(r.projects?.[project], customerRight(r, customer));

export const better = (a: Right | null, b: Right | null): Right | null =>
  a === 'edit' || b === 'edit' ? 'edit' : (a ?? b);

/** Whether they give anything at all. */
export const hasAny = (r: Rights): boolean =>
  r.all !== undefined ||
  [...Object.values(r.customers ?? {}), ...Object.values(r.projects ?? {})].some(
    (g) => g !== 'none',
  );

/**
 * Rights as short as they can be: an exception that changes nothing goes, so that what is copied
 * or shown says only what counts.
 */
export function tidy(r: Rights, customerOf: (project: string) => string): Rights {
  const customers = Object.fromEntries(
    Object.entries(r.customers ?? {}).filter(([, g]) => right(g, null) !== (r.all ?? null)),
  );
  const base: Rights = { ...(r.all && { all: r.all }), customers };
  const projects = Object.fromEntries(
    Object.entries(r.projects ?? {}).filter(
      ([id, g]) => right(g, null) !== customerRight(base, customerOf(id)),
    ),
  );
  return {
    ...(r.all && { all: r.all }),
    ...(Object.keys(customers).length > 0 && { customers }),
    ...(Object.keys(projects).length > 0 && { projects }),
    ...(r.team && { team: true }),
  };
}

const KEY = /^[0-9a-z-]{1,40}$/;
const isGiven = (g: unknown): g is Given => g === 'view' || g === 'edit' || g === 'none';

/** Rights as they were sent or stored; null when they are none. */
export function parseRights(value: unknown): Rights | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const list = (given: unknown): Record<string, Given> | null => {
    if (given === undefined) return {};
    if (!given || typeof given !== 'object' || Array.isArray(given)) return null;
    const all = Object.entries(given);
    if (all.length > 1000 || !all.every(([k, g]) => KEY.test(k) && isGiven(g))) return null;
    return Object.fromEntries(all) as Record<string, Given>;
  };
  const [customers, projects] = [list(v.customers), list(v.projects)];
  if (!customers || !projects) return null;
  if (v.all !== undefined && v.all !== 'view' && v.all !== 'edit') return null;
  if (v.team !== undefined && typeof v.team !== 'boolean') return null;
  return {
    ...(v.all && { all: v.all as Right }),
    ...(Object.keys(customers).length > 0 && { customers }),
    ...(Object.keys(projects).length > 0 && { projects }),
    ...(v.team === true && { team: true }),
  };
}

/** The same rights, whatever the order they stand in. */
export function sameRights(a: Rights, b: Rights): boolean {
  const flat = (r: Rights) =>
    JSON.stringify([
      r.all ?? '',
      r.team === true,
      ...[r.customers, r.projects].map((x) => Object.entries(x ?? {}).sort()),
    ]);
  return flat(a) === flat(b);
}
