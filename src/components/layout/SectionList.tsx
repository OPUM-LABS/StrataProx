// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { goToSection, sectionInView, useSections } from '../../lib/sections.ts';
import { FindingDot } from '../ui/FindingDot.tsx';

/**
 * The sections of the open step, under it in the step rail on large screens: a click scrolls
 * to one (and unfolds it); the one at the top of the window is highlighted.
 */
export function SectionList({ label }: { label: string }) {
  const t = useT();
  const { sections, folded, marks } = useSections();
  const [current, setCurrent] = useState<string | null>(null);
  // Near the end of the page a section cannot reach the top: keep the clicked one
  // highlighted until the click's own scrolling is over.
  const jumpedAt = useRef(0);

  useEffect(() => {
    const update = () => {
      // While the page still moves, every step of it extends the pause.
      if (Date.now() - jumpedAt.current < 500) jumpedAt.current = Date.now();
      else setCurrent(sectionInView());
    };
    const arrived = () => {
      jumpedAt.current = 0;
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('scrollend', arrived);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('scrollend', arrived);
    };
  }, [sections, folded]);

  if (sections.length < 2) return null;
  const blocks = [...new Set(sections.flatMap((s) => s.block ?? []))];
  return (
    <ul
      aria-label={t.common.sections.list(label)}
      className="mt-1 mb-2 ml-6.5 hidden flex-col border-l border-slate-300 lg:flex dark:border-slate-700"
    >
      {sections.map((s, i) => {
        const block = s.block && blocks.indexOf(s.block) + 1;
        const active = s.id === current;
        return (
          <li key={s.id}>
            {s.block && s.block !== sections[i - 1]?.block && (
              // A band of its own: it names what follows and is no link.
              <span
                className={`mb-0.5 flex gap-2 bg-slate-200 px-3 py-1 text-xs font-semibold tracking-wider text-slate-700 uppercase dark:bg-slate-800 dark:text-slate-300 ${i > 0 ? 'mt-2' : ''}`}
              >
                <span className="font-mono text-accent-700 dark:text-accent-400">{block}</span>
                {s.block}
              </span>
            )}
            <button
              type="button"
              aria-current={active ? 'location' : undefined}
              onClick={() => {
                jumpedAt.current = Date.now();
                goToSection(s.id);
                setCurrent(s.id);
              }}
              className={`-ml-px flex w-full cursor-pointer items-center gap-2 border-l-2 py-1 pr-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500 ${s.block ? 'pl-7.5' : 'pl-3'} ${
                active
                  ? 'border-accent-500 font-medium text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <span className="min-w-0 flex-1">{s.title}</span>
              {marks[s.id] && <FindingDot mark={marks[s.id]!} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
