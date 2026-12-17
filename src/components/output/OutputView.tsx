import {
  ClipboardList,
  Code2,
  Download,
  LayoutDashboard,
  Network,
  type LucideIcon,
} from 'lucide-react';
import { useProject } from '../../store/projectStore.ts';
import { ConfigPreview } from './ConfigPreview.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import type { OutputTab } from '../../lib/hashNav.ts';

const TABS: { id: OutputTab; label: string; icon: LucideIcon; milestone: string }[] = [
  { id: 'summary', label: 'Summary', icon: LayoutDashboard, milestone: 'M6' },
  { id: 'network', label: 'Network matrix', icon: Network, milestone: 'M5' },
  { id: 'config', label: 'Config preview', icon: Code2, milestone: 'M5' },
  { id: 'checklist', label: 'Checklist', icon: ClipboardList, milestone: 'M6' },
  { id: 'export', label: 'Export', icon: Download, milestone: 'M7' },
];

interface OutputViewProps {
  tab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
}

/** Deployment plan dashboard. Tabs are wired up; their generators arrive in M5–M7. */
export function OutputView({ tab, onTabChange }: OutputViewProps) {
  const config = useProject((s) => s.config);
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="font-mono text-xs text-accent-500">Deployment plan</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{config.meta.name}</h1>
      </header>

      <div
        role="tablist"
        aria-label="Deployment plan sections"
        className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={id === tab}
            onClick={() => onTabChange(id)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors ${
              id === tab
                ? 'border-accent-500 font-medium text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <section role="tabpanel" aria-label={current.label}>
        {tab === 'network' ? (
          <NetworkMatrix />
        ) : tab === 'config' ? (
          <ConfigPreview />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center dark:border-slate-700">
            <current.icon className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">{current.label}</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Generated from your wizard inputs — coming in milestone {current.milestone}.
            </p>
            {tab === 'summary' && (
              <details className="mx-auto mt-6 max-w-2xl text-left">
                <summary className="cursor-pointer text-sm text-slate-500 dark:text-slate-400">
                  Raw configuration (JSON)
                </summary>
                <pre className="mt-3 max-h-96 overflow-auto rounded-md bg-slate-100 p-3 font-mono text-xs dark:bg-slate-950">
                  {JSON.stringify(config, null, 2)}
                </pre>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
