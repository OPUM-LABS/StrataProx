import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, type ReactNode } from 'react';
import { guestVlans } from '../../engine/guestVlans.ts';
import { guestNetwork } from '../../engine/networkGenerator.ts';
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
import { switchFaces, withPortKinds, type SwitchFace } from '../../engine/switchFaces.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { configForNode, namedNics } from '../../model/nicNames.ts';
import {
  GuestVlanSchema,
  MAX_GUEST_VLANS,
  MAX_VNETS,
  NIC_SPEEDS,
  VnetSchema,
  type GuestVlan,
  type NicSpeed,
  type ProjectConfig,
  type Vnet,
} from '../../model/schema.ts';
import { letterOf, networkSwitches, onlyForMaintenance, switchId, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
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
import { useParseGuestVlan, useParseVnetTag } from './vmNetworkParse.ts';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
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
        <OfVms />
      </div>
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
  return sets.map((at) => {
    const label = sets.length === 1 && hosts.length > 1 ? t.servers : at.nodes.map((n) => hosts[n - 1]).join(', '); // prettier-ignore
    return (
      <Row key={at.nodes.join()} label={label} field="network.have">
        <ServerKinds at={at} label={label} />
      </Row>
    );
  });
}

function ServerKinds({ at, label }: { at: PortsOf; label: string }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const nicsOf = (c: ProjectConfig) => {
    const node = at.nodes[0]!;
    return namedNics(at.own ? configForNode(c, node) : c, at.own ? node : undefined);
  };
  const refs = (c: ProjectConfig, speed: NicSpeed) =>
    nicsOf(c).flatMap((n) => (n.speed === speed ? [`${n.group}.${n.position}`] : []));
  const edit = (how: (c: ProjectConfig) => ProjectConfig) => change((c) => withWayKept(c, how));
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
    f.guessed ? '' : JSON.stringify(kindsOf(f.ports.map((p) => p.speed)));
  const alike = faces.every((f) => look(f) === look(faces[0]!));
  return (
    <>
      <Row label={t.switches}>
        <SwitchCount ariaLabel={t.switchCount} />
        {onlyForMaintenance(config) && (
          <p className={muted}>{t.maintenance(letterOf(config, THIRD_SWITCH))}</p>
        )}
      </Row>
      {(alike ? [faces] : faces.map((f) => [f])).map((some) => {
        const label = alike && faces.length > 1 ? t.eachSwitch : some[0]!.title;
        return (
          <Row key={some[0]!.id} label={label}>
            <SwitchKinds faces={some} label={label} />
          </Row>
        );
      })}
    </>
  );
}

function SwitchKinds({ faces, label }: { faces: readonly SwitchFace[]; label: string }) {
  const t = useT().netStart.have;
  const all = useProject((s) => s.config.switchFaces);
  const set = useProject((s) => s.setSwitchFaces);
  const [face] = faces;
  const known = !face!.guessed;
  const kinds = kindsOf(face!.ports.map((p) => p.speed));
  const put = (next: readonly PortKind[]) =>
    set(faces.reduce((x, f) => withPortKinds(x, f, next), all));
  const forget = () => {
    const left = { ...all?.faces };
    for (const f of faces) delete left[f.id];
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
        onChange={(to) => (to === 'known' ? put(kinds) : forget())}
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
        />
      ) : (
        <p className={muted}>{t.unknownPorts}</p>
      )}
    </>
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
    <Row label={t.toInternet}>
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
        {onSdn
          ? sdn.vnets.map((v, i) => <VnetLine key={i} index={i} vnet={v} />)
          : further.map((v, i) => <VlanLine key={i} index={i} network={v} />)}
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
