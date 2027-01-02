// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  configForNode,
  nicNameConflict,
  namedNics,
  nodesWithOwnNicNames,
  nodesWithOwnPorts,
  type NamedNic,
} from '../../model/nicNames.ts';
import { IfaceNameSchema } from '../../model/schema.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { isInUse } from '../../lib/inUse.ts';
import { canDeploy } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { PortFinder } from '../reading/PortFinder.tsx';
import { Socket } from '../reading/Socket.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { Info } from '../ui/Info.tsx';
import { ServerPick, type ServerChoice } from '../ui/ServerPick.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { portUsage } from './portUsage.ts';

/** What the network ports are called on the servers, for all of them or one. */
export function NicNames() {
  const config = useProject((s) => s.config);
  const setNicName = useProject((s) => s.setNicName);
  const setNodeNicName = useProject((s) => s.setNodeNicName);
  const basePlan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  // Servers with ports of their own have names of their own; the others share the common ones.
  const apart = useMemo(() => new Set(nodesWithOwnPorts(config)), [config]);
  const shared = nodes.filter((n) => !apart.has(n.index));
  // 0 = the common names; otherwise a 1-based node number.
  const [selected, setSelected] = useState(0);
  const first = shared.length > 0 ? 0 : nodes[0]!.index;
  const node = selected > nodes.length || selected === 0 ? first : selected;
  const nics = useMemo(() => namedNics(config, node || undefined), [config, node]);
  const plan = useMemo(
    () => (node ? planForNode(config, node, basePlan) : basePlan),
    [config, node, basePlan],
  );
  /** Ports of its own are no names of its own. */
  const namesGiven = (node: number) =>
    configForNode(config, node).network.nicGroups.some((g) => g.names?.some((x) => x !== '')) ||
    config.network.nodeNicNames?.[String(node)]?.some((g) => g.some((x) => x !== '')) === true;
  const customised = useMemo(() => new Set(nodesWithOwnNicNames(config)), [config]);
  /** The network cards of this server as read; empty = not read. */
  const cards = useProject((x) => x.servers[String(node)]?.nics);
  const has = (cards ?? []).map((i) => i.name);
  const pve9 = config.meta.pveVersion === 9;
  const t = useT();
  const s = t.wizard.nicNames;
  const inUse = useProject(isInUse);
  // From the ISO of StrataProx: before Proxmox VE runs on them.
  const finds = canDeploy && !inUse;

  const parserFor =
    (nic: NamedNic) =>
    (text: string): ParseResult<string> => {
      const name = text.trim();
      if (name === '') return { ok: true, value: '' };
      const r = IfaceNameSchema.safeParse(name);
      if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Invalid name' };
      const conflict = nicNameConflict(name, nic, nics);
      return conflict ? { ok: false, error: conflict } : { ok: true, value: name };
    };

  const mark = (
    <>
      <span className="ml-1 text-accent-700 dark:text-accent-400" aria-hidden>
        •
      </span>
      <span className="sr-only">{s.ownNames}</span>
    </>
  );
  // The only one with the common ports: these are simply its names.
  const alone = shared.length === 1 ? shared[0]!.hostname : null;
  const choices: ServerChoice[] = [
    ...(shared.length === 0
      ? []
      : apart.size === 0
        ? [{ key: 0, label: s.allNodes, words: true }]
        : [{ key: 0, label: shared.map((n) => n.hostname).join(', ') }]),
    ...nodes
      .filter((n) => !(alone && n.hostname === alone))
      .map((n) => ({
        ...{ key: n.index, label: n.hostname },
        ...(customised.has(n.index) && namesGiven(n.index) ? { mark } : {}),
      })),
  ];

  return (
    <div data-field="network.nicNames" className="flex flex-col gap-4">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {pve9 ? s.descriptionPve9 : s.descriptionPve8}
      </p>
      {nodes.length > 1 && (
        <ServerPick label={s.namesFor} choices={choices} value={node} onChange={setSelected} />
      )}
      {node > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {(apart.has(node) ? s.ownPortsNote : s.nodeNote)(nodes[node - 1]!.hostname)}
        </p>
      )}

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colNic}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colSpeed}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colUsedFor}
              </th>
              {(node > 0 || nodes.length === 1) && (
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {t.portFinder.socket}{' '}
                  <Info of={t.portFinder.socket}>{t.portFinder.socketHint}</Info>
                </th>
              )}
              <th scope="col" className="py-1.5 font-medium">
                {node
                  ? s.colNameOn(nodes[node - 1]!.hostname)
                  : alone && nodes.length > 1
                    ? s.colNameOn(alone)
                    : s.colNameOnHost}
              </th>
            </tr>
          </thead>
          <tbody>
            {nics.map((nic) => (
              <tr
                key={`${node}-${nic.group}-${nic.position}`}
                className="border-b border-slate-100 align-top last:border-0 dark:border-slate-800/60"
              >
                <td className="py-2 pr-3 font-mono" translate="no">
                  {nic.slot}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">
                  {t.common.num(NIC_SPEED_LABEL[nic.speed])}
                </td>
                <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                  {portUsage(plan, nic.name, t)}
                </td>
                {(node > 0 || nodes.length === 1) && (
                  <td className="py-1 pr-3">
                    <Socket node={node || 1} port={nic.name} named />
                  </td>
                )}
                <td className="w-56 py-1">
                  {node ? (
                    <ValidatedInput
                      value={nic.nodeSpecific ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNodeNicName(node, nic.group, nic.position, name)}
                      placeholder={nic.defaultName}
                      ariaLabel={s.nameOnNodeAria(nic.slot, nodes[node - 1]!.hostname)}
                      mono
                    />
                  ) : (
                    <ValidatedInput
                      value={nic.custom ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNicName(nic.group, nic.position, name)}
                      placeholder={nic.slot}
                      ariaLabel={s.nameAria(nic.slot, t.common.num(NIC_SPEED_LABEL[nic.speed]))}
                      mono
                    />
                  )}
                  {node > 0 && has.length > 0 && !has.includes(nic.name) && (
                    <p className="mt-1 text-[13px] font-medium text-amber-800 dark:text-amber-300">
                      {t.portFinder.notThere(nic.name, nodes[node - 1]!.hostname, has.join(', '))}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {finds ? (
        <section className="flex flex-col gap-3">
          <h4 className="text-sm font-medium">{t.portFinder.title}</h4>
          <PortFinder />
          <Fold title={t.portFinder.byHand}>
            <p className="text-xs text-slate-600 dark:text-slate-400">{s.identifyIntro}</p>
            <Commands text={s.identifyCommands} />
          </Fold>
        </section>
      ) : (
        <section>
          <h4 className="text-sm font-medium">{s.identifyTitle}</h4>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{s.identifyIntro}</p>
          <Commands text={s.identifyCommands} />
        </section>
      )}
    </div>
  );
}
