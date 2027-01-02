// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from './omit.ts';
import type { SameAnswers } from './sameWay.ts';
import { STORAGE_PREFIX } from './appInfo.ts';

/**
 * What only the person knows about a deployment: whether the install network has a DHCP server.
 * Kept in this browser, per deployment.
 */
export interface GuideChoices {
  ownDhcp: boolean;
  /** The network the servers reported from, when they will not run in it. */
  otherNetwork?: string;
  /** What was said to the questions of the setup script, for the servers planned alike. */
  answers?: SameAnswers;
}

const KEY = `${STORAGE_PREFIX}:guide`;
const NONE: GuideChoices = { ownDhcp: false };

/** Under which the choices for reading the servers of a project are kept. */
export const readingOf = (project: string): string => `reading ${project}`;

/**
 * `of` names the deployment: a new one starts with nothing chosen, or with what was said when its
 * servers were read (`before`).
 */
export function readChoices(of: string, before = ''): GuideChoices {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const c = (all[of] ?? all[before]) as Partial<GuideChoices> | undefined;
    const said = Object.entries(c?.answers ?? {}).filter(([, v]) => typeof v === 'boolean');
    return {
      ownDhcp: c?.ownDhcp === true,
      ...(typeof c?.otherNetwork === 'string' && { otherNetwork: c.otherNetwork }),
      ...(said.length > 0 && { answers: Object.fromEntries(said) }),
    };
  } catch {
    return NONE;
  }
}

/** Keeps the choices of the last few deployments. */
export function keepChoices(of: string, choices: GuideChoices): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    delete all[of];
    const last = Object.entries(all).slice(-9);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...last, [of, choices]])));
  } catch {
    // Storage blocked or full: chosen again after a reload.
  }
}

/** At sign-out: a network of somebody's servers is nothing for the next person at this browser. */
export function forgetNetworks(): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, GuideChoices>;
    const kept = Object.entries(all).map(([of, c]) => [of, omit(c, 'otherNetwork')]);
    if (kept.length > 0) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage blocked, or something else stands there.
  }
}
