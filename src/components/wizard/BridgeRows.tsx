import { useContext, useMemo } from 'react';
import { bridgeVlans, guestsWithoutVlan } from '../../engine/bridgePorts.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import { bridgeNameTaken, moreBridges } from '../../engine/moreBridges.ts';
import { portViews } from '../../engine/perServer.ts';
import { bridgeKey } from '../../engine/router.ts';
import { serverInterfaces } from '../../engine/serverInterfaces.ts';
import { asVlan } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { BridgeNameSchema, MoreBridgeSchema, type MoreBridge } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { RemoveNetwork, RoutedField, TextField } from './NetworkFields.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedText } from './RoutedBy.tsx';
import { OpenRow } from './openRow.ts';
import { BridgeSitsOn } from './SitsOn.tsx';

const parseMain = zodParser(BridgeNameSchema);
const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);

/** What stands in the line of a bridge: its port on each server, and the VLANs that run through. */
function useBridgeFacts(name: string) {
  const T = useT().wizard;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  return useMemo(() => {
    const at = portViews(config, plan).map(
      (v) => v.plan.bridges.find((b) => b.name === name)?.port,
    );
    const vlans = bridgeVlans(config, plan, name);
    return {
      on: { names: [...new Set(at.map((port) => port || T.bridges.noPort))].join(', ') },
      vlan: vlans?.map((v) => (v === 'native' ? T.network.untagged : v)).join(', ') ?? '–',
    };
  }, [config, plan, name, T]);
}

/** `vmbr1.99` is no bridge: what it is, and a button that makes it. */
function useNotAVlan() {
  const t = useT().wizard.serverNets;
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addVlanInstead);
  const { show } = useContext(OpenRow);
  return {
    parse: (parse: (text: string) => ParseResult<string>) => (text: string) => {
      const v = asVlan(config, text);
      return v ? { ok: false as const, error: t.isVlan[v.no ?? 'can'](text.trim(), v.on, v.vlan) } : parse(text); // prettier-ignore
    },
    offer: (text: string) => {
      const v = asVlan(config, text);
      const seat = v?.seat;
      if (!seat || v.no) return null;
      return {
        label: t.make(text.trim()),
        run: (was: string) => {
          add(was, v.vlan, seat);
          show(`net:${config.network.serverNets?.length ?? 0}`);
        },
      };
    },
  };
}

function Aware({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const T = useT();
  return (
    <span className="flex items-center gap-1.5 self-end py-1.5 text-sm">
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-accent-500"
        />
        {T.wizard.bridges.aware}
      </label>
      <Info of={T.wizard.backup.vlanAwareLabel}>{T.wizard.backup.vlanAwareDescription}</Info>
    </span>
  );
}

/** The bridge the networks of the VMs are on. */
export function MainBridge() {
  const T = useT();
  const t = T.wizard.bridges;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const setBridge = useProject((s) => s.setBridge);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const plan = useNetworkPlan();
  const name = mainBridge(config);
  const facts = useBridgeFacts(name);
  const vlan = useNotAVlan();
  /** The network of the servers whose address is on the bridge itself. */
  const itself = useMemo(
    () => [...serverInterfaces(config, plan, servers)].find(([, i]) => i.names[0] === name)?.[0],
    [config, plan, servers, name],
  );
  return (
    <NetworkLine
      row="bridge:main"
      name={name}
      mono
      sub={t.forVms}
      {...facts}
      subnet={itself ? config.network.addressing.vlans[itself].subnet : '–'}
      linked
    >
      <TextField
        label={t.name}
        of={name}
        hint={T.wizard.network.bridgeHint}
        field="network.bridge"
        value={name}
        parse={vlan.parse(parseMain)}
        offer={vlan.offer}
        onCommit={setBridge}
        mono
      />
      <BridgeSitsOn name={name} main />
      <div data-field="backup.features.vlanAwareBridges" className="self-end">
        <Aware
          checked={config.backup.features.vlanAwareBridges}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </div>
      {itself && (
        <p className="col-span-full text-xs text-slate-600 dark:text-slate-400">
          {t.addressOf(T.common.labels.trafficRole[itself])}
        </p>
      )}
    </NetworkLine>
  );
}

/** The bridges beside it: each is a network of its own for the VMs on it. */
export function BridgeRows() {
  const config = useProject((s) => s.config);
  // By its place: the name is what somebody may be typing.
  return moreBridges(config).map((b, i) => <Row key={i} row={`bridge:${i}`} bridge={b} />);
}

function Row({ row, bridge: b }: { row: string; bridge: MoreBridge }) {
  const T = useT();
  const t = T.wizard.bridges;
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeBridge);
  const remove = useProject((s) => s.removeBridge);
  const facts = useBridgeFacts(b.name);
  const notVlan = useNotAVlan();
  const parse = (text: string): ParseResult<string> => {
    const r = parseName(text);
    return r.ok && bridgeNameTaken(config, r.value, b.name) ? { ok: false, error: t.taken } : r;
  };
  const plan = useNetworkPlan();
  const cut = guestsWithoutVlan(config, plan, b.name, guests);
  const uses = (id: string) => id === b.name || id.startsWith(`${b.name} VLAN `);
  const on = guests.filter((g) => uses(g.network) || g.nets.some((x) => uses(x.network)));
  return (
    <NetworkLine
      row={row}
      name={b.name}
      mono
      {...(b.note && { sub: b.note })}
      {...facts}
      subnet={b.subnet || '–'}
      routed={<RoutedText of={bridgeKey(b.name)} />}
      alert={
        cut.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10"
          >
            <span className="min-w-48 flex-1">
              {t.noDefault(cut.map((g) => g.name || String(g.id)).join(', '))}
            </span>
            <Button onClick={() => goToField('network', 'network.portLayout')}>{t.toPort}</Button>
          </div>
        )
      }
    >
      <TextField
        label={t.note}
        of={b.name}
        value={b.note}
        parse={parseNote}
        onCommit={(note) => change(b.name, { note })}
        placeholder={t.notePlaceholder}
      />
      <TextField
        label={t.name}
        of={b.name}
        value={b.name}
        parse={notVlan.parse(parse)}
        offer={notVlan.offer}
        onCommit={(next) => change(b.name, { name: next })}
        mono
      />
      <BridgeSitsOn name={b.name} />
      <TextField
        label={T.wizard.network.colSubnet}
        hint={t.subnetHint}
        of={b.name}
        value={b.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => change(b.name, { subnet })}
        placeholder={t.noSubnet}
        mono
      />
      <RoutedField of={bridgeKey(b.name)} name={b.note || b.name} />
      <Aware checked={b.vlanAware} onChange={(vlanAware) => change(b.name, { vlanAware })} />
      <RemoveNetwork
        label={t.remove(b.name)}
        onRemove={() => {
          const names = on.map((g) => g.name || String(g.id)).join(', ');
          if (on.length > 0 && !window.confirm(t.inUse(b.name, names))) return false;
          remove(b.name);
          return true;
        }}
      />
    </NetworkLine>
  );
}
