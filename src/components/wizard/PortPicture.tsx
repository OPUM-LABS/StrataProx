import { openQuestions } from '../../engine/confirm.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { TriangleAlert, Unplug, WandSparkles } from 'lucide-react';
import { portCable, serversApart } from '../../engine/cables.ts';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as Press,
  type ReactNode,
} from 'react';
import type { NetworkPlan, PlanNic } from '../../engine/networkGenerator.ts';
import { laneState, linkGbps, portLanes, pullEffects, type PortLane } from '../../engine/portLanes.ts'; // prettier-ignore
import { meshHasRoom, moveNetwork, movePort, pairMode, type PortCard } from '../../engine/portPlan.ts'; // prettier-ignore
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import { withServerPortOn } from '../../engine/serverCabling.ts';
import { switchCabling, switchesOf } from '../../engine/switchFailure.ts';
import { withPortsOn, withThirdLikeOthers } from '../../model/switchEdit.ts';
import { allSwitches, bondSwitches, canLacp, fitsMaintenance, lacpAcross, networkSwitches, onlyForMaintenance, pairFrom, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
import { portViews, type PortView } from '../../engine/perServer.ts';
import type { Traffic } from '../../engine/topology.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { PortLink, ProjectConfig, TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { MenuButton, type MenuItem } from '../ui/MenuButton.tsx';
import { ServerPick } from '../ui/ServerPick.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { SideScroll } from '../ui/SideScroll.tsx';
import { CableField } from './CableField.tsx';
import { useSwitchPorts } from './useSwitchPorts.ts';

/** The colours of the live topology. */
const TRAFFIC_OF: Record<TrafficRole, Traffic> = {
  ...({
    vm: 'vm',
    management: 'management',
    corosync0: 'corosync',
    corosync1: 'corosync',
  } as const),
  ...({ storage: 'storage', storage2: 'storage', migration: 'storage', backup: 'backup' } as const), // prettier-ignore
  ...({ cephPublic: 'ceph', cephCluster: 'ceph' } as const),
};
/** The lanes: tinted, so that what stands in them can be read. */
const LANE: Partial<Record<Traffic, string>> = {
  vm: 'border-traffic-vm bg-traffic-vm/25',
  management: 'border-traffic-management bg-traffic-management/25',
  corosync: 'border-traffic-corosync bg-traffic-corosync/25',
  storage: 'border-traffic-storage bg-traffic-storage/25',
  ceph: 'border-traffic-ceph bg-traffic-ceph/25',
  backup: 'border-traffic-backup bg-traffic-backup/25',
};

const muted = 'text-xs text-slate-600 dark:text-slate-400';

type Held = { kind: 'network'; role: TrafficRole } | { kind: 'port'; ref: string };

/** Pixels before a press becomes a drag. */
const DRAG_FROM = 6;
/** The place for a port that leaves its pair. */
const ALONE = 'alone';
/** The switches as StrataProx arranges them. */
const AUTO = 'auto';
const NONE: ReadonlySet<string> = new Set();

/**
 * Which port carries what, for the servers that are alike or for each one on its own: another
 * make has other ports, and calls them otherwise.
 */
export function PortPicture({
  host,
  onHost,
}: {
  /** Chosen elsewhere on the page. */
  host: string | null;
  onHost: (host: string) => void;
}) {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const views = useMemo(() => portViews(config, plan, true), [config, plan]);
  const view = views.find((v) => host && v.hosts.split(', ').includes(host)) ?? views[0]!;
  const t = useT().wizard.portLayout;
  return (
    <Ports
      key={view.node}
      view={view}
      pick={
        views.length > 1 && (
          <ServerPick
            label={t.portsOf}
            choices={views.map((v) => ({ key: v.node, label: v.hosts }))}
            value={view.node}
            onChange={(node) => onHost(views.find((v) => v.node === node)!.hosts.split(', ')[0]!)}
          />
        )
      }
    />
  );
}

/**
 * A server's ports beside each other, as those of the switches are drawn, and every network as a
 * lane under the ports it runs over. A network or a port goes to another place by dragging it
 * there, or with the menu or card behind it, which work by keyboard and touch too. The
 * first move makes the assignment the user's own; one button gives it back to StrataProx.
 */
function Ports({
  view: { config, plan, node, hosts, alike },
  pick,
}: {
  view: PortView;
  /** To choose another server, when they differ. */
  pick: ReactNode;
}) {
  const save = useProject((s) => s.setPortLayout);
  const setLayout = (layout: PortLink[] | undefined) => save(layout, node);
  const t = useT();
  const s = t.wizard.portLayout;
  /** As everywhere else: one name for a network. */
  const roleName = t.common.labels.trafficRole;
  const drawn = useMemo(() => portLanes(config, plan), [config, plan]);
  const { cards } = drawn;
  const goesTo = useSwitchPorts(node);
  const cabling = useMemo(() => switchCabling(config, plan, node), [config, plan, node]);
  const own = config.network.portLayout !== undefined;
  const root = useRef<HTMLDivElement>(null);
  /** The port whose settings are open, by its place. */
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  /** Trying what happens when a cable is pulled; nothing of it is kept. */
  const [pulling, setPulling] = useState(false);
  const [out, setOut] = useState<ReadonlySet<string>>(NONE);
  const toggle = (ref: string) =>
    setOut((now) => new Set(now.has(ref) ? [...now].filter((x) => x !== ref) : [...now, ref]));
  /** What is being dragged, and where the pointer is. */
  const [held, setHeld] = useState<{ what: Held; text: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** What was moved last: said aloud, and focused again where it is now. */
  const [moved, setMoved] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    if (moved)
      root.current
        ?.querySelector<HTMLElement>(`[data-item="${moved.id}"] button`)
        ?.focus({ preventScroll: true });
  }, [moved]);

  const speed = (n: PlanNic) => t.common.num(NIC_SPEED_LABEL[n.speed]);
  const nameOf = (c: PortCard) => (c.link ? c.link.name : s.meshTitle);
  const room = meshHasRoom(config, plan);

  const apply = (layout: PortLink[] | undefined, id: string, text: string) => {
    setLayout(layout);
    setMoved({ id, text });
  };
  const putNetwork = (role: TrafficRole, to: PortCard) =>
    apply(moveNetwork(config, role, to.ref), role, s.moved(roleName[role], nameOf(to)));
  const putPort = (ref: string, to: PortCard | null) => {
    const nic = plan.nics.find((n) => n.ref === ref)!;
    apply(movePort(config, ref, to?.ref ?? null), ref, s.moved(nic.name, to ? nameOf(to) : s.alone)); // prettier-ignore
  };

  const holds = (c: PortCard, ref: string) => c.ports.some((p) => p.ref === ref);
  const canTake = (c: PortCard, what: Held): boolean =>
    what.kind === 'network'
      ? !c.networks.some((n) => n.role === what.role) && (c.link !== null || what.role === 'migration') // prettier-ignore
      : !holds(c, what.ref) && (c.link !== null || room);
  /** Out of a pair, or from the cables between the servers. */
  const canSplit = (ref: string) => {
    const c = cards.find((x) => holds(x, ref));
    return c !== undefined && (c.ports.length > 1 || c.link === null);
  };

  const networkMenu = ({ role, also }: PortLane): MenuItem[] => [
    ...ways(role!),
    // What is in this network as long as it has no ports of its own.
    ...also
      .filter((a) => a.movable)
      .flatMap(
        (a) =>
        ways(a.role).map((w) => ({ ...w, key: `${a.role} ${w.key}`, label: s.lanes.only(roleName[a.role], w.label) })), // prettier-ignore
      ),
  ];
  const ways = (role: TrafficRole): (MenuItem & { label: string })[] =>
    cards
      .filter((c) => canTake(c, { kind: 'network', role }))
      .map((c) => ({
        key: c.ref,
        label: nameOf(c),
        sub: c.ports.map((p) => (c.link?.kind === 'nic' ? speed(p) : p.name)).join(' + '),
        onSelect: () => putNetwork(role, c),
      }));
  const portMenu = (nic: PlanNic): MenuItem[] => [
    ...cards
      .filter((c) => canTake(c, { kind: 'port', ref: nic.ref }))
      .map((c) => ({
        key: c.ref,
        label: c.link ? s.pairWith(c.ports.map((p) => p.name).join(' + ')) : nameOf(c),
        ...(c.link && c.ports.some((p) => p.gbps !== nic.gbps) ? { warn: s.otherSpeed } : {}),
        onSelect: () => putPort(nic.ref, c),
      })),
    ...(canSplit(nic.ref)
      ? [{ key: ALONE, label: s.alone, onSelect: () => putPort(nic.ref, null) }]
      : []),
  ];

  /**
   * Dragging with a mouse or a pen. A finger scrolls the page: there, the menu does it. The
   * browser's own drag and drop starts at no button in some browsers.
   */
  const grab = (what: Held, text: string) => ({
    onPointerDown: (down: Press) => {
      if (down.pointerType === 'touch' || down.button !== 0) return;
      let dragging = false;
      const cardAt = (e: PointerEvent): string | null =>
        document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-card]')
          ?.dataset.card ?? null;
      const move = (e: PointerEvent) => {
        const far = Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) >= DRAG_FROM;
        if (!dragging && !far) return;
        dragging = true;
        e.preventDefault();
        setHeld({ what, text, x: e.clientX, y: e.clientY });
        setOver(cardAt(e));
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', drop);
        window.removeEventListener('pointercancel', stop);
        window.removeEventListener('keydown', escape);
        setHeld(null);
        setOver(null);
      };
      const escape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') stop();
      };
      const drop = (e: PointerEvent) => {
        stop();
        if (!dragging) return;
        // The click that follows would open the menu.
        const quiet = (c: MouseEvent) => {
          c.preventDefault();
          c.stopPropagation();
        };
        window.addEventListener('click', quiet, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', quiet, { capture: true }), 0);
        const key = cardAt(e);
        const to = cards.find((c) => c.ref === key);
        if (to && canTake(to, what)) {
          if (what.kind === 'port') putPort(what.ref, to);
          else putNetwork(what.role, to);
        } else if (key === ALONE && what.kind === 'port') putPort(what.ref, null);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', drop);
      window.addEventListener('pointercancel', stop);
      window.addEventListener('keydown', escape);
    },
  });
  const target = (key: string, fits: boolean) =>
    held && fits
      ? over === key
        ? 'border-accent-500 bg-accent-500/15'
        : 'border-dashed border-accent-500'
      : 'border-transparent bg-slate-500/8';

  const { ports, lanes } = drawn;
  /** Each link's ports beside each other, with room to the next one. */
  const columns = (width: string) =>
    cards.map((c) => `repeat(${c.ports.length}, ${width})`).join(' 0.75rem ');
  /** The first column of a link, and the one after its last. */
  const place = (c: PortCard) => {
    const at = cards.indexOf(c);
    const before = cards.slice(0, at).reduce((n, x) => n + x.ports.length + 1, 0);
    return { from: before + 1, to: before + 1 + c.ports.length };
  };
  const shown = open === null ? undefined : ports[open];
  const pulled = pulling ? out : NONE;
  const effects = pullEffects(drawn, pulled);
  const nameOfLane = (l: PortLane) =>
    l.role === null ? l.bridge! : l.ceph ? s.lanes.ceph : roleName[l.role];
  /** What else is in the network of this lane; Ceph once, as long as both of its networks are there. */
  const alsoIn = (l: PortLane) => {
    const roles = l.also.map((a) => a.role).filter((r) => !(l.ceph && r === 'cephCluster'));
    const both = roles.includes('cephPublic') && roles.includes('cephCluster');
    return roles
      .filter((r) => !(both && r === 'cephCluster'))
      .map((r) => (both && r === 'cephPublic' ? s.lanes.ceph : roleName[r]))
      .join(', ');
  };
  const below = (l: PortLane) =>
    [
      alsoIn(l) && s.lanes.with(alsoIn(l)),
      l.role === null &&
        (config.network.bridges?.find((x) => x.name === l.bridge)?.note ||
          t.output.network.purpose.bridge),
    ]
      .filter(Boolean)
      .join(' · ');
  const inLane = (l: PortLane) => {
    const state = laneState(l, pulled);
    if (state === 'down') return s.lanes.down;
    if (state === 'less')
      return l.card.link ? s.lanes.goesOn(linkGbps(l.card, pulled)) : s.lanes.detour;
    if (l.bridge) return l.role === null ? '' : l.bridge;
    return l.vlan === undefined ? '' : l.vlan === null ? s.lanes.untagged : s.lanes.vlan(l.vlan);
  };

  return (
    <SubPanel
      title={s.title}
      field="network.portLayout"
      meta={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={muted}>{own ? s.byYou : s.byApp}</span>
          {own && (
            <Button
              className="px-2! py-1! text-xs!"
              icon={<WandSparkles className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => setLayout(undefined)}
            >
              {s.giveBack}
            </Button>
          )}
        </span>
      }
    >
      <div
        ref={root}
        className={`flex flex-col gap-3 px-4 py-3.5 ${held ? 'cursor-grabbing select-none' : ''}`}
      >
        {pick}
        <p className={muted}>
          {[
            ...(pick ? [alike ? s.alike(hosts, alike) : s.onlyHere(hosts)] : []),
            plan.nics.length < 2 ? s.onePort : s.how,
          ].join(' ')}
        </p>
        {openQuestions(config).includes('switches') && (
          <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
            {s.lanes.assumed}
          </p>
        )}
        {/* The card of a port may stand out of the picture, which scrolls where it is narrow. */}
        <div className="relative">
          <SideScroll more={s.lanes.morePorts}>
            <div
              className="relative grid w-fit min-w-full grid-cols-(--thin) sm:grid-cols-(--wide) items-stretch rounded-sm border-2 border-slate-400 bg-slate-50 p-2 dark:border-slate-600 dark:bg-slate-950"
              style={{ '--thin': columns('minmax(3.9rem, 1fr)'), '--wide': `minmax(8.5rem, 12rem) ${columns('minmax(5.5rem, 11rem)')}` } as CSSProperties} // prettier-ignore
            >
              {/* What works together stands on one ground, from the ports to the last lane. */}
              {cards.map((c) => (
                <Spot key={c.ref} {...place(c)} rows="1 / span 60">
                  <div
                    data-card={c.ref}
                    className={`h-full rounded-xs border ${target(c.ref, held !== null && canTake(c, held.what))}`}
                  />
                </Spot>
              ))}
              {ports.map(({ nic, card }, i) => {
                const at = place(card).from + card.ports.indexOf(nic);
                const free = card.link?.purposes.includes('unused') ?? false;
                const isOut = pulled.has(nic.ref);
                return (
                  <Spot key={nic.ref} from={at} to={at + 1} rows="1">
                    <div data-card={card.ref} data-item={nic.ref} className="h-full p-1">
                      <button
                        type="button"
                        data-nic={i}
                        {...(pulling ? {} : grab({ kind: 'port', ref: nic.ref }, nic.name))}
                        aria-pressed={pulling ? isOut : undefined}
                        aria-haspopup={pulling ? undefined : 'dialog'}
                        aria-label={
                          pulling
                            ? s.lanes.pullAria(nic.name)
                            : s.portAria(nic.name, speed(nic), nameOf(card))
                        }
                        onClick={() => (pulling ? toggle(nic.ref) : setOpen(open === i ? null : i))}
                        style={
                          {
                            '--speed': SPEED_COLOR[nic.speed].light,
                            '--speed-dark': SPEED_COLOR[nic.speed].dark,
                          } as CSSProperties
                        }
                        className={`flex h-full min-h-17 w-full min-w-0 flex-col items-start overflow-hidden rounded-xs border text-left leading-tight hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${
                          isOut
                            ? 'border-dashed border-red-600 bg-white opacity-70 dark:border-red-400 dark:bg-slate-950'
                            : open === i
                              ? 'border-accent-500 bg-accent-500/20'
                              : free
                                ? 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950'
                                : 'border-slate-400 bg-slate-200 dark:border-slate-600 dark:bg-slate-800'
                        } ${pulling ? 'cursor-pointer' : 'cursor-grab'}`}
                      >
                        <span
                          aria-hidden
                          className="h-1 w-full shrink-0 bg-(--speed) dark:bg-(--speed-dark)"
                        />
                        <span className="flex w-full flex-wrap justify-between gap-x-1 px-1.5 pt-1 font-mono text-xs">
                          <span translate="no" className="font-medium wrap-anywhere">
                            {nic.name}
                          </span>
                          <span className="text-slate-600 dark:text-slate-400">{nic.speed}</span>
                        </span>
                        <span className="w-full px-1.5 text-xs text-slate-600 dark:text-slate-400">
                          {isOut ? (
                            s.lanes.out
                          ) : free ? (
                            s.lanes.free
                          ) : (
                            <>
                              <span className="max-sm:hidden">{goesTo.get(nic.ref)?.long}</span>
                              <span className="sm:hidden">{goesTo.get(nic.ref)?.short}</span>
                            </>
                          )}
                        </span>
                      </button>
                    </div>
                  </Spot>
                );
              })}
              {cards.map((c) => (
                <Spot key={`how-${c.ref}`} {...place(c)} rows="2">
                  <p data-card={c.ref} className={`px-1.5 pb-2 text-center ${muted}`}>
                    <span className="empty:hidden">
                      {c.link === null
                        ? s.meshCables(plan.derived.nodeCount - 1)
                        : c.ports.length > 1
                          ? s.lanes.pair(
                              c.link.name,
                              c.link.bondMode === '802.3ad' ? s.together : s.spare,
                              linkGbps(c),
                            )
                          : ''}
                    </span>
                  </p>
                </Spot>
              ))}
              {lanes.map((l, i) => {
                const state = laneState(l, pulled);
                const look = LANE[l.role ? TRAFFIC_OF[l.role] : 'vm'];
                const cls = `flex min-h-7 w-full items-center rounded-xs border px-2 py-0.5 text-left text-xs font-medium ${
                  state === 'down'
                    ? 'border-dashed border-red-600 text-red-700 dark:border-red-400 dark:text-red-400'
                    : `${look} ${state === 'less' ? 'border-dashed' : ''}`
                }`;
                const items = l.role ? networkMenu(l) : [];
                return (
                  <Fragment key={`${l.card.ref} ${l.key}`}>
                    <div
                      className="flex min-w-0 flex-col justify-center py-1 pr-2 pl-1 max-sm:col-[1/-1] max-sm:row-(--name) sm:col-1 sm:row-(--row)"
                      style={{ '--name': 3 + 2 * i, '--row': 3 + 2 * i } as CSSProperties}
                    >
                      <span
                        className={`text-[13px] font-medium wrap-anywhere ${l.role === null ? 'font-mono' : ''}`}
                      >
                        {nameOfLane(l)}
                        {/* The lane of one port is too narrow for it there. */}
                        <span
                          className={`ml-1.5 text-xs font-normal sm:hidden ${state === 'down' ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}
                        >
                          {inLane(l)}
                        </span>
                      </span>
                      <span className={`${muted} empty:hidden`}>{below(l)}</span>
                    </div>
                    <Spot
                      {...place(l.card)}
                      rows={String(3 + 2 * i)}
                      narrow={String(4 + 2 * i)}
                      className="flex items-center"
                    >
                      <div data-card={l.card.ref} data-item={l.key} className="w-full px-1 py-1">
                        {l.movable && !pulling && cards.length > 1 ? (
                          <span
                            className="block"
                            {...grab({ kind: 'network', role: l.role! }, nameOfLane(l))}
                          >
                            <MenuButton
                              wide
                              label={
                                <span className="truncate max-sm:invisible">
                                  {inLane(l) || nameOfLane(l)}
                                </span>
                              }
                              ariaLabel={s.networkAria(nameOfLane(l), nameOf(l.card))}
                              empty={s.noOther}
                              items={items}
                              className={`${cls} cursor-grab hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500`}
                            />
                          </span>
                        ) : (
                          <span className={cls}>
                            <span className="truncate max-sm:invisible">{inLane(l)}</span>
                          </span>
                        )}
                      </div>
                    </Spot>
                  </Fragment>
                );
              })}
            </div>
          </SideScroll>
          {shown && (
            <FloatingCard
              title={s.lanes.cardTitle(
                shown.card.ports.map((p) => p.name).join(' + '),
                shown.card.link?.kind === 'bond' ? shown.card.link.name : '',
              )}
              anchor={`[data-nic="${open}"]`}
              spot={String(open)}
              within="[data-nic]"
              width={300}
              onClose={close}
            >
              <PortSettings
                card={shown.card}
                config={config}
                node={node}
                plan={plan}
                cabling={cabling}
                setLayout={setLayout}
              />
              {portMenu(shown.nic).length > 0 && (
                <Field label={s.lanes.movePort(shown.nic.name)}>
                  {(id) => (
                    <select
                      id={id}
                      value=""
                      className={inputClass}
                      onChange={(e) => {
                        const nic = shown.nic;
                        close();
                        portMenu(nic)
                          .find((x) => x.key === e.target.value)
                          ?.onSelect();
                      }}
                    >
                      <option value="">{s.lanes.stays}</option>
                      {portMenu(shown.nic).map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.label}
                          {x.warn ? ` (${x.warn})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
            </FloatingCard>
          )}
        </div>
        {held?.what.kind === 'port' && canSplit(held.what.ref) && (
          <p
            data-card={ALONE}
            className={`rounded-sm border p-3 ${over === ALONE ? 'border-accent-500 bg-accent-500/15' : 'border-dashed border-accent-500'} ${muted}`}
          >
            {s.alone}
          </p>
        )}
        {plan.nics.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button
              className={`px-2! py-1! text-xs! ${pulling ? 'border-accent-500! bg-accent-500/14!' : ''}`}
              icon={<Unplug className="h-3.5 w-3.5" aria-hidden />}
              aria-pressed={pulling}
              onClick={() => {
                close();
                setOut(NONE);
                setPulling(!pulling);
              }}
            >
              {pulling ? s.lanes.pullEnd : s.lanes.pull}
            </Button>
            <p aria-live="polite" className="min-w-0 flex-1 basis-64 text-sm">
              {!pulling
                ? ''
                : pulled.size === 0
                  ? s.lanes.pullHow
                  : effects.length === 0
                    ? s.lanes.fine
                    : effects.map((e) => s.lanes.effects[e]).join(' ')}
            </p>
          </div>
        )}
        {held && (
          <span
            aria-hidden
            style={{ left: held.x + 12, top: held.y + 8 }}
            className="pointer-events-none fixed z-50 rounded-sm border border-accent-500 bg-white px-2 py-1 text-xs font-medium dark:bg-slate-950"
          >
            {held.text}
          </span>
        )}
        <p aria-live="polite" className="sr-only">
          {moved?.text}
        </p>
      </div>
    </SubPanel>
  );
}

/** A place in the grid; on a phone the names stand above their lanes, in rows of their own. */
function Spot({
  from,
  to,
  rows,
  narrow = rows,
  className = '',
  children,
}: {
  from: number;
  to: number;
  rows: string;
  narrow?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`min-w-0 max-sm:col-(--col) max-sm:row-(--narrow) sm:col-(--col-wide) sm:row-(--rows) ${className}`}
      style={
        {
          '--col': `${from} / ${to}`,
          // The first column has the names.
          '--col-wide': `${from + 1} / ${to + 1}`,
          '--rows': rows,
          '--narrow': narrow,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

/** How the ports of a link work together, the switches they go to, and their cables. */
function PortSettings({
  card,
  config,
  node,
  plan,
  cabling,
  setLayout,
}: {
  card: PortCard;
  config: ProjectConfig;
  node: number;
  plan: NetworkPlan;
  cabling: Record<string, number[]>;
  setLayout: (layout: PortLink[] | undefined) => void;
}) {
  const t = useT();
  const s = t.wizard.portLayout;
  const { link, ports } = card;
  const change = useProject((x) => x.changeSwitches);
  const setCables = useProject((x) => x.setPortCables);
  // The way to the other room is entered once, for all cables: here it is the one within a room.
  const metres = serversApart(config) ? config.rooms.distanceM : undefined;
  const fieldCable = {
    ...portCable(config, ports[0]!.ref, ports[0]!.speed),
    ...(metres && {
      lengthM: portCable(config, ports[0]!.ref, ports[0]!.speed, undefined, false).lengthM,
    }),
  };
  const cable = (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">{s.lanes.cable}</p>
      <CableField
        name={link?.name ?? s.meshTitle}
        cable={fieldCable}
        speeds={ports.map((p) => p.speed)}
        onChange={(patch) => setCables(ports.map((p) => p.ref), patch, node)} // prettier-ignore
      />
      {metres && <p className={muted}>{s.lanes.betweenRooms(metres)}</p>}
    </div>
  );
  if (!link)
    return (
      <>
        <p className={muted}>{s.meshCables(plan.derived.nodeCount - 1)}</p>
        {cable}
      </>
    );
  const speeds = [...new Set(ports.map((p) => t.common.num(NIC_SPEED_LABEL[p.speed])))];
  const both = link.bondMode === '802.3ad';
  const reached = switchesOf(cabling, link.name);
  const letters = (list: readonly number[]) => list.map((i) => switchWord(config, i)).join(' + ');
  const there = allSwitches(config);
  const inUse = !link.purposes.includes('unused');
  const only = ports.length === 1;
  /** The third switch is for remote maintenance so far: a bond or a fast port makes it one like the others. */
  const more = networkSwitches(config);
  const ways: number[][] = [
    ...(only
      ? []
      : more
          .map((i) => pairFrom(config, i).toSorted((a, b) => a - b))
          .filter((w, i, all) => new Set(w).size > 1 && all.findIndex((x) => x.join() === w.join()) === i)), // prettier-ignore
    ...there.map((i) => [i]),
  ];
  const lacp = lacpAcross(config, inUse ? bondSwitches(config, ports, node) : [0]) || (more.length > 1 && !inUse && canLacp(config, 0)); // prettier-ignore
  /** Its cables go elsewhere than those of the others: a choice here is for this server only. */
  const own = config.network.nodeSwitches?.[String(node)];
  const apart = ports.some((p) => own?.[p.ref]);
  const goTo = (way: readonly number[] | null) =>
    change((c) => {
      if (apart)
        return ports.reduce(
          (now, p, i) => withServerPortOn(now, node, p.ref, way && way[i % way.length]!),
          c,
        );
      const like =
        way?.includes(THIRD_SWITCH) &&
        onlyForMaintenance(c) &&
        !(only && fitsMaintenance(c, ports[0]!.speed))
          ? withThirdLikeOthers(c)
          : c;
      return withPortsOn(like, ports, way);
    }, true);
  const now = reached.toSorted((a, b) => a - b).join();
  const byHand = apart || ports.some((p) => config.network.portSwitch?.[p.ref]);
  return (
    <>
      {inUse && there.length > 1 && (
        <Field label={s.lanes.goesTo}>
          {(id) => (
            <select
              id={id}
              value={ways.some((w) => w.join() === now) ? now : ''}
              className={inputClass}
              onChange={(e) =>
                goTo(e.target.value === AUTO ? null : e.target.value.split(',').map(Number))
              }
            >
              {!ways.some((w) => w.join() === now) && (
                <option value="" disabled>
                  {s.switchTo(letters(reached), reached.length)}
                </option>
              )}
              {ways.map((way) => (
                <option key={way.join()} value={way.join()}>
                  {s.switchTo(letters(way), way.length)}
                  {way.length === 1 && !only ? ` (${s.oneSwitch})` : ''}
                </option>
              ))}
              {byHand && <option value={AUTO}>{apart ? s.switchLikeOthers : s.switchAuto}</option>}
            </select>
          )}
        </Field>
      )}
      {ports.length > 1 && (
        <Field label={s.lanes.how}>
          {(id) => (
            <select
              id={id}
              value={both ? '802.3ad' : 'active-backup'}
              className={inputClass}
              onChange={(e) =>
                setLayout(pairMode(config, card.ref, e.target.value as '802.3ad' | 'active-backup'))
              }
            >
              <option value="802.3ad">
                {`${s.together} (LACP)${lacp ? '' : `, ${s.switchNoLacp}`}`}
              </option>
              <option value="active-backup">{`${s.spare} (active-backup)`}</option>
            </select>
          )}
        </Field>
      )}
      {inUse && cable}
      {speeds.length > 1 && (
        <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {s.mixed(speeds.join(' + '))}
        </p>
      )}
    </>
  );
}
