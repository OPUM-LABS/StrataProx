// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The other end of a cable lights up while the pointer is on this one, in every picture of the page.
 * Straight in the document, as nothing is drawn anew for it: `data-cables` holds the keys of a port,
 * separated by spaces.
 */
export function lightCables(keys: readonly string[]): void {
  for (const el of document.querySelectorAll('[data-lit]')) el.removeAttribute('data-lit');
  for (const key of keys)
    for (const el of document.querySelectorAll(`[data-cables~="${CSS.escape(key)}"]`))
      el.setAttribute('data-lit', '');
}

/** For a port with these cables. */
export const lights = (keys: readonly string[]) => ({
  'data-cables': keys.join(' '),
  onPointerEnter: () => lightCables(keys),
  onPointerLeave: () => lightCables([]),
  onFocus: () => lightCables(keys),
  onBlur: () => lightCables([]),
});

export const LIT = 'data-lit:ring-2 data-lit:ring-accent-500';
