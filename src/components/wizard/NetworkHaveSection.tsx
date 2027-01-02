// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useOpenItems } from './useOpenItems.ts';
import { MovedPorts } from './MovedPorts.tsx';
import { OtherPorts } from './ServerPorts.tsx';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { addressesSaid, asOneAnswer, isLater, withAddressesOpen, withAsOne, withOwnNetworkAt, withTyped } from '../../engine/haveAnswers.ts'; // prettier-ignore
import { plannedServersJack, serversJack, switchJack, withOwnJack, withServersJack, withSwitchJack } from '../../model/jacks.ts'; // prettier-ignore
import { guestVlans } from '../../engine/guestVlans.ts';
import { guestNetwork, planNetwork } from '../../engine/networkGenerator.ts';
import { withWayKept } from '../../engine/networkWays.ts';
import { answeredRouter, ROUTER_ANSWERS, routerAnswer, routerSpeed, type RouterAnswer } from '../../engine/router.ts'; // prettier-ignore
import {
  MAX_SERVER_PORTS,
  portSets,
  withMoreServerPorts,
  withoutServerPorts,
  withServerPorts,
  type PortsOf,
} from '../../engine/serverPorts.ts';
import {
  switchFaces,
  withPortKinds,
  withSlots,
  withPortsLike,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { configForNode, namedNics } from '../../model/nicNames.ts';
import {
  OrderModelSchema,
  GuestVlanSchema,
  MAX_GUEST_VLANS,
  MAX_VNETS,
  NetworkSchema,
  NIC_SPEEDS,
  VnetSchema,
  type GuestVlan,
  type NicSpeed,
  type ProjectConfig,
  type SwitchFacesConfig,
  type SwitchId,
  type SwitchPlug,
  type Vnet,
} from '../../model/schema.ts';
import { canVlan, letterOf, networkSwitches, onlyForMaintenance, switchId, switchIndex, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
import { wasEdited } from '../../store/askForVms.ts';
import { useProject } from '../../store/projectStore.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PortKinds, type PortKind } from './PortKinds.tsx';
import { SwitchCount } from './SwitchCount.tsx';
import {
  modelOfSwitch,
  ownsSwitch,
  withModelOfSwitch,
  withSwitchOwned,
} from '../../model/order.ts';
import { withAbility } from '../../model/switchEdit.ts';
import { useParseGuestVlan, useParseVnetTag } from './vmNetworkParse.ts';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
const parseGateway = zodParser(NetworkSchema.shape.addressing.shape.gateway);
const parseModel = zodParser(OrderModelSchema);
const parseName = zodParser(GuestVlanSchema.shape.name);
const parseAlias = zodParser(VnetSchema.shape.alias);

/** Ports of the same speed together, the slowest first. */
function kindsOf(speeds: readonly NicSpeed[]): PortKind[] {
  const out = new Map<NicSpeed, number>();
  for (const s of speeds) out.set(s, (out.get(s) ?? 0) + 1);
  return [...out]
    .map(([speed, count]) => ({ speed, count }))
    .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed]);
}

/** “What do you have?”: what anybody can read off the devices, before how they are cabled. */
export function NetworkHaveSection() {
  const t = useT().netStart.have;
  return (
    <FormSection id="network-have" title={t.title} question={t.question}>
      <div className="@container flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        <OfServers />
        <OfSwitches />
        <OfRouter />
        <OfAddresses />
        <OfVms />
      </div>
      <MovedPorts />
    </FormSection>
  );
}

/** One question: what it is about at the left, the answer beside it, on a phone below. */
function Row({ label, field, children }: { label: string; field?: string; children: ReactNode }) {
  return (
    <div
      data-field={field}
      className="grid gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 @min-[32rem]:grid-cols-[9rem_minmax(0,1fr)]"
    >
      <h3 className="text-sm @min-[32rem]:pt-1.5 font-medium wrap-anywhere">{label}</h3>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

function OfServers() {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const sets = useMemo(() => portSets(config), [config]);
  const hosts = useMemo(() => allNodes(config).map((n) => n.hostname), [config]);
  return sets.map((at, i) => {
    const label = sets.length === 1 && hosts.length > 1 ? t.servers : at.nodes.map((n) => hosts[n - 1]).join(', '); // prettier-ignore
    return (
      <Row key={at.nodes.join()} label={label} field="network.have">
        <ServerKinds at={at} label={label} />
        {i === 0 && <RightAsTheyAre />}
        {i === 0 && <OtherPorts above />}
      </Row>
    );
  });
}

/** What a new project starts with can be just right: then one press says so. */
function RightAsTheyAre() {
  const t = useT().netStart.have;
  const change = useProject((s) => s.changeHardware);
  const asked = useOpenItems().some((i) => i.kind === 'confirm' && i.id === 'ports');
  if (!asked) return null;
  return (
    <Button
      className="w-fit"
      icon={<Check className="h-4 w-4" aria-hidden />}
      onClick={() => change((c) => withTyped(c, 'ports'))}
    >
      {t.portsRight}
    </Button>
  );
}

function ServerKinds({ at, label }: { at: PortsOf; label: string }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const view = at.own ? configForNode(config, at.nodes[0]!) : config;
  const nicsOf = (c: ProjectConfig) => {
    const node = at.nodes[0]!;
    return namedNics(at.own ? configForNode(c, node) : c, at.own ? node : undefined);
  };
  const refs = (c: ProjectConfig, speed: NicSpeed) =>
    nicsOf(c).flatMap((n) => (n.speed === speed ? [`${n.group}.${n.position}`] : []));
  const edit = (how: (c: ProjectConfig) => ProjectConfig) =>
    change((c) => withTyped(withWayKept(c, how), 'ports'));
  return (
    <PortKinds
      of={label}
      kinds={kindsOf(nicsOf(config).map((n) => n.speed))}
      max={MAX_SERVER_PORTS}
      onCount={(speed, count) =>
        edit((c) => {
          const now = refs(c, speed);
          return count > now.length
            ? withMoreServerPorts(c, at, speed, count - now.length)
            : withoutServerPorts(c, at, now.slice(count));
        })
      }
      onSpeed={(from, speed) => edit((c) => withServerPorts(c, at, refs(c, from), { speed }))}
      onAdd={(speed) => edit((c) => withMoreServerPorts(c, at, speed, 2))}
      jack={{
        // Of a server with ports of its own only what somebody has said of that one.
        said: at.own ? (config.network.nodePorts?.[String(at.nodes[0]!)]?.jack ?? serversJack({ ...view, network: { ...view.network, jacks: {} } })) : serversJack(view), // prettier-ignore
        planned: plannedServersJack(view),
        onChange: (to) => change((c) => (at.own ? withOwnJack(c, at.nodes, to) : withServersJack(c, to))), // prettier-ignore
      }}
    />
  );
}

function OfSwitches() {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const faces = useMemo(() => {
    const there = new Set(networkSwitches(config).map(switchId));
    return switchFaces(config, plan, servers, locale, true).filter((f) => there.has(f.id));
  }, [config, plan, servers, locale]);
  const look = (f: SwitchFace) =>
    f.guessed ? '' : JSON.stringify([kindsOf(f.ports.map((p) => p.speed)), socketOf(f)]);
  const alike = faces.every((f) => look(f) === look(faces[0]!) && ownsSwitch(config, switchIndex(f.id)) === ownsSwitch(config, switchIndex(faces[0]!.id)) && canVlan(config, switchIndex(f.id)) === canVlan(config, switchIndex(faces[0]!.id))); // prettier-ignore
  /** They look the same so far, and somebody is about to say how they differ. */
  const [apart, setApart] = useState(false);
  const together = alike && !apart;
  return (
    <>
      <Row label={t.switches}>
        <SwitchCount ariaLabel={t.switchCount} />
        {onlyForMaintenance(config) && (
          <p className={muted}>{t.maintenance(letterOf(config, THIRD_SWITCH))}</p>
        )}
      </Row>
      {(together ? [faces] : faces.map((f) => [f])).map((some) => {
        const label = together && faces.length > 1 ? t.eachSwitch : some[0]!.title;
        return (
          <Row key={some[0]!.id} label={label}>
            <SwitchKinds
              faces={some}
              label={label}
              {...(some.length > 1 && { onApart: () => setApart(true) })}
            />
          </Row>
        );
      })}
      {networkSwitches(config).length > 1 && <AsOneRow />}
    </>
  );
}

/** Whether two switches can work as one: hardly anybody knows it by heart, and much hangs on it. */
function AsOneRow() {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const answer = asOneAnswer(config);
  return (
    <Row label={t.asOne} field="network.have.asOne">
      <Segmented
        label={t.asOne}
        hideLabel
        // Nobody has said anything yet: then the box above still asks.
        value={answer ?? (isLater(config, 'asOne') ? 'unknown' : null)}
        options={[
          { value: 'unknown', label: t.unknown },
          { value: 'yes', label: t.asOneYes },
          { value: 'no', label: t.asOneNo },
        ]}
        onChange={(to) => change((c) => withAsOne(c, to === 'unknown' ? null : to))}
      />
      <p className={muted}>{t.asOneText[answer ?? 'unknown']}</p>
    </Row>
  );
}

/** The address somebody typed before they said that they do not know it, by project. */
const TYPED = new Map<string, string>();

/** The router of the network the servers come into: one number everybody can look up. */
function OfAddresses() {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const said = addressesSaid(config);
  const later = isLater(config, 'addresses');
  const firewall = config.network.router?.kind === 'firewall';
  /** Chosen, but nothing typed yet. */
  const [asked, setAsked] = useState(false);
  const { gateway, vlans } = config.network.addressing;
  const known = said || asked;
  return (
    <Row label={t.addresses} field="network.have.addresses">
      <Segmented
        label={t.addresses}
        hideLabel
        value={known ? 'known' : later ? 'unknown' : null}
        options={[
          { value: 'unknown', label: t.unknown },
          { value: 'known', label: firewall ? t.enterFirewall : t.enterRouter },
        ]}
        onChange={(to) => {
          setAsked(to === 'known');
          if (to === 'unknown') {
            if (said) TYPED.set(config.meta.createdAt, gateway);
            change(withAddressesOpen);
          } else {
            const typed = TYPED.get(config.meta.createdAt);
            if (typed) change((c) => withOwnNetworkAt(c, typed));
          }
        }}
      />
      {known && (
        <span className="w-44">
          <ValidatedInput
            mono
            quiet
            ariaLabel={firewall ? t.firewallAddress : t.routerAddress}
            value={said ? gateway : ''}
            placeholder={t.exampleAddress}
            parse={parseGateway}
            onCommit={(ip) => change((c) => withOwnNetworkAt(c, ip))}
          />
        </span>
      )}
      <p className={muted}>
        {said
          ? t.addressesThen(vlans.management.subnet)
          : known
            ? firewall
              ? t.whereFirewall
              : t.whereRouter
            : t.addressesOpen}
      </p>
    </Row>
  );
}

/** What was entered for a switch before somebody said that they do not know it, by project and switch. */
const BEFORE = new Map<string, SwitchFacesConfig['faces'][SwitchId]>();

/** The socket all of its ports with 10 GbE have; null = there are both, or none. */
function socketOf(f: SwitchFace): SwitchPlug | null {
  const plugs = new Set(f.ports.flatMap((p) => (p.speed === '10G' ? [p.plug] : [])));
  return plugs.size === 1 ? [...plugs][0]! : null;
}

function SwitchKinds({
  faces,
  label,
  onApart,
}: {
  faces: readonly SwitchFace[];
  label: string;
  /** Of several that are alike: they are not. */
  onApart?: () => void;
}) {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const all = config.switchFaces;
  const set = useProject((s) => s.setSwitchFaces);
  const change = useProject((s) => s.changeSwitches);
  const locale = useLocale();
  const [face] = faces;
  const ids = faces.map((f) => f.id);
  const keyOf = (id: SwitchId) => `${config.meta.createdAt} ${id}`;
  const vlan = ids.every((id) => canVlan(config, switchIndex(id)));
  /** The ports are what StrataProx suggested, until somebody touches them. */
  const [proposed, setProposed] = useState(false);
  const known = !face!.guessed;
  const kinds = kindsOf(face!.ports.map((p) => p.speed));
  const put = (next: readonly PortKind[]) => {
    setProposed(false);
    set(faces.reduce((x, f) => withPortKinds(x, f, next), all));
  };
  /** As it was entered before, else like another switch, else what would do. */
  const enter = () => {
    const mine = Object.fromEntries(ids.flatMap((id) => (BEFORE.has(keyOf(id)) ? [[id, BEFORE.get(keyOf(id))]] : []))); // prettier-ignore
    if (Object.keys(mine).length > 0) return set({ ...all, faces: { ...all?.faces, ...mine } });
    const like = switchFaces(config, planNetwork(config), {}, locale).find((f) => all?.faces[f.id] && !ids.includes(f.id)); // prettier-ignore
    if (like) return set(faces.reduce((x, f) => withPortsLike(x, f, like), all));
    put(kinds);
    setProposed(true);
  };
  const forget = () => {
    const left = { ...all?.faces };
    for (const f of faces) {
      if (left[f.id]) BEFORE.set(keyOf(f.id), left[f.id]);
      delete left[f.id];
    }
    set(Object.keys(left).length > 0 || all?.own ? { ...all, faces: left } : undefined);
  };
  return (
    <>
      <Segmented
        label={t.portsOf(label)}
        hideLabel
        value={known ? 'known' : 'unknown'}
        options={[
          { value: 'unknown', label: t.unknown },
          { value: 'known', label: t.enter },
        ]}
        onChange={(to) => (to === 'known' ? enter() : forget())}
      />
      {known ? (
        <PortKinds
          of={label}
          kinds={kinds}
          max={384}
          each={128}
          onCount={(speed, count) =>
            put(kinds.map((k) => (k.speed === speed ? { ...k, count } : k)))
          }
          onSpeed={(from, speed) => put(kinds.map((k) => (k.speed === from ? { ...k, speed } : k)))}
          onAdd={(speed) => put([...kinds, { speed, count: 4 }])}
          jack={{
            // What the picture says counts, also where only that was changed.
            said: socketOf(face!) === face!.ten ? switchJack(config, face!.id) : socketOf(face!),
            planned: face!.ten,
            onChange: (to) => change((c) => withSwitchJack(c, ids, to)),
            slots: socketOf(face!) === null ? face!.ports.filter((p) => p.speed === '10G' && p.plug === 'sfp').length : 0, // prettier-ignore
            onSlots: (n) => {
              setProposed(false);
              set(faces.reduce((x, f) => withSlots(x, f, n), all));
            },
          }}
        />
      ) : (
        <p className={muted}>{t.unknownPorts}</p>
      )}
      {known && proposed && <p className={muted}>{t.proposed}</p>}
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-accent-500"
          checked={vlan}
          onChange={(e) => {
            const on = e.target.checked;
            change((c) => ids.reduce((x, id) => withAbility(x, switchIndex(id), { vlan: on }), c));
          }}
        />
        {t.vlans}
      </label>
      {!vlan && <p className={muted}>{t.noVlans}</p>}
      {known && <ThereSwitches ids={ids} />}
      {onApart && (
        <Button className="w-fit px-2! py-1! text-xs!" onClick={onApart}>
          {t.different}
        </Button>
      )}
    </>
  );
}

/** The switches that are there already, each by itself. */
function ThereSwitches({ ids }: { ids: readonly SwitchId[] }) {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeOrder);
  const mine = ids.map(switchIndex).filter((i) => ownsSwitch(config, i));
  return (
    <>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-accent-500"
          checked={ids.every((id) => ownsSwitch(config, switchIndex(id)))}
          onChange={(e) => {
            const on = e.target.checked;
            change((c) => ids.reduce((x, id) => withSwitchOwned(x, switchIndex(id), on), c));
          }}
        />
        {t.there}
      </label>
      {/* A dealer has to know what the new one is to go with. */}
      {mine.length > 0 && (
        <ValidatedInput
          className="max-w-64 text-xs"
          ariaLabel={t.model}
          placeholder={t.model}
          value={modelOfSwitch(config, mine[0]!)}
          parse={parseModel}
          onCommit={(model) =>
            change((c) => mine.reduce((x, i) => withModelOfSwitch(x, i, model), c))
          }
        />
      )}
    </>
  );
}

/** What somebody has is not to be bought: asked here, where they say what there is. */
function There({ lines }: { lines: readonly string[] }) {
  const t = useT().netStart.have;
  const there = useProject((s) => s.config.order?.there);
  const set = useProject((s) => s.setOrderThere);
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="h-4 w-4 accent-accent-500"
        checked={lines.every((l) => there?.[l] === true)}
        onChange={(e) => {
          const on = e.target.checked;
          for (const l of lines) set(l, on, false);
        }}
      />
      {t.there}
    </label>
  );
}

function OfRouter() {
  const T = useT();
  const t = T.netStart.have;
  const config = useProject((s) => s.config);
  const setRouter = useProject((s) => s.setRouter);
  const setCable = useProject((s) => s.setDeviceCable);
  const plan = useNetworkPlan();
  const answer = routerAnswer(config);
  const device = answer === 'router' || answer === 'firewall' || answer === 'pair';
  const speed = config.order?.cables?.router?.speed;
  const label = (s: NicSpeed) => T.common.num(NIC_SPEED_LABEL[s]);
  return (
    <Row label={t.toInternet} field="network.have.router">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="w-full max-w-72">
          <select
            aria-label={t.router}
            className={inputClass}
            value={answer ?? ''}
            onChange={(e) => setRouter(answeredRouter(config, (e.target.value || null) as RouterAnswer | null))} // prettier-ignore
          >
            <option value="">{t.routers.open}</option>
            {ROUTER_ANSWERS.map((a) => (
              <option key={a} value={a}>
                {t.routers[a]}
              </option>
            ))}
          </select>
        </span>
        {device && (
          <label className="flex items-center gap-2 text-sm">
            {t.ports}
            <span className="w-48">
              <select
                className={inputClass}
                value={speed ?? ''}
                onChange={(e) => setCable('router', { speed: (e.target.value || undefined) as NicSpeed | undefined })} // prettier-ignore
              >
                <option value="">{t.unknown}</option>
                {NIC_SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </span>
          </label>
        )}
      </div>
      {(answer === 'firewall' || answer === 'pair') && <There lines={['firewall']} />}
      {device && !speed && <p className={muted}>{t.planned(label(routerSpeed(config, plan)))}</p>}
    </Row>
  );
}

function OfVms() {
  const T = useT();
  const t = T.netStart.have;
  const config = useProject((s) => s.config);
  const addVlan = useProject((s) => s.addGuestVlan);
  const addVnet = useProject((s) => s.addVnet);
  const list = useRef<HTMLUListElement>(null);
  const { sdn, stack } = config.network;
  const onSdn = stack === 'sdn';
  const further = guestVlans(config);
  // Tunnels and networks inside a server have more to them than a name and a number.
  if (onSdn && sdn.zoneType !== 'vlan')
    return (
      <Row label={t.vms}>
        <p className="pt-1.5 text-sm">{sdn.vnets.map((v) => v.alias || v.id).join(', ')}</p>
        <p className={muted}>{t.vmElsewhere}</p>
      </Row>
    );
  const main = guestNetwork(config);
  const full = onSdn ? sdn.vnets.length >= MAX_VNETS : further.length >= MAX_GUEST_VLANS;
  const add = () => {
    if (onSdn) addVnet();
    else addVlan();
    // The new one is the last, and waits for its name.
    window.setTimeout(() => list.current?.querySelector<HTMLElement>('li:last-child input')?.focus(), 0); // prettier-ignore
  };
  return (
    <Row label={t.vms}>
      <ul ref={list} className="flex flex-col gap-2">
        {!onSdn && (
          <li className="pt-1.5 text-sm">
            {T.common.labels.trafficRole.vm} ·{' '}
            {main.id === null ? T.wizard.network.untagged : `VLAN ${main.id}`}{' '}
            {/* prettier-ignore */}
          </li>
        )}
        {onSdn && sdn.vnets.map((v, i) => <VnetLine key={`vnet:${i}`} index={i} vnet={v} />)}
        {further.map((v, i) => (
          <VlanLine key={`vlan:${i}`} index={onSdn ? sdn.vnets.length + i : i} network={v} />
        ))}
      </ul>
      {!full && (
        <Button
          className="w-fit px-2! py-1! text-xs!"
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          onClick={add}
        >
          {t.addVm}
        </Button>
      )}
    </Row>
  );
}

function VnetLine({ index, vnet }: { index: number; vnet: Vnet }) {
  const update = useProject((s) => s.updateVnet);
  const remove = useProject((s) => s.removeVnet);
  const parse = useParseVnetTag(`vnet:${index}`, vnet);
  return (
    <VmLine
      index={index}
      name={vnet.alias}
      called={vnet.alias || vnet.id}
      vlan={vnet.tag}
      parseName={parseAlias}
      parseVlan={parse}
      onName={(alias) => update(index, { alias })}
      onVlan={(tag) => update(index, { tag })}
      onRemove={() => remove(index)}
    />
  );
}

function VlanLine({ index, network: v }: { index: number; network: GuestVlan }) {
  const change = useProject((s) => s.changeGuestVlan);
  const remove = useProject((s) => s.removeGuestVlan);
  const parse = useParseGuestVlan(`vlan:${index}`, v);
  return (
    <VmLine
      index={index}
      name={v.name}
      called={v.name || `VLAN ${v.vlan}`}
      vlan={v.vlan}
      parseName={parseName}
      parseVlan={parse}
      onName={(name) => change(v.vlan, { name })}
      onVlan={(vlan) => change(v.vlan, { vlan })}
      onRemove={() => remove(v.vlan)}
    />
  );
}

function VmLine({
  index,
  name,
  called,
  vlan,
  parseName: parseText,
  parseVlan,
  onName,
  onVlan,
  onRemove,
}: {
  index: number;
  name: string;
  /** In sentences, also while it has no name. */
  called: string;
  vlan: number;
  parseName: (text: string) => ParseResult<string>;
  parseVlan: (text: string) => ParseResult<number>;
  onName: (name: string) => void;
  onVlan: (vlan: number) => void;
  onRemove: () => void;
}) {
  const T = useT();
  const t = T.netStart.have;
  const g = T.wizard.guestVlans;
  return (
    <li className="flex flex-wrap items-start gap-2">
      <span className="min-w-32 flex-1 sm:max-w-60">
        <ValidatedInput
          ariaLabel={t.vmName(index + 1)}
          value={name}
          parse={parseText}
          onCommit={onName}
          placeholder={g.namePlaceholder}
        />
      </span>
      <span className="flex items-start gap-2 text-sm">
        <span aria-hidden className="pt-1.5">
          VLAN
        </span>
        <span className="w-20">
          <ValidatedInput
            mono
            ariaLabel={t.vmVlan(called)}
            value={vlan}
            parse={parseVlan}
            onCommit={onVlan}
          />
        </span>
      </span>
      <Button
        variant="ghost"
        className="px-1.5! py-1.5!"
        aria-label={g.remove(called)}
        title={g.remove(called)}
        icon={<Trash2 className="h-4 w-4" aria-hidden />}
        onClick={() => wasEdited(onRemove)}
      />
    </li>
  );
}
