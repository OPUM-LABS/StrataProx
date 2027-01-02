// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  key: string;
  label: ReactNode;
  /** Muted text after the label, e.g. where the item is now. */
  sub?: string;
  /** A short warning badge, e.g. another speed. */
  warn?: string;
  onSelect: () => void;
}

interface MenuButtonProps {
  label: ReactNode;
  ariaLabel?: string;
  items: MenuItem[];
  /** Shown in the menu when there is nothing to pick. */
  empty: string;
  icon?: ReactNode;
  /** Another look than the dashed one. */
  className?: string;
  /** As wide as the place it is in. */
  wide?: boolean;
}

const DASHED =
  'inline-flex items-center gap-1 rounded-sm border border-dashed border-slate-300 px-2 py-0.5 text-xs whitespace-nowrap text-slate-700 hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:text-slate-300';

/**
 * A small button that opens a menu of choices under it (Escape or a click outside closes it,
 * arrow keys move between the choices). For short lists such as the ports to add to a link.
 */
export function MenuButton({
  label,
  ariaLabel,
  items,
  empty,
  icon,
  className = DASHED,
  wide = false,
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    // Above everything, so that no frame it is in cuts it off; upwards where there is no room below.
    const el = menu.current;
    const at = button.current?.getBoundingClientRect();
    if (el && at) {
      el.showPopover();
      const { width, height } = el.getBoundingClientRect();
      const under = at.bottom + 4 + height <= window.innerHeight || at.top < height + 4;
      el.style.left = `${Math.max(4, Math.min(at.left, window.innerWidth - width - 4))}px`;
      el.style.top = `${under ? at.bottom + 4 : at.top - 4 - height}px`;
    }
    const gone = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('scroll', gone, true);
    menu.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', gone, true);
    };
  }, [open]);

  const move = (step: number) => {
    const all = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };

  return (
    <div ref={box} className={`relative ${wide ? 'block' : 'inline-block'}`}>
      <button
        ref={button}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {icon}
        {label}
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          popover="manual"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              button.current?.focus();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              move(1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              move(-1);
            }
          }}
          className="comes-out fixed inset-auto m-0 w-max max-w-[calc(100vw-8px)] min-w-56 rounded-sm border border-slate-200 bg-white p-0 py-1 text-inherit shadow-sm dark:border-slate-800 dark:bg-slate-950"
        >
          {items.length === 0 ? (
            <p className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400">{empty}</p>
          ) : (
            items.map((item) => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  item.onSelect();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
              >
                <span className="font-mono whitespace-nowrap tabular-nums" translate="no">
                  {item.label}
                </span>
                {item.sub && (
                  <span className="min-w-0 text-slate-600 dark:text-slate-400">{item.sub}</span>
                )}
                {item.warn && (
                  <span className="ml-auto rounded-sm bg-amber-500/15 px-1.5 text-xs whitespace-nowrap text-amber-800 dark:text-amber-300">
                    {item.warn}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
