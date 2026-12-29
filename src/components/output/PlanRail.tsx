import { useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { isDone, shownStage, type WorkStage } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { FILED } from '../../lib/handover.ts';
import { isHandedOver } from '../../lib/inUse.ts';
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

/** What is done one after the other, with its number. */
const WORK_STAGES = OUTPUT_TABS.filter((x) => !['overview', 'order', 'export'].includes(x));

/** The plan's stages in order with their progress; what is no step of it sits apart. */
export function PlanRail({ current, onSelect }: PlanRailProps) {
  const plan = useDeploymentPlan();
  const state = useProject((s) => s.checklistState);
  const isCluster = plan.nodes.length > 1;
  const listRef = useScrollCurrentIntoView<HTMLOListElement>(current);
  const t = useT();
  const running = useProject((s) => s.config.meta.running);
  const over = useProject(isHandedOver);
  const mode = useDeployMode();
  const fromApp = canDeploy && !running && mode === 'app';
  // While one from the app is open its stage ends with it, whatever is ticked.
  const ended = useProject((s) => s.deployed !== undefined);
  const deploying = fromApp && !ended;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const network = useNetworkPlan();
  const wanted = useMemo(
    () => toOrder(billOfMaterials(config, network, locale, { prices: false })),
    [config, network, locale],
  );
  const ordered = isOrdered(wanted, state);
  const signed = useProject((s) => s.recordSigned !== undefined);

  return (
    <nav aria-label={t.output.view.sections} className="print:hidden">
      <ol ref={listRef} className="flex gap-1 overflow-x-auto lg:flex-col">
        {/* A running cluster is handed over with its documents. */}
        {OUTPUT_TABS.filter((x) => !(over && x === 'export')).map((tab) => {
          const active = tab === current;
          const Icon = STAGE_ICONS[tab];
          /** No stage of the setup, so it has no number: those are the same as on Home and Overview. */
          const apart = tab === 'overview' || tab === 'export' || tab === 'order';
          const work = !apart;
          const p = work ? shownStage(plan, tab as WorkStage, state) : null;
          const complete =
            tab === 'order'
              ? ordered
              : tab === 'export'
                ? signed && isDone(state, FILED)
                : p !== null && p.total > 0 && p.done === p.total && !(tab === 'node' && deploying);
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
                      ? 'border-slate-300 text-emerald-600 dark:border-slate-700 dark:text-emerald-400'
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
                    WORK_STAGES.indexOf(tab) + 1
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
