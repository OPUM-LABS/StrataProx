import { switchWord } from '../../engine/switchNames.ts';
import { Cable, TriangleAlert, WandSparkles } from 'lucide-react';
import { portCable } from '../../engine/cables.ts';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as Press,
  type ReactNode,
} from 'react';
import type { NetworkPlan, PlanNic } from '../../engine/networkGenerator.ts';
import { meshHasRoom, moveNetwork, movePort, pairMode, portCards, type PortCard } from '../../engine/portPlan.ts'; // prettier-ignore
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
import { CableField } from './CableField.tsx';

/** The colours of the live topology. */
const TRAFFIC_OF: Record<TrafficRole, Traffic> = {
  ...({
    vm: 'vm',
    management: 'management',
    corosync0: 'corosync',
    corosync1: 'corosync',
  } as const),
  ...({ storage: 'storage', migration: 'storage', backup: 'backup' } as const),
  ...({ cephPublic: 'ceph', cephCluster: 'ceph' } as const),
};
const DOT: Partial<Record<Traffic, string>> = {
  vm: 'bg-traffic-vm',
  management: 'bg-traffic-management',
  corosync: 'bg-traffic-corosync',
  storage: 'bg-traffic-storage',
  ceph: 'bg-traffic-ceph',
  backup: 'bg-traffic-backup',
};

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const chip =
  'inline-flex w-full cursor-grab items-center gap-2 rounded-sm border border-slate-300 bg-white px-2 py-1 text-left text-xs font-medium hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:bg-slate-950';
const socket =
  'inline-flex cursor-grab items-center gap-1.5 rounded-sm border border-slate-400 bg-slate-100 px-2 py-1 font-mono text-xs tabular-nums hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-600 dark:bg-slate-800';

type Held = { kind: 'network'; role: TrafficRole } | { kind: 'port'; ref: string };

/** Pixels before a press becomes a drag. */
const DRAG_FROM = 6;
/** The place for a port that leaves its pair. */
const ALONE = 'alone';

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
  const views = useMemo(() => portViews(config, plan), [config, plan]);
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
 * A server's ports with the networks on them. A network or a port goes to another place by
 * dragging it there, or with the menu behind it, which works by keyboard and touch too. The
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
  const label = t.common.labels.trafficRole;
  const cards = useMemo(() => portCards(config, plan), [config, plan]);
  const cabling = useMemo(() => switchCabling(config, plan), [config, plan]);
  const own = config.network.portLayout !== undefined;
  const root = useRef<HTMLDivElement>(null);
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
    apply(moveNetwork(config, role, to.ref), role, s.moved(label[role], nameOf(to)));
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

  const networkMenu = (role: TrafficRole): MenuItem[] =>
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
        label: c.link ? s.pairWith(nameOf(c)) : nameOf(c),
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
  const frame = (key: string, fits: boolean) =>
    `flex flex-col gap-2.5 rounded-sm border p-3 ${
      held && fits
        ? over === key
          ? 'border-accent-500 bg-accent-500/15'
          : 'border-dashed border-accent-500'
        : 'border-slate-300 dark:border-slate-700'
    }`;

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
            plan.nics.length < 2 ? s.onePort : pick ? s.move : s.how,
          ].join(' ')}
        </p>
        <ul
          aria-label={s.title}
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11.5rem),1fr))] items-start gap-3"
        >
          {cards.map((c) => (
            <li
              key={c.ref}
              data-card={c.ref}
              className={frame(c.ref, held !== null && canTake(c, held.what))}
            >
              <div className="flex flex-wrap gap-1.5">
                {c.ports.map((p) => (
                  <span
                    key={p.ref}
                    data-item={p.ref}
                    {...grab({ kind: 'port', ref: p.ref }, p.name)}
                  >
                    <MenuButton
                      label={`${p.name} · ${speed(p)}`}
                      ariaLabel={s.portAria(p.name, speed(p), nameOf(c))}
                      empty={s.noOther}
                      items={portMenu(p)}
                      className={socket}
                    />
                  </span>
                ))}
              </div>
              <CardFacts
                card={c}
                config={config}
                node={node}
                plan={plan}
                cabling={cabling}
                setLayout={setLayout}
              />
              <ul className="flex flex-col gap-1.5">
                {c.networks.map(({ role, movable, inside }) => {
                  const text = (
                    <span className="min-w-0">
                      {label[role]}
                      {inside && (
                        <span className="block font-normal text-slate-600 dark:text-slate-400">
                          {s.inside(label[inside])}
                        </span>
                      )}
                    </span>
                  );
                  const dot = (
                    <span
                      aria-hidden
                      className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${DOT[TRAFFIC_OF[role]]}`}
                    />
                  );
                  return (
                    <li key={role} data-item={role}>
                      {movable && cards.length > 1 ? (
                        <span className="block" {...grab({ kind: 'network', role }, label[role])}>
                          <MenuButton
                            wide
                            icon={dot}
                            label={text}
                            ariaLabel={s.networkAria(label[role], nameOf(c))}
                            empty={s.noOther}
                            items={networkMenu(role)}
                            className={chip}
                          />
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 px-2 py-1 text-xs font-medium">
                          {dot}
                          {text}
                        </span>
                      )}
                    </li>
                  );
                })}
                {c.link?.purposes.includes('bridge') && (
                  <li className="flex items-center gap-2 px-2 py-1 text-xs font-medium">
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-[2px] border-2 border-traffic-vm"
                    />
                    <span className="min-w-0 break-words">
                      <span className="font-mono">{c.link.bridge}</span>
                      <span className="block font-normal text-slate-600 dark:text-slate-400">
                        {config.network.bridges?.find((b) => b.name === c.link?.bridge)?.note ||
                          t.output.network.purpose.bridge}
                      </span>
                    </span>
                  </li>
                )}
                {c.along.map((a) => (
                  <li key={a.role} className={`px-2 ${muted}`}>
                    {s.along(label[a.role], label[a.with])}
                  </li>
                ))}
                {c.networks.length + c.along.length === 0 &&
                  !c.link?.purposes.includes('bridge') && (
                    <li className={`px-2 ${muted}`}>{s.free}</li>
                  )}
              </ul>
            </li>
          ))}
          {held?.what.kind === 'port' && canSplit(held.what.ref) && (
            <li data-card={ALONE} className={frame(ALONE, true)}>
              <p className={muted}>{s.alone}</p>
            </li>
          )}
        </ul>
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

/** How the ports of a card work together, and the switches they go to. */
function CardFacts({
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
  if (!link)
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p className={muted}>{s.meshCables(plan.derived.nodeCount - 1)}</p>
        <CardCable card={card} config={config} node={node} name={s.meshTitle} />
      </div>
    );
  const speeds = [...new Set(ports.map((p) => t.common.num(NIC_SPEED_LABEL[p.speed])))];
  const both = link.bondMode === '802.3ad';
  const reached = switchesOf(cabling, link.name);
  const letters = (list: readonly number[]) => list.map((i) => switchWord(config, i)).join(' + ');
  const goes = s.toSwitch(letters(reached), reached.length);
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
  const lacp = lacpAcross(config, inUse ? bondSwitches(config, ports) : [0]) || (more.length > 1 && !inUse && canLacp(config, 0)); // prettier-ignore
  const goTo = (way: readonly number[] | null) =>
    change((c) => {
      const like =
        way?.includes(THIRD_SWITCH) &&
        onlyForMaintenance(c) &&
        !(only && fitsMaintenance(c, ports[0]!.speed))
          ? withThirdLikeOthers(c)
          : c;
      return withPortsOn(like, ports, way);
    }, true);
  return (
    <div className="flex flex-col items-start gap-1.5">
      <p className={`${muted} empty:hidden`}>
        {[
          ...(ports.length > 1 ? [link.name] : []),
          ...(!only && there.length === 2 && reached.length > 0 ? [goes] : []),
        ].join(' · ')}
      </p>
      {inUse && (only ? there.length > 1 : there.length > 2) && (
        <MenuButton
          label={goes}
          ariaLabel={s.switchAria(ports.map((p) => p.name).join(' + '), goes)}
          empty=""
          items={[
            ...ways.map((way) => ({
              key: way.join(),
              label: s.switchTo(letters(way), way.length),
              ...(way.length === 1 && !only ? { sub: s.oneSwitch } : {}),
              onSelect: () => goTo(way),
            })),
            ...(ports.some((p) => config.network.portSwitch?.[p.ref])
              ? [{ key: 'auto', label: s.switchAuto, onSelect: () => goTo(null) }]
              : []),
          ]}
        />
      )}
      {ports.length > 1 && (
        <MenuButton
          label={both ? s.together : s.spare}
          ariaLabel={s.modeAria(link.name, both ? s.together : s.spare)}
          empty=""
          items={[
            {
              key: '802.3ad',
              label: s.together,
              sub: 'LACP',
              ...(lacp ? {} : { warn: s.switchNoLacp }),
              onSelect: () => setLayout(pairMode(config, card.ref, '802.3ad')),
            },
            {
              key: 'active-backup',
              label: s.spare,
              sub: 'active-backup',
              onSelect: () => setLayout(pairMode(config, card.ref, 'active-backup')),
            },
          ]}
        />
      )}
      {!link.purposes.includes('unused') && (
        <CardCable card={card} config={config} node={node} name={link.name} />
      )}
      {speeds.length > 1 && (
        <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {s.mixed(speeds.join(' + '))}
        </p>
      )}
    </div>
  );
}

/** The cable of a card's ports in one line; a click opens kind and length. */
function CardCable({
  card: { ports },
  config,
  node,
  name,
}: {
  card: PortCard;
  config: ProjectConfig;
  node: number;
  name: string;
}) {
  const set = useProject((s) => s.setPortCables);
  const t = useT();
  const s = t.wizard.cable;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const cable = portCable(config, ports[0]!.ref, ports[0]!.speed);
  const text = `${s.short[cable.kind]}, ${cable.lengthM ? `${t.common.num(String(cable.lengthM))} m` : s.open}`;
  return (
    <div className="relative flex flex-col items-start">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${s.title} ${name}: ${text}`}
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 rounded-sm border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-700 hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:text-slate-300"
      >
        <Cable className="h-3 w-3" aria-hidden />
        {text}
      </button>
      {open && (
        <FloatingCard title={`${s.title} ${name}`} anchor="button" width={272} onClose={close}>
          <CableField
            name={name}
            cable={cable}
            speeds={ports.map((p) => p.speed)}
            onChange={(patch) =>
              set(
                ports.map((p) => p.ref),
                patch,
                node,
              )
            }
          />
        </FloatingCard>
      )}
    </div>
  );
}
