// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { AccessState } from './serviceTypes.ts';

/** What to do once for a new StrataProx itself, before any project (self-hosted only). */
export type FirstStepId = 'recovery' | 'zone' | 'backup' | 'certificate';

export interface FirstStep {
  id: FirstStepId;
  done: boolean;
  /** Works without it. */
  optional?: true;
}

/** Whether clocks in both time zones show the same, in winter and in summer. */
export function sameClock(a: string, b: string, year = new Date().getFullYear()): boolean {
  const clock = (timeZone: string, month: number) =>
    new Intl.DateTimeFormat('en', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(
      Date.UTC(year, month, 15),
    );
  try {
    return a === b || [0, 6].every((month) => clock(a, month) === clock(b, month));
  } catch {
    // One that this browser does not know.
    return false;
  }
}

export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Known = Pick<AccessState, 'recovery' | 'zone' | 'steps' | 'certificate'>;

/** All of them with what is done; none when the list is hidden. */
export function firstSteps(
  { recovery, zone, steps, certificate }: Known,
  here = browserZone(),
): FirstStep[] {
  if (steps.hidden) return [];
  return [
    { id: 'recovery', done: recovery.madeAt !== null },
    { id: 'zone', done: sameClock(zone, here) },
    { id: 'backup', done: steps.backup },
    ...(certificate
      ? [{ id: 'certificate' as const, done: !certificate.selfMade, optional: true as const }]
      : []),
  ];
}

/** How many of those that matter are left. */
export const stepsLeft = (steps: readonly FirstStep[]): number =>
  steps.filter((s) => !s.done && !s.optional).length;
