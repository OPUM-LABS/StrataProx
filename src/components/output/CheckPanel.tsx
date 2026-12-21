import { CircleCheck, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { checkCommand, checkPeers, verifyServers } from '../../engine/verifyServers.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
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
import { CheckLines } from './CheckLines.tsx';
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
  const dates = useDateLocale();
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

  const read = report.servers.filter((s) => s.collectedAt);
  const unread = report.servers.filter((s) => !s.collectedAt).map((s) => s.node.hostname);
  const all = [...report.cluster, ...report.servers.flatMap((s) => s.lines)];
  const failed = all.filter((l) => l.state === 'fail').length;
  const unknown = all.filter((l) => l.state === 'unknown').length;
  const fits = failed === 0 && unread.length === 0;
  /** Only what differs, per place. */
  const differences = [
    { name: c.cluster, lines: report.cluster },
    ...report.servers.map((s) => ({ name: s.node.hostname, lines: s.lines })),
  ]
    .map((p) => ({ ...p, lines: p.lines.filter((l) => l.state === 'fail') }))
    .filter((p) => p.lines.length > 0);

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
      lead={
        read.length > 0 &&
        fits && (
          <CircleCheck
            className="h-5 w-5 text-emerald-600 dark:text-emerald-400"
            aria-label={c.state.pass}
          />
        )
      }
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
              variant={read.length > 0 && fits ? 'secondary' : 'primary'}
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
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {read.length > 0 && (
          <Banner
            tone={failed > 0 ? 'warning' : fits ? 'success' : 'info'}
            title={failed > 0 ? c.differs(failed) : fits ? c.fits : c.fitsSoFar}
          >
            {unread.length > 0 && <p>{c.unread(unread.join(', '))}</p>}
            {unknown > 0 && <p>{c.unknown(unknown)}</p>}
            {failing.length > 0 && (
              <p>{c.failing(failing.map((k) => titles.get(k)!).join(' · '))}</p>
            )}
          </Banner>
        )}
      </div>
      {differences.map((d) => (
        <div key={d.name} className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{d.name}</h3>
          <CheckLines lines={d.lines} />
        </div>
      ))}

      {read.length > 0 && (
        <>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{c.all(all.length)}</summary>
            <div className="mt-3 flex flex-col gap-4">
              {report.cluster.length > 0 && (
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-medium">{c.cluster}</h3>
                  <CheckLines lines={report.cluster} />
                </div>
              )}
              {report.servers.map((s) => (
                <div key={s.node.index} className="flex flex-col gap-1">
                  <h3 className="text-sm font-medium">
                    <span className="font-mono">{s.node.hostname}</span>
                    <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-400">
                      {s.collectedAt
                        ? c.readAt(new Date(s.collectedAt).toLocaleString(dates))
                        : c.notRead}
                    </span>
                  </h3>
                  {s.lines.length > 0 && <CheckLines lines={s.lines} />}
                </div>
              ))}
            </div>
          </details>
          {tickable.length > 0 && (
            <div>
              <Button onClick={() => tickable.forEach((k) => setStep(k, true))}>
                {c.tick(tickable.length)}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Whether it is needed is known once the deployment is. */}
      {(link.state !== undefined || link.error) && (
        <details open={!deployment && read.length === 0}>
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
