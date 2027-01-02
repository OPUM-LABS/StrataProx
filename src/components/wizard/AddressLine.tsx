// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** Device, network, address and a button: one line on a wide panel, two on a narrow one. */
export const ADDRESS_COLS = '@lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,11rem)_2rem]';

/** One address of the table. */
export function AddressLine({
  name,
  network,
  address,
  action,
  children,
}: {
  name: ReactNode;
  network: ReactNode;
  address: ReactNode;
  action?: ReactNode;
  /** Below the line, over its whole width. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-1.5 ${ADDRESS_COLS}`}
      >
        <div className="col-span-2 min-w-0 text-sm break-words @lg:col-span-1">{name}</div>
        <div className="order-3 min-w-0 text-xs text-slate-600 @lg:order-none dark:text-slate-400">
          {network}
        </div>
        <div className="order-4 col-span-2 min-w-0 @lg:order-none @lg:col-span-1">{address}</div>
        <div className="order-2 justify-self-end @lg:order-none">{action}</div>
      </div>
      {children}
    </div>
  );
}

/** Shows the single addresses behind a line that stands for many. */
export function EachButton({
  open,
  onToggle,
  label,
  aria,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  aria: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={aria}
      onClick={onToggle}
      className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
    >
      {label}
      <ChevronDown
        className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
        aria-hidden
      />
    </button>
  );
}
