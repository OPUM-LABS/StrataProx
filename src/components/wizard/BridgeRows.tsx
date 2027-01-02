// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useContext, useMemo } from 'react';
import { bridgePlaces, bridgeVlans, guestsWithoutVlan } from '../../engine/bridgePorts.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import { bridgeNameTaken, moreBridges } from '../../engine/moreBridges.ts';
import { guestCalled } from '../../engine/guestReach.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { guestsOn, vlanUsed } from '../../engine/networkUse.ts';
import { mostlyBy } from '../../engine/perServer.ts';
import type { Guest } from '../../model/guests.ts';
import { bridgeKey } from '../../engine/router.ts';
import { serverInterfaces } from '../../engine/serverInterfaces.ts';
import { asVlan } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { formatVlanId, parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { BridgeNameSchema, MoreBridgeSchema, type MoreBridge } from '../../model/schema.ts';
import { wasEdited } from '../../store/askForVms.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { bridgeNumber } from '../../engine/plainVlans.ts';
import { RemoveNetwork, RoutedField, RowNote, TextField, VlanField } from './NetworkFields.tsx';
import { SubnetField } from './SubnetField.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { useNotThere } from './useNotThere.ts';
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
  const missing = useNotThere().bridges.has(name);
  return useMemo(() => {
    const port = (node: number) =>
      planForNode(config, node, plan).bridges.find((b) => b.name === name)?.port;
    const vlans = bridgeVlans(config, plan, name);
    const plain = bridgeNumber(config, name);
    return {
      on: {
        names: mostlyBy(config, (node) => port(node) || T.bridges.noPort),
        ...(missing && { missing: T.bridges.notThere }),
      },
      vlan:
        vlans?.map((v, i) => (v === 'native' ? T.network.untagged : i === 0 && plain?.vlan === v ? `${v} ${T.network.untagged}` : v)).join(', ') ?? '–', // prettier-ignore
    };
  }, [config, plan, name, T, missing]);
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
      if (!v) return parse(text);
      const say = t.isVlan[v.no ?? (v.under ? 'under' : 'can')];
      return { ok: false as const, error: say(text.trim(), v.on, v.vlan) };
    },
    offer: (text: string) => {
      const v = asVlan(config, text);
      const seat = v?.seat;
      if (!seat || v.no) return null;
      return {
        label: t.make(`${v.on}.${v.vlan}`),
        run: (was: string) => {
          add(was, v.vlan, seat);
          show(`net:${config.network.serverNets?.length ?? 0}`);
        },
      };
    },
  };
}

/** Its port on each server; those where it is the same go together. */
function usePlaces(name: string) {
  const config = useProject((s) => s.config);
  const locale = useLocale();
  return useMemo(() => bridgePlaces(config, name, locale), [config, name, locale]);
}

function Aware({
  checked,
  needed,
  onChange,
}: {
  checked: boolean;
  /** Linux VLANs on it need it, whatever is chosen here. */
  needed: boolean;
  onChange: (on: boolean) => void;
}) {
  const T = useT();
  return (
    <span className="flex items-center gap-1.5 self-end py-1.5 text-sm">
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked || needed}
          disabled={needed}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-accent-500"
        />
        {T.wizard.bridges.aware}
        {needed && (
          <span className="text-xs text-slate-600 dark:text-slate-400">
            ({T.wizard.bridges.awareNeeded})
          </span>
        )}
      </label>
      <Info of={T.wizard.backup.vlanAwareLabel}>{T.wizard.backup.vlanAwareDescription}</Info>
    </span>
  );
}

/** So many VMs are named. */
const TOLD = 12;

/** Who is on it, by name. */
function OnIt({ guests }: { guests: readonly Guest[] }) {
  const t = useT().wizard.bridges;
  const names = guests.slice(0, TOLD).map(guestCalled).join(', ');
  const more = guests.length > TOLD ? ` ${t.moreOnIt(guests.length - TOLD)}` : '';
  return (
    <RowNote>
      {t.onIt}: {names ? `${names}${more}` : t.nobody}
    </RowNote>
  );
}

const useGuestsOn = (name: string) => {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  return useMemo(() => guestsOn(config, name, guests), [config, name, guests]);
};

/** Whose address is on the bridge itself: a network of the servers without a tag. */
function useItself(name: string) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const runs = useProject((s) => s.change?.before ?? s.asRuns);
  const plan = useNetworkPlan();
  return useMemo(
    () => [...serverInterfaces(config, plan, servers, runs)].find(([, i]) => i.names[0] === name)?.[0], // prettier-ignore
    [config, plan, servers, runs, name],
  );
}

/** The bridge the networks of the VMs are on. */
export function MainBridge() {
  const T = useT();
  const t = T.wizard.bridges;
  const config = useProject((s) => s.config);
  const setBridge = useProject((s) => s.setBridge);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const name = mainBridge(config);
  const plan = useNetworkPlan();
  const on = useGuestsOn(name);
  const itself = useItself(name);
  const facts = useBridgeFacts(name);
  const vlan = useNotAVlan();
  const places = usePlaces(name);
  return (
    <NetworkLine
      row="bridge:main"
      name={name}
      mono
      sub={on.length > 0 ? t.count(on.length) : t.forVms}
      wrap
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
      {places.length === 1 && <BridgeSitsOn name={name} main places={places} />}
      <div data-field="backup.features.vlanAwareBridges" className="self-end">
        <Aware
          checked={config.backup.features.vlanAwareBridges}
          needed={plan.bridges[0]?.vlanAware ?? false}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </div>
      {places.length > 1 && <BridgeSitsOn name={name} main places={places} />}
      {itself && (
        <p className="col-span-full text-xs text-slate-600 dark:text-slate-400">
          {t.addressOf(T.common.labels.trafficRole[itself])}
        </p>
      )}
      <OnIt guests={on} />
      <RowNote>{t.stays}</RowNote>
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
  const change = useProject((s) => s.changeBridge);
  const remove = useProject((s) => s.removeBridge);
  const facts = useBridgeFacts(b.name);
  const notVlan = useNotAVlan();
  const places = usePlaces(b.name);
  const parse = (text: string): ParseResult<string> => {
    const r = parseName(text);
    return r.ok && bridgeNameTaken(config, r.value, b.name) ? { ok: false, error: t.taken } : r;
  };
  const plan = useNetworkPlan();
  const on = useGuestsOn(b.name);
  const cut = guestsWithoutVlan(config, plan, b.name, on);
  const itself = useItself(b.name);
  const setNumber = useProject((s) => s.setBridgeNumber);
  const locale = useLocale();
  const number = useMemo(() => bridgeNumber(config, b.name), [config, b.name]);
  const parseNumber = (text: string): ParseResult<number | null> => {
    const r = parseVlanId(text);
    // The VMs may be in a VLAN that other VMs use with a tag, but not in one of the servers.
    const used = r.ok && r.value !== null && r.value !== number?.vlan ? vlanUsed(config, r.value, '', locale, true) : null; // prettier-ignore
    return used ? { ok: false, error: T.wizard.guestVlans.taken(used.by, r.ok ? r.value! : 0, used.free) } : r; // prettier-ignore
  };
  const aware = plan.bridges.find((x) => x.name === b.name)?.vlanAware ?? false;
  return (
    <NetworkLine
      row={row}
      name={b.name}
      mono
      {...((b.note || on.length > 0) && {
        sub: [b.note, on.length > 0 && t.count(on.length)].filter(Boolean).join(' · '),
      })}
      wrap
      {...facts}
      subnet={b.subnet || (itself ? config.network.addressing.vlans[itself].subnet : '–')}
      routed={bridgeKey(b.name)}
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
      {places.length === 1 && <BridgeSitsOn name={b.name} places={places} />}
      {number && !number.role && (
        <VlanField
          of={b.name}
          vlan={number.vlan}
          value={number.vlan}
          parse={parseNumber}
          format={formatVlanId}
          onCommit={(vlan) => setNumber(b.name, vlan)}
          placeholder={T.wizard.network.untagged}
          hint={t.number}
          late
        />
      )}
      <SubnetField
        hint={t.subnetHint}
        of={b.name}
        value={b.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => change(b.name, { subnet })}
        placeholder={t.noSubnet}
      />
      <RoutedField of={bridgeKey(b.name)} name={b.note || b.name} />
      <Aware
        checked={b.vlanAware}
        needed={aware}
        onChange={(vlanAware) => change(b.name, { vlanAware })}
      />
      {/* A line for each server takes the whole width. */}
      {places.length > 1 && <BridgeSitsOn name={b.name} places={places} />}
      {itself && <RowNote>{t.addressOf(T.common.labels.trafficRole[itself])}</RowNote>}
      <OnIt guests={on} />
      <RemoveNetwork label={t.remove(b.name)} onRemove={() => wasEdited(() => remove(b.name))} />
    </NetworkLine>
  );
}
