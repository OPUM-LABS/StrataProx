// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { scrollerOf } from '../../lib/foldMotion.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { Button } from './Button.tsx';

/** Pixels between the card and what it belongs to, and to the edge of the window. */
const GAP = 8;
/** What stays at the top of the page while it scrolls. */
const HEADER = 128;

const find = (anchor: Element | string, frame: Element | null | undefined) =>
  typeof anchor === 'string' ? (frame?.querySelector(anchor) ?? null) : anchor;

/**
 * The settings of something that was clicked, floating beside or under it. For what applies at
 * once: Escape, its button or a click anywhere else closes it, and nothing is lost. It goes into
 * the nearest `relative` element, which must not cut off what stands out of it.
 */
export function FloatingCard({
  title,
  anchor,
  side = 'under',
  within,
  quiet = false,
  spot = '',
  width,
  focusInput = false,
  onArrow,
  onClose,
  children,
}: {
  title: string;
  /** What it belongs to, or a selector for it in the `relative` element. */
  anchor: Element | string;
  /** `beside`: right of it, or left, where there is room; otherwise under it, at its left end. */
  side?: 'beside' | 'under' | 'underRight';
  /** Clicks in here do not close it either: this decides by itself what they do. */
  within?: string;
  /** Leaves the keyboard where it is. */
  quiet?: boolean;
  /** The card is placed again when this changes, not with every change in it. */
  spot?: string;
  /** In pixels. */
  width: number;
  /** Starts in its first field instead of on the card. */
  focusInput?: boolean;
  /** The arrow keys, while nothing in the card has them. */
  onArrow?: (up: boolean) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const card = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = card.current!;
    const place = () => {
      const frame = el.offsetParent;
      const to = find(anchor, frame);
      if (!frame || !to) return;
      const a = to.getBoundingClientRect();
      const f = frame.getBoundingClientRect();
      const around = el.closest('dialog')?.getBoundingClientRect();
      const least = Math.max(0, around?.left ?? 0) + GAP;
      const most = Math.min(document.documentElement.clientWidth, around?.right ?? Infinity) - GAP;
      const { width: w, height: h } = el.getBoundingClientRect();
      const right = a.right + GAP * 2;
      const left = a.left - GAP * 2 - w;
      const beside = side === 'beside' && (right + w <= most || left >= least);
      const under = side === 'underRight' ? a.right - w : a.left;
      const x = beside ? (right + w <= most ? right : left) : Math.max(least, Math.min(under, most - w)); // prettier-ignore
      let y = beside ? a.top : a.bottom + GAP;
      // As far up as it needs to be seen whole, when the thing itself is in view.
      if (beside && a.top < window.innerHeight && a.bottom > 0)
        y = Math.min(y, Math.max(a.bottom - h, window.innerHeight - GAP - h));
      el.style.left = `${x - f.left}px`;
      el.style.top = `${y - f.top}px`;
    };
    place();
    // As far up as the card needs, but what it belongs to stays to be seen.
    const to = find(anchor, el.offsetParent);
    const scroller = scrollerOf(el);
    const at = () => (scroller instanceof Window ? scroller.scrollY : scroller.scrollTop);
    const was = at();
    const top = to?.getBoundingClientRect().top ?? 0;
    const below = el.getBoundingClientRect().bottom + GAP - window.innerHeight;
    const by = top < HEADER ? top - HEADER : Math.min(Math.max(0, below), top - HEADER);
    if (by !== 0) scroller.scrollBy({ top: by, behavior: scrollBehavior() });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      // Back to where it was opened, as long as nobody has gone elsewhere since.
      if (by !== 0 && Math.abs(at() - was - by) < 2) scroller.scrollBy({ top: -by, behavior: scrollBehavior() }); // prettier-ignore
    };
  }, [anchor, side, spot]);

  useEffect(() => {
    const el = card.current!;
    const frame = el.offsetParent;
    const first = focusInput ? el.querySelector('input') : null;
    if (!quiet) (first ?? el).focus({ preventScroll: true });
    return () => {
      // Back to where it was opened, unless something else was chosen meanwhile.
      if (document.activeElement !== document.body) return;
      const to = find(anchor, frame);
      if (to instanceof HTMLElement || to instanceof SVGElement) to.focus({ preventScroll: true });
    };
  }, [anchor, focusInput, quiet]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const el = card.current;
      const at = e.target as Node;
      // What it belongs to opens and closes it by itself.
      if (!el || el.contains(at)) return;
      if ([anchor, within ?? anchor].some((x) => find(x, el.offsetParent)?.contains(at))) return;
      onClose();
    };
    /** Also when nothing has the keyboard, such as after a button of the card that is gone. */
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement === document.body) onClose();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [anchor, within, onClose]);

  return (
    <div
      ref={card}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-floating
      style={{ width }}
      className="pointer-tip absolute z-20 flex max-w-[calc(100vw-1rem)] scroll-mt-32 scroll-mb-2 flex-col gap-3 rounded-sm border border-slate-300 bg-white p-3 text-left shadow-lg focus:outline-none dark:border-slate-700 dark:bg-slate-900"
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && onArrow && /^Arrow(?:Up|Down)$/.test(e.key)) {
          e.preventDefault();
          onArrow(e.key === 'ArrowUp');
        }
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          onClose();
        }
        if (e.key !== 'Escape') return;
        // Only the card: a dialog around it stays.
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold break-words">{title}</h3>
        <Button
          variant="ghost"
          className="-my-1 -mr-1 px-1.5!"
          aria-label={t.common.close}
          icon={<X className="h-4 w-4" aria-hidden />}
          onClick={onClose}
        />
      </div>
      {children}
    </div>
  );
}
