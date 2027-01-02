// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/** The deployment has ended: what is on these pages is how it was done, not something to do. */
export function PlanEnded({
  over,
  children,
}: {
  /** Handed over too: there is nothing left on these pages. */
  over: boolean;
  /** What is still to do, as long as there is something. */
  children?: ReactNode;
}) {
  const t = useT().output.view.ended;
  const dates = useDateLocale();
  const c = useT().projects.change;
  const change = useProject((s) => s.change !== undefined);
  const at = useProject((s) => s.deployed?.at);
  const cluster = useProject((s) => s.config.cluster);
  const day = at ? new Date(at).toLocaleDateString(dates, { dateStyle: 'medium' }) : '';
  return (
    <>
      <section
        aria-labelledby="plan-ended"
        className="flex flex-col gap-3 rounded-md border-l-4 border-emerald-600 bg-white p-4 text-sm dark:border-emerald-500 dark:bg-slate-900"
      >
        <div className="flex items-start gap-3">
          <CircleCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          <div>
            <h2 id="plan-ended" className="text-base font-semibold">
              {cluster.deployment === 'cluster' ? t.title(cluster.clusterName, day) : t.alone(day)}
            </h2>
            <p className="mt-1">{over ? t.over : t.left}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={over ? 'primary' : 'secondary'}
            onClick={() => openPage({ view: 'operation' })}
          >
            {t.toOperation}
          </Button>
          <Button onClick={() => openPage({ view: 'change' })}>
            {change ? c.open : t.toChange}
          </Button>
        </div>
      </section>
      {children}
    </>
  );
}

/** The way back, for a cluster that is set up from the beginning once more. */
export function StartOver({ onReset }: { onReset: () => void }) {
  const t = useT().output;
  const change = useProject((s) => s.change?.name);
  const [open, setOpen] = useState(false);
  return (
    <details className="text-sm" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">{t.view.ended.again}</summary>
      <p className="mt-2 max-w-prose">{t.view.ended.againText}</p>
      {change === undefined ? (
        <Button
          className="mt-2"
          variant="danger"
          onClick={() => window.confirm(t.checklist.confirmReset) && onReset()}
        >
          {t.checklist.reset}
        </Button>
      ) : (
        <p className="mt-2 max-w-prose font-medium">{t.view.ended.againBlocked(change)}</p>
      )}
    </details>
  );
}
