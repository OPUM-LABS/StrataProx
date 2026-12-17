import { ChevronDown, Workflow } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { STORAGE_PREFIX } from '../../lib/appInfo.ts';
import { TopologyDiagram } from './TopologyDiagram.tsx';

const KEY = `${STORAGE_PREFIX}:topology-open`;

/** Collapsible live diagram on top of each wizard step. */
export function TopologyPanel({ step }: { step: WizardStep }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== 'false');
  const t = useT();
  const toggle = () => {
    localStorage.setItem(KEY, String(!open));
    setOpen(!open);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left"
      >
        <Workflow className="h-4 w-4 text-accent-700 dark:text-accent-400" aria-hidden />
        <span className="text-sm font-semibold">{t.wizard.topology.title}</span>
        <span className="hidden flex-1 truncate text-xs text-slate-600 sm:block dark:text-slate-400">
          {open ? t.wizard.topology.hint[step] : t.wizard.topology.collapsedHint}
        </span>
        <ChevronDown
          className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      {open && (
        <div className="border-t border-slate-200 px-3 pt-3 pb-3 dark:border-slate-800">
          <TopologyDiagram focus={step} />
        </div>
      )}
    </section>
  );
}
