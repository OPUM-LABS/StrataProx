import {
  Cable,
  Check,
  Copy,
  WandSparkles,
  Plus,
  RotateCcw,
  Settings2,
  SquareMousePointer,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  arranged,
  asDrawn,
  cableName,
  portList,
  portsInUse,
  rowsOf,
  startedOver,
  switchFaces,
  withCableAt,
  withCablesMoved,
  withGroups,
  withItem,
  withRows,
  withDrawn,
  withReadPlaces,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { zodParser } from '../../lib/parsers.ts';
import { APPLE } from '../../lib/platform.ts';
import { goToField } from '../../lib/focusField.ts';
import {
  MAX_SWITCH_GROUPS,
  MAX_SWITCH_ITEMS,
  SwitchPortGroupSchema,
  type ProjectConfig,
  type SwitchId,
  type SwitchPortGroup,
} from '../../model/schema.ts';
import { NIC_SPEED_GBPS } from '../../model/derive.ts';
import { maintenanceOf, switchParts, withSwitchCount } from '../../model/switchEdit.ts';
import { allSwitches, MAX_SWITCHES, switchId, switchIndex } from '../../model/switches.ts';
import {
  sameOnOthers,
  staysHere,
  withCablesOn,
  withSameOnOthers,
  withSwitchesLinked,
  withWaysKept,
  type Stays,
} from '../../engine/plugIn.ts';
import {
  freePortKey,
  onlyVlans,
  planVlans,
  portVlans,
  vlanColorOf,
  type PortVlans,
} from '../../engine/portVlans.ts';
import { switchesApart } from '../../engine/switchNet.ts';
import { isBlocked, misfitOf, plugName, type Misfit } from '../../engine/plugs.ts';
import { withSwitchCopy } from '../../engine/switchCopy.ts';
import { switchesInOrder, type SwitchPlace } from '../../engine/rackPlan.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { RemoteMaintenance } from './RemoteMaintenance.tsx';
import { RemoveSwitches } from './RemoveSwitches.tsx';
import { SwitchFront, type Away, type Choice } from './SwitchFront.tsx';
import { VlanFilter } from './VlanFilter.tsx';
import { SideScroll } from '../ui/SideScroll.tsx';
import { SwitchPortCard } from './SwitchPortCard.tsx';
import { SwitchPortsCard } from './SwitchPortsCard.tsx';
import { SwitchAbilities } from './SwitchAbilities.tsx';
import { SwitchHeader } from './SwitchHeader.tsx';
import { SwitchPorts } from './SwitchPorts.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { useAsItRuns } from './usePortStates.ts';

const parseName = zodParser(SwitchPortGroupSchema.shape.name.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** The switches as they stand in the rack: what is plugged in where, and what each can do. */
export function SwitchPortsSection() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.changeSwitches);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const plan = useNetworkPlan();
  // The table above says what most come for.
  const runs = useAsItRuns();
  const locale = useLocale();
  const t = useT();
  const s = t.wizard.faces;
  const g = t.wizard.guide;
  const n = t.wizard.network;
  const { outcomes } = useOutcomes();
  const faces = useMemo(
    () => switchFaces(config, plan, servers, locale, true),
    [config, plan, servers, locale],
  );
  /** What is said about the ports is about these: too few, too slow, or another connector. */
  const short = faces.filter((f) => f.homeless.length > 0);
  const odd = faces.filter((f) => f.ports.some((p) => p.slow || p.misfit));
  const about = short.length > 0 ? short : odd.length > 0 ? odd : faces.slice(0, 1);
  const vlans = useMemo(() => portVlans(config, plan, faces), [config, plan, faces]);
  /** Switches with something plugged in and no way to the others. */
  const apart = useMemo(
    () => switchesApart(config, faces, vlans).flatMap((a) => a.switches.map(switchId)),
    [config, faces, vlans],
  );
  const empty = allSwitches(config).length > 2 ? faces.filter((f) => f.cables.length === 0) : [];
  const colorOf = useMemo(() => vlanColorOf(config, plan), [config, plan]);
  /** VLANs whose ports stay bright; empty = all ports do. */
  const [picked, setOnly] = useState<ReadonlySet<string>>(NO_VLANS);
  // One that left the design is no reason any more.
  const only = useMemo(() => {
    const there = new Set(planVlans(config, plan).map((v) => v.key));
    return new Set([...picked].filter((k) => there.has(k)));
  }, [picked, config, plan]);
  const bright = faces
    .flatMap((f) =>
      f.ports.map((p) => vlans.get(f.id)?.get(p.cable ? p.cable.key : freePortKey(f.id, p.number))),
    ) // prettier-ignore
    .filter((v) => v && onlyVlans(v, only)).length;
  /** A cable on its way to another switch. */
  const [away, setAway] = useState<AwayTo | null>(null);
  const label = useRef<HTMLDivElement>(null);
  const titleOf = (id: string) =>
    faces
      .find((f) => f.id === id)!
      .title.split(' · ')
      .at(-1)!;
  const hold = (from: SwitchFace, now: Away | null) => {
    if (label.current && now) label.current.style.transform = `translate(${now.x + 14}px, ${now.y + 10}px)`; // prettier-ignore
    const over = now?.over ?? null;
    if (!now) setAway(null);
    else if (
      away?.from !== from.id ||
      away.over?.face !== over?.face ||
      away.over?.port !== over?.port
    ) {
      const cable = from.cables.find((c) => c.key === now.keys[0])!;
      const port = over && faces.find((f) => f.id === over.face)?.ports[over.port - 1];
      const to = (over?.face as SwitchId | undefined) ?? faces.find((f) => f.id !== from.id)?.id;
      setAway({
        from: from.id,
        cable,
        over,
        stays: to && over?.face !== from.id ? staysHere(config, plan, cable, to) : null,
        misfit: port ? misfitOf(cable, port) : null,
      });
    }
  };
  const plugWord = (c: Plugged) => plugName(c.plug!, c.speed ?? '1G');
  const portWord = ({ face, port }: NonNullable<Away['over']>) => {
    const p = faces.find((f) => f.id === face)!.ports[port - 1]!;
    return plugName(p.plug, p.speed);
  };
  /** Said below the pictures, as more can have changed than what was moved. */
  const [told, setTold] = useState<Told | null>(null);
  const send = (from: SwitchFace, keys: string[], to: SwitchId, port?: number) => {
    const cable = from.cables.find((c) => c.key === keys[0]);
    if (!cable) return;
    const stays = to === from.id ? null : staysHere(config, plan, cable, to);
    const refuse = (why: string) => setTold({ text: `${cableName(cable)}: ${why}`, config: projectStore.getState().config }); // prettier-ignore
    if (stays) return refuse(s.stays[stays]);
    const into = port === undefined ? undefined : faces.find((f) => f.id === to)?.ports[port - 1];
    if (into && isBlocked(misfitOf(cable, into)))
      return refuse(s.noFit(plugWord(cable), portWord({ face: to, port: port! })));
    if (to === from.id) return;
    change(
      (c) => withCablesOn(c, { from: from.id, keys, to, ...(port !== undefined && { port }) }),
      true,
    );
    // Only as long as it is so: another move, or undo, ends it.
    const now = projectStore.getState().config;
    const left = keys.length === 1 ? sameOnOthers(from, cable).length : 0;
    setTold({
      text: s.movedTo(keys.length > 1 ? s.cables(keys.length) : cableName(cable), titleOf(to)),
      config: now,
      ...(left > 0 && {
        more: { from: from.id, key: cable.key, to, text: s.alsoOnOthers(cable.port, left) },
      }),
    });
  };
  const order = useMemo(() => switchesInOrder(config, locale), [config, locale]);
  const racked = config.racks !== undefined && config.racks.use !== 'none';
  const [moved, setMoved] = useState('');
  /** How many are to go, while it is asked which ones. */
  const [going, setGoing] = useState(0);
  const inUse = useMemo(
    () => new Map(faces.map((f) => [switchIndex(f.id), portsInUse(f)])),
    [faces],
  );
  const setCount = (count: number) => {
    const last = allSwitches(config).slice(count);
    // Remote maintenance alone is what every design starts with.
    const setUp = last.some((i) => switchParts(config, i).some((p) => p !== 'maintenance'));
    if (setUp) setGoing(last.length);
    else change((c) => withWaysKept(c, withSwitchCount(c, count)));
  };
  return (
    <FormSection
      id="switch-ports"
      {...(runs && { startsFolded: true })}
      title={g.titles.switchPorts}
      question={g.questions.switchPorts}
      terms={['vlan', 'lacp', 'mlag', 'bmc']}
    >
      {/* What counts for all of them; each one follows with its picture. */}
      <div className="@container flex flex-col gap-4">
        <div className="grid items-start gap-x-6 gap-y-4 @lg:grid-cols-[max-content_minmax(0,1fr)]">
          <Field
            field="network.switch.redundantSwitches"
            label={n.switchCount}
            hint={
              <>
                {n.switchCountHint} {faces.length > 1 && (racked ? s.orderRack : s.orderHere)}
              </>
            }
          >
            {(id, hint) => (
              <NumberStepper
                late
                id={id}
                describedBy={hint}
                value={faces.length}
                min={1}
                max={MAX_SWITCHES}
                onChange={setCount}
              />
            )}
          </Field>
          <RemoteMaintenance />
        </div>
        <Toggle
          field="network.lldp"
          label={n.lldpLabel}
          description={n.lldpDescription}
          checked={config.network.lldp === true}
          onChange={(on) => updateNetwork({ lldp: on || undefined })}
        />
        <Outcomes items={outcomes.oob} />
      </div>
      <VlanFilter chosen={only} ports={bright} onChange={setOnly} />
      {faces.map((f, i) => (
        <Face
          key={f.id}
          first={i === 0}
          face={f}
          faces={faces}
          place={order.find((o) => o.index === switchIndex(f.id))?.place ?? null}
          order={order.map((o) => o.index)}
          vlans={vlans.get(f.id)!}
          colorOf={colorOf}
          only={only}
          target={
            away?.over?.face === f.id
              ? { port: away.over.port, fits: away.stays === null && !isBlocked(away.misfit) }
              : null
          }
          onAway={(now) => hold(f, now)}
          onSend={(keys, to, port) => send(f, keys, to, port)}
          marked={about.includes(f)}
          alone={apart.includes(f.id) || empty.includes(f)}
          onLink={apart.includes(f.id) ? () => change(withSwitchesLinked) : null}
          onMoved={setMoved}
        />
      ))}
      <Outcomes items={outcomes.switches} />
      {told && told.config === config && (
        <p
          role="status"
          className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-sm border border-accent-500 bg-white px-3 py-2 text-sm dark:bg-slate-900"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
            {told.text}
            {told.more && (
              <Button
                className="px-2! py-1! text-xs!"
                onClick={() => {
                  const { more } = told;
                  change((c) => withSameOnOthers(c, more!), true);
                  setTold(null);
                }}
              >
                {told.more.text}
              </Button>
            )}
          </span>
          <Button variant="ghost" className="px-2! py-1! text-xs!" onClick={() => setTold(null)}>
            {s.nameDone}
          </Button>
        </p>
      )}
      <div
        ref={label}
        aria-hidden
        className={`pointer-events-none fixed top-0 left-0 z-50 max-w-72 rounded-sm border bg-white px-2 py-1 text-xs font-medium dark:bg-slate-950 ${away?.stays || isBlocked(away?.misfit) ? 'border-red-600 dark:border-red-400' : 'border-accent-500'} ${away ? '' : 'invisible'}`}
      >
        {away &&
          (away.stays
            ? s.stays[away.stays]
            : isBlocked(away.misfit)
              ? s.noFit(plugWord(away.cable), portWord(away.over!))
              : away.over
                ? [s.toPort(cableName(away.cable), titleOf(away.over.face), faces.find((f) => f.id === away.over!.face)!.ports[away.over.port - 1]!.label), away.misfit === 'module' && s.needsModuleHere].filter(Boolean).join(', ') // prettier-ignore
                : cableName(away.cable))}
      </div>
      {going > 0 && <RemoveSwitches count={going} inUse={inUse} onClose={() => setGoing(0)} />}
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
    </FormSection>
  );
}

const NO_VLANS: ReadonlySet<string> = new Set();

/** What was moved to another switch, and the rest that could follow. */
interface Told {
  text: string;
  config: ProjectConfig;
  more?: { from: SwitchId; key: string; to: SwitchId; text: string };
}

interface AwayTo {
  from: SwitchId;
  cable: Plugged;
  over: Away['over'];
  /** Why it cannot go there. */
  stays: Stays | null;
  /** What its plug says to the port it is over. */
  misfit: Misfit | null;
}

interface Chosen {
  chosen: number[];
  many: boolean;
}
const NONE: Chosen = { chosen: [], many: false };
/** To the one that was just added, once it is drawn. */
const goToSwitch = (id: SwitchId) =>
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-switch="${id}"]`);
    if (el) scrollToElement(el);
  }, 50);
const union = (a: readonly number[], b: readonly number[]) => [...new Set([...a, ...b])];

function Face({
  first,
  face,
  faces,
  place,
  order,
  marked,
  alone,
  onLink,
  vlans,
  colorOf,
  only,
  target,
  onAway,
  onSend,
  onMoved,
}: {
  /** The one on top. */
  first: boolean;
  /** What is said about too few ports is about this one. */
  marked: boolean;
  /** Nothing connects it to the other switches. */
  alone: boolean;
  onLink: (() => void) | null;
  face: SwitchFace;
  faces: readonly SwitchFace[];
  place: SwitchPlace | null;
  order: readonly number[];
  /** By cable. */
  vlans: ReadonlyMap<string, PortVlans>;
  colorOf: (vlan: string) => string;
  /** Only ports with one of these VLANs stay bright; empty = all of them. */
  only: ReadonlySet<string>;
  /** Something from another switch is held over this port. */
  target: { port: number; fits: boolean } | null;
  onAway: (now: Away | null) => void;
  /** These cables go to another switch. */
  onSend: (keys: string[], to: SwitchId, port?: number) => void;
  onMoved: (text: string) => void;
}) {
  const t = useT();
  const s = t.wizard.faces;
  const config = useProject((x) => x.config);
  const all = withDrawn(config.switchFaces, face);
  const index = switchIndex(face.id);
  const maintained = maintenanceOf(config) === index;
  const set = useProject((x) => x.setSwitchFaces);
  const change = useProject((x) => x.changeSwitches);
  /** `many`: they were chosen to be changed together, even if it is only one so far. */
  const [{ chosen, many }, setChosen] = useState<Chosen>(NONE);
  const [several, setSeveral] = useState(false);
  /** Where a range begins. */
  const last = useRef<number | null>(null);
  const close = useCallback(() => setChosen(NONE), []);
  const ports = face.ports.filter((p) => chosen.includes(p.number));
  const used = portsInUse(face);
  const needsModule = face.ports.some((p) => p.cable?.of === 'mgmt' && p.misfit);
  const choose = (n: number, how: Choice) => {
    const range = how === 'range' && last.current !== null;
    if (!range) last.current = n;
    setChosen((now) => {
      if (range) {
        const [from, to] = [last.current!, n].sort((a, b) => a - b) as [number, number];
        const list = Array.from({ length: to - from + 1 }, (_, i) => from + i);
        return { chosen: several ? union(now.chosen, list) : list, many: true };
      }
      const there = now.chosen.includes(n);
      if (how === 'only' && !several)
        return there && !now.many ? NONE : { chosen: [n], many: false };
      return { chosen: there ? now.chosen.filter((x) => x !== n) : [...now.chosen, n], many: true };
    });
  };
  const frame = (list: number[], add: boolean) => {
    last.current = list[0] ?? null;
    setChosen((now) => ({ chosen: add ? union(now.chosen, list) : list, many: true }));
  };
  const move = (cable: Plugged, to: FacePort) => {
    set(withCableAt(all, face, cable.key, to.number));
    // The card goes with the cable.
    setChosen({ chosen: [to.number], many: false });
    onMoved(s.moved(cableName(cable), to.label));
  };
  const moveBy = (from: number[], by: number) => {
    const next = withCablesMoved(all, face, from, by);
    if (!next) return;
    set(next);
    // What is chosen goes along, when it is what moves.
    setChosen((now) =>
      from.every((n) => now.chosen.includes(n)) ? { ...now, chosen: from.map((n) => n + by) } : now,
    );
    const to = face.ports.filter((p) => from.includes(p.number - by));
    const [first] = from;
    onMoved(
      from.length === 1
        ? s.moved(cableName(face.ports[first! - 1]!.cable!), to[0]!.label)
        : s.movedMany(from.length, portList(to)),
    );
  };
  const add = () => {
    // A slow port with a jack will do for most devices; the last one, as the servers begin in front.
    const open = face.ports.filter((p) => !p.cable);
    const rank = (p: FacePort) => NIC_SPEED_GBPS[p.speed] * 10 + (p.plug === 'rj45' ? 0 : 1);
    const least = Math.min(...open.map(rank));
    const free = open.findLast((p) => rank(p) === least);
    set(withItem(all, face, free?.number).next);
    setChosen(free ? { chosen: [free.number], many: false } : NONE);
  };
  return (
    <section
      className="flex scroll-mt-32 flex-col gap-3 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
      aria-label={face.title}
      data-switch={face.id}
      data-field={alone ? 'network.switch.cables' : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <SwitchHeader index={index} place={place} order={order} />
        <span className={`flex items-center gap-1 ${muted}`}>
          {s.usage(used, face.ports.length, face.ports.length - used)}
          <Info of={face.title}>
            {s.how} {s.howSeveral(APPLE ? '⌘' : 'Ctrl')}{' '}
            {face.cables.some((c) => c.read) && s.howRead}
          </Info>
        </span>
      </div>
      <SwitchPorts
        face={face}
        marked={marked}
        onChoose={(list) => {
          last.current = list[0] ?? null;
          setChosen({ chosen: list, many: true });
        }}
      />
      {(maintained || needsModule) && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {maintained ? s.maintained : s.modules}
          <Info of={maintained ? s.maintained : s.modules}>
            {maintained ? s.oob : s.needsModule}
          </Info>
          <Button
            variant="ghost"
            className="text-xs!"
            onClick={() => goToField('network', 'network.oob.placement')}
          >
            {s.oobGo}
          </Button>
        </p>
      )}
      {onLink && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-amber-800 dark:text-amber-300">
          <span className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {s.alone}
          </span>
          <Button
            className="px-2! py-1! text-xs!"
            icon={<Cable className="h-3.5 w-3.5" aria-hidden />}
            onClick={onLink}
          >
            {s.linkIt}
          </Button>
        </div>
      )}
      {face.homeless.length > 0 && (
        <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            {s.noRoom} {face.homeless.map(cableName).join(', ')}
          </p>
        </div>
      )}
      {face.noCable.length > 0 && (
        <p className={muted}>
          {t.engine.switchFaces.withoutCable(face.noCable.map(cableName).join(', '))}
        </p>
      )}
      {face.differs.length > 0 && (
        <div className="flex flex-col items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
          <div className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p>{s.differs}</p>
              <ul>
                {face.differs.map((d) => (
                  <li key={d.cable.key}>{s.differsRow(cableName(d.cable), d.there, d.here)}</li>
                ))}
              </ul>
            </div>
          </div>
          <Button onClick={() => set(withReadPlaces(all, face))}>{s.takeRead}</Button>
        </div>
      )}
      {/* Once for all of them. */}
      {first && (
        <p className="flex items-start gap-2 text-sm">
          <SquareMousePointer
            className="mt-0.5 h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400"
            aria-hidden
          />
          {/* A finger scrolls the page, so it draws no frame. */}
          <span className="pointer-coarse:hidden">{s.speedHow}</span>
          <span className="hidden pointer-coarse:inline">{s.speedTouch(s.several)}</span>
        </p>
      )}
      {/* The card may stand out of the picture, which scrolls by itself where it is narrow. */}
      <div className="relative">
        <SideScroll data-front more={s.morePorts}>
          <SwitchFront
            face={face}
            chosen={chosen}
            several={several}
            onChoose={choose}
            onFrame={frame}
            onMove={moveBy}
            onAway={onAway}
            onDropAway={({ keys, over }) => {
              close();
              onSend(keys, over!.face as SwitchId, over!.port);
            }}
            target={target}
            vlans={vlans}
            colorOf={colorOf}
            only={only}
            onLeave={() => {
              close();
              setSeveral(false);
            }}
          />
        </SideScroll>
        {many && ports.length > 0 ? (
          <SwitchPortsCard face={face} faces={faces} ports={ports} onClose={close} />
        ) : (
          ports[0] && (
            <SwitchPortCard
              face={face}
              faces={faces}
              port={ports[0]}
              onMove={move}
              onAway={(cable, to) => onSend([cable.key], to)}
              onClose={close}
            />
          )
        )}
      </div>
      {face.ports.some((p) => p.cable?.of === 'own') && (
        <ul className={`flex flex-wrap gap-x-4 gap-y-1 ${muted}`}>
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-3 w-3 rounded-xs border border-dashed border-slate-500"
            />
            {t.engine.switchFaces.own}
          </li>
        </ul>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <Button
          className="px-2! py-1! text-xs!"
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          disabled={(all.own?.length ?? 0) >= MAX_SWITCH_ITEMS || used === face.ports.length}
          onClick={add}
        >
          {s.addItem}
        </Button>
        <Button
          className={`px-2! py-1! text-xs! ${several ? 'border-accent-500! bg-accent-500/14!' : ''}`}
          icon={<SquareMousePointer className="h-3.5 w-3.5" aria-hidden />}
          aria-pressed={several}
          title={`${s.severalHint} ${s.howSeveral(APPLE ? '⌘' : 'Ctrl')}`}
          onClick={() => {
            close();
            setSeveral(!several);
          }}
        >
          {s.several}
        </Button>
        <FaceSettings face={face} />
        <Button
          className="px-2! py-1! text-xs!"
          icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
          disabled={order.length >= MAX_SWITCHES}
          title={order.length >= MAX_SWITCHES ? s.copyFull(MAX_SWITCHES) : s.copyHint}
          onClick={() => {
            const before = allSwitches(config);
            close();
            change((c) => withWaysKept(c, withSwitchCopy(c, face)));
            const made = allSwitches(projectStore.getState().config).find(
              (i) => !before.includes(i),
            );
            if (made === undefined) return;
            onMoved(s.copied(face.title));
            goToSwitch(switchId(made));
          }}
        >
          {s.copy}
          <span className="sr-only">: {face.title}</span>
        </Button>
        {/* With nothing plugged in there is nothing to arrange. */}
        {(face.guessed || face.cables.length > 0) && (
          <span className={`ml-auto flex flex-wrap items-center gap-x-1 self-center ${muted}`}>
            {face.guessed ? s.guessed : face.byUser ? s.byYou : s.byApp}
            <Info of={face.title}>
              {face.guessed ? s.guessedText : face.byUser ? s.byYouText : s.byAppText}
            </Info>
            {face.guessed && (
              <Button
                className="px-2! py-1! text-xs!"
                icon={<Check className="h-3.5 w-3.5" aria-hidden />}
                onClick={() => set(withDrawn(all, face))}
              >
                {s.guessedRight}
                <span className="sr-only">: {face.title}</span>
              </Button>
            )}
            {!face.guessed && (
              <Button
                className="px-2! py-1! text-xs!"
                icon={
                  face.byUser ? (
                    <WandSparkles className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  )
                }
                onClick={() => set(face.byUser ? arranged(all, face.id) : asDrawn(all, face))}
              >
                {face.byUser ? s.giveBack : s.isSo}
              </Button>
            )}
          </span>
        )}
      </div>
      <SwitchAbilities index={index} />
    </section>
  );
}

/** Ports, how many, the name, and away with it. */
const BLOCK =
  'grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[6.5rem_6.5rem_minmax(0,1fr)_2rem]';

/** In which blocks its ports stand and what they are called, and how the picture is drawn. */
function FaceSettings({ face }: { face: SwitchFace }) {
  const t = useT();
  const s = t.wizard.faces;
  const set = useProject((x) => x.setSwitchFaces);
  const config = useProject((x) => x.config);
  const [open, setOpen] = useState(false);
  const [going, setGoing] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { groups } = face;
  const all = () => withDrawn(projectStore.getState().config.switchFaces, face);
  const change = (i: number, patch: Partial<SwitchPortGroup>) =>
    set(withGroups(all(), face, groups.map((x, k) => (k === i ? { ...x, ...patch } : x)))); // prettier-ignore
  return (
    <div className="relative">
      <Button
        className="px-2! py-1! text-xs!"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={s.settingsOf(face.title)}
        icon={<Settings2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => setOpen(!open)}
      >
        {s.settings}
      </Button>
      {open && (
        <FloatingCard title={s.settingsOf(face.title)} anchor="button" width={490} onClose={close}>
          <div className="flex flex-col gap-2 text-sm">
            <p aria-hidden className={`hidden sm:grid ${BLOCK} ${muted}`}>
              <span className="col-start-3">{s.name}</span>
            </p>
            <ul className="flex flex-col gap-3 sm:gap-2">
              {groups.map((group, i) => (
                <li key={i} className={`grid ${BLOCK}`}>
                  <span>{s.block(portList(face.ports.filter((p) => p.group === i)))}</span>
                  <NumberStepper
                    late
                    value={group.count}
                    min={1}
                    max={128}
                    ariaLabel={s.countAria(face.title, i + 1)}
                    onChange={(count) => change(i, { count })}
                  />
                  {/* On a phone below the other two. */}
                  <ValidatedInput
                    className="order-last col-span-3 sm:order-none sm:col-span-1"
                    mono
                    value={group.name}
                    parse={parseName}
                    placeholder="1, 2, 3 …"
                    ariaLabel={`${s.name}, ${i + 1}`}
                    onCommit={(name) => change(i, { name })}
                  />
                  {groups.length > 1 ? (
                    <Button
                      variant="ghost"
                      className="px-1.5! py-1.5!"
                      aria-label={s.removeGroup(i + 1)}
                      icon={<Trash2 className="h-4 w-4" aria-hidden />}
                      onClick={() => {
                        const rest = groups.map((_, k) => k).filter((k) => k !== i);
                        set(withGroups(all(), face, rest.map((k) => groups[k]!), rest)); // prettier-ignore
                      }}
                    />
                  ) : (
                    <span />
                  )}
                </li>
              ))}
            </ul>
          </div>
          {groups.length < MAX_SWITCH_GROUPS && (
            <Button
              className="w-fit"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() =>
                set(
                  withGroups(
                    all(),
                    face,
                    [...groups, { count: 4, speed: '10G', name: '' }],
                    [...groups.map((_, k) => k), null],
                  ),
                )
              }
            >
              {s.addGroup}
            </Button>
          )}
          <p className={muted}>{s.nameHint}</p>
          <Segmented
            label={s.rows}
            value={rowsOf(face)}
            options={[
              { value: 'fromTop', label: s.fromTop },
              { value: 'fromBelow', label: s.fromBelow },
              { value: 'one', label: s.oneRow },
            ]}
            onChange={(rows) => set(withRows(all(), face.id, rows))}
          />
          <Button
            className="w-fit"
            title={s.startOverHint}
            icon={<RotateCcw className="h-4 w-4" aria-hidden />}
            onClick={() => {
              close();
              set(startedOver(all(), face));
            }}
          >
            {s.startOver}
          </Button>
          {allSwitches(config).length > 1 && (
            <Button
              variant="danger"
              className="w-fit"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                close();
                setGoing(true);
              }}
            >
              {s.remove}
            </Button>
          )}
        </FloatingCard>
      )}
      {going && (
        <RemoveSwitches
          count={1}
          only={switchIndex(face.id)}
          inUse={new Map([[switchIndex(face.id), portsInUse(face)]])}
          onClose={() => setGoing(false)}
        />
      )}
    </div>
  );
}
