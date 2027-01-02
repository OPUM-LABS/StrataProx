// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { projectStore } from './projectStore.ts';

/**
 * An edited guest → how it was when it was opened. Bound to the stored object itself, so a
 * guest that came in another way (an import, another project) has nothing to go back to.
 */
let openedAs = new WeakMap<Guest, Guest>();

/** Saves a changed guest and remembers how it was when it was opened. */
export function editGuest(guest: Guest, next: Guest): void {
  openedAs.set(next, openedAs.get(guest) ?? guest);
  projectStore.getState().saveGuest(next, guest.id);
}

/** The guest as it was when opened; null when nothing differs. */
export function guestBefore(guest: Guest): Guest | null {
  const before = openedAs.get(guest);
  return before && JSON.stringify(before) !== JSON.stringify(guest) ? before : null;
}

/** Another guest is open, or none: the edits of all the others are final. */
export function keepEditsOf(id: number | undefined): void {
  const open = projectStore.getState().guests.find((g) => g.id === id);
  const before = open && openedAs.get(open);
  openedAs = new WeakMap(before ? [[open, before]] : []);
}
