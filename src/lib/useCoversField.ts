// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState, type RefObject } from 'react';

const FIELDS = 'input:not([type=checkbox]):not([type=radio]), textarea, select';
/** So much is between the bar and the lower edge of the window. */
const EDGE = 16;

/**
 * Whether a bar that floats over the lower edge lies on the field somebody fills in. Worked out from
 * where the bar belongs, not from where it is: while it is away it covers nothing.
 */
export function useCoversField(ref: RefObject<HTMLElement | null>, shown: boolean): boolean {
  const [covers, setCovers] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const look = () => {
      const bar = ref.current;
      const field = document.activeElement;
      if (!bar || !(field instanceof HTMLElement) || !field.matches(FIELDS))
        return setCovers(false);
      const [b, f] = [bar.getBoundingClientRect(), field.getBoundingClientRect()];
      const top = window.innerHeight - EDGE - bar.offsetHeight;
      setCovers(f.bottom > top - EDGE && f.top < window.innerHeight && f.right > b.left && f.left < b.right); // prettier-ignore
    };
    const on = ['focusin', 'focusout', 'scroll', 'resize'] as const;
    for (const e of on) window.addEventListener(e, look, { passive: true });
    return () => {
      for (const e of on) window.removeEventListener(e, look);
    };
  }, [ref, shown]);
  return shown && covers;
}
