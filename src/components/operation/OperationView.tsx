import { ArrowRight, CircleCheck, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { isBuilt } from '../../engine/changePicture.ts';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { documentConfig } from '../../engine/report/documentProject.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { checkCommand, checkPeers } from '../../engine/verifyServers.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { liveWarnings, problemsOf } from '../../lib/operation.ts';
import { reviewDue } from '../../lib/risks.ts';
import { dueNow, localDay } from '../../lib/routines.ts';
import { goToSection } from '../../lib/sections.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { FindingCard } from '../health/FindingCard.tsx';
import { useRisks } from '../health/useRisks.tsx';
import { CheckLines } from '../output/CheckLines.tsx';
import { PlanSteps } from '../output/PlanSteps.tsx';
import { useServerReads } from '../output/useServerReads.ts';
import { HistoryPanel } from '../service/HistoryPanel.tsx';
import { ReadPanel } from '../service/ReadPanel.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { AccessPanel } from './AccessPanel.tsx';
import { MemoryTable } from './MemoryTable.tsx';
import { MailPanel } from './MailPanel.tsx';
import { ReadyPanel } from './ReadyPanel.tsx';
import { RestoreTestPanel } from './RestoreTestPanel.tsx';
import { TaskList } from './TaskList.tsx';
import { TaskLogTable } from './TaskLogTable.tsx';
import { Tasks } from './Tasks.tsx';
import { UpdatesPanel } from './UpdatesPanel.tsx';
import { useClusterState, useForecast, useRiskRoutines, useRoutines } from './useOperation.ts';

/**
 * The cluster in use: how it is and what is to do today, then what comes round again, what is
 * done once, and how its servers changed over time.
 */
export function OperationView() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const ticks = useProject((s) => s.checklistState);
  const plan = useDeploymentPlan();
  const routines = useRoutines();
  const risks = useRiskRoutines();
  const t = useT();
  const o = t.output.operation;
  const built = isBuilt(config, servers, ticks);
  const due = dueNow(routines);
  const rest = routines.filter((r) => !due.includes(r));
  const once = plan.operate.filter((s) => !s.every && !s.own);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{config.meta.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{o.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{o.intro}</p>
      </header>

      {!built && (
        <Banner tone="info" title={o.notBuilt}>
          <p>{o.notBuiltText}</p>
          <Button
            className="mt-2"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => (window.location.hash = toHash({ view: 'output', tab: 'overview' }))}
          >
            {t.app.topBar.deploymentPlan}
          </Button>
        </Banner>
      )}

      {built && (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
            <div className="flex min-w-0 flex-col gap-5">
              <Today
                due={due}
                undated={rest.filter((r) => r.state === 'never').length}
                built={built}
              />
              <Tasks routines={routines} rest={rest} risks={risks} />
              {once.length > 0 && (
                <section
                  id="op-once"
                  aria-labelledby="plan-once"
                  className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col gap-4"
                >
                  <h2 id="plan-once" className="text-lg font-semibold">
                    {t.output.view.routines.once}
                  </h2>
                  <PlanSteps steps={once} level={3} />
                </section>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              <Health />
            </div>
          </div>
          <UpdatesPanel />
          <RestoreTestPanel />
          <AccessPanel />
          <TaskLogTable />
          {hasService && <HistoryPanel />}
          {hasService && isAdmin && <MailPanel />}
          <FormSection
            id="op-ready"
            title={t.projects.ready.title}
            description={t.projects.ready.text}
          >
            <ReadyPanel />
          </FormSection>
          <AfterLoss />
        </>
      )}
    </div>
  );
}

/** The way back when the whole cluster is gone; one server or disk is a change. */
function AfterLoss() {
  const t = useT().projects.rebuild;
  return (
    <FormSection id="op-loss" title={t.section} description={t.sectionText}>
      <div>
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => (window.location.hash = toHash({ view: 'rebuild' }))}
        >
          {t.title}
        </Button>
      </div>
    </FormSection>
  );
}

/** What needs someone now: what the last read found wrong, then the routines that are due. */
function Today({
  due,
  undated,
  built,
}: {
  due: ReturnType<typeof useRoutines>;
  /** Routines nobody has ever recorded: whether they are due is not known. */
  undated: number;
  built: boolean;
}) {
  const t = useT();
  const o = t.output.operation;
  const state = useClusterState();
  const evaluation = useEvaluation();
  const { card, dialog } = useRisks();
  const forecast = useForecast();
  const problems = [...problemsOf(state), ...forecast];
  const today = localDay();
  const risks = evaluation.findings.filter((f) => reviewDue(f, today));
  const warnings = useMemo(() => liveWarnings(evaluation.findings), [evaluation.findings]);
  const wrong = problems.length + warnings.length;
  const unread = built && state.readAt === '';
  const quiet = wrong === 0 && due.length === 0 && risks.length === 0;
  return (
    <FormSection id="op-today" title={o.today}>
      {quiet && (
        <p className="flex items-start gap-2 text-sm">
          <CircleCheck
            aria-hidden
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          {state.readAt && !state.stale ? o.allWell : o.nothingDue}
        </p>
      )}
      {built && (unread || state.stale) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-500/10 px-4 py-3">
          <p className="min-w-0 flex-1 basis-64 text-sm">{unread ? o.neverRead : o.oldRead}</p>
          <Button
            icon={<RefreshCw className="h-4 w-4" aria-hidden />}
            onClick={() => goToSection('op-health')}
          >
            {o.toRead}
          </Button>
        </div>
      )}
      {wrong > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{o.wrong(wrong)}</h3>
          {problems.length > 0 && <CheckLines lines={problems} />}
          {warnings.length > 0 && (
            <ul className="flex flex-col gap-2">
              {warnings.map((f) => (
                <FindingCard key={f.ruleId} finding={f} onOperation {...card} />
              ))}
            </ul>
          )}
        </div>
      )}
      {due.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t.output.view.guide.due(due.length)}</h3>
          <TaskList routines={due} />
        </div>
      )}
      {risks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold">{t.health.review.due(risks.length)}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.health.review.dueText}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {risks.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...card} />
            ))}
          </ul>
        </div>
      )}
      {built && undated > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {o.undated(undated)}
          <button
            type="button"
            onClick={() => goToSection('plan-routines')}
            className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.output.view.routines.open}
          </button>
        </p>
      )}
      {dialog}
    </FormSection>
  );
}

/** Every check of the last read, and the ways to read the servers again. */
function Health() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const dates = useDateLocale();
  const c = useT().projects.change.check;
  const o = useT().output.operation;
  const state = useClusterState();
  const { messages, load } = useServerReads();
  const running = useMemo(
    () => (change ? documentConfig(config, change) : (asRuns ?? config)),
    [asRuns, change, config],
  );
  const network = useMemo(() => planNetwork(running), [running]);
  const failed = messages.filter((m) => m.state === 'fail');
  return (
    <FormSection id="op-health" title={o.health} description={o.healthText}>
      {state.readAt && (
        <p
          className={`text-sm ${state.stale ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
        >
          {c.readAt(new Date(state.readAt).toLocaleString(dates))}
        </p>
      )}
      {[
        { title: c.health, lines: state.health },
        { title: c.backups, lines: state.backups },
      ]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <div key={g.title} className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">{g.title}</h3>
            <CheckLines lines={g.lines} />
          </div>
        ))}
      <MemoryTable />
      <div aria-live="polite" className="empty:hidden">
        {failed.length > 0 && <CheckLines lines={failed} />}
      </div>
      <ReadPanel
        onLoad={load}
        peers={checkPeers(running, network)}
        command={checkCommand(running, network, COLLECTOR_FILENAME)}
        openByHand={!state.readAt}
      />
    </FormSection>
  );
}
