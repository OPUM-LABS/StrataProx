import { Redo2 } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { ProjectData, Repair } from '../../model/schema.ts';
import type { LibraryResult } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { OpenChange } from './OpenChange.tsx';
import { StartChange } from './StartChange.tsx';

interface ChangeViewProps {
  onEditTarget: () => void;
  onDone: (result: LibraryResult) => void;
  /** What failed, from a failure simulation's link: preselected in the start form. */
  repair?: Repair;
}

/**
 * A change to the running cluster (PLAN.md v1.8 item 4): start one, see what the target
 * changes and the plan from Before to After, and finish or cancel it.
 */
export function ChangeView({ onEditTarget, onDone, repair }: ChangeViewProps) {
  const change = useProject((s) => s.change);
  const t = useT();
  const c = t.projects.change;
  const [finished, setFinished] = useState<string | null>(null);
  /** The project as it was with the change that was just cancelled. */
  const [cancelled, setCancelled] = useState<{ project: ProjectData; at: string } | null>(null);
  const at = useProject((s) => s.config.meta.updatedAt);
  const load = useProject((s) => s.loadProject);

  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
          {change ? c.title : t.app.topBar.change}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {change ? change.name : c.title}
        </h1>
        {!change && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>}
      </header>
      {finished && (
        <Banner tone="success" title={c.finished(finished)} onDismiss={() => setFinished(null)} />
      )}
      {/* Only while nothing else was changed: it would be lost. */}
      {cancelled && !change && cancelled.at === at && (
        <Banner
          tone="info"
          title={c.cancelled(cancelled.project.change!.name)}
          onDismiss={() => setCancelled(null)}
        >
          <Button
            className="mt-1"
            icon={<Redo2 className="h-4 w-4" aria-hidden />}
            onClick={() => {
              load(cancelled.project);
              setCancelled(null);
            }}
          >
            {c.bringBack}
          </Button>
        </Banner>
      )}
      {change ? (
        <OpenChange
          change={change}
          onCancelled={(project) =>
            setCancelled({ project, at: projectStore.getState().config.meta.updatedAt })
          }
          onEditTarget={onEditTarget}
          onFinished={(name, r) => {
            onDone(r);
            if (r.ok) setFinished(name);
          }}
        />
      ) : (
        <StartChange
          key={repair ? `${repair.kind}-${repair.node}` : 'plan'}
          initial={repair}
          onEditTarget={onEditTarget}
        />
      )}
    </div>
  );
}
