// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { straysOf } from '../../lib/strays.ts';
import { currentServer } from '../../engine/updateRound.ts';
import { objections } from '../../engine/objections.ts';
import { changedSince } from '../../engine/changeGuests.ts';
import { goesOn } from '../../lib/useScrollCurrentIntoView.ts';
import { GitCompareArrows, Network, ShoppingCart } from 'lucide-react';
import { useMemo } from 'react';
import type { OutputTab } from '../../lib/hashNav.ts';
import { buildChangePlan } from '../../engine/changePlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { believed, changeNext, type ChangeStage } from '../../lib/changeNext.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { goToSection } from '../../lib/sections.ts';
import type { Change } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { PlanRail } from '../output/PlanRail.tsx';
import { PageRail } from '../ui/PageRail.tsx';
import { JumpRail } from '../ui/JumpRail.tsx';
import { isHandedOver } from '../../lib/inUse.ts';
import { StepCircle } from '../ui/StepGuide.tsx';

/**
 * The left column of the change page, in the place of the wizard's step rail: the ways to start
 * a change, or the stages of the open one with their progress, each a jump to its section.
 */
export function ChangeRail({
  plan,
  nics = false,
  onPlan,
}: {
  /** The open stage of the deployment plan, which a running cluster has for another one. */
  plan: OutputTab | null;
  /** New names for the network cards. */
  nics?: boolean;
  onPlan: (tab: OutputTab) => void;
}) {
  const running = useProject(isHandedOver);
  const t = useT();
  const naming = useProject((s) => s.nicRound !== undefined);
  const preparing = useProject((s) => s.preparing !== undefined);
  if (!running && !nics) return <Parts />;
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <PageRail
        label={t.app.topBar.change}
        current={plan === 'order' ? 'output' : nics ? 'nic-names' : plan ? null : 'change'}
        sections={false}
        pages={[
          { route: { view: 'change' }, title: t.projects.change.page, icon: GitCompareArrows },
          ...(nics || naming
            ? [{ route: { view: 'nic-names' as const }, title: t.guided.nics.title, icon: Network }]
            : []),
          ...(running && !preparing
            ? [
                {
                  ...{ route: { view: 'output' as const, tab: 'order' as const } },
                  ...{ title: t.output.view.stages.order.title, icon: ShoppingCart },
                },
              ]
            : []),
        ]}
      />
      {/* The plan of its deployment: only for whoever followed a link to it. */}
      {plan && plan !== 'order' ? (
        <PlanRail current={plan} onSelect={onPlan} />
      ) : (
        !nics && !plan && <Parts />
      )}
    </div>
  );
}

/** The parts of the change page. */
function Parts() {
  const change = useProject((s) => s.change);
  const history = useProject((s) => (s.history?.length ?? 0) > 0);
  const running = useProject(isHandedOver);
  const c = useT().projects.change;
  const preparing = useProject((s) => s.preparing !== undefined);
  // It has no steps to tick until it is started.
  if (preparing) return null;
  if (change) return <Stages change={change} />;
  return (
    <JumpRail
      label={c.startLabel}
      {...(running ? { heading: c.onPage } : {})}
      items={[
        { id: 'change-failed', title: c.failedTitle },
        { id: 'change-quick', title: c.quickTitle },
        { id: 'change-prepared', title: c.prepared.title },
        { id: 'change-own', title: c.ownTitle },
        ...(history ? [{ id: 'change-history', title: c.history.title }] : []),
      ]}
    />
  );
}

function Stages({ change }: { change: Change }) {
  const config = useProject((s) => s.config);
  const ticks = useProject((s) => s.checklistState);
  const locale = useLocale();
  const c = useT().projects.change;
  const guests = useProject((s) => s.guests);
  // As on the page: with what was read some steps come and go, and the count has to be the same.
  const servers = useProject((s) => s.servers);
  const backupServer = useProject((s) => s.backupServer);
  const plan = useMemo(
    () => buildChangePlan(config, change, locale, servers, backupServer, guests),
    [config, change, locale, servers, backupServer, guests],
  );
  /** Out for the work on it, by a maintenance that is still open. */
  const away = useProject((s) => (s.updateRound?.for === 'maintenance' ? (currentServer(s.updateRound) ?? 0) : (straysOf(s)?.node ?? 0))); // prettier-ignore
  const against = useMemo(
    () => objections([...plan.change, ...plan.after], (k) => ticks[k] === true, change, config, servers, locale, guests, away), // prettier-ignore
    [plan, ticks, change, config, servers, locale, guests, away],
  );
  if (plan.blockers.length > 0) return null;
  const go = (id: ChangeStage) => {
    if (id === 'target') return goToSection('change-differs');
    if (id === 'finish') return goToSection('change-finish');
    const target = document.getElementById(`change-${id}`);
    if (target) scrollToElement(target);
  };
  return (
    <nav aria-label={c.stagesLabel} className="print:hidden">
      <ol
        className={`flex gap-1 overflow-x-auto max-sm:flex-wrap max-sm:overflow-visible lg:flex-col ${goesOn}`}
      >
        {changeNext(
          plan,
          believed(ticks, against),
          plan.onlyDesign || changedSince(guests, change.guests).size > 0,
        ).stages.map((s, i) => (
          <li key={s.id} className="shrink-0" aria-current={s.state === 'now' ? 'step' : undefined}>
            <button
              type="button"
              onClick={() => go(s.id)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-900"
            >
              <StepCircle state={s.state}>{i + 1}</StepCircle>
              <span className="min-w-0">
                <span
                  className={`block text-sm whitespace-nowrap ${s.state === 'now' ? 'font-semibold text-slate-900 dark:text-slate-100' : 'font-medium'}`}
                >
                  {c.stages[s.id].title}
                </span>
                {s.steps.length > 0 && (
                  <span className="hidden text-xs text-slate-600 lg:block dark:text-slate-400">
                    {c.progress(s.done, s.steps.length)}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
