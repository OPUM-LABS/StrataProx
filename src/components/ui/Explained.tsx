// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Its width in pixels (`w-72`), and how near to the edge of the window it may come. */
const WIDTH = 288;
const EDGE = 16;
/** So that it does not flicker when the pointer only passes. */
const HOVER_MS = 150;

/**
 * Something with an explanation behind it: it opens on mouseover, by click or by keyboard, and
 * closes on Escape, a click elsewhere, or when it is left. One that was clicked stays open.
 */
export function Explained({
  text,
  ariaLabel,
  className,
  children,
}: {
  text: ReactNode;
  ariaLabel?: string | undefined;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<'hover' | 'click' | null>(null);
  /** Pixels it begins left of what it explains, so that it stays in the window. */
  const [back, setBack] = useState(0);
  const tipId = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);

  useEffect(() => {
    if (open !== 'click') return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!open) return;
    const { left } = ref.current!.getBoundingClientRect();
    const over = left + WIDTH + EDGE - document.documentElement.clientWidth;
    setBack(Math.max(0, Math.min(over, left - EDGE)));
  }, [open]);

  const hover = (over: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setOpen((o) => (o === 'click' ? o : over ? 'hover' : null)),
      HOVER_MS,
    );
  };
  return (
    <span
      ref={ref}
      className="relative inline-block"
      onPointerEnter={(e) => e.pointerType === 'mouse' && hover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && hover(false)}
    >
      <button
        type="button"
        aria-expanded={open !== null}
        aria-describedby={open ? tipId : undefined}
        aria-label={ariaLabel}
        onClick={(e) => {
          // Inside a <label>, a click would also toggle the labelled control.
          e.preventDefault();
          e.stopPropagation();
          window.clearTimeout(timer.current);
          setOpen((o) => (o === 'click' ? null : 'click'));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(null);
        }}
        onBlur={() => setOpen(null)}
        className={className}
      >
        {children}
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          style={{ left: -back }}
          className="absolute top-full z-30 mt-1.5 block w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed font-normal text-slate-700 normal-case dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {text}
        </span>
      )}
    </span>
  );
}
