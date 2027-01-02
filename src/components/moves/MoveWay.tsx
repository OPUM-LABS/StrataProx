// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { moveTargets } from '../../engine/moveTargets.ts';
import { formatGb } from '../../engine/computeSizing.ts';
import { ArrowRight, Check, CheckCheck, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { foundIn, goesAlong, isOldWindows, isWindows, moveCommands, moveHints, stepNow, stepsDone, stepsOf, type CommandPart, isHalfway } from '../../engine/moves.ts'; // prettier-ignore
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { goToSection } from '../../lib/sections.ts';
import type { Move, MoveStep } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { InlineCode as Inline } from '../ui/InlineCode.tsx';
import { StepText } from '../ui/StepText.tsx';
import { Where } from './Where.tsx';

/**
 * The way of one VM: one step at a time, each with where it is done, what to do, and what one
 * should see then. What is over folds; what comes later can be read ahead.
 */
export function MoveWay({
  move: v,
  returning,
  onReturn,
  onStep,
  onConfirm,
}: {
  move: Move;
  /** It goes back to the old platform: that comes first now. */
  returning: boolean;
  /** It is back there, or it stays here after all. */
  onReturn: (back: boolean) => void;
  /** A step is over, or is to be done again. */
  onStep: (step: MoveStep, done: boolean) => void;
  onConfirm: (who: string) => void;
}) {
  const t = useT();
  const m = t.moves;
  const h = m.how;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const source = config.migration.source === 'hyperv' ? 'hyperv' : 'vmware';
  const windows = isWindows(v);
  const old = isOldWindows(v);
  const all = useProject((s) => s.moves);
  const moves = useMemo(() => all ?? [], [all]);
  /** With one server there is nothing to choose, and without a read nobody knows. */
  const room = useMemo(() => moveTargets(config, servers, moves).get(v.id), [config, servers, moves, v.id]); // prettier-ignore
  const on = room ? m.room(room.host, t.common.num(formatGb(room.freeGb))) : '';
  const along = goesAlong(v, moves).map((x) => x.name);
  const special = moveHints(v, config);
  const disks = Math.max(1, v.disks.length);
  const [pasted, setPasted] = useState<readonly string[]>([]);
  const found = pasted.map((x) => foundIn(source, x));
  const key = found.join('\n');
  const c = useMemo(
    () => moveCommands(v, config, plan, servers, key.split('\n')),
    [v, config, plan, servers, key],
  );
  const [chosen, setChosen] = useState<'web' | 'shell' | null>(null);
  // Hyper-V has no importer to click. With Windows the clicks also make sure that it starts.
  const way = source === 'hyperv' ? 'shell' : (chosen ?? 'web');
  const [who, setWho] = useState(v.who);

  const steps = stepsOf(v);
  const over = stepsDone(v);
  const now = stepNow(v);
  const titleOf = (s: MoveStep) => (s === 'off' ? h.steps.off[source] : h.steps[s]);
  const field = (i: number, label: string, hint: string, bad: string) => {
    const text = pasted[i] ?? '';
    const wrong = text.trim() !== '' && !found[i];
    return (
      <Field key={i} label={label} hint={wrong ? bad : hint} className="max-w-2xl">
        {(id, described) => (
          <input
            id={id}
            aria-describedby={described}
            aria-invalid={wrong || undefined}
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => {
              const typed = e.target.value;
              setPasted(Array.from({ length: Math.max(pasted.length, i + 1) }, (_, k) => (k === i ? typed : (pasted[k] ?? '')))); // prettier-ignore
            }}
            className={`${inputClass} font-mono text-xs! ${wrong ? 'border-red-600!' : ''}`}
          />
        )}
      </Field>
    );
  };
  const part = ({ id, text }: CommandPart, n: number) => {
    const [does, see] = h.parts[id];
    return (
      <li key={id} className="flex flex-col gap-1">
        <p className="text-sm">
          {/* Letters: the steps above them have the numbers. */}
          <span className="mr-1.5 font-semibold">{String.fromCharCode(97 + n)})</span>
          <Inline text={does} />
        </p>
        <Commands text={text} className="" />
        {/<(PATH|DISK\d?|CORES|MB|VMID)>/.test(text) && (id === 'import' || id === 'disks') && (
          <p className="text-xs text-amber-800 dark:text-amber-300">{h.paste.open}</p>
        )}
        <See text={see} />
        {id === 'find' && (
          <div className="mt-1">
            {field(0, h.paste.vmware, h.paste.vmwareHint, h.paste.vmwareBad)}
          </div>
        )}
        {id === 'see' && (
          <div className="mt-1 flex flex-col gap-2">
            {Array.from({ length: disks }, (_, i) =>
              field(i, h.paste.hyperv(i + 1, disks), h.paste.hypervHint, h.paste.hypervBad),
            )}
          </div>
        )}
      </li>
    );
  };
  const body: Record<MoveStep, ReactNode> = {
    prepare: (
      <>
        <Place at={h.places[source === 'vmware' ? 'vmware' : 'hyperv']} also={h.places.vm} />
        <StepText
          text={h.prepare[source]({
            windows: old ? 'old' : windows ? 'new' : 'no',
            tpm: v.tpm,
            appliance: special.includes('appliance'),
          })}
          className="text-sm"
        />
        {windows && !old && <DriverCd source={source} />}
      </>
    ),
    off: (
      <>
        <Place at={h.places[source]} />
        <StepText text={h.off[source]} className="text-sm" />
        {c.old.length > 0 && <ol className="flex flex-col gap-4">{c.old.map(part)}</ol>}
      </>
    ),
    make: (
      <>
        {source === 'vmware' && (
          <Segmented
            label={h.ways.label}
            value={way}
            options={[
              { value: 'web', label: h.ways.web },
              { value: 'shell', label: h.ways.shell },
            ]}
            onChange={setChosen}
          />
        )}
        <Place at={h.places[way]} />
        {way === 'web' ? (
          <StepText
            text={h.clicks({
              ...{ id: String(v.vmid ?? ''), name: v.name, storage: c.storage, bridge: c.bridge },
              ...{
                tpm: v.tpm,
                on,
              },
              ...{ vlan: c.vlan === null ? '' : String(c.vlan), windows, old, mac: v.keepMac },
            })}
            className="text-sm"
          />
        ) : (
          <>
            {source === 'vmware' && windows && (
              <p className="max-w-3xl border-l-4 border-amber-500 pl-3 text-sm">{h.ways.windows}</p>
            )}
            <Where />
            {on && <p className="text-sm">{on}</p>}
            <ol className="flex flex-col gap-4">{c.make.map(part)}</ol>
          </>
        )}
      </>
    ),
    look: (
      <>
        <Place at={h.places.web} also={h.places.vm} />
        <StepText text={h.look(v.address, windows)} className="text-sm" />
        <button
          type="button"
          onClick={() => goToSection('moves-help')}
          className="w-fit cursor-pointer text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
        >
          {h.lookWrong}
        </button>
      </>
    ),
    finish: (
      <>
        <Place at={h.places.shell} />
        <p className="max-w-3xl text-sm">{h.finishText}</p>
        {c.replicated && <StepText text={h.finishCopy} className="text-sm" />}
        <Commands text={c.finish} className="" />
        <StepText text={h.finishAgent(windows)} className="text-sm" />
        {v.tpm && windows && <StepText text={h.finishTpm} className="text-sm" />}
      </>
    ),
    virtio: c.virtio && (
      <>
        <Place at={h.places.shell} />
        <p className="max-w-3xl text-sm">{h.virtioText}</p>
        <Commands text={c.virtio[0]} className="" />
        <StepText text={h.virtioThen} className="text-sm" />
        <DriverCd source={source} />
        <Commands text={c.virtio[1]} className="" />
        <p className="max-w-3xl text-sm">{h.virtioAfter}</p>
      </>
    ),
  };
  const wayBack = (
    <>
      <StepText text={h.goBackData} className="text-sm" />
      {along.length > 0 && (
        <p className="max-w-3xl border-l-4 border-amber-500 pl-3 text-sm">
          {h.goBackAlong(along.join(', '))}
        </p>
      )}
      <StepText text={h.goBackText[source]} className="text-sm" />
      <Commands text={c.back} />
    </>
  );
  return (
    <ol className="flex flex-col gap-2">
      {/* Off there and not here: whoever starts the old one again has to be able to say so. */}
      {isHalfway(v) && !returning && (
        <li className="flex flex-col gap-2 border-l-4 border-amber-500 pl-3">
          <p className="max-w-3xl text-sm">{h.oldAgain}</p>
          <Button
            className="w-fit"
            icon={<Undo2 className="h-4 w-4" aria-hidden />}
            onClick={() => onStep('off', false)}
          >
            {h.oldRuns}
          </Button>
        </li>
      )}
      {returning && (
        <li className="flex flex-col gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3">
          <p className="text-sm font-semibold">{h.goBackNow(v.name)}</p>
          <p className="max-w-3xl text-sm">{h.goBackIntro}</p>
          {wayBack}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Check className="h-4 w-4" aria-hidden />}
              onClick={() => onReturn(true)}
            >
              {h.goBackDone}
            </Button>
            <Button variant="ghost" onClick={() => onReturn(false)}>
              {h.goBackNot}
            </Button>
          </div>
        </li>
      )}
      {v.state === 'back' && !isHalfway(v) && (
        <li className="max-w-3xl border-l-4 border-slate-400 pl-3 text-sm">{h.goBackAgain}</li>
      )}
      {steps.map((s, i) => {
        const done = over.has(s);
        const next = steps.find((x, k) => k > i && !over.has(x));
        // The state says that it is over; only going back undoes that.
        const said = done && !v.done?.includes(s);
        return (
          <li key={s}>
            <GuidePart
              id={`move ${v.id} ${s}`}
              label={String(i + 1)}
              title={titleOf(s)}
              state={done ? 'done' : s === now ? 'now' : 'later'}
              startsOpen={s === now && !returning}
            >
              {body[s]}
              {s === 'look' && !done ? (
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onConfirm(who.trim());
                  }}
                >
                  <Field label={m.confirmText} className="w-72 max-w-full">
                    {(id) => (
                      <input
                        id={id}
                        value={who}
                        maxLength={80}
                        onChange={(e) => setWho(e.target.value)}
                        className={inputClass}
                      />
                    )}
                  </Field>
                  <Button
                    type="submit"
                    variant={s === now ? 'primary' : 'secondary'}
                    icon={<CheckCheck className="h-4 w-4" aria-hidden />}
                  >
                    {m.actions.confirmed}
                  </Button>
                </form>
              ) : !done ? (
                <Button
                  variant={s === now ? 'primary' : 'secondary'}
                  className="w-fit"
                  icon={next ? <ArrowRight className="h-4 w-4" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />} // prettier-ignore
                  onClick={() => onStep(s, true)}
                >
                  {next ? h.next(titleOf(next)) : h.end}
                </Button>
              ) : said ? null : (
                <Button variant="ghost" className="w-fit" onClick={() => onStep(s, false)}>
                  {h.undo}
                </Button>
              )}
            </GuidePart>
          </li>
        );
      })}
      {!returning && v.state !== 'back' && (
        <li>
          <Fold title={h.goBack} text={h.goBackIntro}>
            {wayBack}
          </Fold>
        </li>
      )}
    </ol>
  );
}

/** Where the drivers for Windows come from, and how they get into the VM. */
export function DriverCd({ source }: { source: 'vmware' | 'hyperv' }) {
  const { cd } = useT().moves.how;
  return (
    <Fold title={cd.title}>
      <StepText text={cd.text[source]} className="text-sm" />
    </Fold>
  );
}

/** Where it is done: on which side, and in what. */
function Place({ at, also }: { at: string; also?: string }) {
  return (
    <p className="w-fit rounded-sm bg-slate-500/10 px-2 py-0.5 text-xs font-medium">
      {[at, also].filter(Boolean).join(' · ')}
    </p>
  );
}

function See({ text }: { text: string }) {
  const h = useT().moves.how;
  return (
    <p className="max-w-3xl text-xs text-slate-600 dark:text-slate-400">
      <span className="font-semibold">{h.see}</span> <Inline text={text} />
    </p>
  );
}
