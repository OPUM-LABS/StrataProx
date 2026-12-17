import { ChevronDown, Workflow } from 'lucide-react';
import { useState } from 'react';
import type { WizardStep } from '../../lib/hashNav.ts';
import { STORAGE_PREFIX } from '../../lib/appInfo.ts';
import { TopologyDiagram } from './TopologyDiagram.tsx';

const KEY = `${STORAGE_PREFIX}:topology-open`;

const HINT: Record<WizardStep, string> = {
  cluster: 'Highlighted: nodes, votes and the quorum witness.',
  network: 'Highlighted: switches and every uplink, coloured by the traffic it carries.',
  storage: 'Highlighted: storage paths, mesh cabling, Ceph and shared storage.',
  backup: 'Highlighted: backup targets and the offsite copy.',
};

/** Collapsible live diagram on top of each wizard step. */
export function TopologyPanel({ step }: { step: WizardStep }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== 'false');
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
        <span className="text-sm font-semibold">Live topology</span>
        <span className="hidden flex-1 truncate text-xs text-slate-600 sm:block dark:text-slate-400">
          {open ? HINT[step] : 'Updates as you change options'}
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
