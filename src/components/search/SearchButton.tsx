// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { APPLE } from '../../lib/platform.ts';
import { SearchDialog, type SearchAction } from './SearchDialog.tsx';

const KEYS = APPLE ? '⌘K' : 'Ctrl K';

/** The search in the top bar; ⌘K or Ctrl+K opens it from anywhere. */
export function SearchButton({ actions }: { actions: SearchAction[] }) {
  const [open, setOpen] = useState(false);
  const t = useT().common.search;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(APPLE ? e.metaKey : e.ctrlKey)) return;
      if (e.altKey || e.shiftKey) return;
      // Another dialog is open: its content comes first.
      if (document.querySelector('dialog[open]:not([data-search])')) return;
      e.preventDefault();
      setOpen((was) => !was);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t.title(KEYS)}
        aria-haspopup="dialog"
        aria-keyshortcuts={APPLE ? 'Meta+K' : 'Control+K'}
        className="inline-flex h-[34px] items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-600 hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-500"
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <span className="max-sm:sr-only">{t.open}</span>
        <kbd aria-hidden className="ml-2 hidden font-mono text-xs sm:inline">
          {KEYS}
        </kbd>
      </button>
      {open && <SearchDialog actions={actions} onClose={() => setOpen(false)} />}
    </>
  );
}
