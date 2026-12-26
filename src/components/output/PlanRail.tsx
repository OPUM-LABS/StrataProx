import { useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { stageProgress, type WorkStage } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { isOrdered } from '../../lib/ordered.ts';
import { OUTPUT_TABS, type OutputTab } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { canDeploy } from '../../lib/service.ts';
import { STAGE_ICONS, stageText } from './planStages.ts';

interface PlanRailProps {
  current: OutputTab;
  onSelect: (tab: OutputTab) => void;
}

/** The plan's stages in order with their progress; what is no step of it sits apart. */
export function PlanRail({ current, onSelect }: PlanRailProps) {
  const plan = useDeploymentPlan();
  const state = useProject((s) => s.checklistState);
  const isCluster = plan.nodes.length > 1;
  const listRef = useScrollCurrentIntoView<HTMLOListElement>(current);
  const t = useT();
  const running = useProject((s) => s.config.meta.running);
  const mode = useDeployMode();
  const fromApp = canDeploy && !running && mode === 'app';
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const network = useNetworkPlan();
  const wanted = useMemo(
    () => toOrder(billOfMaterials(config, network, locale, { prices: false })),
    [config, network, locale],
  );
  const ordered = isOrdered(wanted, state);

  return (
    <nav aria-label={t.output.view.sections} className="print:hidden">
      <ol ref={listRef} className="flex gap-1 overflow-x-auto lg:flex-col">
        {/* A running cluster is handed over with its documents. */}
        {OUTPUT_TABS.filter((x) => !(running && x === 'export')).map((tab) => {
          const active = tab === current;
          const Icon = STAGE_ICONS[tab];
          /** To read or to pass on: nothing in it gets done, so it has no number. */
          const apart = tab === 'overview' || tab === 'export';
          const work = !apart && tab !== 'order';
          const p = work ? stageProgress(plan, tab as WorkStage, state) : null;
          const complete =
            tab === 'order' ? ordered : p !== null && p.total > 0 && p.done === p.total;
          const sub =
            tab === 'overview'
              ? t.output.view.overviewRail
              : tab === 'order'
                ? !ordered
                  ? t.output.view.orderRail
                  : t.output.order[wanted.length === 0 ? 'nothing' : 'isOrdered']
                : tab === 'export'
                  ? t.output.view.exportRail
                  : t.output.view.progress(p!.done, p!.total);
          return (
            <li
              key={tab}
              className={`shrink-0 ${tab === 'export' ? 'lg:mt-2 lg:border-t lg:border-slate-200 lg:pt-2 lg:dark:border-slate-800' : tab === 'overview' ? 'lg:mb-2 lg:border-b lg:border-slate-200 lg:pb-2 lg:dark:border-slate-800' : ''}`}
            >
              <button
                type="button"
                onClick={() => onSelect(tab)}
                aria-current={active ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent-500 ${
                  active
                    ? 'bg-slate-200/70 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs ${
                    complete
                      ? 'border-emerald-500 bg-emerald-500 text-white dark:border-emerald-500'
                      : active
                        ? 'border-accent-500 text-accent-700 dark:text-accent-400'
                        : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {complete ? (
                    <Check
                      className="h-4 w-4"
                      aria-label={p ? t.output.view.progress(p.done, p.total) : sub}
                    />
                  ) : apart ? (
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    OUTPUT_TABS.indexOf(tab)
                  )}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
                    {!apart && <Icon className="h-3.5 w-3.5 opacity-70" aria-hidden />}
                    {stageText(t, tab, isCluster, fromApp).title}
                  </span>
                  <span className="hidden text-xs text-slate-600 lg:block dark:text-slate-400">
                    {sub}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
