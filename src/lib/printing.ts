import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Print support. The full print document (all tabs, all nodes) is only rendered while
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
export function printPlan(): void {
  if (setter) flushSync(() => setter!(true));
  window.print();
}
