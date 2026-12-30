import { ChevronDown, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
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
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedBy } from './RoutedBy.tsx';

const parseMain = zodParser(BridgeNameSchema);
const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);
const muted = 'text-xs text-slate-600 dark:text-slate-400';
/** Opens the details of the main bridge, for a link that leads to one of them (lib/focusField.ts). */
const MAIN = 'main-bridge';
const DETAILS =
  'grid items-end gap-4 border-l-2 border-slate-300 pl-3 sm:grid-cols-2 dark:border-slate-700';

/** `enp1s0f0, nic1, internal`: the port of each server it is on, each once. */
function useBridgePorts(): (name: string) => string {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const { noPort } = useT().wizard.bridges;
  const views = useMemo(() => portViews(config, plan), [config, plan]);
  return (name) =>
    [
      ...new Set(views.map((v) => v.plan.bridges.find((b) => b.name === name)?.port || noPort)),
    ].join(', ');
}

/** Name of a bridge, which opens what else there is to say about it. */
function Opener({
  id,
  name,
  open,
  onOpen,
}: {
  id?: string;
  name: string;
  open: boolean;
  onOpen: () => void;
}) {
  const t = useT().wizard.bridges;
  return (
    <button
      id={id}
      type="button"
      aria-expanded={open}
      aria-label={t.details(name)}
      onClick={onOpen}
      className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
    >
      <span translate="no" className="font-mono">
        {name}
      </span>
      <ChevronDown
        className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
        aria-hidden
      />
    </button>
  );
}

/** `vmbr1.99` is no bridge: what it is, and a button that makes it. */
function useNotAVlan() {
  const t = useT().wizard.serverNets;
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addVlanInstead);
  return {
    parse: (parse: (text: string) => ParseResult<string>) => (text: string) => {
      const v = asVlan(config, text);
      return v ? { ok: false as const, error: t.isVlan[v.no ?? 'can'](text.trim(), v.on, v.vlan) } : parse(text); // prettier-ignore
    },
    offer: (text: string) => {
      const v = asVlan(config, text);
      const seat = v?.seat;
      if (!seat || v.no) return null;
      return { label: t.make(text.trim()), run: (was: string) => add(was, v.vlan, seat) };
    },
  };
}

/** Which port it is on is chosen at the port itself. */
function PortLink() {
  const t = useT().wizard.bridges;
  return (
    <Button
      className="w-fit px-2! py-1! text-xs!"
      onClick={() => goToField('network', 'network.portLayout')}
    >
      {t.toPorts}
    </Button>
  );
}

function Aware({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const T = useT();
  return (
    <span className="flex items-center gap-1.5 py-1.5 text-sm">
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

/** The bridge the networks of the VMs are on: what it carries stands in the lists above. */
export function MainBridge() {
  const T = useT();
  const t = T.wizard.bridges;
  const x = T.wizard.ipPlan.table;
  const role = T.common.labels.trafficRole;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const setBridge = useProject((s) => s.setBridge);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const plan = useNetworkPlan();
  const portsOf = useBridgePorts();
  const vlan = useNotAVlan();
  const [open, setOpen] = useState(false);
  const name = mainBridge(config);
  /** The networks of the servers that are on it, itself or as a VLAN. */
  const found = useMemo(() => serverInterfaces(config, plan, servers), [config, plan, servers]);
  const on = [...found].flatMap(([r, i]) => i.names.every((n) => n === name || n.startsWith(`${name}.`)) ? [{ role: r, itself: i.names[0] === name }] : []); // prettier-ignore
  const { stack, sdn, addressing } = config.network;
  const vms = stack === 'linux' ? [x.groups.vms] : sdn.zoneType === 'vlan' ? [x.groups.vnets] : [];
  const address = on.find((o) => o.itself);
  return (
    <li data-network="bridge:main" className="py-2">
      <NetworkLine
        name={
          <>
            <span className="block text-sm">
              {[...vms, ...on.map((o) => role[o.role])].join(', ')}
            </span>
            <span className="mt-1 flex items-center gap-2">
              <Opener id={MAIN} name={name} open={open} onOpen={() => setOpen(!open)} />
              <AssumedMark field="network.bridge" />
            </span>
          </>
        }
        vlan={
          <span className={muted}>
            {config.backup.features.vlanAwareBridges ? t.aware : T.wizard.network.untagged}
          </span>
        }
        subnet={
          <span className="block px-2">
            <span className="block font-mono text-[13px]">
              {address ? addressing.vlans[address.role].subnet : ''}
            </span>
            <span className={`block ${muted}`}>
              {address ? t.addressOf(role[address.role]) : t.noSubnet}
            </span>
            <span title={portsOf(name)} className={`block truncate ${muted}`}>
              {t.ports(portsOf(name))}
            </span>
          </span>
        }
        routed={null}
      >
        {/* A link to one of these opens it: they are there, only not shown. */}
        <div data-opened-by={MAIN} hidden={!open} className={open ? DETAILS : undefined}>
          <Field label={t.name} hint={T.wizard.network.bridgeHint} field="network.bridge">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={name}
                parse={vlan.parse(parseMain)}
                offer={vlan.offer}
                onCommit={setBridge}
                mono
              />
            )}
          </Field>
          <div data-field="backup.features.vlanAwareBridges">
            <Aware
              checked={config.backup.features.vlanAwareBridges}
              onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
            />
          </div>
          <PortLink />
        </div>
      </NetworkLine>
    </li>
  );
}

/** The bridges beside it: without VLANs, each is a network of its own. */
export function BridgeRows() {
  const config = useProject((s) => s.config);
  const portsOf = useBridgePorts();
  return moreBridges(config).map((b, i) => (
    // By its place: the name is what somebody may be typing.
    <li key={i} data-network={`bridge:${i}`} className="py-2">
      <Row bridge={b} ports={portsOf(b.name)} />
    </li>
  ));
}

function Row({ bridge: b, ports }: { bridge: MoreBridge; ports: string }) {
  const T = useT();
  const t = T.wizard.bridges;
  const n = T.wizard.network;
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeBridge);
  const remove = useProject((s) => s.removeBridge);
  const plan = useNetworkPlan();
  const notVlan = useNotAVlan();
  const [open, setOpen] = useState(false);
  const parse = (text: string): ParseResult<string> => {
    const r = parseName(text);
    return r.ok && bridgeNameTaken(config, r.value, b.name) ? { ok: false, error: t.taken } : r;
  };
  const uses = (id: string) => id === b.name || id.startsWith(`${b.name} VLAN `);
  const on = guests.filter((g) => uses(g.network) || g.nets.some((x) => uses(x.network)));
  const name = b.note || b.name;
  /** The VLAN its port is in, where somebody chose one there. */
  const vlan = plan.links.find((l) => l.bridge === b.name)?.native ?? null;
  return (
    <NetworkLine
      name={
        <>
          <ValidatedInput
            value={b.note}
            parse={parseNote}
            onCommit={(note) => change(b.name, { note })}
            placeholder={t.notePlaceholder}
            ariaLabel={`${t.note}: ${b.name}`}
          />
          <span className="mt-1 block">
            <Opener name={b.name} open={open} onOpen={() => setOpen(!open)} />
          </span>
        </>
      }
      vlan={
        <span className={muted}>
          {b.vlanAware ? t.aware : (vlan ?? (ports === t.noPort ? '–' : n.untagged))}
        </span>
      }
      subnet={
        <>
          <ValidatedInput
            value={b.subnet}
            parse={parseSubnet}
            onCommit={(subnet) => change(b.name, { subnet })}
            placeholder={t.noSubnet}
            ariaLabel={n.subnetAria(name)}
            mono
          />
          <span title={ports} className={`mt-1 block truncate ${muted}`}>
            {t.ports(ports)}
          </span>
        </>
      }
      routed={<RoutedBy of={bridgeKey(b.name)} name={name} />}
      action={
        <Button
          variant="ghost"
          className="px-1.5!"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={t.remove(b.name)}
          title={t.remove(b.name)}
          onClick={() => {
            const names = on.map((g) => g.name || String(g.id)).join(', ');
            if (on.length === 0 || window.confirm(t.inUse(b.name, names))) remove(b.name);
          }}
        />
      }
    >
      {open && (
        <div className={DETAILS}>
          <Field label={t.name}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={b.name}
                parse={notVlan.parse(parse)}
                offer={notVlan.offer}
                onCommit={(next) => change(b.name, { name: next })}
                mono
              />
            )}
          </Field>
          <Aware checked={b.vlanAware} onChange={(vlanAware) => change(b.name, { vlanAware })} />
          <p className={`sm:col-span-2 ${muted}`}>{t.subnetHint}</p>
          <PortLink />
        </div>
      )}
    </NetworkLine>
  );
}
