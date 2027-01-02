// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { goToElement } from './focusField.ts';
import { toHash, type OutputTab, type WizardStep } from './hashNav.ts';

/**
 * Looking something up in the deployment plan while the design is still being made: the plan
 * then says so, and leads back to where the question came up. Nobody should begin to install
 * because a link in the design brought them there.
 */

export interface LookAhead {
  step: WizardStep;
  field: string;
}

let now: LookAhead | null = null;
const listeners = new Set<() => void>();

function set(next: LookAhead | null) {
  if (next === now) return;
  now = next;
  for (const l of listeners) l();
}

/** Over once the plan is left, by whatever way. */
function onLeave() {
  if (window.location.hash.startsWith('#/output')) return;
  window.removeEventListener('hashchange', onLeave);
  set(null);
}

export const endLookAhead = (): void => set(null);

export const useLookAhead = (): LookAhead | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => now,
    () => null,
  );

/** Shows a step of the plan: a section of its own when it is done by hand, else a line of a list. */
export function lookAtStep(tab: OutputTab, key: string, from: LookAhead): void {
  set(from);
  goToElement(
    toHash({ view: 'output', tab }),
    [`[data-section="${CSS.escape(`plan-${key}`)}"]`, `[data-plan-step="${CSS.escape(key)}"]`],
    true,
  );
  window.addEventListener('hashchange', onLeave);
}
