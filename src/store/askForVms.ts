// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { reachLines } from '../engine/guestReach.ts';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { tellUndone } from '../lib/undone.ts';
import { projectStore } from './projectStore.ts';

/** Asks before an edit takes the network from VMs or puts them into another one, wherever it is made. */
export function startAskingForVms(): void {
  projectStore.guard.vms = (reach) => {
    const locale = currentLocale();
    const lines = reachLines(reach, locale);
    if (window.confirm([...lines, MESSAGES[locale].wizard.bridges.sure].join('\n\n'))) return true;
    // Fields with what was typed show the design again.
    tellUndone();
    return false;
  };
}

/** Whether an edit was made, or waits for what it is: not when somebody said no to it. */
export function wasEdited(edit: () => void): boolean {
  const { config, held } = projectStore.getState();
  edit();
  const now = projectStore.getState();
  return now.config !== config || now.held !== held;
}
