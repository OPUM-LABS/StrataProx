// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowUp, List } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { jumpTo, useJumps } from '../../lib/pageJumps.ts';
import { goToSection, useSections } from '../../lib/sections.ts';
import { FindingDot } from '../ui/FindingDot.tsx';
import { useScrollingDown } from '../../lib/useScrollingDown.ts';
import { useMenu } from '../ui/useMenu.ts';

/** So few are seen without a list. */
const FEW = 3;
const ITEM =
  'flex min-h-11 w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500 dark:hover:bg-slate-700';
const HEADING = 'px-4 pt-3 pb-1 text-xs font-semibold text-slate-600 dark:text-slate-400';
/** Sections about one thing: a band, so that nobody takes it for a link. */
const BLOCK =
  'mt-1 bg-slate-200 px-4 py-1.5 text-xs font-semibold tracking-wider text-slate-700 uppercase dark:bg-slate-900 dark:text-slate-300';

/**
 * The parts of the page where no column stands beside it: a button that stays at the bottom, as a
 * long page has long left the list at its top behind.
 */
export function OnThisPage() {
  const t = useT().common.sections;
  const { sections, marks } = useSections();
  const { open, close, panel, panelId, toggle } = useMenu();
  const away = useScrollingDown(true) && !open;
  const own = new Set(sections.map((s) => s.id));
  // A column that names the same sections in its own words says nothing new.
  const groups = [...useJumps().values()]
    .map((g) => ({ ...g, items: g.items.filter((x) => !own.has(x.id)) }))
    .filter((g) => g.items.length > 0);
  if (sections.length + groups.reduce((n, g) => n + g.items.length, 0) < FEW) return null;
  const go = (jump: () => void) => () => {
    close(false);
    jump();
  };
  return (
    <div
      className={`fixed right-4 bottom-4 z-20 flex flex-col items-end gap-2 transition-transform focus-within:translate-y-0 motion-reduce:transition-none lg:hidden print:hidden [body:has([data-bottom-bar])_&]:bottom-20 ${away ? 'translate-y-40' : ''}`}
    >
      {open && (
        <div
          ref={panel}
          id={panelId}
          className="max-h-[60vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-slate-300 bg-white py-1 shadow-lg dark:border-slate-600 dark:bg-slate-800"
        >
          <button type="button" className={ITEM} onClick={go(() => window.scrollTo({ top: 0 }))}>
            <ArrowUp className="h-4 w-4 shrink-0" aria-hidden />
            {t.toTop}
          </button>
          <ul className="border-t border-slate-200 dark:border-slate-700">
            {sections.map((s, i) => (
              <li key={s.id}>
                {s.block && s.block !== sections[i - 1]?.block && (
                  <p className={BLOCK}>{s.block}</p>
                )}
                <button type="button" className={ITEM} onClick={go(() => goToSection(s.id))}>
                  <span className="min-w-0 flex-1">{s.title}</span>
                  {marks[s.id] && <FindingDot mark={marks[s.id]!} />}
                </button>
              </li>
            ))}
          </ul>
          {groups.map((g) => (
            <div key={g.heading} className="border-t border-slate-200 dark:border-slate-700">
              <p className={HEADING}>{g.heading}</p>
              <ul lang={g.lang}>
                {g.items.map((x) => (
                  <li key={x.id}>
                    <button type="button" className={ITEM} onClick={go(() => jumpTo(x.id))}>
                      {x.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <button
        {...toggle}
        type="button"
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium shadow-lg focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-600 dark:bg-slate-800"
      >
        <List className="h-4 w-4" aria-hidden />
        {/* On a phone the words would cover what one reads. */}
        <span className="max-sm:sr-only">{t.onThisPage}</span>
      </button>
    </div>
  );
}
