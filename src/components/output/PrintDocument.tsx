import { useMemo } from 'react';
import { AppFooter } from '../layout/AppFooter.tsx';
import { PortStrip } from '../layout/PortStrip.tsx';
import { qdeviceGuide } from '../../engine/qdeviceGuide.ts';
import { roleIp } from '../../engine/networkRenderer.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import { usePrintOptions } from '../../lib/printing.ts';
import { useProject } from '../../store/projectStore.ts';
import { ExpandCode } from '../ui/expandCode.ts';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { AlreadyDone } from './OutputView.tsx';
import { PlanSteps, ScriptCard } from './PlanSteps.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';
import { stageText } from './planStages.ts';
import { Summary } from './Summary.tsx';

/**
 * The whole plan as one document, in the order of the plan (PLAN.md v1.5 item 5); only
 * mounted while printing (see lib/printing.ts). Language and files follow the export panel.
 */
export function PrintDocument() {
  const config = useProject((s) => s.config);
  const network = useNetworkPlan();
  const plan = useDeploymentPlan();
  const { files } = usePrintOptions();
  const t = useT();
  const md = t.engine.markdown;
  const isCluster = plan.nodes.length > 1;
  const guide = useMemo(() => qdeviceGuide(config, network), [config, network]);
  const showGuide =
    guide.applicability === 'required' ||
    guide.applicability === 'recommended' ||
    network.derived.hasQDevice;
  const stage = (tab: Parameters<typeof stageText>[1]) => stageText(t, tab, isCluster);
  const first = plan.nodes[0]!;

  return (
    <ExpandCode.Provider value={files}>
      <div className="print-document hidden text-slate-900 print:block">
        <header className="mb-6 border-b border-slate-300 pb-3">
          <p className="font-mono text-xs text-slate-600">
            {md.generated(config.meta.pveVersion, APP_NAME, new Date().toISOString().slice(0, 10))}
          </p>
          <h1 className="mt-1 text-2xl font-semibold">{config.meta.name}</h1>
        </header>

        <Chapter n={1} title={stage('overview').title}>
          <div className="flex flex-col gap-5">
            <Summary />
            <AlreadyDone steps={plan.alreadyDone} />
            <h3 className="text-base font-semibold">{md.network}</h3>
            <NetworkMatrix />
            <PortStrip simulated={false} />
            {showGuide && (
              <>
                <h3 className="text-base font-semibold">{md.qdevice}</h3>
                <QDeviceGuideView />
              </>
            )}
          </div>
        </Chapter>

        <Chapter n={2} title={stage('prepare').title} intro={stage('prepare').intro}>
          <PlanSteps steps={plan.prepare} />
        </Chapter>

        <Chapter n={3} title={stage('node').title} intro={stage('node').intro}>
          {plan.nodes.map((n, i) => {
            const script = plan.scripts[i];
            return (
              <section key={n.index} className="mb-6 flex flex-col gap-3 break-inside-auto">
                <h3 className="text-base font-semibold">{n.fqdn}</h3>
                {script && (
                  <ScriptCard
                    script={script}
                    host={n.hostname}
                    address={roleIp(network, 'management', n)}
                  />
                )}
                <PlanSteps steps={plan.perNode[i] ?? []} />
              </section>
            );
          })}
        </Chapter>

        <Chapter n={4} title={stage('cluster').title} intro={stage('cluster').intro}>
          <div className="flex flex-col gap-3">
            {plan.clusterScript && (
              <ScriptCard
                cluster
                script={plan.clusterScript}
                host={first.hostname}
                address={roleIp(network, 'management', first)}
              />
            )}
            <PlanSteps steps={plan.cluster} />
          </div>
        </Chapter>

        <Chapter n={5} title={stage('verify').title} intro={stage('verify').intro}>
          <PlanSteps steps={plan.verify} />
        </Chapter>

        <Chapter n={6} title={stage('operate').title} intro={stage('operate').intro}>
          <PlanSteps steps={plan.operate} />
        </Chapter>
        <AppFooter className="mt-8 pt-3" />
      </div>
    </ExpandCode.Provider>
  );
}

function Chapter({
  n,
  title,
  intro,
  children,
}: {
  n: number;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`mb-8 ${n > 1 ? 'break-before-page' : ''}`}>
      <h2 className="text-lg font-semibold">
        {n}. {title}
      </h2>
      {intro && <p className="mb-4 text-sm text-slate-600">{intro}</p>}
      {!intro && <div className="mb-4" />}
      {children}
    </section>
  );
}
