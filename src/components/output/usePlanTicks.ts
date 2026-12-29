import { pbsStorageId } from '../../model/backupTargets.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { provenKeys, stepsDoneIn, tellsSteps } from '../../engine/scriptSteps.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { verifyServers, type VerifyReport } from '../../engine/verifyServers.ts';
import { useLocale } from '../../i18n/index.ts';
import { runOutput } from '../../lib/serviceApi.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

/**
 * Ticks the steps that the last read or a script from the app shows as done. A tick taken off by
 * hand stays off. Returns the steps the last read shows as not done, and why others are open.
 */
export function usePlanTicks(
  deployment: Deployment | null,
): Pick<VerifyReport, 'failing' | 'reasons'> {
  const { config, servers } = useShown();
  const tick = useProject((s) => s.tickSteps);
  const ticks = useProject((s) => s.checklistState);
  const acceptances = useProject((s) => s.riskAcceptances);
  const network = useNetworkPlan();
  const plan = useDeploymentPlan();
  const locale = useLocale();
  const report = useMemo(
    () => verifyServers(config, network, servers, locale),
    [config, network, servers, locale],
  );

  /** The steps each finished run did, from its output; a new deployment counts from 1 again. */
  const [read, setRead] = useState<{ of: string; steps: ReadonlyMap<number, string[]> }>({
    of: '',
    steps: new Map(),
  });
  const asked = useRef(new Set<string>());
  const pbs = pbsStorageId(config);
  useEffect(() => {
    if (!deployment) return;
    const of = deployment.createdAt;
    for (const r of deployment.runs) {
      const key = `${of} ${r.n}`;
      if (!tellsSteps(r) || asked.current.has(key)) continue;
      asked.current.add(key);
      const { step } = r;
      runOutput(r.n, 0).then(
        (bytes) => {
          const steps = stepsDoneIn(step, new TextDecoder().decode(bytes), pbs);
          setRead((old) => ({
            of,
            steps: new Map(old.of === of ? old.steps : []).set(r.n, steps),
          }));
        },
        // Asked again with the next change.
        () => asked.current.delete(key),
      );
    }
  }, [deployment, pbs]);

  useEffect(() => {
    // The plan of a running cluster is not carried out.
    if (config.meta.running) return;
    // The reads were just marked as outdated or replaced: this comes again with the new ones.
    if (projectStore.getState().servers !== servers) return;
    const keys = [...plan.perNode.flat(), ...plan.cluster].map((s) => s.key);
    const finished = read.of === deployment?.createdAt ? read.steps : new Map<number, string[]>();
    const proven = provenKeys(keys, report.passing, deployment, finished);
    // Only root, and somebody answers for it: decided once, not again as a step.
    const rootOnly = config.security.admins.length === 0 && acceptances['operations.only-root'];
    tick(rootOnly ? [...proven, ...keys.filter((k) => k === 'security.admins')] : proven);
    // With the ticks: after a reset, what is proven is ticked again.
  }, [
    config.meta.running,
    config.security.admins,
    acceptances,
    servers,
    plan,
    report,
    deployment,
    read,
    ticks,
    tick,
  ]);

  return report;
}
