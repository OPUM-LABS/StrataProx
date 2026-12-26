import { ArrowDown } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  afterUpdate,
  beforeRound,
  checkCommands,
  currentServer,
  needsRestart,
  nextPart,
  partBefore,
  partsOf,
  serverUpdates,
  skipServer,
  stepBack,
  takeIn,
  startMaintenance,
  startRound,
  UPDATE_COMMANDS,
  type RoundPart,
  type ServerUpdates,
  type RoundGuest,
} from '../../engine/updateRound.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import { openPage } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { recordedBy, rememberRecordedBy } from '../../lib/recordedBy.ts';
import { localDay } from '../../lib/routines.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { ProjectConfig, UpdateRound } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { ServiceHits } from '../services/ServiceHits.tsx';
import { affected } from '../../engine/services.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { GuidePart, Track } from '../ui/GuidePart.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';
import { WaitingUpdates } from '../operation/WaitingUpdates.tsx';
import { Blocks } from './Blocks.tsx';
import { GuideHeader } from './GuideHeader.tsx';
import { RoundJobContext, stillOn, useRoundJob, useRunning, wentThrough } from './roundJob.ts';
import { Back, BackStep, Empty, GiveUp, Next, Noout, Texts } from './RoundParts.tsx';
import { MayRun, RunStep } from './RunStep.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const STEPS = ['before', 'servers', 'after'] as const;

/**
 * Updates, one server after the other (engine/updateRound.ts), or with `only` one server that is
 * taken out to work on it: the same way there and back. Its state is in the project.
 */
export function UpdatesView({ only }: { only?: number }) {
  const { run, updates: u, maintenance: m } = useT().guided;
  const round = useProject((s) => s.updateRound);
  /** What is open counts, on whichever of the two pages somebody is. */
  const out = round ? round.for === 'maintenance' : only !== undefined;
  const setRound = useProject((s) => s.setUpdateRound);
  const edited = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const config = useMemo(
    () => runningState({ config: edited, servers, change, asRuns }).config,
    [edited, servers, change, asRuns],
  );
  const list = useMemo(() => serverUpdates(config, servers), [config, servers]);
  const now = round ? currentServer(round) : null;
  const t = {
    ...u,
    ...(out
      ? {
          ...{ intro: m.intro, introAlone: m.intro, guide: m.guide },
          parts: { ...u.parts, update: m.work },
          steps: { ...u.steps, servers: m.server },
          now: { ...u.now, after: m.after },
          nowText: { ...u.nowText, update: round?.still ? m.now.full : m.now.text },
        }
      : {}),
  };
  const hostOf = (node: number) => list.find((s) => s.node === node)?.host ?? String(node);
  const at = !round ? 'before' : now === null ? 'after' : 'servers';
  const stateOf = (id: (typeof STEPS)[number]): StepState => {
    const d = STEPS.indexOf(id) - STEPS.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const finished = round ? Object.keys(round.done).length : 0;
  const progress = round && t.progress(finished, round.order.length);
  const next = (since = new Date(), left: string[] = []) => {
    if (!round) return;
    const after = nextPart(round, config, since);
    if (round.part === 'empty' && left.length > 0) after.still = left;
    setRound(after);
    const node = currentServer(after);
    goToGuide(node === null ? 'updates-after' : `updates-${node}-${after.part}`);
  };

  const jobs = useRoundJob((job) => {
    // What is read from its restart on is about the updated server.
    if (job.kind === 'updates' && round?.part === 'update' && job.server === now) next(new Date(job.startedAt)); // prettier-ignore
  });
  const before = round && partBefore(round, config);
  const back = () => {
    if (!round) return;
    const to = stepBack(round, config, new Date());
    setRound(to ?? undefined);
    goToGuide(to ? `updates-${currentServer(to)}-${to.part}` : 'updates-before');
  };
  const backTo = !before
    ? t.steps.before
    : before.node === now
      ? t.parts[before.part]
      : t.nowServer(hostOf(before.node), t.parts[before.part]);

  return (
    <RoundJobContext value={jobs}>
      <div className="flex w-full flex-col gap-6">
        <GuideHeader
          title={out ? m.title(hostOf(round?.order[0] ?? only ?? 1)) : t.title}
          intro={partsOf(config).includes('empty') ? t.intro : t.introAlone}
        />
        <MayRun />
        {round && !out && only !== undefined && <Banner tone="warning" title={m.otherRound} />}
        {!out && <WaitingUpdates />}
        <StepGuide
          title={t.guide}
          steps={STEPS.map((id) => ({
            id,
            label: t.steps[id],
            state: stateOf(id),
            ...(id === 'servers' && progress ? { note: progress } : {}),
          }))}
          now={
            at === 'servers'
              ? {
                  title: t.nowServer(hostOf(now!), t.parts[round!.part]),
                  text: t.nowText[round!.part],
                }
              : t.now[at]
          }
          go={() => goToGuide(at === 'servers' ? `updates-${now}-${round!.part}` : `updates-${at}`)}
        />

        <GuidePart id="updates-before" label="1" title={t.steps.before} state={stateOf('before')}>
          <Before
            config={config}
            started={round !== undefined}
            only={out ? (round?.order[0] ?? only) : undefined}
          />
        </GuidePart>

        <GuidePart
          id="updates-servers"
          label="2"
          title={t.steps.servers}
          state={stateOf('servers')}
          {...(round ? {} : { locked: t.locked.servers })}
        >
          {round?.order.map((node, i) => {
            const skipped = round.skipped.includes(node);
            const done = round.done[String(node)] !== undefined;
            const state: StepState = done || skipped ? 'done' : node === now ? 'now' : 'later';
            return (
              <GuidePart
                key={node}
                id={`updates-${node}`}
                label={`2.${i + 1}`}
                title={hostOf(node)}
                state={skipped ? 'open' : state}
                startsOpen={state === 'now'}
                {...(state === 'later' ? { locked: t.locked.server } : {})}
                {...(skipped ? { note: t.skipped } : {})}
              >
                {skipped && (
                  <div>
                    <Button onClick={() => setRound(takeIn(round, node))}>{run.takeIn}</Button>
                  </div>
                )}
                {state === 'now' && (
                  <ServerPart
                    round={round}
                    config={config}
                    server={list.find((s) => s.node === node) ?? { node, host: hostOf(node), updates: null }} // prettier-ignore
                    onNext={() => next(new Date(), stillOn(jobs, node))}
                    onPlan={setRound}
                    back={<BackStep to={backTo} onBack={back} />}
                    onSkip={() => setRound(skipServer(round, config, new Date()))}
                  />
                )}
              </GuidePart>
            );
          })}
        </GuidePart>

        <GuidePart
          id="updates-after"
          label="3"
          title={t.steps.after}
          state={stateOf('after')}
          {...(at === 'after' ? {} : { locked: t.locked.after })}
        >
          {round && at === 'after' && (
            <After
              round={round}
              config={config}
              hostOf={hostOf}
              back={<BackStep to={backTo} onBack={back} />}
              onDone={() => openPage({ view: 'operation' })}
            />
          )}
        </GuidePart>

        {round && at !== 'after' && (
          <GiveUp
            kind="updates"
            hostOf={hostOf}
            round={round}
            config={config}
            onGo={() => setRound(undefined)}
          />
        )}
      </div>
    </RoundJobContext>
  );
}

/** What the last read says about being short of one server, and the start. */
function Before({
  config,
  started,
  only,
}: {
  config: ProjectConfig;
  started: boolean;
  only: number | undefined;
}) {
  const { updates: t, maintenance: m } = useT().guided;
  const locale = useLocale();
  const clock = useNow();
  const setRound = useProject((s) => s.setUpdateRound);
  const edited = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const checklistState = useProject((s) => s.checklistState);
  const backupServer = useProject((s) => s.backupServer);
  const lines = useMemo(() => {
    const now = Math.max(clock, ...Object.values(servers).map((f) => Date.parse(f.collectedAt) || 0)); // prettier-ignore
    return beforeRound(
      { config: edited, servers, change, asRuns, checklistState, backupServer },
      now,
      locale,
      only === undefined,
    );
  }, [edited, servers, change, asRuns, checklistState, backupServer, clock, locale, only]);
  const start = useCallback(
    () =>
      only === undefined
        ? startRound(config, servers, new Date())
        : startMaintenance(config, servers, only, new Date()),
    [config, servers, only],
  );
  const planned = useMemo(() => start(), [start]);
  const hosts = new Map(serverUpdates(config, servers).map((s) => [s.node, s.host]));
  const bad = lines.some((l) => l.state === 'fail');
  const first = planned.order[0];
  const begin = () => {
    const round = start();
    setRound(round);
    goToGuide(`updates-${round.order[0]}`);
  };
  return (
    <>
      <p className={muted}>{only === undefined ? t.beforeText : m.beforeText}</p>
      <CheckLines lines={lines} />
      <ReadLine primary={bad && !started} />
      {!started && (
        <RoundServices
          guests={planned.guests.filter((g) => planned.order.some((n) => hosts.get(n) === g.node))}
        />
      )}
      {first !== undefined && (
        <Noout kind="updates" config={config} node={first} host={hosts.get(first) ?? ''} />
      )}
      {!started && (
        <>
          {planned.order.length > 1 && (
            <p className="text-sm">{t.order(planned.order.map((n) => hosts.get(n)).join(', '))}</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={bad ? 'secondary' : 'primary'}
              icon={<ArrowDown className="h-4 w-4" aria-hidden />}
              onClick={begin}
            >
              {bad ? t.beginAnyway : only === undefined ? t.begin : m.begin}
            </Button>
            {bad && <p className={muted}>{t.notWell}</p>}
          </div>
        </>
      )}
    </>
  );
}

/** Which services stand still during the round, and whom to tell before it begins. */
function RoundServices({ guests }: { guests: readonly RoundGuest[] }) {
  const t = useT().services.hits;
  const services = useProject((s) => s.services);
  const stops = guests.filter((g) => g.how === 'stop').map((g) => g.id);
  const still = affected(services ?? [], stops);
  // A container cannot move while it runs.
  const moving = guests.filter((g) => g.how !== 'stop' && g.type === 'container').map((g) => g.id);
  const moment = (services ?? []).filter(
    (s) => s.guests.some((g) => moving.includes(g)) && !still.some((h) => h.service.id === s.id),
  );
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{t.title}</h3>
      <ServiceHits
        guests={stops}
        names={new Map(guests.map((g) => [g.id, g.name]))}
        fine={moment.length > 0 ? '' : t.fine}
      />
      {moment.length > 0 && (
        <p className="text-sm">{t.moment(moment.map((s) => s.name).join(', '))}</p>
      )}
    </div>
  );
}

/** The parts of the server it is the turn of. */
function ServerPart({
  round,
  config,
  server,
  onNext,
  onPlan,
  onSkip,
  back,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  server: ServerUpdates;
  onNext: () => void;
  onPlan: (round: UpdateRound) => void;
  onSkip: () => void;
  back: ReactNode;
}) {
  const { updates, maintenance: m } = useT().guided;
  const out = round.for === 'maintenance';
  const t = out ? { ...updates, parts: { ...updates.parts, update: m.work } } : updates;
  const parts = partsOf(config);
  const at = parts.indexOf(round.part);
  const stateOf = (p: RoundPart): StepState => {
    const d = parts.indexOf(p) - at;
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const props = { round, config, server, onNext };
  const where = { kind: 'updates' as const, node: server.node, host: server.host };
  return (
    <div
      data-guide={`updates-${server.node}-${round.part}`}
      className="flex scroll-mt-40 flex-col gap-3"
    >
      <Track steps={parts.map((p) => ({ label: t.parts[p], state: stateOf(p) }))} />
      <h4 className="text-sm font-semibold">{t.parts[round.part]}</h4>
      {round.part === 'empty' && <Empty {...props} {...where} onPlan={onPlan} />}
      {round.part === 'update' && (out ? <Work {...props} /> : <Update {...props} />)}
      {round.part === 'check' && <CheckServer {...props} />}
      {round.part === 'back' && <Back {...props} {...where} />}
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
        {back}
        {at === 0 && (
          <Button variant="ghost" onClick={onSkip}>
            {t.skip}
          </Button>
        )}
      </div>
    </div>
  );
}

type PartProps = {
  round: UpdateRound;
  config: ProjectConfig;
  server: ServerUpdates;
  onNext: () => void;
};

/** The server is empty: whatever has to be done on it, done by hand. */
function Work({ round, server, onNext }: PartProps) {
  const m = useT().guided.maintenance;
  const lines = round.still ? [m.stillText(round.still.join(', ')), ...m.workText.slice(1)] : [...m.workText]; // prettier-ignore
  return (
    <>
      <Texts lines={lines} />
      <Blocks blocks={[{ on: server.host, commands: 'poweroff' }]} />
      <Next label={m.done} onNext={onNext} quiet={false} />
    </>
  );
}

function Update({ config, server, onNext }: PartProps) {
  const t = useT().guided.updates;
  const u = server.updates;
  const restart = needsRestart(u);
  const jobs = useRunning();
  const { node, host } = server;
  const installed = wentThrough(jobs, 'update', node);
  // The server itself says it best.
  const told = installed
    ? /vmlinuz|\(\S+-pve\)/.test(jobs?.job?.output.split('\n').slice(-3).join() ?? '')
    : null;
  const wanted = told ?? restart;
  return (
    <>
      <Texts
        lines={[
          ...(u && u.total > 0 ? [t.update.waits(u.total, u.security)] : []),
          ...(partsOf(config).includes('empty') ? [] : [t.update.alone]),
          ...(jobs ? [t.update.app] : [t.update.keep, t.update.ask]),
        ]}
      />
      {u && u.packages.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t.update.list}</summary>
          <ul className="mt-2 columns-1 gap-6 font-mono text-xs sm:columns-2">
            {u.packages.map((p) => (
              <li key={p.name} className="break-all">
                {p.name} {p.to}
              </li>
            ))}
          </ul>
        </details>
      )}
      <RunStep kind="updates" step="update" node={node} host={host} primary>
        {jobs && <Texts lines={[t.update.keep, t.update.ask]} />}
        <Blocks blocks={[{ on: host, commands: UPDATE_COMMANDS }]} />
      </RunStep>
      <div>
        <p className="mb-2 text-sm">
          {wanted
            ? t.update.restartYes
            : wanted === false
              ? t.update.restartNo
              : t.update.restartMaybe}
        </p>
        {wanted !== false && (
          <RunStep kind="updates" step="restart" node={node} host={host} primary={installed}>
            <Commands text="reboot" />
          </RunStep>
        )}
      </div>
      <Next
        label={t.update.done}
        onNext={onNext}
        quiet={jobs !== null && !(installed && wanted === false)}
      />
    </>
  );
}

function CheckServer({ round, config, server, onNext }: PartProps) {
  const expert = useExpert();
  const t = useT().guided.updates;
  const locale = useLocale();
  const servers = useProject((s) => s.servers);
  const lines = afterUpdate(round, server.node, config, servers, locale);
  const bad = lines.some((l) => l.state === 'fail');
  // Reading comes first; a look of one's own counts too.
  const read = lines.some((l) => l.state === 'pass');
  return (
    <>
      <p className="text-sm">{t.check.text}</p>
      <div aria-live="polite">
        <CheckLines lines={lines} />
      </div>
      <ReadLine primary={!read} />
      <details className="text-sm" open={expert || undefined}>
        <summary className="cursor-pointer font-medium">{t.check.byHand}</summary>
        <Commands text={checkCommands(config)} />
      </details>
      {bad && <p className="text-sm font-medium text-red-700 dark:text-red-400">{t.check.wrong}</p>}
      <Next
        label={bad ? t.check.anyway : read ? t.check.done : t.check.looked}
        onNext={onNext}
        quiet={bad || !read}
      />
    </>
  );
}

function After({
  round,
  config,
  hostOf,
  back,
  onDone,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  hostOf: (node: number) => string;
  back: ReactNode;
  onDone: () => void;
}) {
  const { guided, engine } = useT();
  const t = guided.updates;
  const m = guided.maintenance;
  const out = round.for === 'maintenance';
  const record = useProject((s) => s.recordRoutine);
  const setRound = useProject((s) => s.setUpdateRound);
  const [who, setWho] = useState(recordedBy);
  const others = config.backup.solution.includes('pbs') || config.cluster.qdevice === 'available';
  const count = Object.keys(round.done).length;
  const finish = () => {
    rememberRecordedBy(who.trim());
    if (count > 0 && !out)
      record('operate.updates', localDay(), {
        title: engine.checklist['operate.updates'].title,
        who: who.trim(),
        note: t.finish.note(count, round.order.length),
      });
    setRound(undefined);
    onDone();
  };
  return (
    <>
      {partsOf(config).includes('empty') && count > 0 && (
        <>
          <p className="text-sm">{t.finish.read}</p>
          <ReadLine />
        </>
      )}
      <Noout
        kind="updates"
        config={config}
        node={round.order[0]!}
        host={hostOf(round.order[0]!)}
        off
      />
      <Texts
        lines={[
          ...(others && !out ? [t.finish.others] : []),
          ...(round.skipped.length > 0
            ? [t.finish.skipped(round.skipped.map(hostOf).join(', '))]
            : []),
          ...(out ? [m.finishText] : count > 0 ? [t.finish.text] : []),
        ]}
      />
      {!out && (
        <Field label={t.finish.who}>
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
      )}
      <Next label={out ? m.finish : t.finish.done} onNext={finish} />
      <div>{back}</div>
    </>
  );
}
