// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { goToElement } from './focusField.ts';
import { toHash, type OutputTab } from './routes.ts';
import { atOnce } from './foldMotion.ts';
import { setFolded } from './sections.ts';
import { rememberTrip } from './wayBack.ts';

/** Groups that start folded, as nothing in them is to be done by hand. */
const GROUPS = ['plan-by-app', 'plan-left'];

/**
 * Goes to one step of the plan: it can be a section, a line in a group or a test. A folded group
 * has none of its lines on the page, so it opens first.
 */
export function goToStep(tab: OutputTab, key: string): void {
  const hash = toHash({ view: 'output', tab });
  // From a list of what is open: there is a way back to it.
  if (window.location.hash !== hash) rememberTrip();
  atOnce(() => setFolded(GROUPS, false));
  goToElement(
    hash,
    [`[data-section="plan-${key}"]`, `[data-plan-step="${key}"]`, `[data-guide="${key}"]`],
    true,
  );
}
