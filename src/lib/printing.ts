import { useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { Locale } from '../i18n/index.ts';

/**
 * Print support. The full print document (all stages, all servers) is only rendered while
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

/** What the export panel chose: the document's language (null: the UI's) and its files. */
export interface PrintOptions {
  locale: Locale | null;
  files: boolean;
}

let options: PrintOptions = { locale: null, files: true };
const listeners = new Set<() => void>();

export function setPrintOptions(next: PrintOptions): void {
  if (next.locale === options.locale && next.files === options.files) return;
  options = next;
  listeners.forEach((l) => l());
}

export function usePrintOptions(): PrintOptions {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => options,
  );
}

/** Opens the browser print dialog ("Save as PDF" gives the PDF export). */
export function printPlan(): void {
  if (setter) flushSync(() => setter!(true));
  window.print();
}
