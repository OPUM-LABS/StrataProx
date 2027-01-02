// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCoversField } from '../../lib/useCoversField.ts';
import { ArrowLeft, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { parseHash, toHash, type Route } from '../../lib/hashNav.ts';
import { pageName } from '../../lib/pageName.ts';
import { forgetWay, goBackAgain, useWayBack } from '../../lib/wayBack.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useScrollingDown } from '../../lib/useScrollingDown.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/**
 * After “Go to setting”: the way back, for as long as somebody stays in the design. From a list such
 * as the handover it stays on every page, until the list is open again.
 */
export function WayBack({ route }: { route: Route }) {
  const t = useT();
  const from = useWayBack();
  const guests = useProject((s) => s.guests);
  const { activeId } = useLibraryIndex();
  const away = useScrollingDown();
  const trip = from?.trip === true;
  const inDesign = route.view === 'wizard';
  const there = from !== null && from.hash === toHash(route);
  // The hash changes a moment before the page does.
  useEffect(() => {
    if (!inDesign || trip) return;
    return () => forgetWay();
  }, [inDesign, trip]);
  /** The list was left; open again, by whatever way, the trip is over. */
  const left = useRef(false);
  useEffect(() => {
    if (!trip) left.current = false;
    else if (!there) left.current = true;
    else if (left.current) forgetWay();
  }, [trip, there]);
  // The list is about one project.
  useEffect(() => () => forgetWay(), [activeId]);
  // Also when somebody went back with the browser.
  const shown = from !== null && !there && (inDesign || trip);
  const bar = useRef<HTMLDivElement>(null);
  const covers = useCoversField(bar, shown);
  if (!shown) return null;
  return (
    <div
      ref={bar}
      data-bottom-bar
      className={`fixed bottom-4 left-1/2 z-20 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-lg border border-slate-300 bg-white p-1 transition-transform focus-within:translate-y-0 motion-reduce:transition-none dark:border-slate-600 dark:bg-slate-800 print:hidden ${covers ? 'translate-y-40' : away ? 'max-lg:translate-y-40' : ''}`}
    >
      <Button
        variant="ghost"
        className="min-w-0"
        icon={<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />}
        onClick={goBackAgain}
      >
        <span className="truncate">
          {t.common.backTo(pageName(parseHash(from.hash), t, guests))}
        </span>
      </Button>
      <Button
        variant="ghost"
        icon={<X className="h-4 w-4" aria-hidden />}
        aria-label={t.common.search.close}
        title={t.common.search.close}
        onClick={forgetWay}
      />
    </div>
  );
}
