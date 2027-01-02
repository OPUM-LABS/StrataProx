// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The tables of a running cluster (StorageTable, NetworkTable) look alike. */
export const tableMuted = 'text-[13px] text-slate-600 dark:text-slate-400';
export const tableWarn = 'text-amber-800 dark:text-amber-300';
export const cellButton = (open: boolean) =>
  `h-full w-full cursor-pointer rounded-sm border px-2.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-accent-500 ${open ? 'border-accent-500 bg-accent-500/10' : 'border-slate-300 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`;
/** The names on the left stay while the servers scroll. */
export const rowHead =
  'sticky left-0 z-[1] bg-white py-1.5 pr-2 text-left align-middle font-normal dark:bg-slate-900';
export const cornerCell = 'sticky left-0 z-[1] w-[6.5rem] bg-white sm:w-[9rem] dark:bg-slate-900';
export const tableFrame = 'w-full table-fixed border-separate border-spacing-1 text-sm';
export const tableWidth = (columns: number) => ({ minWidth: `${9 + columns * 9}rem` });
