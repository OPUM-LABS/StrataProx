import { useMemo } from 'react';
import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from '../../engine/collectorScript.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { checkCommand, checkPeers, verifyServers } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorInput } from '../wizard/CollectorInput.tsx';
import { CheckLines } from './CheckLines.tsx';
import { useServerReads } from './useServerReads.ts';

/**
 * Check the setup by reading the servers again (PLAN.md v1.5 item 3): the collector command
 * with every planned address, the read, what passes and fails, and ticking the steps it proves.
 */
export function CheckPanel() {
  const t = useT();
  const c = t.output.check;
  const locale = useLocale();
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
  const tickable = report.passing.filter((k) => titles.has(k) && !isDone(state, k));
  const failing = report.failing.filter((k) => titles.has(k));

  const read = report.servers.filter((s) => s.collectedAt);
  return (
    <FormSection id="plan-check" title={c.title} description={c.intro}>
      <Commands text={checkCommand(config, network, COLLECTOR_FILENAME)} />
      <CodeBlock
        title={t.wizard.inventory.script}
        description={c.scriptHint}
        code={COLLECTOR_SCRIPT}
        filename={COLLECTOR_FILENAME}
        foldable
      />
      <CollectorInput onLoad={load} peers={checkPeers(config, network)} />
      <div aria-live="polite">{messages.length > 0 && <CheckLines lines={messages} />}</div>

      {read.length > 0 && (
        <>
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
                    ? c.readAt(new Date(s.collectedAt).toLocaleString(locale))
                    : c.notRead}
                </span>
              </h3>
              {s.lines.length > 0 && <CheckLines lines={s.lines} />}
            </div>
          ))}
          {failing.length > 0 && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300">
              {c.failing(failing.map((k) => titles.get(k)!).join(' · '))}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={tickable.length === 0}
              onClick={() => tickable.forEach((k) => setStep(k, true))}
            >
              {c.tick(tickable.length)}
            </Button>
            {tickable.length === 0 && report.passing.some((k) => titles.has(k)) && (
              <span className="text-sm text-slate-600 dark:text-slate-400">{c.allTicked}</span>
            )}
          </div>
        </>
      )}
    </FormSection>
  );
}
