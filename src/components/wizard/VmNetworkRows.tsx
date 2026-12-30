import { Plus } from 'lucide-react';
import { useContext, useMemo } from 'react';
import { wasThere } from '../../engine/guestCompare.ts';
import { guestNetworkIds } from '../../engine/guestList.ts';
import { guestsIn, guestVlans } from '../../engine/guestVlans.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import { usesVni } from '../../engine/networkGenerator.ts';
import { vlanUsed } from '../../engine/networkUse.ts';
import {
  routesOnNode,
  sdnProblems,
  withVnetNames,
  type SdnProblem,
} from '../../engine/sdnGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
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
  pveAlias,
  VnetSchema,
  type GuestVlan,
  type Vnet,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { MenuButton } from '../ui/MenuButton.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RemoveNetwork, RoutedField, RowNote, TextField, VlanField } from './NetworkFields.tsx';
import { SubnetField } from './SubnetField.tsx';
import { OpenRow } from './openRow.ts';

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
  const { show } = useContext(OpenRow);
  /** The new one is the last of its kind: its settings open, and the first one waits for a name. */
  const added = (add: () => void, row: string) => () => {
    add();
    show(row);
    goToElement(toHash({ view: 'wizard', step: 'network' }), [
      `[data-network="${row}"] [data-editor]`,
    ]);
  };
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
                onSelect: sdn
                  ? added(addVnet, `vnet:${network.sdn.vnets.length}`)
                  : added(addVlan, `vlan:${guestVlans(config).length}`),
              },
            ]),
        ...((network.bridges?.length ?? 0) >= MAX_MORE_BRIDGES
          ? []
          : [{ key: 'bridge', label: T.serverPorts.newBridge, sub: t.addBridge, onSelect: added(addBridge, `bridge:${network.bridges?.length ?? 0}`) }]), // prettier-ignore
        ...((network.serverNets?.length ?? 0) >= MAX_SERVER_NETS
          ? []
          : [{ key: 'servers', label: T.ipPlan.table.kinds.vlan, sub: T.serverNets.addSub, onSelect: added(addServerNet, `net:${network.serverNets?.length ?? 0}`) }]), // prettier-ignore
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
      <VnetRow
        key={i}
        row={`vnet:${i}`}
        index={i}
        vnet={v}
        problems={problems.filter((p) => p.vnet === v.id)}
      />
    ));
  return guestVlans(config).map((v, i) => (
    // By its place: the number is what somebody may be typing.
    <VlanRow key={i} row={`vlan:${i}`} network={v} />
  ));
}

function VlanRow({ row, network: v }: { row: string; network: GuestVlan }) {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeGuestVlan);
  const remove = useProject((s) => s.removeGuestVlan);
  const t = useT().wizard.guestVlans;
  const locale = useLocale();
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
    const used = r.value === v.vlan ? null : vlanUsed(config, r.value, row, locale);
    return used
      ? { ok: false, error: t.taken(used.by, r.value, used.free) }
      : { ok: true, value: r.value };
  };
  const name = v.name || `VLAN ${v.vlan}`;
  return (
    <NetworkLine
      row={row}
      name={name}
      vlan={String(v.vlan)}
      color={v.vlan}
      subnet={v.subnet || '–'}
      routed={`vlan:${v.vlan}`}
    >
      <TextField
        label={t.name}
        of={name}
        value={v.name}
        parse={parseName}
        onCommit={(next) => change(v.vlan, { name: next })}
        placeholder={t.namePlaceholder}
      />
      <VlanField
        of={name}
        vlan={v.vlan}
        value={v.vlan}
        format={String}
        parse={parse}
        onCommit={(vlan) => change(v.vlan, { vlan })}
      />
      <SubnetField
        row={row}
        of={name}
        value={v.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => change(v.vlan, { subnet })}
        placeholder={t.subnetOpen}
      />
      <RoutedField of={`vlan:${v.vlan}`} name={name} />
      <RemoveNetwork
        label={t.remove(name)}
        onRemove={() => {
          const names = on.map((g) => g.name || String(g.id)).join(', ');
          if (on.length > 0 && !window.confirm(t.inUse(name, names))) return false;
          remove(v.vlan);
          return true;
        }}
      />
    </NetworkLine>
  );
}

function VnetRow({
  row,
  index,
  vnet,
  problems,
}: {
  row: string;
  index: number;
  vnet: Vnet;
  problems: SdnProblem[];
}) {
  const t = useT();
  const s = t.wizard.sdn;
  const locale = useLocale();
  const config = useProject((x) => x.config);
  const zone = useProject((x) => x.config.network.sdn.zoneType);
  const updateVnet = useProject((x) => x.updateVnet);
  const remove = useProject((x) => x.removeVnet);
  const guests = useProject((x) => x.guests);
  const update = (patch: Partial<Vnet>) => updateVnet(index, patch);
  const vni = usesVni(zone);
  const name = vnet.alias || vnet.id;
  const g = t.wizard.guestVlans;
  const parseNumber = useMemo(
    () => (vni ? intParser(1, MAX_VNI, 'VNI') : intParser(1, 4094, 'VLAN tag')),
    [vni],
  );
  const parseTag = (text: string): ParseResult<number> => {
    const r = parseNumber(text);
    if (!r.ok || vni || r.value === vnet.tag) return r;
    const used = vlanUsed(config, r.value, row, locale);
    return used ? { ok: false, error: g.taken(used.by, r.value, used.free) } : r;
  };
  const inPve = pveAlias(vnet.alias);
  return (
    <NetworkLine
      row={row}
      name={name}
      {...(vnet.alias && { sub: vnet.id })}
      vlan={zone === 'simple' ? '–' : vni ? `VNI ${vnet.tag}` : String(vnet.tag)}
      color={zone === 'vlan' ? vnet.tag : undefined}
      subnet={vnet.subnet || '–'}
      routed={`vnet:${vnet.id}`}
      alert={
        problems.length > 0 && (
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
                {t.rules.network.sdnProblem(withVnetNames(config, p.text))}
              </li>
            ))}
          </ul>
        )
      }
    >
      <TextField
        label={g.name}
        of={name}
        value={vnet.alias}
        parse={parseAlias}
        onCommit={(alias) => update({ alias })}
        placeholder={g.namePlaceholder}
      />
      {zone === 'vlan' && (
        <VlanField
          of={name}
          vlan={vnet.tag}
          value={vnet.tag}
          format={String}
          parse={parseTag}
          onCommit={(tag) => update({ tag })}
        />
      )}
      {vni && (
        <TextField
          label={s.vni}
          of={name}
          value={vnet.tag}
          parse={parseTag}
          onCommit={(tag) => update({ tag })}
          mono
        />
      )}
      <SubnetField
        row={row}
        of={name}
        value={vnet.subnet}
        parse={parseVnetSubnet}
        onCommit={(subnet) => update({ subnet })}
        placeholder={g.subnetOpen}
      />
      <TextField
        label={s.vnetId}
        of={name}
        value={vnet.id}
        parse={parseId}
        onCommit={(next) => update({ id: next })}
        mono
      />
      <TextField
        label={routesOnNode(zone) ? s.gateway : s.gatewayIpamOnly}
        of={name}
        value={vnet.gateway}
        parse={parseGateway}
        onCommit={(gateway) => update({ gateway })}
        placeholder={(vnet.subnet && hostIp(vnet.subnet, 1)) || '10.20.0.1'}
        mono
      />
      <RoutedField of={`vnet:${vnet.id}`} name={name} />
      {inPve !== vnet.alias && <RowNote>{g.inPve(inPve)}</RowNote>}
      {routesOnNode(zone) && (
        <Toggle label="SNAT" checked={vnet.snat} onChange={(snat) => update({ snat })} />
      )}
      <RemoveNetwork
        label={g.remove(name)}
        onRemove={() => {
          const on = guests.filter((x) => guestNetworkIds(x).includes(vnet.id));
          const names = on.map((x) => x.name || String(x.id)).join(', ');
          if (on.length > 0 && !window.confirm(g.inUse(name, names))) return false;
          remove(index);
          return true;
        }}
      />
    </NetworkLine>
  );
}
