// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from './Button.tsx';
import { useDismiss } from './useDismiss.ts';

/**
 * A form over the page, for what is saved or cancelled. It is open for as long as it is there;
 * its button, Escape or a click beside it closes it.
 */
export function FormWindow({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useDismiss(ref);
  useEffect(() => {
    const before = document.activeElement;
    if (!ref.current!.open) {
      ref.current!.showModal();
      // In the form, not on the button that closes it; a finger would call up the keyboard.
      if (!window.matchMedia('(pointer: coarse)').matches)
        ref
          .current!.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')
          ?.focus();
    }
    return () => {
      // Taken away instead of closed, after saving: then the browser does not do this.
      if (document.activeElement === document.body && before instanceof HTMLElement)
        before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      {...dismiss}
      onClose={(e) => e.target === ref.current && onClose()}
      aria-labelledby={id}
      className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto p-5">
        <header className="flex items-start justify-between gap-3">
          <h2 id={id} className="min-w-0 text-base font-semibold break-words">
            {title}
          </h2>
          <Button
            variant="ghost"
            className="-my-1 -mr-2 px-1.5!"
            aria-label={t.common.close}
            icon={<X className="h-4 w-4" aria-hidden />}
            onClick={() => ref.current?.close()}
          />
        </header>
        {children}
      </div>
    </dialog>
  );
}
