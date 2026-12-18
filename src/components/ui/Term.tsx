import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useT, type Messages } from '../../i18n/index.ts';

export type GlossaryTerm = keyof Messages['common']['glossary'];

/**
 * A technical term with a one-sentence explanation: dotted underline, opens on click or
 * keyboard, closes on Escape, a click elsewhere or leaving it with Tab.
 */
export function Term({
  id,
  children,
  align = 'start',
}: {
  id: GlossaryTerm;
  children: ReactNode;
  /** Which edge of the term the explanation lines up with; `end` for terms at a right edge. */
  align?: 'start' | 'end';
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        aria-label={typeof children === 'string' ? t.common.termAria(children) : undefined}
        onClick={(e) => {
          // Inside a <label>, a click would also toggle the labelled control.
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        onBlur={() => setOpen(false)}
        className="cursor-help border-b border-dotted border-current/60 leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
      >
        {children}
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className={`absolute top-full ${align === 'end' ? 'right-0' : 'left-0'} z-30 mt-1.5 block w-72 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed font-normal text-slate-700 normal-case shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
        >
          {t.common.glossary[id]}
        </span>
      )}
    </span>
  );
}
