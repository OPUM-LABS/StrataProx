import { useMemo } from 'react';
import { qdeviceGuide } from '../../engine/qdeviceGuide.ts';
import {
  allNodes,
  renderCephInit,
  renderClusterCommands,
  renderDatacenterCfg,
  renderFrr,
  renderHosts,
  renderInterfaces,
  renderSdnFabricSteps,
} from '../../engine/networkRenderer.ts';
import { renderSdnCommands } from '../../engine/sdnGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Checklist } from './Checklist.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';
import { Summary } from './Summary.tsx';

/** The whole plan as one document; only mounted while printing (see lib/printing.ts). */
export function PrintDocument() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  const guide = useMemo(() => qdeviceGuide(config, plan), [config, plan]);
  const showGuide =
    guide.applicability === 'required' ||
    guide.applicability === 'recommended' ||
    plan.derived.hasQDevice;
  const sdn = renderSdnFabricSteps(config, plan);
  const cluster = renderClusterCommands(config, plan);
  const datacenter = renderDatacenterCfg(config, plan);
  const ceph = renderCephInit(config, plan);
  const sdnZones = renderSdnCommands(config, plan);

  return (
    <div className="print-document hidden text-slate-900 print:block">
      <header className="mb-6 border-b border-slate-300 pb-3">
        <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
          Proxmox VE {config.meta.pveVersion} deployment plan · {APP_NAME} ·{' '}
          {new Date().toISOString().slice(0, 10)}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">{config.meta.name}</h1>
      </header>

      <Chapter title="Summary">
        <Summary />
      </Chapter>
      <Chapter title="Network" breakBefore>
        <NetworkMatrix />
      </Chapter>
      <Chapter title="Configuration" breakBefore>
        <div className="flex flex-col gap-4">
          {nodes.map((n) => {
            const frr = renderFrr(plan, n, config);
            return (
              <div key={n.index} className="flex flex-col gap-4">
                <CodeBlock
                  title={`/etc/network/interfaces — ${n.hostname}`}
                  code={renderInterfaces(config, plan, n)}
                />
                {frr && (
                  <CodeBlock title={`/etc/frr/frr.conf — ${n.hostname}`} code={frr.frrConf} />
                )}
              </div>
            );
          })}
          {sdn && <CodeBlock title="SDN Fabric (Proxmox VE 9)" code={sdn} />}
          <CodeBlock title="/etc/hosts (all nodes)" code={renderHosts(config, plan)} />
          {cluster && <CodeBlock title="Cluster creation & join" code={cluster} />}
          {datacenter && <CodeBlock title="/etc/pve/datacenter.cfg" code={datacenter} />}
          {ceph && <CodeBlock title="Ceph initialisation" code={ceph} />}
          {sdnZones && <CodeBlock title="SDN zones & VNets" code={sdnZones} />}
        </div>
      </Chapter>
      {showGuide && (
        <Chapter title="QDevice & 2-node HA guide" breakBefore>
          <QDeviceGuideView />
        </Chapter>
      )}
      <Chapter title="Implementation checklist" breakBefore>
        <Checklist />
      </Chapter>
    </div>
  );
}

function Chapter({
  title,
  breakBefore,
  children,
}: {
  title: string;
  breakBefore?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`mb-8 ${breakBefore ? 'break-before-page' : ''}`}>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
