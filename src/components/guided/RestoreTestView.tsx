// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  candidates,
  isVolume,
  listCommand,
  lookCommands,
  MAX_TESTS,
  removeCommands,
  restoreCommands,
  roomiest,
  startCommands,
  targetStorages,
  testId,
  volumeOf,
  type Candidate,
} from '../../engine/restoreTest.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { anyServer, serverUpdates } from '../../engine/updateRound.ts';
import { runningState } from '../../lib/operation.ts';
import { recordedBy, rememberRecordedBy } from '../../lib/recordedBy.ts';
import { localDay } from '../../lib/routines.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { RestoreTest } from '../../model/schema.ts';
import type { RoundJob } from '../../lib/serviceTypes.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';
import { Blocks } from './Blocks.tsx';
import { GuideHeader } from './GuideHeader.tsx';
import { RoundJobContext, useRoundJob, useRunning, wentThrough } from './roundJob.ts';
import { BackStep } from './RoundParts.tsx';
import { MayRun, RunStep } from './RunStep.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const STEPS = ['choose', 'restore', 'look', 'remove'] as const;
type Step = (typeof STEPS)[number];
/** So many guests are shown at first. */
const SHOWN = 5;

/** How long it took; of one that was there already nobody knows. */
const minutesOf = (job: RoundJob): number | null =>
  job.endedAt && Date.parse(job.endedAt) - Date.parse(job.startedAt) > 15_000
    ? Math.max(1, Math.round((Date.parse(job.endedAt) - Date.parse(job.startedAt)) / 60_000))
    : null;

/** The number of a server by its name; the first one when it is not known. */
function useNodeOf(host: string): number {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const list = useMemo(() => serverUpdates(config, servers), [config, servers]);
  return (list.find((s) => s.host === host) ?? list[0])?.node ?? 1;
}

/** Restores one guest beside itself and looks at it (engine/restoreTest.ts). */
export function RestoreTestView({ onBack }: { onBack: () => void }) {
  const t = useT().guided.restore;
  const { loss } = useT().output.operation;
  const tests = useProject((s) => s.restoreTests);
  const setTests = useProject((s) => s.setRestoreTests);
  const open = tests?.open;
  const at: Step = open?.part ?? 'choose';
  const node = useNodeOf(open?.on ?? '');
  // Kept in the project: another step on the way, such as a backup, takes the place of this one.
  const jobs = useRoundJob(
    ['restore'],
    (job) => {
      const { open: now, done = [] } = projectStore.getState().restoreTests ?? {};
      if (now && job.server === node) setTests({ done, open: { ...now, there: true, minutes: now.minutes ?? minutesOf(job) } }); // prettier-ignore
    },
    (job) => job.kind === 'restore' && job.step === 'restore',
  );
  /** The guest somebody had chosen, for the way back. */
  const [chosen, setChosen] = useState<number | null>(null);
  const stateOf = (id: Step): StepState => {
    const d = STEPS.indexOf(id) - STEPS.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const save = (next: RestoreTest | undefined) => {
    // What the step before said is of another part, or of another guest.
    jobs.clear();
    setTests({ done: tests?.done ?? [], ...(next && { open: next }) });
    goToGuide(`restore-${next?.part ?? 'choose'}`);
  };
  const back = (to: Step) => (
    <BackStep
      to={t.steps[to]}
      onBack={() => {
        if (!open) return;
        setChosen(open.guest);
        save(to === 'choose' ? undefined : { ...open, part: to });
      }}
    />
  );
  const part = (id: Step, i: number, children: React.ReactNode, note?: string) => (
    <GuidePart
      key={id}
      id={`restore-${id}`}
      label={String(i + 1)}
      title={t.steps[id]}
      state={stateOf(id)}
      {...(stateOf(id) === 'later' ? { locked: t.locked } : {})}
      {...(note ? { note } : {})}
    >
      {children}
    </GuidePart>
  );
  return (
    <RoundJobContext value={jobs}>
      <div className="flex w-full flex-col gap-6">
        <GuideHeader title={t.title} intro={t.intro} back={{ to: loss, go: onBack }} />
        <MayRun />
        <StepGuide
          title={t.guide}
          steps={STEPS.map((id) => ({ id, label: t.steps[id], state: stateOf(id) }))}
          now={t.now[at]}
          go={() => goToGuide(`restore-${at}`)}
        />
        {part(
          'choose',
          0,
          open ? null : <Choose chosen={chosen} onChoose={setChosen} onStart={save} />,
          open && `${open.name} (${open.guest})`,
        )}
        {part(
          'restore',
          1,
          open?.part === 'restore' && <Restore test={open} onNext={save} back={back('choose')} />,
        )}
        {part(
          'look',
          2,
          open?.part === 'look' && <Look test={open} onNext={save} back={back('restore')} />,
        )}
        {part(
          'remove',
          3,
          open?.part === 'remove' && <Remove test={open} onDone={onBack} back={back('look')} />,
        )}
        {open && <GiveUp test={open} onDone={() => save(undefined)} />}
      </div>
    </RoundJobContext>
  );
}

function Choose({
  chosen,
  onChoose,
  onStart,
}: {
  chosen: number | null;
  onChoose: (guest: number) => void;
  onStart: (test: RestoreTest) => void;
}) {
  const all = useT().guided;
  const t = all.restore.choose;
  const dates = useDateLocale();
  const edited = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const guests = useProject((s) => s.guests);
  const tests = useProject((s) => s.restoreTests);
  const config = useMemo(
    () => runningState({ config: edited, servers, change, asRuns }).config,
    [edited, servers, change, asRuns],
  );
  const list = useMemo(() => candidates(config, servers, tests), [config, servers, tests]);
  const [more, setMore] = useState(false);
  const jobs = useRunning();
  const lister = anyServer(config, servers);
  /** Typed for this guest only. */
  const [typed, setTyped] = useState<{ guest: number; volume: string } | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const c = list.find((x) => x.guest.id === chosen) ?? list[0];
  if (!c)
    return (
      <>
        <p className="text-sm">{all.restore.noGuests}</p>
        <ReadLine />
      </>
    );
  const { guest } = c;
  const known = volumeOf(c);
  const volume = typed?.guest === guest.id ? typed.volume.trim() : known;
  const storages = targetStorages(config, guests, guest, servers);
  const storage = target && storages.includes(target) ? target : (storages[0] ?? '');
  const room = roomiest(config, servers, guest.memoryGb, storage);
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' });
  const about = (x: Candidate) =>
    [
      x.newest
        ? t.backup(
            new Date(x.newest * 1000).toLocaleString(dates, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
            x.storage,
          )
        : t.unknown,
      x.tested ? (x.failed ? t.failed(day(x.tested)) : t.tested(day(x.tested))) : t.never,
    ].join(' · ');
  const shown = more ? list : list.slice(0, SHOWN);
  const ready = isVolume(volume) && storage !== '';
  /** The backups the server has just told, the newest first. */
  const listed =
    wentThrough(jobs, 'list', lister?.node ?? 0) && jobs?.job?.guest === guest.id
      ? jobs.job.output
          .split('\n')
          .map((l) => l.split(/\s+/)[0]!)
          .filter(isVolume)
          .sort()
          .reverse()
      : [];
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{all.restore.steps.choose}</legend>
        {shown.map((x) => (
          <label
            key={x.guest.id}
            className="flex cursor-pointer items-start gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 px-3 py-2 text-sm has-checked:border-accent-500 has-checked:bg-accent-500/5 dark:border-slate-800"
          >
            <input
              type="radio"
              name="restore-guest"
              className="mt-1 accent-accent-500"
              checked={x === c}
              onChange={() => onChoose(x.guest.id)}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">
                {x.guest.name} ({x.guest.id})
              </span>
              {x === list[0] && (
                <span className="ml-2 rounded bg-accent-500/15 px-1.5 py-0.5 text-xs font-medium text-accent-800 dark:text-accent-300">
                  {t.suggested}
                </span>
              )}
              <span className={`block ${muted}`}>{about(x)}</span>
              {x.damaged && (
                <span className="block text-xs font-medium text-red-700 dark:text-red-400">
                  {t.damaged}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>
      {list.length > shown.length && (
        <div>
          <Button variant="ghost" onClick={() => setMore(true)}>
            {t.more(list.length - shown.length)}
          </Button>
        </div>
      )}
      {!known && (
        <div>
          <p className="mb-2 text-sm">{t.volumeHint}</p>
          {lister ? (
            <RunStep
              kind="restore"
              step="list"
              node={lister.node}
              host={lister.host}
              guest={guest.id}
              primary
            >
              <Commands text={listCommand(guest.id, c.storage)} />
            </RunStep>
          ) : (
            <Commands text={listCommand(guest.id, c.storage)} />
          )}
          {listed.length > 0 && (
            <ul className="mt-2 flex flex-col items-start gap-1">
              {listed.map((v) => (
                <li key={v}>
                  <button
                    type="button"
                    aria-pressed={v === volume}
                    onClick={() => setTyped({ guest: guest.id, volume: v })}
                    className="bg-white dark:bg-slate-900 rounded-sm border border-slate-300 px-2 py-1 text-left font-mono text-xs break-all hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 aria-pressed:border-accent-500 aria-pressed:bg-accent-500/10 dark:border-slate-700"
                  >
                    {v}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Field
        label={t.volume}
        hint={volume && !isVolume(volume) ? t.volumeBad : known ? t.volumeKnown : t.volumeBad}
      >
        {(id) => (
          <input
            id={id}
            value={typed?.guest === guest.id ? typed.volume : known}
            onChange={(e) => setTyped({ guest: guest.id, volume: e.target.value })}
            aria-invalid={volume !== '' && !isVolume(volume)}
            spellCheck={false}
            className={`${inputClass} font-mono`}
          />
        )}
      </Field>
      <Field
        label={t.storage}
        {...(guest.diskGb > 0 ? { hint: t.storageHint(Math.ceil(guest.diskGb)) } : {})}
      >
        {(id) => (
          <select
            id={id}
            value={storage}
            onChange={(e) => setTarget(e.target.value)}
            className={`${inputClass} max-w-72`}
          >
            {storages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </Field>
      {room.fits === false && <Banner tone="warning" title={t.noRoom(guest.memoryGb, room.host)} />}
      <div>
        <Button
          variant="primary"
          disabled={!ready}
          icon={<ArrowDown className="h-4 w-4" aria-hidden />}
          onClick={() =>
            onStart({
              guest: guest.id,
              name: guest.name,
              type: guest.type,
              id: testId(config, servers, guests),
              volume,
              storage,
              on: room.host || guest.node,
              startedAt: new Date().toISOString(),
              part: 'restore',
              result: 'ok',
              note: '',
              minutes: null,
            })
          }
        >
          {t.go}
        </Button>
      </div>
    </>
  );
}

type PartProps = { test: RestoreTest; onNext: (test: RestoreTest) => void; back: React.ReactNode };

function Restore({ test, onNext, back }: PartProps) {
  const t = useT().guided.restore.restore;
  const node = useNodeOf(test.on);
  const jobs = useRunning();
  const [typed, setMinutes] = useState<string | null>(null);
  const done = test.there === true;
  const failed = jobs?.job?.step === 'restore' && jobs.job.result !== null && !done;
  // StrataProx has looked at the clock.
  const measured = test.minutes === null ? '' : String(test.minutes);
  const minutes = typed ?? measured;
  const c = restoreCommands(test);
  const took = /^\d{1,5}$/.test(minutes.trim()) ? Number(minutes) : null;
  return (
    <>
      <p className="text-sm">{t.text(test.id)}</p>
      {jobs && <p className="text-sm">{t.app}</p>}
      {done && (
        <p role="status" className="flex items-center gap-2 text-sm font-medium">
          <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
          {t.there}
        </p>
      )}
      <RunStep kind="restore" step="restore" node={node} host={test.on} primary={!done}>
        <Blocks blocks={[{ on: test.on, commands: c.restore }]} />
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-semibold">{t.isolateTitle}</h4>
          <p className="text-sm">{t.isolate}</p>
          <Blocks blocks={[{ on: test.on, commands: c.isolate }]} />
          <p className="text-sm font-medium">{t.check}</p>
        </div>
      </RunStep>
      {/* Where StrataProx restores it, it looks at the clock itself. */}
      {done && test.minutes !== null && <p className="text-sm">{t.measured(test.minutes)}</p>}
      {(!jobs || done || failed) && !(done && test.minutes !== null) && (
        <Field label={t.minutes} hint={t.minutesHint}>
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              value={minutes}
              maxLength={5}
              onChange={(e) => setMinutes(e.target.value)}
              className={`${inputClass} max-w-32`}
            />
          )}
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={jobs && !done ? 'secondary' : 'primary'}
          icon={<Check className="h-4 w-4" aria-hidden />}
          onClick={() => onNext({ ...test, part: 'look', minutes: took })}
        >
          {failed ? t.doneByHand : t.done}
        </Button>
        {back}
      </div>
      <p className={muted}>{t.backNote}</p>
    </>
  );
}

function Look({ test, onNext, back }: PartProps) {
  const t = useT().guided.restore.look;
  const node = useNodeOf(test.on);
  /** Nothing is chosen until somebody has looked. */
  const [result, setResult] = useState<RestoreTest['result'] | null>(
    test.note ? test.result : null,
  );
  const [note, setNote] = useState(test.note);
  const possible = result === 'ok' || (result === 'problem' && note.trim() !== '');
  return (
    <>
      <p className="text-sm">{t.text}</p>
      <RunStep kind="restore" step="start" node={node} host={test.on} primary>
        <Blocks blocks={[{ on: test.on, commands: startCommands(test) }]} />
      </RunStep>
      <p className="text-sm">{t.points}</p>
      <div>
        <p className="mb-2 text-sm">
          {t.ask}
          {test.type === 'vm' && ` ${t.agent}`}
        </p>
        <RunStep kind="restore" step="ask" node={node} host={test.on}>
          <Commands text={lookCommands(test)} />
        </RunStep>
      </div>
      <Segmented
        label={t.result}
        value={result ?? ''}
        options={[
          { value: 'ok' as const, label: t.results.ok },
          { value: 'problem' as const, label: t.results.problem },
        ]}
        onChange={(x) => x && setResult(x)}
      />
      <Field label={result === 'problem' ? t.noteProblem : t.note}>
        {(id) => (
          <textarea
            id={id}
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={!possible}
          icon={<Check className="h-4 w-4" aria-hidden />}
          onClick={() => result && onNext({ ...test, part: 'remove', result, note: note.trim() })}
        >
          {t.next}
        </Button>
        {back}
      </div>
    </>
  );
}

function Remove({
  test,
  onDone,
  back,
}: {
  test: RestoreTest;
  onDone: () => void;
  back: React.ReactNode;
}) {
  const { guided, engine } = useT();
  const node = useNodeOf(test.on);
  const jobs = useRunning();
  const t = guided.restore.remove;
  const tests = useProject((s) => s.restoreTests);
  const setTests = useProject((s) => s.setRestoreTests);
  const record = useProject((s) => s.recordRoutine);
  const [who, setWho] = useState(recordedBy);
  const finish = () => {
    if (jobs && !wentThrough(jobs, 'remove', node) && !window.confirm(t.sure(test.id, test.on))) return; // prettier-ignore
    const day = localDay();
    const { guest, name, result, minutes, note } = test;
    rememberRecordedBy(who.trim());
    const about = t.log(`${name} (${guest})`, minutes === null ? '' : String(minutes));
    record('operate.restore-test', day, {
      title: engine.checklist['operate.restore-test'].title,
      who: who.trim(),
      result,
      note: [about, note].filter(Boolean).join('\n'),
    });
    setTests({
      done: [
        ...(tests?.done ?? []),
        { guest, name, day, result, minutes, ...(note.trim() && { note: note.trim() }), ...(who.trim() && { who: who.trim() }) }, // prettier-ignore
      ].slice(-MAX_TESTS),
    });
    onDone();
  };
  return (
    <>
      <p className="text-sm">{t.text(test.id)}</p>
      <RunStep kind="restore" step="remove" node={node} host={test.on} primary>
        <Blocks blocks={[{ on: test.on, commands: removeCommands(test) }]} />
      </RunStep>
      <Field label={t.who}>
        {(id) => (
          <input
            id={id}
            value={who}
            maxLength={80}
            onChange={(e) => setWho(e.target.value)}
            className={`${inputClass} max-w-64`}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={jobs && !wentThrough(jobs, 'remove', node) ? 'secondary' : 'primary'}
          icon={<Check className="h-4 w-4" aria-hidden />}
          onClick={finish}
        >
          {t.done}
        </Button>
        {back}
      </div>
    </>
  );
}

function GiveUp({ test, onDone }: { test: RestoreTest; onDone: () => void }) {
  const t = useT().guided.restore;
  const node = useNodeOf(test.on);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.giveUp}
        </Button>
      </div>
    );
  return (
    <section className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-4 dark:border-slate-700">
      <h2 className="text-sm font-semibold">{t.giveUp}</h2>
      <p className="text-sm">{t.giveUpText}</p>
      <RunStep kind="restore" step="remove" node={node} host={test.on}>
        <Blocks blocks={[{ on: test.on, commands: removeCommands(test) }]} />
      </RunStep>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onDone}>{t.giveUpGo}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t.keep}
        </Button>
      </div>
    </section>
  );
}
