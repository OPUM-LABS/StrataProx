// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';

/** So far somebody has to scroll before it counts as reading on, or as looking for something. */
const FAR = 24;

/**
 * Whether the page is being read downwards: what floats over it then steps aside, so that it covers
 * nothing. It comes back as soon as somebody scrolls up, or is at the top; not there with `atTop`,
 * where what it offers stands on the page itself.
 */
export function useScrollingDown(atTop = false): boolean {
  const [down, setDown] = useState(atTop);
  useEffect(() => {
    let turned = window.scrollY;
    let last = turned;
    const look = () => {
      const y = window.scrollY;
      // The direction has changed: from here on the way is measured.
      if (y > last !== last > turned) turned = last;
      last = y;
      if (y < FAR) setDown(atTop);
      else if (Math.abs(y - turned) > FAR) setDown(y > turned);
    };
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [atTop]);
  return down;
}
