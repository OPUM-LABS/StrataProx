import { useMemo, useState } from 'react';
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
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';

/** Per-node config files and cluster-wide commands (PLAN.md §7.3). */
export function ConfigPreview() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  const [selected, setSelected] = useState(1);
  const node = nodes[Math.min(selected, nodes.length) - 1]!;

  const interfaces = renderInterfaces(config, plan, node);
  const frr = renderFrr(plan, node, config);
  const sdn = renderSdnFabricSteps(config, plan);
  const cluster = renderClusterCommands(config, plan);
  const datacenter = renderDatacenterCfg(config, plan);
  const ceph = renderCephInit(config, plan);
  const sdnZones = renderSdnCommands(config, plan);

  return (
    <div className="flex flex-col gap-5">
      {nodes.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600 dark:text-slate-400">Node:</span>
          {nodes.length <= 10 ? (
            <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
              {nodes.map((n) => (
                <button
                  key={n.index}
                  type="button"
                  aria-pressed={n.index === node.index}
                  onClick={() => setSelected(n.index)}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs ${
                    n.index === node.index
                      ? 'bg-white font-semibold shadow-sm dark:bg-slate-800'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {n.hostname}
                </button>
              ))}
            </div>
          ) : (
            <select
              aria-label="Node"
              value={node.index}
              onChange={(e) => setSelected(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {nodes.map((n) => (
                <option key={n.index} value={n.index}>
                  {n.hostname}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <CodeBlock
        title={`/etc/network/interfaces — ${node.hostname}`}
        description="Apply with `ifreload -a` (from the console, not over SSH on the interface you are changing)."
        code={interfaces}
        filename={`interfaces.${node.hostname}`}
      />

      {sdn && <CodeBlock title="SDN Fabric (Proxmox VE 9, recommended)" code={sdn} />}
      {frr && (
        <>
          <CodeBlock
            title={`/etc/frr/frr.conf — ${node.hostname}${sdn ? ' (manual alternative)' : ''}`}
            description={`apt install frr · enable ${frr.daemon} · systemctl restart frr`}
            code={frr.frrConf}
            filename={`frr.conf.${node.hostname}`}
          />
          <CodeBlock
            title="/etc/frr/daemons"
            code={`# enable the routing daemon\n${frr.daemonsCommand}\nsystemctl restart frr\n`}
          />
        </>
      )}

      <CodeBlock title="/etc/hosts (all nodes)" code={renderHosts(config, plan)} filename="hosts" />
      {cluster && (
        <CodeBlock title="Cluster creation & join" code={cluster} filename="cluster-setup.sh" />
      )}
      {datacenter && <CodeBlock title="/etc/pve/datacenter.cfg" code={datacenter} />}
      {ceph && <CodeBlock title="Ceph initialisation" code={ceph} />}
      {sdnZones && (
        <CodeBlock
          title="SDN zones & VNets (cluster-wide)"
          description="Run after the cluster is created. Equivalent to Datacenter → SDN in the GUI."
          code={sdnZones}
          filename="sdn-setup.sh"
        />
      )}
    </div>
  );
}
