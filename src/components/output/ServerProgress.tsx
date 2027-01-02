// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import type { DeploymentPlan } from '../../engine/deploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { notReady, serverParts } from '../../lib/handProgress.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Track } from '../ui/GuidePart.tsx';

/** Every server with how far it is; the chosen one's steps are shown below. */
export function ServerProgress({
  plan,
  selected,
  onSelect,
}: {
  plan: DeploymentPlan;
  /** 1-based. */
  selected: number;
  onSelect: (node: number) => void;
}) {
  const t = useT().output.view.servers;
  const ticks = useProject((s) => s.checklistState);
  const waiting = notReady(plan, ticks);
  const next = waiting.includes(selected - 1) ? undefined : waiting[0];
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
        {plan.nodes.map((n, i) => {
          const on = n.index === selected;
          return (
            <li
              key={n.index}
              className={`relative flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 border-l-4 px-3 py-2 ${
                on
                  ? 'border-l-accent-500 bg-accent-500/10'
                  : 'border-l-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {/* The whole row can be clicked. */}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(n.index)}
                className={`min-w-20 cursor-pointer text-left font-mono text-sm after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent-500 ${on ? 'font-semibold' : ''}`}
              >
                {n.hostname}
              </button>
              <Track
                steps={serverParts(plan.perNode[i]!, ticks).map((p) => ({
                  label: t.parts[p.id],
                  state: p.state,
                }))}
              />
            </li>
          );
        })}
      </ul>
      {next !== undefined && (
        <div>
          <Button
            variant="primary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => onSelect(next + 1)}
          >
            {t.next(plan.nodes[next]!.hostname)}
          </Button>
        </div>
      )}
    </section>
  );
}
