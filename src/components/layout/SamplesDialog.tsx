import { LayoutTemplate, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { SAMPLES, type Sample } from '../../model/samples.ts';

interface SamplesDialogProps {
  open: boolean;
  onPick: (sample: Sample) => void;
  onClose: () => void;
}

/** "Start from a sample" picker. Native <dialog> for focus trapping and Esc. */
export function SamplesDialog({ open, onPick, onClose }: SamplesDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="samples-title"
      className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
        <LayoutTemplate className="h-4 w-4 text-accent-700 dark:text-accent-400" aria-hidden />
        <h2 id="samples-title" className="flex-1 text-sm font-semibold">
          {t.app.samples.title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.app.samples.close}
          className="rounded p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <ul className="grid gap-3 p-5 sm:grid-cols-2">
        {SAMPLES.map((s) => {
          const text = t.app.samples.items[s.id] ?? s;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s)}
                className="flex h-full w-full flex-col gap-1.5 rounded-lg border border-slate-200 p-4 text-left transition-colors hover:border-accent-500 hover:bg-accent-500/5 focus-visible:border-accent-500 dark:border-slate-700"
              >
                <span className="text-sm font-semibold">{text.title}</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {text.description}
                </span>
                <span className="mt-auto flex flex-wrap gap-1 pt-1">
                  {s.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-5 pb-4 text-xs text-slate-600 dark:text-slate-400">{t.app.samples.footer}</p>
    </dialog>
  );
}
