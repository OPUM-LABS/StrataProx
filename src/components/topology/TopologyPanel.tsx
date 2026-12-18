import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { STORAGE_PREFIX } from '../../lib/appInfo.ts';
import { TopologyDiagram } from './TopologyDiagram.tsx';
import { TopologyExpand } from './TopologyExpand.tsx';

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
    <section className="border-t border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-1 pr-3">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-2.5 text-left"
        >
          <span className="text-sm font-semibold">{t.wizard.topology.title}</span>
          <span className="hidden flex-1 truncate text-xs text-slate-600 sm:block dark:text-slate-400">
            {open ? t.wizard.topology.hint[step] : t.wizard.topology.collapsedHint}
          </span>
          <ChevronDown
            className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
        <TopologyExpand />
      </div>
      {open && (
        <div className="border-t border-slate-200 px-3 pt-3 pb-3 dark:border-slate-800">
          <TopologyDiagram focus={step} />
        </div>
      )}
    </section>
  );
}
