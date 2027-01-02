// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { netAddress, planForNode } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { addressesIn, vlanUsed } from '../../engine/networkUse.ts';
import { mostlyBy } from '../../engine/perServer.ts';
import { netKey } from '../../engine/router.ts';
import { serverNets } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { ServerNetSchema, type ServerNet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { RemoveNetwork, RoutedField, RowNote, TextField, VlanField } from './NetworkFields.tsx';
import { SubnetField } from './SubnetField.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { SitsOn } from './SitsOn.tsx';

const parseName = zodParser(ServerNetSchema.shape.name);
const parseSubnet = zodParser(ServerNetSchema.shape.subnet);

/** Networks of the servers beside those with a job StrataProx knows: a Linux VLAN each. */
export function ServerNetRows() {
  const config = useProject((s) => s.config);
  return serverNets(config).map((n, i) => <Row key={n.id} row={`net:${i}`} net={n} />);
}

function Row({ row, net }: { row: string; net: ServerNet }) {
  const T = useT().wizard;
  const t = T.guestVlans;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeServerNet);
  const remove = useProject((s) => s.removeServerNet);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const names = useMemo(() => {
    const on = (node: number) => planForNode(config, node, plan).nets.find((n) => n.id === net.id)?.iface; // prettier-ignore
    return allNodes(config).some((n) => on(n.index)) ? mostlyBy(config, (node) => on(node) ?? '–') : ''; // prettier-ignore
  }, [config, plan, net.id]);
  const range = addressesIn(config, (node) => netAddress(net, node));
  const name = net.name || `VLAN ${net.vlan}`;
  const parse = (text: string): ParseResult<number> => {
    const r = parseVlanId(text);
    if (!r.ok) return r;
    if (r.value === null) return { ok: false, error: t.vlanNeeded };
    const used = r.value === net.vlan ? null : vlanUsed(config, r.value, row, locale);
    return used
      ? { ok: false, error: t.taken(used.by, r.value, used.free) }
      : { ok: true, value: r.value };
  };
  return (
    <NetworkLine
      row={row}
      name={name}
      on={{ names, kind: T.ipPlan.table.kinds.vlan }}
      vlan={String(net.vlan)}
      color={net.vlan}
      subnet={net.subnet || '–'}
      routed={netKey(net.id)}
      alert={
        !config.network.switch.vlan8021q && (
          <p className="text-xs text-amber-800 dark:text-amber-400">{T.portVlans.noVlans}</p>
        )
      }
    >
      <TextField
        label={t.name}
        of={name}
        value={net.name}
        parse={parseName}
        onCommit={(next) => change(net.id, { name: next })}
        placeholder={T.serverNets.namePlaceholder}
      />
      <VlanField
        of={name}
        vlan={net.vlan}
        value={net.vlan}
        format={String}
        parse={parse}
        onCommit={(vlan) => change(net.id, { vlan })}
      />
      <SubnetField
        of={name}
        value={net.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => change(net.id, { subnet })}
        placeholder={T.bridges.noSubnet}
      />
      {names && <SitsOn what={{ net: net.id }} />}
      <RoutedField of={netKey(net.id)} name={name} />
      {range && <RowNote>{T.serverNets.addresses(range)}</RowNote>}
      <RemoveNetwork
        label={t.remove(name)}
        onRemove={() => {
          remove(net.id);
          return true;
        }}
      />
    </NetworkLine>
  );
}
