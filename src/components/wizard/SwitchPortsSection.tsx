import {
  Plus,
  RotateCcw,
  Settings2,
  SquareMousePointer,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  arranged,
  asDrawn,
  speedsOf,
  cableName,
  portList,
  portsInUse,
  rowsOf,
  startedOver,
  suggestedGroups,
  switchFaces,
  withCableAt,
  withCablesMoved,
  withGroups,
  withItem,
  withRows,
  withoutFace,
  withReadPlaces,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { APPLE } from '../../lib/platform.ts';
import { goToField } from '../../lib/focusField.ts';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_SWITCH_GROUPS,
  MAX_SWITCH_ITEMS,
  NIC_SPEEDS,
  SwitchPortGroupSchema,
  type NicSpeed,
  type SwitchPortGroup,
} from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { SwitchFront, type Choice } from './SwitchFront.tsx';
import { SwitchPortCard } from './SwitchPortCard.tsx';
import { SwitchPortsCard } from './SwitchPortsCard.tsx';

const parseName = zodParser(SwitchPortGroupSchema.shape.name.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What is plugged in where: the switches from the front, with every cable of the design. */
export function SwitchPortsSection() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const set = useProject((s) => s.setSwitchFaces);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT();
  const s = t.wizard.faces;
  const g = t.wizard.guide;
  const faces = useMemo(
    () => switchFaces(config, plan, servers, locale),
    [config, plan, servers, locale],
  );
  const drawn = faces.filter((f) => f.ports.length > 0);
  const open = faces.filter((f) => f.ports.length === 0);
  const draw = (list: readonly SwitchFace[]) => {
    let next = config.switchFaces;
    for (const f of list) next = withGroups(next, f, suggestedGroups(f.cables));
    set(next);
  };
  const [moved, setMoved] = useState('');
  return (
    <FormSection
      id="switch-ports"
      title={g.titles.switchPorts}
      question={g.questions.switchPorts}
      startsFolded={drawn.length === 0}
    >
      {drawn.length === 0 ? (
        <>
          <p className="text-sm">{s.intro}</p>
          <ul className="text-sm">
            {open.map((f) => (
              <li key={f.id}>
                {f.title}: {s.cables(f.cables.length)}
                {f.id === 'oob' && <span className={`block ${muted}`}>{s.oobShort}</span>}
              </li>
            ))}
          </ul>
          <Button variant="primary" className="w-fit" onClick={() => draw(open)}>
            {s.draw}
          </Button>
        </>
      ) : (
        <>
          <p className={muted}>
            {s.how} {s.howSeveral(APPLE ? '⌘' : 'Ctrl')}{' '}
            {faces.some((f) => f.cables.some((c) => c.read)) && s.howRead}
          </p>
          {drawn.map((f) => (
            <Face key={f.id} face={f} onMoved={setMoved} />
          ))}
          {open.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {open.map((f) => (
                <Button key={f.id} onClick={() => draw([f])}>
                  {s.drawOne(f.title)}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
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

function Face({ face, onMoved }: { face: SwitchFace; onMoved: (text: string) => void }) {
  const t = useT();
  const s = t.wizard.faces;
  const all = useProject((x) => x.config.switchFaces)!;
  const set = useProject((x) => x.setSwitchFaces);
  /** `many`: they were chosen to be changed together, even if it is only one so far. */
  const [{ chosen, many }, setChosen] = useState<Chosen>(NONE);
  const [several, setSeveral] = useState(false);
  /** Where a range begins. */
  const last = useRef<number | null>(null);
  const close = useCallback(() => setChosen(NONE), []);
  const ports = face.ports.filter((p) => chosen.includes(p.number));
  const used = portsInUse(face);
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
    <section className="flex flex-col gap-2" aria-label={face.title}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h3 className="text-sm font-semibold">{face.title}</h3>
          <p className={muted}>{s.usage(used, face.ports.length, face.ports.length - used)}</p>
        </div>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {face.byUser ? (
            <span className={muted}>{s.byYou}</span>
          ) : (
            <>
              <span className="rounded-sm border border-dashed border-slate-400 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-500 dark:text-slate-300">
                {s.byApp}
              </span>
              <Button variant="ghost" className="text-xs!" onClick={() => set(asDrawn(all, face))}>
                {s.isSo}
              </Button>
            </>
          )}
          {face.byUser && (
            <Button
              variant="ghost"
              className="text-xs!"
              onClick={() => set(arranged(all, face.id))}
            >
              {s.giveBack}
            </Button>
          )}
        </span>
      </div>
      {(face.id === 'oob' || needsModule) && (
        <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${muted}`}>
          <span className="min-w-0 flex-1 basis-80">
            {face.id === 'oob' ? s.oob : s.needsModule}
          </span>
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
        <div className="overflow-x-auto" data-front>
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
        </div>
        {many && ports.length > 0 ? (
          <SwitchPortsCard face={face} ports={ports} onClose={close} />
        ) : (
          ports[0] && <SwitchPortCard face={face} port={ports[0]} onMove={move} onClose={close} />
        )}
      </div>
      <ul className={`flex flex-wrap gap-x-4 gap-y-1 ${muted}`}>
        {speedsOf(face).map(({ speed, count }) => (
          <li
            key={speed}
            className="flex items-center gap-1.5"
            style={{ '--speed': SPEED_COLOR[speed].light, '--speed-dark': SPEED_COLOR[speed].dark } as CSSProperties} // prettier-ignore
          >
            <span aria-hidden className="h-3 w-3 rounded-xs bg-(--speed) dark:bg-(--speed-dark)" />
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
          title={s.severalHint}
          onClick={() => {
            close();
            setSeveral(!several);
          }}
        >
          {s.several}
        </Button>
        <FaceSettings face={face} />
      </div>
    </section>
  );
}

/** How many ports a switch has, of which kinds and what they are called. */
function FaceSettings({ face }: { face: SwitchFace }) {
  const t = useT();
  const s = t.wizard.faces;
  const set = useProject((x) => x.setSwitchFaces);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { groups } = face;
  const all = () => projectStore.getState().config.switchFaces;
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
                <Field label={s.count}>
                  {(id) => (
                    <NumberStepper
                      id={id}
                      value={group.count}
                      min={1}
                      max={128}
                      onChange={(count) => change(i, { count })}
                    />
                  )}
                </Field>
                <Field label={s.speed}>
                  {(id) => (
                    <select
                      id={id}
                      value={group.speed}
                      onChange={(e) => change(i, { speed: e.target.value as NicSpeed })}
                      className={`${inputClass} w-auto!`}
                    >
                      {NIC_SPEEDS.map((x) => (
                        <option key={x} value={x}>
                          {t.common.num(NIC_SPEED_LABEL[x])}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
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
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={groups.length >= MAX_SWITCH_GROUPS}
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
          <Button
            variant="danger"
            className="w-fit"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => {
              if (!window.confirm(s.removeConfirm(face.title))) return;
              close();
              set(withoutFace(all()!, face.id));
            }}
          >
            {s.remove}
          </Button>
        </FloatingCard>
      )}
    </div>
  );
}
