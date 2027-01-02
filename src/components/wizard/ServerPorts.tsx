// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { backupHosts } from '../../engine/switchFailure.ts';
import { pluggedIn } from '../../engine/fixes.ts';
import { isWithoutCable, withoutCable } from '../../model/noCable.ts';
import { usePortToOpen } from '../../store/portToOpen.ts';
import { Link2, Plus, SquareMousePointer, Trash2, Undo2, Unlink2, Unplug, WandSparkles } from 'lucide-react'; // prettier-ignore
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react'; // prettier-ignore
import { withBridgeOn } from '../../engine/bridgePorts.ts';
import { takesModule, cableKinds } from '../../engine/cables.ts';
import { openQuestions } from '../../engine/confirm.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import { wayNow } from '../../engine/networkWays.ts';
import { addBridge, moreBridges } from '../../engine/moreBridges.ts';
import type { PlanNic } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { sharedPortNodes, withOwnPorts, withSharedPorts } from '../../engine/ownPorts.ts';
import { portViews, type PortView } from '../../engine/perServer.ts';
import { plugName, plugOf } from '../../engine/plugs.ts';
import { portCable } from '../../engine/cables.ts';
import { laneState, linkGbps, portLanes, pullEffects, type PortLanes } from '../../engine/portLanes.ts'; // prettier-ignore
import type { PortCard } from '../../engine/portPlan.ts';
import { portKey, stateOfAll, type PortState } from '../../engine/portStates.ts';
import { planVlans } from '../../engine/portVlans.ts';
import {
  bondModeFor,
  bondProblem,
  portsRenamed,
  createBond,
  MAX_SERVER_PORTS,
  serverVlans,
  setServerVlan,
  splitBond,
  withLinks,
  withoutDefaultVlan,
  withoutServerPorts,
  withServerCables,
  withServerPortCount,
  withServerPorts,
  type PortsOf,
  type PortVlan,
  type VlanKey,
} from '../../engine/serverPorts.ts';
import { switchCabling } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { holdsDisks, onEthernet, planStorages } from '../../model/extraStorage.ts';
import { APPLE } from '../../lib/platform.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { NIC_SPEEDS, type CableChoice, type CableKind, type NicSpeed, type PortLink, type ProjectConfig } from '../../model/schema.ts'; // prettier-ignore
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { PlugMark } from '../ui/PlugMark.tsx';
import { ServerPick } from '../ui/ServerPick.tsx';
import { SideScroll } from '../ui/SideScroll.tsx';
import { lightCables, lights } from './lightCables.ts';
import { LinkCell } from './LinkCell.tsx';
import { speedColors, type CellPort, type Runs } from './linkCell.ts';
import { PortSettings } from './PortSettings.tsx';
import { useSwitchPorts } from './useSwitchPorts.ts';
import { VlanPick } from './VlanPick.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const small = 'px-2! py-1! text-xs!';
/** Ports slower than this have no RDMA, so nobody is asked. */
const RDMA_GBPS = 25;
/** Pixels before a press becomes a frame. */
const DRAG_FROM = 5;
const NO_CABLES: ReadonlySet<string> = new Set();

/** A place in the inventory: it stays when a port gets another speed, unlike its reference. */
const placeOf = (config: ProjectConfig, ref: string): number => {
  const [group, position] = ref.split('.').map(Number) as [number, number];
  return config.network.nicGroups.slice(0, group).reduce((n, g) => n + g.count, 0) + position;
};

/**
 * The ports of servers that are alike, drawn as those of the switches are: a click on one opens what
 * can be said about it; several together become a bond, which is one port from then on.
 */
export function ServerPorts({
  at,
  host,
  onHost,
  states,
}: {
  at: PortsOf;
  /** Chosen elsewhere on the page. */
  host: string | null;
  onHost: (host: string) => void;
  /** Whether each port has a link; null = nobody has read it, or it is a plan. */
  states: ReadonlyMap<string, PortState> | null;
}) {
  const T = useT();
  const s = T.wizard.serverPorts;
  const o = T.wizard.ownServers;
  const all = useProject((x) => x.config);
  const change = useProject((s) => s.changeHardware);
  const giveBack = useProject((x) => x.setPortLayout);
  const plan = useNetworkPlan();
  const hosts = useMemo(() => allNodes(all), [all]);
  const nameOf = (node: number) => hosts[node - 1]!.hostname;
  const names = at.nodes.map(nameOf).join(', ');
  const views = useMemo(() => apart(portViews(all, plan, true), at, all), [all, plan, at]);
  const view = views.find((v) => host && v.hosts.split(', ').includes(host)) ?? views[0]!;
  const count = view.plan.nics.length;
  const shared = sharedPortNodes(all);
  const few = useMemo(() => all.network.portLayout !== undefined && wayNow(all) !== null, [all]);
  const arranged = view.config.network.portLayout !== undefined && !few;
  return (
    <section
      aria-label={o.portsOf(names)}
      data-server-ports={at.nodes[0]}
      className="flex scroll-mt-32 flex-col gap-3 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h4 translate="no" className="text-sm font-semibold wrap-anywhere">
          {names}
        </h4>
        <span className={`flex items-center gap-1 ${muted}`}>
          {s.alike(at.nodes.length)}
          <Info of={names}>{s.howInfo(APPLE ? '⌘' : 'Ctrl')}</Info>
        </span>
      </div>
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2"
        data-field={at.own ? undefined : 'network.nicGroups'}
        data-servers={at.nodes.join(' ')}
      >
        <span className="flex items-center gap-2 text-sm">
          {s.ports}
          <NumberStepper
            late
            value={count}
            min={1}
            max={MAX_SERVER_PORTS}
            ariaLabel={s.countAria(names)}
            onChange={(n) => change((c) => withServerPortCount(c, at, n))}
          />
        </span>
        <Kinds view={view} />
      </div>
      {views.length > 1 && (
        <ServerPick
          label={s.pick}
          choices={views.map((v) => ({ key: v.node, label: v.hosts }))}
          value={view.node}
          onChange={(node) => onHost(views.find((v) => v.node === node)!.hosts.split(', ')[0]!)}
        />
      )}
      {openQuestions(all).includes('switches') && (
        <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
          {T.wizard.portLayout.lanes.assumed}
        </p>
      )}
      <Front key={view.node} at={at} view={view} names={names} states={states}>
        {shared.length > 1 && at.own && (
          <select
            aria-label={o.alsoIn(names)}
            value=""
            onChange={(e) => {
              const node = Number(e.target.value);
              change((c) => withOwnPorts(c, node, at.nodes[0]));
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs focus:border-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">{o.also}</option>
            {shared.map((node) => (
              <option key={node} value={node}>
                {nameOf(node)}
              </option>
            ))}
          </select>
        )}
        {at.own &&
          at.nodes.map((node) => (
            <Button
              key={node}
              className={small}
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
              aria-label={o.resetAria(nameOf(node))}
              onClick={() => change((c) => withSharedPorts(c, node))}
            >
              {at.nodes.length === 1 ? o.reset : o.resetOne(nameOf(node))}
            </Button>
          ))}
        <span className={`ml-auto flex flex-wrap items-center gap-2 ${muted}`}>
          {arranged ? s.byYou : s.byApp}
          {arranged && (
            <Button
              className={small}
              icon={<WandSparkles className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => {
                if (at.own) change((c) => withLinks(c, at, () => undefined));
                else giveBack(undefined);
              }}
            >
              {s.giveBack}
            </Button>
          )}
        </span>
      </Front>
    </section>
  );
}

/** The servers this picture is of: one that is plugged in otherwise has its own (round 31). */
const nodesOf = (view: PortView): number[] => {
  const hosts = view.hosts.split(', ');
  return allNodes(view.config).filter((n) => hosts.includes(n.hostname)).map((n) => n.index); // prettier-ignore
};

/** One picture for those that call their ports alike and plug them in alike. */
function apart(views: PortView[], at: PortsOf, config: ProjectConfig): PortView[] {
  const nodes = allNodes(config);
  const mine = views.filter((v) => at.nodes.includes(v.node));
  if (!at.own) return mine;
  const out = new Map<string, PortView>();
  for (const v of mine) {
    const key = JSON.stringify([v.plan.nics.map((n) => n.name), config.network.nodeSwitches?.[String(v.node)]]); // prettier-ignore
    const known = out.get(key);
    const host = nodes[v.node - 1]!.hostname;
    out.set(key, known ? { ...known, hosts: `${known.hosts}, ${host}` } : v);
  }
  return [...out.values()];
}

/** `2 × 1 GbE RJ45`, each kind once. */
function Kinds({ view }: { view: PortView }) {
  const t = useT();
  const kinds = new Map<string, { nic: PlanNic; kind: CableKind; n: number }>();
  for (const nic of view.plan.nics) {
    const cable = portCable(view.config, nic.ref, nic.speed);
    // With a module in it, the port is a slot as before.
    const kind = cable.module ? 'dac' : cable.kind;
    const key = `${nic.speed} ${plugOf(kind)}`;
    kinds.set(key, { nic, kind, n: (kinds.get(key)?.n ?? 0) + 1 });
  }
  return [...kinds].map(([key, { nic, kind, n }]) => (
    <span key={key} className="flex items-center gap-1.5 text-[13px]">
      <span
        aria-hidden
        className="h-3 w-3 rounded-xs bg-(--speed) dark:bg-(--speed-dark)"
        style={speedColors(nic.speed)}
      />
      {n} × {t.common.num(NIC_SPEED_LABEL[nic.speed])}
      <PlugMark plug={plugOf(kind)} />
      {plugName(plugOf(kind), nic.speed)}
    </span>
  ));
}

function useRuns(view: PortView, drawn: PortLanes): (card: PortCard) => Runs[] {
  const T = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const known = useMemo(() => new Map(planVlans(config, plan, locale).map((v) => [v.key, v])), [config, plan, locale]); // prettier-ignore
  const role = T.common.labels.trafficRole;
  return (card) => {
    if (!card.link) return [];
    const lanes = drawn.lanes.filter((l) => l.card.ref === card.ref);
    return serverVlans(view.config, view.plan, card.ref, [])
      .filter((v) => v.as !== null)
      .map((v): Runs => {
        // With what goes along in the network of another one.
        const mine = lanes.filter((l) => l.role && l.role !== 'vm' && v.roles.includes(l.role));
        const names = mine.flatMap((l) => [role[l.role!], ...l.also.map((a) => role[a.role])]);
        const plain = known.get(String(v.vlan));
        return {
          key: String(v.vlan),
          color: plain?.color ?? 'currentColor',
          tag: v.vlan === 'native' ? '–' : String(v.vlan),
          // Without a number and with nothing of the servers in it, it is what the VMs send.
          name:
            v.vlan === 'native' && names.length === 0 && card.link?.bridge
              ? T.wizard.serverPorts.vmsOn(bridgeCalled(config, card.link.bridge))
              : (names.length > 0 ? names : (plain?.names ?? [])).join(', '),
          untagged: v.as === 'untagged',
        };
      });
  };
}

/** An RJ45 cable at a slot, beside the kinds of cables. */
const MODULE_CHOICE = 'module';

type Chosen = { places: number[]; many: boolean };
const NONE: Chosen = { places: [], many: false };

function Front({
  at,
  view,
  names,
  states,
  children,
}: {
  at: PortsOf;
  view: PortView;
  names: string;
  states: ReadonlyMap<string, PortState> | null;
  children: React.ReactNode;
}) {
  const { config, plan } = view;
  const T = useT();
  const s = T.wizard.serverPorts;
  const l = T.wizard.portLayout;
  const locale = useLocale();
  const drawn = useMemo(() => portLanes(config, plan), [config, plan]);
  const { cards } = drawn;
  const runsOn = useRuns(view, drawn);
  const goesTo = useSwitchPorts(nodesOf(view));
  /** How fast the other end lets a port be; without a cable it carries nothing. */
  const ends = (ref: string) => at.nodes.every((n) => isWithoutCable(config, n, ref)) ? null : goesTo.get(ref)?.gbps; // prettier-ignore
  const [{ places, many }, setChosen] = useState<Chosen>(NONE);
  const [several, setSeveral] = useState(false);
  const close = useCallback(() => setChosen(NONE), []);
  /** Trying what happens when a cable is pulled; nothing of it is kept. */
  const [pulling, setPulling] = useState(false);
  const [out, setOut] = useState(NO_CABLES);
  const [said, setSaid] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<CSSProperties | null>(null);
  const framed = useRef(false);

  const place = (ref: string) => placeOf(config, ref);
  /** The servers in this picture. */
  const shown = useMemo(() => {
    const hosts = view.hosts.split(', ');
    return allNodes(config).filter((n) => hosts.includes(n.hostname));
  }, [config, view.hosts]);
  const linkOf = (ref: string): CellPort['state'] => {
    const all = states && stateOfAll(states, shown, ref, locale);
    if (!all) return null;
    const word = T.wizard.portTable.states[all.state];
    return { is: all.state, text: all.hosts ? T.wizard.portTable.on(word, all.hosts) : word };
  };
  const placesOf = (c: PortCard) => c.ports.map((p) => place(p.ref));
  // Chosen beside the design check: it opens here, where its server is drawn.
  const wanted = usePortToOpen((s) => s.port);
  const mine = wanted !== null && shown.some((n) => n.index === wanted.node);
  const [opened, setOpened] = useState<typeof wanted>(null);
  if (mine && opened !== wanted) {
    setOpened(wanted);
    setSeveral(false);
    setChosen({ places: [place(wanted.ref)], many: false });
  }
  useEffect(() => {
    if (mine) usePortToOpen.getState().ask(null);
  }, [mine]);
  const chosen = plan.nics.filter((n) => places.includes(place(n.ref)));
  const pulled = pulling ? out : NO_CABLES;
  /** What the network of the storages leads to holds backups and ISOs, but no disk of a VM. */
  const onNet = planStorages(config).filter((p) => onEthernet(p));
  const onlyFiles = onNet.length > 0 && !onNet.some(holdsDisks);
  // A port that has no cable anyway is no other way.
  const bare = plan.nics.filter((n) => at.nodes.every((x) => isWithoutCable(config, x, n.ref))).map((n) => n.ref); // prettier-ignore
  /** How many of these ports have their cable at the moment. */
  const inOf = (ports: readonly { ref: string }[]) => ports.filter((p) => !pulled.has(p.ref) && !bare.includes(p.ref)).length; // prettier-ignore
  const cut = new Set([...pulled, ...bare]);
  // What is down without a pulled cable is not said here: it is so already.
  const backupThere = backupHosts(config).length > 0 && !plan.assignments.some((a) => a.role === 'backup'); // prettier-ignore
  const already = pullEffects(drawn, new Set(bare), !onlyFiles, backupThere);
  const effects = pullEffects(drawn, cut, !onlyFiles, backupThere).filter(
    (e) => !already.includes(e),
  );
  const choose = (c: PortCard, more: boolean) => {
    const mine = placesOf(c);
    const there = mine.every((p) => places.includes(p));
    if (!more && !several) setChosen(there && !many ? NONE : { places: mine, many: false });
    else
      setChosen({
        places: there
          ? places.filter((p) => !mine.includes(p))
          : [...new Set([...places, ...mine])],
        many: true,
      });
  };
  /** A frame around several chooses them; a finger scrolls the page instead. */
  const press = (down: Press<HTMLElement>) => {
    framed.current = false;
    if (down.pointerType === 'touch' || down.button !== 0 || pulling) return;
    const box = root.current!;
    let hit: number[] = [];
    const move = (e: PointerEvent) => {
      if (!framed.current && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < DRAG_FROM) return; // prettier-ignore
      framed.current = true;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const [x0, x1] = [down.clientX, e.clientX].sort((a, b) => a - b) as [number, number];
      const [y0, y1] = [down.clientY, e.clientY].sort((a, b) => a - b) as [number, number];
      const [left, top] = [Math.max(x0, r.left), Math.max(y0, r.top)];
      setFrame({
        ...{ left: left - r.left - box.clientLeft, top: top - r.top - box.clientTop },
        ...{ width: Math.min(x1, r.right) - left, height: Math.min(y1, r.bottom) - top },
      });
      hit = [...box.querySelectorAll<HTMLElement>('[data-places]')].flatMap((el) => {
        const b = el.getBoundingClientRect();
        const inside = b.left < x1 && b.right > x0 && b.top < y1 && b.bottom > y0;
        return inside ? el.dataset.places!.split(' ').map(Number) : [];
      });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      setFrame(null);
    };
    const up = () => {
      stop();
      if (framed.current) setChosen(hit.length > 0 ? { places: hit, many: true } : NONE);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
  };
  /** One port or one bond is chosen, however it was. */
  const exact = chosen[0] && cards.find((c) => c.ports.length === chosen.length && chosen.every((n) => c.ports.some((p) => p.ref === n.ref))); // prettier-ignore
  // One that joined others meanwhile, as it got their speed: the card goes along.
  const single = many ? exact : cards.find((c) => c.ports.some((p) => p.ref === chosen[0]?.ref));
  const card = single && !(many && several) ? single : undefined;
  return (
    <>
      <p className="flex items-start gap-2 text-sm">
        <SquareMousePointer
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400"
          aria-hidden
        />
        {pulling ? l.lanes.pullHow : s.how}
      </p>
      {!pulling && at.nodes.length > 1 && (
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{s.portsInOrder(names)}</p>
      )}
      <div className="relative" data-servers={shown.map((n) => n.index).join(' ')}>
        <SideScroll data-front more={l.lanes.morePorts}>
          <div
            ref={root}
            onPointerDown={press}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || (places.length === 0 && !several)) return;
              e.stopPropagation();
              close();
              setSeveral(false);
            }}
            style={{ minWidth: `${plan.nics.length * 5.6 + cards.length * 0.5 + 1.5}rem` }}
            className="relative flex w-full items-stretch gap-2 rounded-sm border-2 border-slate-400 bg-slate-50 p-3 select-none dark:border-slate-600 dark:bg-slate-950"
          >
            {cards.map((c) => {
              const mine = placesOf(c);
              const isChosen = many ? mine.every((p) => places.includes(p)) : mine.some((p) => places.includes(p)); // prettier-ignore
              const runs = runsOn(c);
              const isOut = c.ports.every((p) => pulled.has(p.ref));
              const less = !isOut && c.ports.some((p) => pulled.has(p.ref));
              const free = c.link !== null && runs.length === 0 && !c.link.bridge;
              const keys = c.ports.flatMap((p) => at.nodes.map((n) => `server-${n}/${p.ref}`));
              const name = c.link ? c.link.name : l.meshTitle;
              const bond = c.link?.kind === 'bond';
              const what = [...c.ports.map((p) => linkOf(p.ref)).flatMap((x) => (x && x.is !== 'up' ? [x.text] : [])), bond && c.ports.map((p) => p.name).join(' + '), ...runs.map((r) => `${r.tag} ${r.name}`), free && s.nothing].filter(Boolean).join(', '); // prettier-ignore
              return (
                <LinkCell
                  key={c.ref}
                  data-nic={mine[0]}
                  data-places={mine.join(' ')}
                  {...lights(keys)}
                  aria-pressed={pulling ? isOut || less : isChosen}
                  aria-haspopup={pulling ? undefined : 'dialog'}
                  aria-label={pulling ? l.lanes.pullAria(name) : s.portAria(name, what)}
                  ports={c.ports.map((p) => ({
                    ...{ id: p.ref, name: p.name, speed: p.speed, out: pulled.has(p.ref) },
                    state: linkOf(p.ref) ?? null,
                    text: pulled.has(p.ref)
                      ? l.lanes.out
                      : (goesTo.get(p.ref)?.long ?? (c.link ? s.free : '')),
                  }))}
                  band={
                    !c.link
                      ? l.meshCables(plan.derived.nodeCount - 1)
                      : bond
                        ? l.lanes.pair(c.link.name, inOf(c.ports) === 0 ? l.lanes.noCable : inOf(c.ports) < 2 ? l.lanes.oneCable : c.link.bondMode === '802.3ad' ? l.together : l.spare, linkGbps(c, pulled, ends)) // prettier-ignore
                        : ''
                  }
                  runs={runs}
                  nothing={free ? s.nothing : ''}
                  foot={c.link?.bridge}
                  look={isOut ? 'out' : isChosen ? 'chosen' : free ? 'free' : 'used'}
                  onClick={(e) => {
                    if (framed.current && e.detail > 0) return;
                    if (!pulling) return choose(c, e.metaKey || e.ctrlKey || e.shiftKey);
                    // Of a bond the port that was hit, one after the other by keyboard.
                    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-ref]')?.dataset.ref; // prettier-ignore
                    const ref = hit ?? c.ports.find((p) => !out.has(p.ref))?.ref;
                    setOut((now) => {
                      if (!ref) return new Set([...now].filter((x) => !c.ports.some((p) => p.ref === x))); // prettier-ignore
                      return now.has(ref) ? new Set([...now].filter((x) => x !== ref)) : new Set([...now, ref]); // prettier-ignore
                    });
                  }}
                />
              );
            })}
            {frame && (
              <div
                aria-hidden
                className="pointer-events-none absolute border border-accent-500 bg-accent-500/10"
                style={frame}
              />
            )}
          </div>
        </SideScroll>
        {!pulling && card && (
          <OneCard
            key={card.ref}
            at={at}
            view={view}
            card={card}
            place={place(card.ref)}
            states={states}
            servers={shown}
            onClose={close}
          />
        )}
        {!pulling && !card && many && chosen.length > 0 && (
          <SeveralCard
            at={at}
            view={view}
            cards={cards}
            ports={chosen}
            onClose={close}
            onBond={() => {
              setSaid(s.made(chosen.map((n) => n.name).join(' + ')));
              setSeveral(false);
              setChosen({ places, many: false });
            }}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className={`${small} ${several ? 'border-accent-500! bg-accent-500/14!' : ''}`}
          icon={<SquareMousePointer className="h-3.5 w-3.5" aria-hidden />}
          aria-pressed={several}
          disabled={pulling || cards.length < 2}
          onClick={() => {
            close();
            setSeveral(!several);
          }}
        >
          {s.several}
          <span className="sr-only">: {names}</span>
        </Button>
        {plan.nics.length > 1 && (
          <Button
            className={`${small} ${pulling ? 'border-accent-500! bg-accent-500/14!' : ''}`}
            icon={<Unplug className="h-3.5 w-3.5" aria-hidden />}
            aria-pressed={pulling}
            onClick={() => {
              close();
              setSeveral(false);
              setOut(NO_CABLES);
              setPulling(!pulling);
            }}
          >
            {pulling ? l.lanes.pullEnd : l.lanes.pull}
          </Button>
        )}
        {children}
      </div>
      <p aria-live="polite" className="text-sm empty:hidden">
        {pulling && pulled.size > 0
          ? [
              ...(effects.length === 0
                ? [l.lanes.fine]
                : effects.map((e) =>
                    e === 'outOfCluster' && !config.cluster.haRequired
                      ? l.lanes.outNoHa
                      : l.lanes.effects[e],
                  )),
              ...drawn.lanes
                .filter(
                  (x) =>
                    laneState(x, pulled) === 'less' && laneState(x, cut) !== 'down' && x.card.link,
                ) // prettier-ignore
                .slice(0, effects.length === 0 ? 0 : 1)
                .map((x) => l.lanes.goesOn(x.card.link!.name, linkGbps(x.card, pulled, ends))),
            ].join(' ')
          : ''}
      </p>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </>
  );
}

/** Speed, connector and RDMA of some ports. */
/** `Internet (vmbr1)`, or only its name while nobody has said what it is for. */
const bridgeCalled = ({ network }: ProjectConfig, name: string): string => {
  const note = network.bridges?.find((b) => b.name === name)?.note;
  return note ? `${note} (${name})` : name;
};

/** The connector of these ports and the kind of their cables, both of which one choice says. */
function ConnectorPick({
  id,
  at,
  view,
  ports,
  label,
}: {
  id?: string;
  at: PortsOf;
  view: PortView;
  ports: readonly PlanNic[];
  label?: string;
}) {
  const T = useT();
  const setCables = useProject((x) => x.changeSwitches);
  const refs = ports.map((p) => p.ref);
  const { speed } = ports[0]!;
  const same = ports.every((p) => p.speed === speed);
  const kindOf = (p: PlanNic) => {
    const c = portCable(view.config, p.ref, p.speed);
    return c.module ? MODULE_CHOICE : c.kind;
  };
  const kinds = [...new Set(ports.map(kindOf))];
  return (
    <select
      id={id}
      aria-label={label}
      value={same && kinds.length === 1 ? kinds[0] : ''}
      disabled={!same}
      className={inputClass}
      onChange={(e) => {
        const to = e.target.value;
        const patch: CableChoice = to === MODULE_CHOICE ? { kind: 'copper', module: true } : { kind: to as CableKind }; // prettier-ignore
        setCables((c) => withServerCables(c, at, refs, patch), true);
      }}
    >
      {(!same || kinds.length > 1) && (
        <option value="" disabled>
          {T.wizard.faces.different}
        </option>
      )}
      {same &&
        cableKinds(speed).map((k) => (
          <option key={k} value={k}>
            {plugName(plugOf(k), speed)}, {T.wizard.cable.row[k]}
          </option>
        ))}
      {same && takesModule(speed) && (
        <option value={MODULE_CHOICE}>
          {plugName('sfp', speed)}, {T.wizard.cable.withModule}
        </option>
      )}
    </select>
  );
}

/** The ports of a bond one by one: each has a cable of its own, and one may have none. */
function EachPort({ at, view, ports }: { at: PortsOf; view: PortView; ports: readonly PlanNic[] }) {
  const s = useT().wizard.serverPorts;
  const goesTo = useSwitchPorts(nodesOf(view));
  const { noCable } = useProject((x) => x.config.network);
  const isOut = (p: PlanNic) => at.nodes.every((n) => noCable?.[String(n)]?.includes(p.ref));
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">{s.eachPort}</summary>
      <ul className="mt-2 flex flex-col gap-3">
        {ports.map((p) => (
          <li key={p.ref} className="flex flex-col gap-1.5">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-mono">{p.name}</span>
              <span className={muted}>{isOut(p) ? s.isOut : (goesTo.get(p.ref)?.long ?? '')}</span>
            </span>
            {!isOut(p) && (
              <ConnectorPick at={at} view={view} ports={[p]} label={`${s.connector}: ${p.name}`} />
            )}
            <CableOut at={at} refs={[p.ref]} name={p.name} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Leaves the cables of these ports out, on purpose, or plugs them in again. */
function CableOut({ at, refs, name }: { at: PortsOf; refs: readonly string[]; name: string }) {
  const s = useT().wizard.serverPorts;
  const change = useProject((x) => x.changeSwitches);
  const { noCable } = useProject((x) => x.config.network);
  const each = at.nodes.flatMap((n) => refs.map((ref) => ({ n, ref })));
  const out = each.every(({ n, ref }) => noCable?.[String(n)]?.includes(ref));
  return (
    <Button
      className={`${small} w-fit`}
      icon={<Unplug className="h-3.5 w-3.5" aria-hidden />}
      onClick={() => change((c) => (out ? pluggedIn(c, each) : each.reduce((x, { n, ref }) => withoutCable(x, n, ref, true), c)), true)} // prettier-ignore
    >
      {out ? s.cableIn : s.cableOut}
      <span className="sr-only">: {name}</span>
    </Button>
  );
}

function PortKind({ at, view, ports }: { at: PortsOf; view: PortView; ports: readonly PlanNic[] }) {
  const [renamed, setRenamed] = useState<{ from: string; to: string }[]>([]);
  const T = useT();
  const s = T.wizard.serverPorts;
  const change = useProject((s) => s.changeHardware);
  const refs = ports.map((p) => p.ref);
  const same = ports.every((p) => p.speed === ports[0]!.speed);
  const speed = ports[0]!.speed;
  const canRdma = ports.every((p) => NIC_SPEED_GBPS[p.speed] >= RDMA_GBPS || p.rdma);
  return (
    <div className="flex flex-col gap-2">
      {renamed.length > 0 && (
        <p role="status" className="text-[13px]">
          {s.renamed(renamed.map((x) => `${x.from} → ${x.to}`).join(', '))}
        </p>
      )}
      <div className="grid grid-cols-2 items-end gap-x-3">
        <Field label={s.speed}>
          {(id) => (
            <select
              id={id}
              value={same ? speed : ''}
              className={inputClass}
              onChange={(e) => {
                const to = e.target.value as NicSpeed;
                const was = projectStore.getState().config;
                change((c) => withServerPorts(c, at, refs, { speed: to }));
                setRenamed(portsRenamed(was, projectStore.getState().config, at));
              }}
            >
              {!same && (
                <option value="" disabled>
                  {T.wizard.faces.different}
                </option>
              )}
              {NIC_SPEEDS.map((x) => (
                <option key={x} value={x}>
                  {T.common.num(NIC_SPEED_LABEL[x])}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={s.connector}>
          {(id) => <ConnectorPick id={id} at={at} view={view} ports={ports} />}
        </Field>
      </div>
      {canRdma && (
        <label
          className="flex w-fit cursor-pointer items-center gap-2 text-[13px]"
          title={T.wizard.network.rdmaHint}
        >
          <input
            type="checkbox"
            checked={ports.every((p) => p.rdma)}
            onChange={(e) => {
              const rdma = e.target.checked;
              change((c) => withServerPorts(c, at, refs, { rdma }));
            }}
            className="h-4 w-4 accent-accent-500"
          />
          {s.rdma}
        </label>
      )}
    </div>
  );
}

function OneCard({
  at,
  view,
  card,
  place,
  states,
  servers,
  onClose,
}: {
  at: PortsOf;
  view: PortView;
  card: PortCard;
  place: number;
  states: ReadonlyMap<string, PortState> | null;
  /** Those in the picture. */
  servers: readonly { index: number; hostname: string }[];
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.serverPorts;
  const { config, plan, node } = view;
  const { link, ports } = card;
  const change = useProject((s) => s.changeHardware);
  const setCables = useProject((x) => x.changeSwitches);
  const setLayout = (layout: PortLink[] | undefined) =>
    change((c) => withLinks(c, at, () => layout));
  const cabling = useMemo(() => switchCabling(config, plan, node), [config, plan, node]);
  const project = useProject((x) => x.config);
  const whole = useNetworkPlan();
  const vlans = useMemo((): PortVlan[] => {
    const known = planVlans(project, whole).map((v): VlanKey => (v.key === 'native' ? v.key : Number(v.key))); // prettier-ignore
    return link ? serverVlans(config, plan, card.ref, known) : [];
  }, [project, whole, config, plan, card.ref, link]);
  const label = T.common.labels.trafficRole;
  const native = vlans.find((v) => v.vlan === 'native');
  // The VMs of a bridge here, or the networks of the servers, not those of other switches.
  const plainNames = native?.as === 'untagged' && native.roles.length === 0 && link?.bridge
    ? s.vmsOn(bridgeCalled(config, link.bridge))
    : [...new Set(plan.assignments.filter((a) => a.role !== 'vm' && !a.sharesAddressWith && config.network.addressing.vlans[a.role].id === null).map((a) => label[a.role]))].join(', '); // prettier-ignore
  const refs = ports.map((p) => p.ref);
  const bond = link?.kind === 'bond';
  const unused = link?.purposes.includes('unused') ?? false;
  return (
    <FloatingCard
      title={bond ? `${link.name} · ${ports.map((p) => p.name).join(' + ')}` : ports.map((p) => p.name).join(' + ')} // prettier-ignore
      anchor={`[data-nic="${place}"]`}
      spot={String(place)}
      within="[data-front]"
      width={400}
      onClose={onClose}
    >
      {states && <NoLink states={states} servers={servers} ports={ports} />}
      {unused && <p className={muted}>{s.unused}</p>}
      {link && (
        <VlanPick
          vlans={vlans}
          plainNames={plainNames}
          here={link.name}
          onSet={(vlan, as) => {
            // Of the design as it is now: a VLAN may just have got its name.
            const r = vlan === null ? withoutDefaultVlan(config, card.ref) : setServerVlan(config, card.ref, vlan, as); // prettier-ignore
            if ('no' in r) return r.no;
            setLayout(r.layout);
            return null;
          }}
        />
      )}
      {link && <BridgePick at={at} view={view} card={card} />}
      <PortKind at={at} view={view} ports={ports} />
      <PortSettings
        card={card}
        config={config}
        node={node}
        plan={plan}
        cabling={cabling}
        nodes={at.nodes}
        setLayout={setLayout}
        setCables={(list, patch) => setCables((c) => withServerCables(c, at, list, patch), true)}
      />
      {bond && !unused && <EachPort at={at} view={view} ports={ports} />}
      <div className="flex flex-wrap gap-2">
        {link && !bond && !unused && !link.to && <CableOut at={at} refs={refs} name={link.name} />}
        {bond && (
          <Button
            className={small}
            title={s.splitText}
            icon={<Unlink2 className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => {
              onClose();
              change((c) => withLinks(c, at, (v) => splitBond(v, card.ref)));
            }}
          >
            {s.splitBond}
          </Button>
        )}
        {link && !unused && !link.to && (
          <Button
            className={small}
            onClick={() => {
              onClose();
              const key = `server-${at.nodes[0]}/${card.ref}`;
              const el = document.querySelector<HTMLElement>(`[data-port][data-cables~="${CSS.escape(key)}"]`); // prettier-ignore
              if (!el) return;
              scrollToElement(el.closest<HTMLElement>('[data-switch]') ?? el);
              lightCables(refs.map((r) => `server-${at.nodes[0]}/${r}`));
            }}
          >
            {s.toSwitch}
          </Button>
        )}
        <RemovePorts at={at} view={view} refs={refs} onClose={onClose} />
      </div>
    </FloatingCard>
  );
}

/** Ports without a link: which server, and whether that is to be so. */
function NoLink({
  states,
  servers,
  ports,
}: {
  states: ReadonlyMap<string, PortState>;
  servers: readonly { index: number; hostname: string }[];
  ports: readonly PlanNic[];
}) {
  const t = useT().wizard.portTable;
  const setNoCable = useProject((x) => x.setNoCable);
  const found = servers.flatMap((n) =>
    ports.flatMap((p) => {
      const state = states.get(portKey(n.index, p.ref));
      return state === 'down' || state === 'noCable' ? [{ n, p, state }] : [];
    }),
  );
  if (found.length === 0) return null;
  const down = found.some((x) => x.state === 'down');
  return (
    <div
      className={`flex flex-col gap-2 border-l-4 px-3 py-2 text-[13px] ${down ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10' : 'border-slate-400 bg-slate-100 dark:border-slate-600 dark:bg-slate-800'}`}
    >
      {found.map(({ n, p, state }) => (
        <div key={portKey(n.index, p.ref)} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 flex-1 basis-32">
            <span translate="no" className="font-mono">
              {n.hostname} {p.name}
            </span>
            : {t.states[state]}
          </span>
          <Button className={small} onClick={() => setNoCable(n.index, p.ref, state === 'down')}>
            {state === 'down' ? t.confirm : t.takeBack}
            <span className="sr-only">: {`${n.hostname} ${p.name}`}</span>
          </Button>
        </div>
      ))}
      <p className={muted}>{down ? t.downText : t.noCableText}</p>
    </div>
  );
}

function RemovePorts({
  at,
  view,
  refs,
  onClose,
}: {
  at: PortsOf;
  view: PortView;
  refs: readonly string[];
  onClose: () => void;
}) {
  const s = useT().wizard.serverPorts;
  const change = useProject((s) => s.changeHardware);
  if (refs.length >= view.plan.nics.length) return null;
  return (
    <Button
      variant="danger"
      className={small}
      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
      onClick={() => {
        onClose();
        change((c) => withoutServerPorts(c, at, refs));
      }}
    >
      {s.remove(refs.length)}
    </Button>
  );
}

const NEW = '+';

/** The bridge on these ports: the one of the VMs, a further one, or none. */
function BridgePick({ at, view, card }: { at: PortsOf; view: PortView; card: PortCard }) {
  const s = useT().wizard.serverPorts;
  const change = useProject((s) => s.changeHardware);
  const { config, plan } = view;
  const main = plan.bridges[0]?.name ?? mainBridge(config);
  const now = card.link!.bridge ?? '';
  const put = (to: string) =>
    change((c) => {
      if (to === '') return withBridgeOn(c, at, now, null);
      if (to !== NEW) return withBridgeOn(c, at, to, card.ref);
      const more = addBridge(c);
      const made = moreBridges(more).at(-1);
      return made && more !== c ? withBridgeOn(more, at, made.name, card.ref) : c;
    });
  return (
    <Field label={s.bridge} hint={now === main ? s.mainStays(main) : s.bridgeHint}>
      {(id, hint) => (
        <select
          id={id}
          aria-describedby={hint}
          value={now}
          disabled={now === main}
          className={`${inputClass} font-mono`}
          onChange={(e) => put(e.target.value)}
        >
          <option value="">{s.noBridge}</option>
          {[main, ...moreBridges(config).map((b) => b.name)].map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
          <option value={NEW}>{s.newBridge}</option>
        </select>
      )}
    </Field>
  );
}

/** What can be done with several ports: above all, make one of them. */
function SeveralCard({
  at,
  view,
  cards,
  ports,
  onClose,
  onBond,
}: {
  at: PortsOf;
  view: PortView;
  cards: readonly PortCard[];
  ports: readonly PlanNic[];
  onClose: () => void;
  onBond: () => void;
}) {
  const s = useT().wizard.serverPorts;
  const change = useProject((s) => s.changeHardware);
  const refs = ports.map((p) => p.ref);
  const problem = bondProblem(cards, refs);
  const { because } = bondModeFor(view.config, ports, view.node);
  return (
    <FloatingCard
      title={s.selected(ports.length)}
      anchor="[data-front]"
      side="underRight"
      width={380}
      quiet
      onClose={onClose}
    >
      <p className="font-mono text-xs">{ports.map((p) => p.name).join(' + ')}</p>
      <div className="flex flex-col items-start gap-1.5">
        <Button
          variant="primary"
          icon={<Link2 className="h-4 w-4" aria-hidden />}
          disabled={problem !== null}
          onClick={() => {
            const before = projectStore.getState().config;
            change((c) => withLinks(c, at, (v) => createBond(v, refs)));
            if (projectStore.getState().config !== before) onBond();
          }}
        >
          {s.createBond}
        </Button>
        <p className={muted}>{problem ? s.noBond[problem] : s.bondText[because ?? 'lacp']}</p>
      </div>
      <PortKind at={at} view={view} ports={ports} />
      <RemovePorts at={at} view={view} refs={refs} onClose={onClose} />
    </FloatingCard>
  );
}

/** Which server has other ports than the rest. At least one is left that has the common ones. */
export function OtherPorts({
  above = false,
}: {
  /** On top, where only that they differ is said. */ above?: boolean;
}) {
  // prettier-ignore
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const o = useT().wizard.ownServers;
  const hosts = allNodes(config);
  const shared = sharedPortNodes(config);
  if (hosts.length < 2 || (above && shared.length < 2)) return null;
  return (
    <label className="relative inline-flex w-fit items-center">
      <Plus className="pointer-events-none absolute left-2.5 h-4 w-4" aria-hidden />
      <select
        data-field="network.nodePorts"
        aria-label={o.otherIn}
        value=""
        disabled={shared.length < 2}
        onChange={(e) => {
          // Read now: the edit may first wait for an answer, and the list is empty again by then.
          const node = Number(e.target.value);
          change((c) => withOwnPorts(c, node));
        }}
        className="rounded-md border border-slate-300 bg-white py-1.5 pr-2 pl-8 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
      >
        <option value="">{o.otherIn}</option>
        {shared.map((node) => (
          <option key={node} value={node}>
            {hosts[node - 1]!.hostname}
          </option>
        ))}
      </select>
    </label>
  );
}
