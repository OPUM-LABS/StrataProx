// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { SavePicture } from './SavePicture.tsx';
import { TopologyDiagram } from './TopologyDiagram.tsx';
import type { FailureScenario } from '../../engine/failures.ts';
import { useNarrow } from '../../lib/useNarrow.ts';
import { useFailure } from '../../store/failureStore.ts';
import { useDismiss } from '../ui/useDismiss.ts';

/** Layout width of the big view: the drawing is then scaled up to the dialog. */
const EXPANDED_WIDTH = 900;
/** 1 = all of it is in view. */
const ZOOMS = [1, 1.25, 1.5, 2, 3];
const ZOOM_BUTTON =
  'rounded-sm border border-slate-300 p-1 text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800';

/**
 * A button that opens the live topology in a dialog almost as wide as the window, with all
 * of its controls (traffic highlighting, failure simulation). Nothing is dimmed there. A failure
 * simulated in it ends when it closes, so that nobody finds a red drawing later.
 */
export function TopologyExpand() {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useDismiss(ref);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const narrow = useNarrow();
  const setScenario = useFailure((s) => s.setScenario);
  const before = useRef<FailureScenario | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          before.current = useFailure.getState().scenario;
          // All of it in view would be too small to read on a phone.
          setZoom(narrow ? 3 : 1);
          setOpen(true);
          ref.current?.showModal();
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white print:hidden"
      >
        <Maximize2 className="h-3.5 w-3.5" aria-hidden />
        {t.wizard.topology.expand}
      </button>
      <dialog
        ref={ref}
        {...dismiss}
        onClose={() => {
          setOpen(false);
          // What was simulated here ends with it; one that was on before goes on.
          setScenario(before.current);
        }}
        aria-labelledby="topology-expanded-title"
        className="m-auto h-[calc(100vh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {open && (
          <div className="flex h-full flex-col">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 px-3 py-2 sm:px-5 sm:py-3 dark:border-slate-800">
              <h2 id="topology-expanded-title" className="text-base font-semibold">
                {t.wizard.topology.title}
              </h2>
              <span
                role="group"
                aria-label={t.wizard.topology.size}
                className="ml-auto inline-flex items-center gap-1"
              >
                <button
                  type="button"
                  aria-label={t.wizard.topology.smaller}
                  title={t.wizard.topology.smaller}
                  disabled={zoom === ZOOMS[0]}
                  onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1]!)}
                  className={ZOOM_BUTTON}
                >
                  <ZoomOut className="h-4 w-4" aria-hidden />
                </button>
                <span className="w-11 text-center text-xs tabular-nums">
                  {Math.round(zoom * 100)} %
                </span>
                <button
                  type="button"
                  aria-label={t.wizard.topology.larger}
                  title={t.wizard.topology.larger}
                  disabled={zoom === ZOOMS.at(-1)}
                  onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1]!)}
                  className={ZOOM_BUTTON}
                >
                  <ZoomIn className="h-4 w-4" aria-hidden />
                </button>
              </span>
              <span>
                <SavePicture />
              </span>
              <button
                type="button"
                onClick={() => ref.current?.close()}
                aria-label={t.wizard.topology.closeExpanded}
                className="rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-auto px-3 py-3 sm:px-5 sm:py-4">
              <TopologyDiagram
                layoutWidth={EXPANDED_WIDTH}
                magnify={zoom}
                onLeave={() => ref.current?.close()}
              />
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
