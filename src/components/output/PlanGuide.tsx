import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { chosenPath, type Guide as DeployGuide } from '../../lib/deployGuide.ts';
import { isTest, prepareGroup } from '../../engine/deploymentPlan.ts';
import type { OutputTab } from '../../lib/hashNav.ts';
import { dueNow, localDay, routinesOf } from '../../lib/routines.ts';
import { planNext, type GuidedStage, type PlanTask } from '../../lib/planNext.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepGuide } from '../ui/StepGuide.tsx';
import { stageText } from './planStages.ts';

/** Opens a stage, or the Operation page, and goes to one of its sections; for a server, with that one chosen. */
export type GoToPlan = (tab: OutputTab | 'operate', section?: string, node?: number) => void;

interface PlanGuideProps {
  fromApp: boolean;
  /** Steps the last read shows as not done. */
  failing: string[];
  onGo: GoToPlan;
}

/** Where the whole plan stands, on its first page: the one next thing across all stages. */
export function PlanGuide({ guide, ...props }: PlanGuideProps & { guide: DeployGuide | null }) {
  const t = useT().service.deploy.guide;
  if (!guide) return <Guide deployment={null} {...props} />;
  // The step of the deployment's own guide, for the stage that sets up the servers.
  const step = guide.steps.findIndex((s) => s.state === 'now');
  const { id } = guide.steps[step]!;
  const what = id === 'install' ? t.steps.install : t.actions[guide.action].title(guide.host);
  return (
    <Guide
      deployment={{ allDone: guide.allDone }}
      doing={t.stepOf(step + 1, guide.steps.length, what)}
      {...props}
    />
  );
}

function Guide({
  fromApp,
  failing,
  onGo,
  deployment,
  doing,
}: PlanGuideProps & { deployment: { allDone: boolean } | null; doing?: string }) {
  const t = useT();
  const g = t.output.view.guide;
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const isCluster = plan.nodes.length > 1;
  const results = useProject((s) => s.testResults);
  const unanswered =
    chosenPath(
      useProject((s) => s.config.install),
      useProject((s) => s.config.meta.mode),
    ) === null;
  const failedTests = Object.keys(results ?? {}).filter((k) => results![k]!.result === 'failed');
  const deployed = useProject((s) => s.deployed?.complete === true);
  const routinesDone = useProject((s) => s.routinesDone);
  const log = useProject((s) => s.taskLog);
  const due = dueNow(routinesOf(plan.operate, routinesDone, localDay(), log)).map(
    (r) => r.step.key,
  );
  const next = planNext({ deployed, plan, ticks, fromApp, deployment, failing, failedTests, due });
  const stage = (id: GuidedStage) => stageText(t, id, isCluster, fromApp).title;
  const s = t.output.view.script;

  const { title, text, go } = ((
    task: PlanTask,
  ): { title: string; text: string; go?: () => void } => {
    const at = next.at ?? 'operate';
    switch (task.kind) {
      case 'done':
        return { title: g.done, text: g.doneText, go: () => onGo('export', 'plan-handover') };
      case 'due': {
        const first = plan.operate.find((x) => x.key === task.keys[0])!;
        return {
          title: g.now(task.keys.length === 1 ? first.title : g.due(task.keys.length)),
          text: g.dueText,
          go: () => onGo('operate', 'plan-routines'),
        };
      }
      case 'deploy':
        return {
          title: g.now(stage('node')),
          text: doing ?? g.deployStart,
          go: () => onGo('node'),
        };
      case 'failing':
        return {
          title: g.now(g.failing(task.keys.length)),
          text: g.failingText,
          go: () => onGo('verify', 'plan-check'),
        };
      case 'check':
        return {
          title: g.now(t.output.check.title),
          text: g.checkText,
          go: () => onGo('verify', 'plan-check'),
        };
      case 'script': {
        const host = plan.nodes[task.node - 1]!.hostname;
        const [name, section] =
          task.script === 'server'
            ? [s.title(host), `plan-script-${host}`]
            : task.script === 'pbs'
              ? [s.pbsTitle, 'plan-pbs-script']
              : isCluster
                ? [s.clusterTitle(host), 'plan-cluster-script']
                : [s.singleTitle(host), 'plan-single-script'];
        return {
          title: g.now(name),
          text: g.inStage(stage(at)),
          go: () => onGo(at, section, task.node),
        };
      }
      case 'step':
        if (fromApp && unanswered && prepareGroup(task.step) === 'install')
          return {
            title: g.now(t.service.deploy.guide.path.label),
            text: g.answerIn(stage(at)),
            go: () => onGo(at, 'plan-install'),
          };
        if (task.step.every || task.step.own)
          return {
            title: g.now(task.step.title),
            text: g.routineText,
            go: () => onGo(at, 'plan-routines'),
          };
        if (isTest(task.step))
          return {
            title: g.now(task.step.title),
            text: failedTests.includes(task.step.key) ? g.testAgain : g.testText,
            go: () => onGo(at, 'plan-tests'),
          };
        return {
          title: g.now(task.step.title),
          text: task.step.kind === 'script' ? g.leftOut : g.inStage(stage(at)),
          go: () =>
            onGo(
              at,
              task.step.kind === 'script' ? 'plan-by-app' : `plan-${task.step.key}`,
              Number(task.step.key.split('@')[1] ?? 1),
            ),
        };
    }
  })(next.task);
  const open = next.stages.filter((x) => x.state === 'open');
  return (
    <StepGuide
      title={g.title}
      steps={next.stages.map((x) => ({
        ...x,
        label: stage(x.id),
        note: x.state === 'open' ? g.open : undefined,
      }))}
      now={{ title, text }}
      go={go}
      away
    >
      {open.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {g.stillOpen}
          {open.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => onGo(x.id)}
              className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {stage(x.id)}
            </button>
          ))}
        </p>
      )}
    </StepGuide>
  );
}
