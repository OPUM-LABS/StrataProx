import {
  ClipboardList,
  Code2,
  Download,
  LayoutDashboard,
  Network,
  Vote,
  type LucideIcon,
} from 'lucide-react';
import { useProject } from '../../store/projectStore.ts';
import { ConfigPreview } from './ConfigPreview.tsx';
import { Checklist } from './Checklist.tsx';
import { ExportPanel } from './ExportPanel.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';
import { Summary } from './Summary.tsx';
import type { OutputTab } from '../../lib/hashNav.ts';

const TABS: { id: OutputTab; label: string; icon: LucideIcon }[] = [
  { id: 'summary', label: 'Summary', icon: LayoutDashboard },
  { id: 'network', label: 'Network matrix', icon: Network },
  { id: 'config', label: 'Config preview', icon: Code2 },
  { id: 'checklist', label: 'Checklist', icon: ClipboardList },
  { id: 'qdevice', label: 'QDevice guide', icon: Vote },
  { id: 'export', label: 'Export', icon: Download },
];

interface OutputViewProps {
  tab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
}

/** Deployment plan dashboard. */
export function OutputView({ tab, onTabChange }: OutputViewProps) {
  const config = useProject((s) => s.config);
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">Deployment plan</p>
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
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <section role="tabpanel" aria-label={current.label}>
        {tab === 'summary' ? (
          <Summary />
        ) : tab === 'checklist' ? (
          <Checklist />
        ) : tab === 'network' ? (
          <NetworkMatrix />
        ) : tab === 'qdevice' ? (
          <QDeviceGuideView />
        ) : tab === 'config' ? (
          <ConfigPreview />
        ) : (
          <ExportPanel />
        )}
      </section>
    </div>
  );
}
