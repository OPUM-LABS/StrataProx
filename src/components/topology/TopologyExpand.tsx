import { Maximize2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { SavePicture } from './SavePicture.tsx';
import { TopologyDiagram } from './TopologyDiagram.tsx';
import { useDismiss } from '../ui/useDismiss.ts';

/** Layout width of the big view: the drawing is then scaled up to the dialog. */
const EXPANDED_WIDTH = 900;

/**
 * A button that opens the live topology in a dialog almost as wide as the window, with all
 * of its controls (traffic highlighting, failure simulation). Nothing is dimmed there; the
 * simulated failure is shared with the small diagram, so it stays when the dialog closes.
 */
export function TopologyExpand() {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useDismiss(ref);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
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
        onClose={() => setOpen(false)}
        aria-labelledby="topology-expanded-title"
        className="m-auto h-[calc(100vh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {open && (
          <div className="flex h-full flex-col">
            <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <h2 id="topology-expanded-title" className="text-base font-semibold">
                {t.wizard.topology.title}
              </h2>
              <span className="ml-auto">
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
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <TopologyDiagram layoutWidth={EXPANDED_WIDTH} onLeave={() => ref.current?.close()} />
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
