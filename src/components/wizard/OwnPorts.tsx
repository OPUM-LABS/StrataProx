import { Plus, Undo2 } from 'lucide-react';
import { useMemo } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import {
  ownPortGroups,
  sharedPortNodes,
  withMoreOwnRow,
  withOwnPorts,
  withOwnRow,
  withoutOwnRow,
  withSharedPorts,
} from '../../engine/ownPorts.ts';
import { useT } from '../../i18n/index.ts';
import { MAX_NIC_GROUPS } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { PortRows } from './PortRows.tsx';

const selectClass =
  'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950';

/** Which server has other ports than the rest. At least one is left that has the common ones. */
export function OtherPorts() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const o = useT().wizard.ownServers;
  const hosts = allNodes(config);
  const shared = sharedPortNodes(config);
  if (hosts.length < 2) return null;
  return (
    <select
      data-field="network.nodePorts"
      aria-label={o.otherIn}
      value=""
      disabled={shared.length < 2}
      onChange={(e) => {
        // Read now: the edit may first wait for an answer, and the list is empty again by then.
        const node = Number(e.target.value);
        change((c) => withOwnPorts(c, node));
      }}
      className={`${selectClass} disabled:opacity-50`}
    >
      <option value="">{o.otherIn}</option>
      {shared.map((node) => (
        <option key={node} value={node}>
          {hosts[node - 1]!.hostname}
        </option>
      ))}
    </select>
  );
}

/** The servers with ports of their own, those that are alike together: a change counts for each. */
export function OwnPorts() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const t = useT();
  const o = t.wizard.ownServers;
  const hosts = useMemo(() => allNodes(config), [config]);
  const groups = useMemo(() => ownPortGroups(config), [config]);
  const shared = sharedPortNodes(config);
  const nameOf = (node: number) => hosts[node - 1]!.hostname;
  return groups.map(({ nodes, nicGroups }) => {
    const names = nodes.map(nameOf).join(', ');
    return (
      <PanelRow key={nodes[0]} cols={1}>
        <section aria-label={o.portsOf(names)} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h4 translate="no" className="font-mono text-sm font-semibold wrap-anywhere">
              {names}
            </h4>
            <span className="rounded-sm bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">
              {nodes.length === 1 ? o.hasOther : o.haveOther}
            </span>
          </div>
          <PortRows
            groups={nicGroups}
            nodes={nodes}
            hosts={names}
            onRow={(i, patch) => change((c) => withOwnRow(c, nodes, i, patch))}
            onRemove={(i) => change((c) => withoutOwnRow(c, nodes, i))}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="px-2! py-1! text-xs!"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
              disabled={nicGroups.length >= MAX_NIC_GROUPS}
              onClick={() => change((c) => withMoreOwnRow(c, nodes))}
            >
              {t.wizard.network.addNicRow}
              <span className="sr-only">: {names}</span>
            </Button>
            {shared.length > 1 && (
              <select
                aria-label={o.alsoIn(names)}
                value=""
                onChange={(e) => {
                  const node = Number(e.target.value);
                  change((c) => withOwnPorts(c, node, nodes[0]));
                }}
                className={`${selectClass} py-1! text-xs!`}
              >
                <option value="">{o.also}</option>
                {shared.map((node) => (
                  <option key={node} value={node}>
                    {nameOf(node)}
                  </option>
                ))}
              </select>
            )}
            {nodes.map((node) => (
              <Button
                key={node}
                variant="ghost"
                className="px-2! py-1! text-xs!"
                icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
                aria-label={o.resetAria(nameOf(node))}
                onClick={() => change((c) => withSharedPorts(c, node))}
              >
                {nodes.length === 1 ? o.reset : o.resetOne(nameOf(node))}
              </Button>
            ))}
          </div>
        </section>
      </PanelRow>
    );
  });
}
