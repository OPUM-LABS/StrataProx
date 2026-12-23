import { RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { checkCommand, checkPeers, verifyServers } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { runStep } from '../../lib/serviceApi.ts';
import { letsIn } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import type { DeploymentLink } from '../service/useDeployment.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';
import { useNow } from '../operation/useOperation.ts';
import { CheckLines } from './CheckLines.tsx';
import { CheckResult } from './CheckResult.tsx';
import { checkSummary } from './checkSummary.ts';
import { useServerReads } from './useServerReads.ts';

/**
 * Check the setup by reading the servers again (PLAN.md v1.5 item 3): first whether they match
 * the plan and what does not, then how to read them. With a deployment from the app that is one
 * button; otherwise the collector, with every planned address.
 */
export function CheckPanel({
  link,
  onServers,
}: {
  link: DeploymentLink;
  /** To the page of the deployment, to unlock its key. */
  onServers: () => void;
}) {
  const t = useT();
  const c = t.output.check;
  const locale = useLocale();
  const now = useNow();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const network = useNetworkPlan();
  const plan = useDeploymentPlan();
  const { messages, load } = useServerReads();
  const report = useMemo(
    () => verifyServers(config, network, servers, locale),
    [config, network, servers, locale],
  );

  const titles = useMemo(() => {
    const m = new Map<string, string>();
    plan.prepare.concat(plan.cluster, plan.verify).forEach((s) => m.set(s.key, s.title));
    plan.perNode.forEach((steps, i) =>
      steps.forEach((s) => {
        const host = plan.nodes[i]!.hostname;
        m.set(s.key, s.title.includes(host) ? s.title : `${s.title} (${host})`);
      }),
    );
    return m;
  }, [plan]);
  // Passing steps are ticked by themselves; left are those whose tick was taken off.
  const tickable = report.passing.filter((k) => titles.has(k) && !isDone(state, k));
  /** Ticked once, and not as planned any more. */
  const failing = report.failing.filter((k) => titles.has(k) && isDone(state, k));

  const { read, fits } = checkSummary(report, now);

  const deployment = link.state ?? null;
  const reachable = deployment?.servers.filter((s) => letsIn(s, deployment.runs)) ?? [];
  const reading = deployment?.runs.some((r) => r.step === 'read' && !r.end) ?? false;
  const unreachable =
    deployment?.servers.filter((s) => {
      const last = deployment.runs.find((r) => r.server === s.index && r.step === 'read');
      return last?.end && last.result !== 'ok';
    }) ?? [];
  const readAgain = () =>
    void link.act(async () => {
      await serviceProjects()?.pass();
      const project = serializeProject(pickProjectData(projectStore.getState()));
      await Promise.all(reachable.map((s) => runStep(s.index, 'read', project, locale, false)));
    });

  return (
    <FormSection
      id="plan-check"
      title={c.title}
      description={deployment ? c.introApp : c.intro}
      done={fits}
    >
      {link.error && <Banner tone="error" title={link.error} onDismiss={link.dismiss} />}
      {deployment && (
        <div className="flex flex-col items-start gap-2">
          {!deployment.open ? (
            <>
              <p className="text-sm">{c.locked}</p>
              <Button onClick={onServers}>{c.unlock}</Button>
            </>
          ) : reachable.length === 0 ? (
            <>
              <p className="text-sm">{c.notConnected}</p>
              <Button onClick={onServers}>{t.output.view.mode.toServers}</Button>
            </>
          ) : (
            <Button
              variant={fits ? 'secondary' : 'primary'}
              icon={<RefreshCw className="h-4 w-4" aria-hidden />}
              busy={reading}
              disabled={link.busy}
              onClick={readAgain}
            >
              {reading ? c.reading : c.readAgain}
            </Button>
          )}
          {!reading && unreachable.length > 0 && (
            <p className="text-sm text-red-700 dark:text-red-400">
              {c.unreachable(unreachable.map((s) => s.hostname).join(', '))}
            </p>
          )}
        </div>
      )}
      <CheckResult report={report}>
        {failing.length > 0 && <p>{c.failing(failing.map((k) => titles.get(k)!).join(' · '))}</p>}
      </CheckResult>
      {tickable.length > 0 && (
        <div>
          <Button onClick={() => tickable.forEach((k) => setStep(k, true))}>
            {c.tick(tickable.length)}
          </Button>
        </div>
      )}

      {/* Whether it is needed is known once the deployment is. */}
      {(link.state !== undefined || link.error) && (
        <details open={!deployment && !read}>
          <summary className="cursor-pointer text-sm font-medium">
            {deployment ? c.byHand : c.how}
          </summary>
          <div className="mt-3">
            <CollectorSteps
              command={checkCommand(config, network, COLLECTOR_FILENAME)}
              onLoad={load}
              peers={checkPeers(config, network)}
            />
          </div>
        </details>
      )}
      <div aria-live="polite">{messages.length > 0 && <CheckLines lines={messages} />}</div>
    </FormSection>
  );
}
