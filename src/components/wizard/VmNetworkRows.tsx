import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { wasThere } from '../../engine/guestCompare.ts';
import { guestNetworkIds } from '../../engine/guestList.ts';
import { guestsIn, guestVlans, takenVlans } from '../../engine/guestVlans.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import { usesVni } from '../../engine/networkGenerator.ts';
import { routesOnNode, sdnProblems, type SdnProblem } from '../../engine/sdnGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { hostIp } from '../../lib/ipv4.ts';
import { intParser, parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import {
  GuestVlanSchema,
  MAX_GUEST_VLANS,
  MAX_MORE_BRIDGES,
  MAX_SERVER_NETS,
  MAX_VNETS,
  MAX_VNI,
  SdnIdSchema,
  VnetSchema,
  type GuestVlan,
  type Vnet,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { MenuButton } from '../ui/MenuButton.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedBy } from './RoutedBy.tsx';

const parseName = zodParser(GuestVlanSchema.shape.name);
const parseSubnet = zodParser(GuestVlanSchema.shape.subnet);
const parseId = zodParser(SdnIdSchema);
const parseAlias = zodParser(VnetSchema.shape.alias);
const parseVnetSubnet = zodParser(VnetSchema.shape.subnet);
const parseGateway = zodParser(VnetSchema.shape.gateway);
/** Looks like the other buttons, not like the small dashed ones. */
const BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-600 dark:bg-slate-800';

/** One more network: for VMs, on the bridge that is there or on its own, or for the servers. */
export function AddVmNetwork() {
  const T = useT().wizard;
  const t = T.guestVlans;
  const config = useProject((s) => s.config);
  const { network } = config;
  const addVlan = useProject((s) => s.addGuestVlan);
  const addVnet = useProject((s) => s.addVnet);
  const addBridge = useProject((s) => s.addBridge);
  const addServerNet = useProject((s) => s.addServerNet);
  const sdn = network.stack === 'sdn';
  const full = sdn
    ? network.sdn.vnets.length >= MAX_VNETS
    : (network.guestVlans?.length ?? 0) >= MAX_GUEST_VLANS;
  return (
    <MenuButton
      icon={<Plus className="h-4 w-4" aria-hidden />}
      label={t.add}
      empty={t.full}
      className={BUTTON}
      items={[
        ...(full
          ? []
          : [
              {
                key: 'here',
                label: sdn ? t.addVnet : t.addVlan,
                // Tunnels between the servers are on no bridge.
                sub:
                  sdn && network.sdn.zoneType !== 'vlan'
                    ? t.forVms
                    : `${t.forVms}, ${t.addHere(mainBridge(config))}`,
                onSelect: sdn ? addVnet : addVlan,
              },
            ]),
        ...((network.bridges?.length ?? 0) >= MAX_MORE_BRIDGES
          ? []
          : [{ key: 'bridge', label: T.serverPorts.newBridge, sub: t.addBridge, onSelect: addBridge }]), // prettier-ignore
        ...((network.serverNets?.length ?? 0) >= MAX_SERVER_NETS
          ? []
          : [{ key: 'servers', label: T.ipPlan.table.kinds.vlan, sub: T.serverNets.addSub, onSelect: addServerNet }]), // prettier-ignore
      ]}
    />
  );
}

/** The networks of the VMs beside the first one of the plan: VLANs on the bridge, or VNets. */
export function VmNetworkRows() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const problems = useMemo(() => sdnProblems(config, plan), [config, plan]);
  if (config.network.stack === 'sdn')
    return config.network.sdn.vnets.map((v, i) => (
      <li key={i} data-network={`vnet:${i}`} className="py-2">
        <VnetRow index={i} vnet={v} problems={problems.filter((p) => p.vnet === v.id)} />
      </li>
    ));
  return guestVlans(config).map((v, i) => (
    // By its place: the number is what somebody may be typing.
    <li key={i} data-network={`vlan:${i}`} className="py-2">
      <VlanRow network={v} />
    </li>
  ));
}

function VlanRow({ network: v }: { network: GuestVlan }) {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeGuestVlan);
  const remove = useProject((s) => s.removeGuestVlan);
  const n = useT().wizard.network;
  const t = useT().wizard.guestVlans;
  const on = guestsIn(config, v.vlan, guests);
  const there = on.filter(wasThere);
  const parse = (text: string): ParseResult<number> => {
    const r = parseVlanId(text);
    if (!r.ok) return r;
    // Without a number it would be the network of the bridge itself.
    if (r.value === null) return { ok: false, error: t.vlanNeeded };
    // Another number for a network with VMs in it would only be true on paper.
    if (r.value !== v.vlan && there.length > 0)
      return { ok: false, error: t.guestsInIt(there.map((g) => g.name || String(g.id)).join(', ')) }; // prettier-ignore
    return takenVlans(config, v.vlan).has(r.value)
      ? { ok: false, error: t.taken }
      : { ok: true, value: r.value };
  };
  const name = v.name || `VLAN ${v.vlan}`;
  return (
    <NetworkLine
      name={
        <ValidatedInput
          value={v.name}
          parse={parseName}
          onCommit={(next) => change(v.vlan, { name: next })}
          placeholder={t.namePlaceholder}
          ariaLabel={`${t.name}: ${name}`}
        />
      }
      color={{ vlan: v.vlan, name }}
      vlan={
        <ValidatedInput
          value={v.vlan}
          format={String}
          parse={parse}
          onCommit={(vlan) => change(v.vlan, { vlan })}
          ariaLabel={n.vlanIdAria(name)}
          mono
        />
      }
      subnet={
        <ValidatedInput
          value={v.subnet}
          parse={parseSubnet}
          onCommit={(subnet) => change(v.vlan, { subnet })}
          placeholder={t.subnetOpen}
          ariaLabel={n.subnetAria(name)}
          mono
        />
      }
      routed={<RoutedBy of={`vlan:${v.vlan}`} name={name} />}
      action={
        <Button
          variant="ghost"
          className="px-1.5!"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={t.remove(name)}
          title={t.remove(name)}
          onClick={() => {
            const names = on.map((g) => g.name || String(g.id)).join(', ');
            if (on.length === 0 || window.confirm(t.inUse(name, names))) remove(v.vlan);
          }}
        />
      }
    />
  );
}

function VnetRow({ index, vnet, problems }: { index: number; vnet: Vnet; problems: SdnProblem[] }) {
  const t = useT();
  const n = t.wizard.network;
  const s = t.wizard.sdn;
  const zone = useProject((x) => x.config.network.sdn.zoneType);
  const updateVnet = useProject((x) => x.updateVnet);
  const remove = useProject((x) => x.removeVnet);
  const guests = useProject((x) => x.guests);
  const [open, setOpen] = useState(false);
  const update = (patch: Partial<Vnet>) => updateVnet(index, patch);
  const vni = usesVni(zone);
  const parseTag = useMemo(
    () => (vni ? intParser(1, MAX_VNI, 'VNI') : intParser(1, 4094, 'VLAN tag')),
    [vni],
  );
  const name = vnet.alias || vnet.id;
  return (
    <NetworkLine
      name={
        <>
          <ValidatedInput
            value={vnet.alias}
            parse={parseAlias}
            onCommit={(alias) => update({ alias })}
            placeholder={t.wizard.guestVlans.namePlaceholder}
            ariaLabel={`${t.wizard.guestVlans.name}: ${name}`}
          />
          <button
            type="button"
            aria-expanded={open}
            aria-label={s.moreOf(name)}
            onClick={() => setOpen(!open)}
            className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
          >
            <span translate="no" className="font-mono">
              {vnet.id}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
        </>
      }
      color={zone === 'vlan' ? { vlan: vnet.tag, name } : undefined}
      vlan={
        zone === 'simple' ? (
          <span className="text-xs text-slate-600 dark:text-slate-400">–</span>
        ) : (
          <ValidatedInput
            value={vnet.tag}
            parse={parseTag}
            onCommit={(tag) => update({ tag })}
            ariaLabel={`${vni ? s.vni : s.vlanTag}: ${name}`}
            mono
          />
        )
      }
      subnet={
        <ValidatedInput
          value={vnet.subnet}
          parse={parseVnetSubnet}
          onCommit={(subnet) => update({ subnet })}
          placeholder={t.wizard.guestVlans.subnetOpen}
          ariaLabel={n.subnetAria(name)}
          mono
        />
      }
      routed={<RoutedBy of={`vnet:${vnet.id}`} name={name} />}
      action={
        <Button
          variant="ghost"
          className="px-1.5!"
          aria-label={s.removeVnetAria(index + 1)}
          title={s.removeVnetAria(index + 1)}
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          onClick={() => {
            const on = guests.filter((g) => guestNetworkIds(g).includes(vnet.id));
            const names = on.map((g) => g.name || String(g.id)).join(', ');
            if (on.length === 0 || window.confirm(t.wizard.guestVlans.inUse(name, names)))
              remove(index);
          }}
        />
      }
    >
      {open && (
        <div className="grid items-end gap-4 border-l-2 border-slate-300 pl-3 sm:grid-cols-3 dark:border-slate-700">
          <Field label={s.vnetId}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={vnet.id}
                parse={parseId}
                onCommit={(next) => update({ id: next })}
                mono
              />
            )}
          </Field>
          <Field label={routesOnNode(zone) ? s.gateway : s.gatewayIpamOnly}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={vnet.gateway}
                parse={parseGateway}
                onCommit={(gateway) => update({ gateway })}
                placeholder={(vnet.subnet && hostIp(vnet.subnet, 1)) || '10.20.0.1'}
                mono
              />
            )}
          </Field>
          {routesOnNode(zone) && (
            <Toggle label="SNAT" checked={vnet.snat} onChange={(snat) => update({ snat })} />
          )}
        </div>
      )}
      {problems.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs">
          {problems.map((p) => (
            <li
              key={p.message}
              className={
                p.severity === 'critical'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-amber-800 dark:text-amber-400'
              }
            >
              {t.rules.network.sdnProblem(p.text)}
            </li>
          ))}
        </ul>
      )}
    </NetworkLine>
  );
}
