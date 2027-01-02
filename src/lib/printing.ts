// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Print support. The document (as chosen on the Documentation page) is only rendered while
 * printing: `beforeprint` mounts it synchronously (flushSync) so the browser lays it out
 * before taking the print snapshot — this also covers Ctrl/Cmd+P.
 */
let setter: ((v: boolean) => void) | null = null;

export function usePrintMode(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    setter = setPrinting;
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      setter = null;
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return printing;
}

/** Opens the browser print dialog ("Save as PDF" gives the PDF export). */
export function printDocument(): void {
  if (setter) flushSync(() => setter!(true));
  window.print();
}
