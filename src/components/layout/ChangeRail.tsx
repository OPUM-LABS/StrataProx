import { scrollToElement } from '../../lib/scroll.ts';
import { useMemo } from 'react';
import { buildChangePlan } from '../../engine/changePlan.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * The left column of the change page, in the place of the wizard's step rail: the stages of
 * the open change with their progress, each a jump to its section. Empty while no change is
 * open, so the page keeps the same columns as the wizard and the plan.
 */
export function ChangeRail() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const state = useProject((s) => s.checklistState);
  const locale = useLocale();
  const t = useT();
  const c = t.projects.change;
  const plan = useMemo(
    () => (change ? buildChangePlan(config, change, locale) : null),
    [config, change, locale],
  );
  if (!plan) return null;

  const stages = [
    { id: 'before', steps: plan.before, title: c.stages.before.title },
    { id: 'change', steps: plan.change, title: c.stages.change.title },
    { id: 'after', steps: plan.after, title: c.stages.after.title },
  ];
  return (
    <nav aria-label={c.stagesLabel} className="print:hidden">
      <ol className="flex gap-1 overflow-x-auto lg:flex-col">
        {stages.map((s, i) => {
          const done = s.steps.filter((p) => isDone(state, p.key)).length;
          return (
            <li key={s.id} className="shrink-0">
              <a
                href={`#change-${s.id}`}
                onClick={(e) => {
                  // The hash is the router's: scroll instead of navigating.
                  e.preventDefault();
                  const target = document.getElementById(`change-${s.id}`);
                  if (target) scrollToElement(target);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-900"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-300 font-mono text-xs dark:border-slate-700">
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium whitespace-nowrap">{s.title}</span>
                  <span className="hidden text-xs text-slate-600 lg:block dark:text-slate-400">
                    {c.progress(done, s.steps.length)}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
