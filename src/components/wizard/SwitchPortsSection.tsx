import {
  Check,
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
  speedsOf,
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
import { zodParser } from '../../lib/parsers.ts';
import { APPLE } from '../../lib/platform.ts';
import { goToField } from '../../lib/focusField.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_SWITCH_ITEMS,
  SwitchPortGroupSchema,
  type SwitchPortGroup,
} from '../../model/schema.ts';
import { maintenanceOf, switchParts, withSwitchCount } from '../../model/switchEdit.ts';
import { allSwitches, MAX_SWITCHES, switchIndex } from '../../model/switches.ts';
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
import { RemoveSwitches } from './RemoveSwitches.tsx';
import { SwitchFront, type Choice } from './SwitchFront.tsx';
import { SideScroll } from '../ui/SideScroll.tsx';
import { SwitchPortCard } from './SwitchPortCard.tsx';
import { SwitchPortsCard } from './SwitchPortsCard.tsx';
import { SwitchAbilities } from './SwitchAbilities.tsx';
import { SwitchHeader } from './SwitchHeader.tsx';
import { SpeedMark, SwitchPorts } from './SwitchPorts.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { useAsItRuns } from './useNetworkTable.ts';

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
  const short = faces.filter((f) => f.homeless.length > 0);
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
    else change((c) => withSwitchCount(c, count));
  };
  return (
    <FormSection
      id="switch-ports"
      {...(runs && { startsFolded: true })}
      title={g.titles.switchPorts}
      question={g.questions.switchPorts}
      terms={['vlan', 'lacp', 'mlag']}
    >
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
            id={id}
            describedBy={hint}
            value={faces.length}
            min={1}
            max={MAX_SWITCHES}
            onChange={setCount}
          />
        )}
      </Field>
      {faces.map((f) => (
        <Face
          key={f.id}
          face={f}
          place={order.find((o) => o.index === switchIndex(f.id))?.place ?? null}
          order={order.map((o) => o.index)}
          like={faces.filter((o) => o !== f && !o.guessed)}
          marked={short.length > 0 ? short.includes(f) : f === faces[0]}
          onMoved={setMoved}
        />
      ))}
      <Toggle
        field="network.lldp"
        label={n.lldpLabel}
        description={n.lldpDescription}
        checked={config.network.lldp === true}
        onChange={(on) => updateNetwork({ lldp: on || undefined })}
      />
      <Outcomes items={outcomes.switches} />
      {going > 0 && <RemoveSwitches count={going} inUse={inUse} onClose={() => setGoing(0)} />}
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
    </FormSection>
  );
}

interface Chosen {
  chosen: number[];
  many: boolean;
}
const NONE: Chosen = { chosen: [], many: false };
const union = (a: readonly number[], b: readonly number[]) => [...new Set([...a, ...b])];

function Face({
  face,
  place,
  order,
  like,
  marked,
  onMoved,
}: {
  /** Others whose ports somebody has said, to take over. */
  like: readonly SwitchFace[];
  /** What is said about too few ports is about this one. */
  marked: boolean;
  face: SwitchFace;
  place: SwitchPlace | null;
  order: readonly number[];
  onMoved: (text: string) => void;
}) {
  const t = useT();
  const s = t.wizard.faces;
  const config = useProject((x) => x.config);
  const all = withDrawn(config.switchFaces, face);
  const index = switchIndex(face.id);
  const maintained = maintenanceOf(config) === index;
  const set = useProject((x) => x.setSwitchFaces);
  /** `many`: they were chosen to be changed together, even if it is only one so far. */
  const [{ chosen, many }, setChosen] = useState<Chosen>(NONE);
  const [several, setSeveral] = useState(false);
  /** Where a range begins. */
  const last = useRef<number | null>(null);
  const close = useCallback(() => setChosen(NONE), []);
  const ports = face.ports.filter((p) => chosen.includes(p.number));
  const used = portsInUse(face);
  /** Single ports that somebody gave another speed than any of the groups has. */
  const others = speedsOf(face).filter((x) => !face.groups.some((g) => g.speed === x.speed));
  // Management ports are RJ45, and fast ports mostly SFP.
  const needsModule = face.ports.some(
    (p) => p.cable?.of === 'mgmt' && NIC_SPEED_GBPS[p.speed] >= 10,
  );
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
    const free = face.ports.findLast((p) => !p.cable);
    set(withItem(all, face, free?.number).next);
    setChosen(free ? { chosen: [free.number], many: false } : NONE);
  };
  return (
    <section
      className="flex flex-col gap-3 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
      aria-label={face.title}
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
      <SwitchPorts face={face} like={like} marked={marked} />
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
            onLeave={() => {
              close();
              setSeveral(false);
            }}
          />
        </SideScroll>
        {many && ports.length > 0 ? (
          <SwitchPortsCard face={face} ports={ports} onClose={close} />
        ) : (
          ports[0] && <SwitchPortCard face={face} port={ports[0]} onMove={move} onClose={close} />
        )}
      </div>
      {(others.length > 0 || face.ports.some((p) => p.cable?.of === 'own')) && (
        <ul className={`flex flex-wrap gap-x-4 gap-y-1 ${muted}`}>
          {others.map(({ speed, count }) => (
            <li key={speed} className="flex items-center gap-1.5">
              <SpeedMark speed={speed} />
              {count} × {t.common.num(NIC_SPEED_LABEL[speed])}
            </li>
          ))}
          {face.ports.some((p) => p.cable?.of === 'own') && (
            <li className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-3 w-3 rounded-xs border border-dashed border-slate-500"
              />
              {t.engine.switchFaces.own}
            </li>
          )}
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
        <span className={`ml-auto flex flex-wrap items-center gap-x-1 self-center ${muted}`}>
          {face.guessed ? s.guessed : face.byUser ? s.byYou : s.byApp}
          <Info of={face.title}>
            {face.guessed ? s.guessedText : face.byUser ? s.byYouText : s.byAppText}
          </Info>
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
      </div>
      <SwitchAbilities index={index} />
    </section>
  );
}

/** How many ports a switch has, of which kinds and what they are called. */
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
          <ul className="flex flex-col gap-4">
            {groups.map((group, i) => (
              <li key={i} className="flex flex-wrap items-end gap-3">
                <span className="w-32 pb-2 text-sm">
                  {group.count} × {t.common.num(NIC_SPEED_LABEL[group.speed])}
                </span>
                <Field label={s.name} className="min-w-0 flex-1 basis-28">
                  {(id) => (
                    <ValidatedInput
                      id={id}
                      mono
                      value={group.name}
                      parse={parseName}
                      placeholder="1, 2, 3 …"
                      onCommit={(name) => change(i, { name })}
                    />
                  )}
                </Field>
                {groups.length > 1 && (
                  <Button
                    variant="ghost"
                    aria-label={s.removeGroup(i + 1)}
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    onClick={() => {
                      const rest = groups.map((_, k) => k).filter((k) => k !== i);
                      set(withGroups(all(), face, rest.map((k) => groups[k]!), rest)); // prettier-ignore
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          <p className={muted}>
            {s.nameHint} {s.speedHint}
          </p>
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
