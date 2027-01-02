// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Fields with an entry that was never saved show the design again once something is undone. */
const listeners = new Set<() => void>();
export const onUndone = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const tellUndone = (): void => listeners.forEach((fn) => fn());
