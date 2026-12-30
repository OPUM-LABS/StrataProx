import { useMemo } from 'react';
import { takenVlans } from '../../engine/guestVlans.ts';
import { portViews } from '../../engine/perServer.ts';
import { netKey } from '../../engine/router.ts';
import { serverNets } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { ServerNetSchema, type ServerNet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { RemoveNetwork, RoutedField, TextField, VlanField } from './NetworkFields.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedText } from './RoutedBy.tsx';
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
  const names = useMemo(
    () => [
      ...new Set(portViews(config, plan).flatMap((v) => v.plan.nets.find((n) => n.id === net.id)?.iface ?? [])), // prettier-ignore
    ],
    [config, plan, net.id],
  );
  const name = net.name || `VLAN ${net.vlan}`;
  const parse = (text: string): ParseResult<number> => {
    const r = parseVlanId(text);
    if (!r.ok) return r;
    if (r.value === null) return { ok: false, error: t.vlanNeeded };
    return r.value !== net.vlan && takenVlans(config).has(r.value)
      ? { ok: false, error: t.taken }
      : { ok: true, value: r.value };
  };
  return (
    <NetworkLine
      row={row}
      name={name}
      on={{ names: names.join(', '), kind: T.ipPlan.table.kinds.vlan }}
      vlan={String(net.vlan)}
      color={net.vlan}
      subnet={net.subnet || '–'}
      routed={<RoutedText of={netKey(net.id)} />}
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
      <TextField
        label={T.network.colSubnet}
        of={name}
        value={net.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => change(net.id, { subnet })}
        placeholder={T.bridges.noSubnet}
        mono
      />
      {names.length > 0 && <SitsOn what={{ net: net.id }} />}
      <RoutedField of={netKey(net.id)} name={name} />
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
