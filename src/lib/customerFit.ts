// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { OWN_CUSTOMER } from './rights.ts';

/**
 * What is kept with a customer about how their clusters get along (engine/clusterFit.ts): which
 * projects are compared, how the clusters are connected, and what somebody accepted. It stands with
 * the customer, not in the projects, as it is about several of them. Pure.
 */

/** No way between them; a line or VPN, so their networks are routed; on the same switches. */
export const FIT_LINKS = ['none', 'line', 'lan'] as const;
export type FitLink = (typeof FIT_LINKS)[number];

export interface CustomerFit {
  /** By project, where somebody said so; missing = as `isCompared` has it. */
  projects?: Record<string, boolean>;
  /** Missing = nobody said yet. */
  link?: FitLink;
  /** By key of a finding; it counts as long as the finding says the same (`print`). */
  accepted?: Record<string, { print: string; by: string; at: string }>;
  /** Not everything is compared for whoever asks: they may not see all of the projects. */
  partial?: true;
}

/** Projects of a customer belong together; one's own are often tests, so somebody says which. */
export const isCompared = (fit: CustomerFit | undefined, customer: string, project: string) =>
  fit?.projects?.[project] ?? customer !== OWN_CUSTOMER;

/** One thing somebody says about it. */
export interface FitChange {
  projects?: Record<string, boolean>;
  link?: FitLink;
  /** `print: null` = no longer accepted. */
  accept?: { key: string; print: string | null };
}

const PROJECT = /^[0-9a-f-]{36}$/;
const MAX_ACCEPTED = 200;

/** What was sent, or null when it is none. */
export function parseFitChange(given: Record<string, unknown>): FitChange | null {
  const out: FitChange = {};
  if (given.link !== undefined) {
    if (!FIT_LINKS.includes(given.link as FitLink)) return null;
    out.link = given.link as FitLink;
  }
  if (given.projects !== undefined) {
    const p = given.projects;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const list = Object.entries(p);
    if (list.length > 500 || !list.every(([k, v]) => PROJECT.test(k) && typeof v === 'boolean'))
      return null;
    out.projects = Object.fromEntries(list) as Record<string, boolean>;
  }
  if (given.accept !== undefined) {
    const a = given.accept as { key?: unknown; print?: unknown } | null;
    if (!a || typeof a !== 'object' || typeof a.key !== 'string' || a.key.length > 200) return null;
    if (a.print !== null && (typeof a.print !== 'string' || !/^[0-9a-z]{1,20}$/.test(a.print)))
      return null;
    out.accept = { key: a.key, print: a.print };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** With that said. */
export function withFitChange(
  fit: CustomerFit | undefined,
  { projects, link, accept }: FitChange,
  by: string,
  at: string,
): CustomerFit {
  const next: CustomerFit = { ...fit };
  delete next.partial;
  if (projects) next.projects = { ...next.projects, ...projects };
  if (link) next.link = link;
  if (accept) {
    const others = { ...next.accepted };
    delete others[accept.key];
    next.accepted = accept.print
      ? Object.fromEntries(
          [...Object.entries(others), [accept.key, { print: accept.print, by, at }] as const].slice(
            -MAX_ACCEPTED,
          ),
        )
      : others;
  }
  return next;
}
