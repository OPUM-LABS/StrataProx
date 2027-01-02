// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A part that scrolls sideways where it is too wide, and shows that there is more. */
export function SideScroll({
  children,
  more: label,
  ...data
}: {
  children: ReactNode;
  /** What the mark at the edge says, for the pointer and for screen readers. */
  more: string;
  'data-front'?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const look = () => {
    const el = box.current;
    if (el) setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(look);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="relative">
      <div ref={box} className="overflow-x-auto" onScroll={look} {...data}>
        {children}
      </div>
      {more && (
        <button
          type="button"
          title={label}
          aria-label={label}
          onClick={() => box.current?.scrollBy({ left: box.current.clientWidth * 0.8, behavior: 'smooth' })} // prettier-ignore
          className="absolute inset-y-0 right-0 z-1 flex w-10 cursor-pointer items-center justify-end bg-linear-to-l from-white from-40% to-transparent pr-1 text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:from-slate-900 dark:text-accent-400"
        >
          <ChevronRight className="h-6 w-6" aria-hidden />
        </button>
      )}
    </div>
  );
}
