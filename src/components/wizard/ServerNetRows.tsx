import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { takenVlans } from '../../engine/guestVlans.ts';
import { portViews } from '../../engine/perServer.ts';
import { netKey } from '../../engine/router.ts';
import { serverNets } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { ServerNetSchema, type ServerNet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedBy } from './RoutedBy.tsx';
import { InterfaceLine, SitsOn } from './SitsOn.tsx';

const parseName = zodParser(ServerNetSchema.shape.name);
const parseSubnet = zodParser(ServerNetSchema.shape.subnet);

/** Networks of the servers beside those with a job StrataProx knows: a Linux VLAN each. */
export function ServerNetRows() {
  const config = useProject((s) => s.config);
  return serverNets(config).map((n) => (
    <li key={n.id} data-network={`net:${n.id}`} className="py-2">
      <Row net={n} />
    </li>
  ));
}

function Row({ net }: { net: ServerNet }) {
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
  const [open, setOpen] = useState(false);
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
      name={
        <>
          <ValidatedInput
            value={net.name}
            parse={parseName}
            onCommit={(next) => change(net.id, { name: next })}
            placeholder={T.serverNets.namePlaceholder}
            ariaLabel={`${t.name}: ${name}`}
          />
          {names.length > 0 && (
            <InterfaceLine
              names={names}
              kind="vlan"
              label={name}
              open={open}
              onOpen={() => setOpen(!open)}
            />
          )}
        </>
      }
      color={{ vlan: net.vlan, name }}
      vlan={
        <ValidatedInput
          value={net.vlan}
          format={String}
          parse={parse}
          onCommit={(vlan) => change(net.id, { vlan })}
          ariaLabel={T.network.vlanIdAria(name)}
          mono
        />
      }
      subnet={
        <ValidatedInput
          value={net.subnet}
          parse={parseSubnet}
          onCommit={(subnet) => change(net.id, { subnet })}
          placeholder={T.bridges.noSubnet}
          ariaLabel={T.network.subnetAria(name)}
          mono
        />
      }
      routed={<RoutedBy of={netKey(net.id)} name={name} />}
      action={
        <Button
          variant="ghost"
          className="px-1.5!"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={t.remove(name)}
          title={t.remove(name)}
          onClick={() => remove(net.id)}
        />
      }
    >
      {!config.network.switch.vlan8021q && (
        <p className="text-xs text-amber-800 dark:text-amber-400">{T.portVlans.noVlans}</p>
      )}
      {open && names.length > 0 && <SitsOn what={{ net: net.id }} />}
    </NetworkLine>
  );
}
