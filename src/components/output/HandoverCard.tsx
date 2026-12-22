import { ArrowRight } from 'lucide-react';
import { chapterOn } from '../../engine/report/build.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { FILED, handoverList, type HandoverId } from '../../lib/handover.ts';
import { toHash } from '../../lib/routes.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { StepCircle } from '../ui/StepGuide.tsx';
import type { GoToPlan } from './PlanGuide.tsx';

/** Whether the installation can be handed over, and where to go for what is left. */
export function HandoverCard({
  deployment,
  onGo,
}: {
  /** One from the app is still open; null where there can be none, or it is not known yet. */
  deployment: boolean | null;
  onGo: GoToPlan;
}) {
  const t = useT().output.export.handover;
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const routinesDone = useProject((s) => s.routinesDone);
  const report = useProject((s) => s.config.report);
  const running = useProject((s) => s.config.meta.running === true);
  const updateReport = useProject((s) => s.updateReport);
  const setStep = useProject((s) => s.setChecklistStep);
  const { counts } = useEvaluation();
  const list = handoverList({
    ...{ plan, ticks, routinesDone, running, record: chapterOn(report, 'handover', running) },
    findings: counts.critical + counts.warning,
    deployment,
  });
  const left = list.filter((i) => !i.done).length;
  const next = list.find((i) => !i.done)?.id;
  const go: Record<HandoverId, () => void> = {
    steps: () => onGo('overview'),
    tests: () => onGo('verify', 'plan-tests'),
    findings: () => onGo('overview', 'plan-issues'),
    routines: () => onGo('operate', 'plan-routines'),
    deployment: () => onGo('node', 'deploy-end'),
    record: () => {
      // The emergency sheet has no such chapter.
      const level = report.level === 'emergency' ? 'full' : report.level;
      updateReport({
        level,
        chapters: { ...report.chapters, [level]: { ...report.chapters[level], handover: true } },
      });
      window.location.hash = toHash({ view: 'docs' });
    },
    filed: () => setStep(FILED, true),
  };
  return (
    <FormSection
      id="plan-handover"
      title={t.title}
      description={left === 0 ? t.ready : t.text}
      aside={<span>{left === 0 ? t.complete : t.left(left)}</span>}
    >
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {list.map((item, i) => {
          const x: { title: string; done: string; open: (done: number, total: number) => string } =
            t.items[item.id];
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                <StepCircle state={item.done ? 'done' : item.id === next ? 'now' : 'later'}>
                  {i + 1}
                </StepCircle>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {x.title}
                    <span className="sr-only">, {item.done ? t.isDone : t.isOpen}</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {item.done ? x.done : x.open(...item.count)}
                  </p>
                </div>
              </div>
              {!item.done && (
                <Button
                  variant={item.id === next ? 'primary' : 'secondary'}
                  icon={
                    item.id === 'filed' ? undefined : <ArrowRight className="h-4 w-4" aria-hidden />
                  }
                  onClick={go[item.id]}
                >
                  {item.id === 'filed' ? t.tick : item.id === 'record' ? t.openRecord : t.go}
                  <span className="sr-only">: {x.title}</span>
                </Button>
              )}
              {item.done && item.id === 'filed' && (
                <Button variant="ghost" onClick={() => setStep(FILED, false)}>
                  {t.untick}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </FormSection>
  );
}
