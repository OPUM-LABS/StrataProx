// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { ArrowDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  offBefore,
  changeStepFor,
  afterUpdate,
  guestsBackHome,
  beforeRound,
  checkCommands,
  currentServer,
  isUpToDate,
  needless,
  needsRestart,
  nextPart,
  nooutSet,
  partBefore,
  partsOf,
  seenRunning,
  serverDone,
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
import { goneSince } from '../../engine/serverState.ts';
import { serverAddress } from '../../engine/roundScript.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import { toHash, openPage } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import { runningState } from '../../lib/operation.ts';
import { recordedBy, rememberRecordedBy } from '../../lib/recordedBy.ts';
import { useNotice } from '../../store/notice.ts';
import { localDay } from '../../lib/routines.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { RoundJob, RoundStep } from '../../lib/serviceTypes.ts';
import type { ProjectConfig, UpdateRound } from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useFailedRead, useNow } from '../operation/useOperation.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { useReading } from '../service/useReading.ts';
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
const PART_OF: Partial<Record<RoundStep | 'check', RoundPart>> = {
  ...{ empty: 'empty', update: 'update', restart: 'update', check: 'check', back: 'back' },
  'noout-off': 'back',
};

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
  const giveUp = useProject((s) => s.giveUpRound);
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
  /** The server somebody works on has answered since it was switched off. */
  const isBackOn = round?.away !== undefined && (servers[String(now)]?.collectedAt ?? '') > goneSince(round); // prettier-ignore
  const t = {
    ...u,
    ...(out
      ? {
          ...{ intro: m.intro, introAlone: m.intro, guide: m.guide },
          parts: { ...u.parts, update: m.work },
          steps: { ...u.steps, servers: m.server },
          now: { before: { ...u.now.before, text: m.beforeNow }, after: m.after },
          locked: { ...u.locked, servers: m.locked.servers, after: m.locked.after },
          nowText: {
            ...u.nowText,
            update: round?.away ? (isBackOn ? m.now.on : m.now.off) : round?.still ? m.now.full : m.now.text, // prettier-ignore
            back: m.now.back,
          },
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

  /** The server StrataProx has just updated and read: when it is well, nobody has to say so. */
  const [fresh, setFresh] = useState<number | null>(null);
  /** The part of the round a step is all of. */
  const isPart = (job: RoundJob) =>
    job.kind === 'updates' && job.server === now && round?.part === PART_OF[job.step];
  const jobs = useRoundJob(
    ['updates'],
    (job) => {
      if (job.kind === 'updates' && job.step === 'server') {
        if (!round || job.server !== now) return;
        const after = serverDone(round, config, new Date());
        setRound(after);
        const node = currentServer(after);
        return goToGuide(node === null ? 'updates-after' : `updates-${node}-${after.part}`);
      }
      // Only its read is of use: that Ceph is as before.
      if (job.step === 'noout-off') return;
      // From now on it is off, and StrataProx asks until it is back.
      if (job.step === 'off') return void (round && !round.away && setRound({ ...round, away: job.startedAt })); // prettier-ignore
      if (!isPart(job)) return;
      if (job.step !== 'restart' && job.step !== 'update') return next();
      // What is read from its restart on is about the updated server.
      setFresh(job.read ? job.server : null);
      next(new Date(job.startedAt));
    },
    (job) => job.step === 'noout-off' || (job.step === 'off' && job.server === now) || ((job.step === 'empty' || job.step === 'back') && isPart(job)), // prettier-ignore
    (job) => {
      const part = job.at && PART_OF[job.at];
      if (!round || job.kind !== 'updates' || job.server !== now || !part) return;
      // Never back: what somebody has done by hand meanwhile stays done.
      const parts = partsOf(config);
      if (parts.indexOf(part) > parts.indexOf(round.part))
        setRound({ ...round, part, since: job.startedAt, ...(part === 'check' && { checkSince: job.startedAt }) }); // prettier-ignore
    },
  );
  /** At one press: the server is the step, not the part of it. */
  const wholeNow = (host: string) => {
    const { job } = jobs;
    if (job?.step === 'server' && job.server === now && job.result === null)
      return { title: run.doing.server(host), text: run.goOn };
    const begun = round!.part !== partsOf(config)[0];
    return { title: begun ? run.goOnWith(host) : run.do.server(host), text: u.whole.short };
  };
  const spare = round && !out ? needless(round, config, servers) : [];
  const current = list.every((s) => s.updates && isUpToDate(s));
  /** Somebody wants to go through them although nothing waits. */
  const [anyway, setAnyway] = useState(false);
  const readAt = Object.values(servers).map((f) => f.collectedAt).sort().at(-1) ?? ''; // prettier-ignore
  /** The last attempt to read failed: what waits is not known. */
  const failed = useFailedRead(readAt) !== undefined;
  const nothing = !round && !out && current && !anyway;
  const before = round && partBefore(round, config);
  const back = () => {
    if (!round) return;
    setFresh(null);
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
        {nothing && (
          <Banner
            tone={failed ? 'warning' : 'success'}
            title={failed ? t.nothing.unsure : t.nothing.title}
          >
            <p>{failed ? t.nothing.unsureText : t.nothing.text}</p>
            <Button className="mt-2" onClick={() => setAnyway(true)}>
              {t.nothing.anyway}
            </Button>
          </Banner>
        )}
        {!round && <NooutLeft config={config} />}
        {round && spare.length > 0 && jobs.job?.result !== null && (
          <Banner tone="info" title={t.rest.title(spare.map(hostOf).join(', '))}>
            <p>{t.rest.text}</p>
            <Button
              className="mt-2"
              onClick={() => setRound({ ...round, skipped: [...round.skipped, ...spare] })}
            >
              {t.rest.leaveOut}
            </Button>
          </Banner>
        )}
        {nothing ? null : (
          <>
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
                  ? canDeploy && !out
                    ? wholeNow(hostOf(now!))
                    : {
                        title: t.nowServer(hostOf(now!), t.parts[round!.part]),
                        text: t.nowText[round!.part],
                      }
                  : t.now[at]
              }
              go={() =>
                goToGuide(at === 'servers' ? `updates-${now}-${round!.part}` : `updates-${at}`)
              }
            />

            <GuidePart
              id="updates-before"
              label="1"
              title={t.steps.before}
              state={stateOf('before')}
            >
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
                        fresh={fresh === node}
                        onNext={(still = stillOn(jobs, node)) => {
                          setFresh(null);
                          next(new Date(), still);
                        }}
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
              <GiveUp kind="updates" hostOf={hostOf} round={round} config={config} onGo={giveUp} />
            )}
          </>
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
  const round = useProject((s) => s.updateRound);
  const guests = useProject((s) => s.guests);
  const lines = useMemo(() => {
    const now = Math.max(clock, ...Object.values(servers).map((f) => Date.parse(f.collectedAt) || 0)); // prettier-ignore
    return beforeRound(
      { config: edited, servers, change, asRuns, checklistState, backupServer, updateRound: round, guests }, // prettier-ignore
      now,
      locale,
      only === undefined,
      only,
    );
  }, [
    edited,
    servers,
    change,
    asRuns,
    checklistState,
    backupServer,
    round,
    guests,
    clock,
    locale,
    only,
  ]);
  const start = useCallback(
    () =>
      only === undefined
        ? startRound(config, servers, new Date(), guests)
        : startMaintenance(config, servers, only, new Date(), guests),
    [config, servers, only, guests],
  );
  const planned = useMemo(() => start(), [start]);
  const hosts = new Map(serverUpdates(config, servers).map((s) => [s.node, s.host]));
  const bad = lines.some((l) => l.state === 'fail');
  const away = offBefore(config, servers, only).length > 0;
  const first = planned.order[0];
  /** StrataProx reads through a server of this round: while that is away it knows nothing. */
  const { cluster } = useReading('state');
  const at = cluster?.address.replace(/:\d+$/, '');
  const node = planned.order.find(
    (n) => at !== undefined && serverAddress(config, servers, n) === at,
  );
  const through = node === undefined ? '' : (hosts.get(node) ?? '');
  const begin = () => {
    const round = start();
    setRound(round);
    goToGuide(`updates-${round.order[0]}`);
  };
  return (
    <>
      <p className={muted}>{only === undefined ? t.beforeText : m.beforeText}</p>
      <CheckLines lines={lines} />
      {through !== '' && <p className="text-sm">{m.through(through)}</p>}
      <ReadLine primary={bad && !started} />
      {!started && (
        <RoundServices
          guests={planned.guests.filter((g) => planned.order.some((n) => hosts.get(n) === g.node))}
        />
      )}
      {first !== undefined && (!canDeploy || only !== undefined) && (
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
              disabled={away}
            >
              {bad && !away ? t.beginAnyway : only === undefined ? t.begin : m.begin}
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
  fresh,
  onNext,
  onPlan,
  onSkip,
  back,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  server: ServerUpdates;
  /** Read by StrataProx itself right after its updates. */
  fresh: boolean;
  onNext: (still?: string[]) => void;
  onPlan: (round: UpdateRound) => void;
  onSkip: () => void;
  back: ReactNode;
}) {
  const { updates, maintenance: m } = useT().guided;
  const out = round.for === 'maintenance';
  const t = out ? { ...updates, parts: { ...updates.parts, update: m.work } } : updates;
  const parts = partsOf(config);
  const jobs = useRunning();
  // While StrataProx does all of it, the round itself waits where it began.
  const busy = jobs?.job?.step === 'server' && jobs.job.server === server.node && jobs.job.result === null ? jobs.job.at : undefined; // prettier-ignore
  const at = Math.max(parts.indexOf(round.part), parts.indexOf((busy && PART_OF[busy]) ?? round.part)); // prettier-ignore
  const stateOf = (p: RoundPart): StepState => {
    const d = parts.indexOf(p) - at;
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const props = { round, config, server, onNext: () => onNext() };
  const where = { kind: 'updates' as const, node: server.node, host: server.host };
  const part = (
    <>
      {round.part === 'empty' && <Empty {...props} {...where} onNext={onNext} onPlan={onPlan} />}
      {round.part === 'update' && (out ? <Work {...props} /> : <Update {...props} />)}
      {round.part === 'check' && <CheckServer {...props} fresh={fresh} />}
      {round.part === 'back' && <Back {...props} {...where} />}
    </>
  );
  return (
    <div
      data-guide={`updates-${server.node}-${round.part}`}
      className="flex scroll-mt-40 flex-col gap-3"
    >
      <Track steps={parts.map((p) => ({ label: t.parts[p], state: stateOf(p) }))} />
      {jobs && !out ? (
        <Whole round={round} config={config} server={server}>
          <h4 className="text-sm font-semibold">{t.parts[round.part]}</h4>
          {part}
        </Whole>
      ) : (
        <>
          <h4 className="text-sm font-semibold">{t.parts[round.part]}</h4>
          {part}
        </>
      )}
      {/* Not while StrataProx is at it: there is no way back in the middle. */}
      {!busy && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          {back}
          {at === 0 && (
            <Button variant="ghost" onClick={onSkip}>
              {t.skip}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

type PartProps = {
  round: UpdateRound;
  config: ProjectConfig;
  server: ServerUpdates;
  onNext: () => void;
};

/** All of a server at one press, and each step of it for whoever wants to go slowly. */
function Whole({
  round,
  config,
  server: { node, host, updates: u },
  children,
}: Pick<PartProps, 'round' | 'config' | 'server'> & { children: ReactNode }) {
  const { updates: t, run } = useT().guided;
  const jobs = useRunning();
  const alone = !partsOf(config).includes('empty');
  const begun = round.part !== partsOf(config)[0];
  const mine = round.guests.filter((g) => g.node === host);
  const off = mine.filter((g) => g.how === 'stop').map((g) => `${g.name} (${g.id})`);
  /** Containers do not move while they run: whoever works with them notices it. */
  const again = mine.filter((g) => g.how !== 'stop' && g.type === 'container').map((g) => `${g.name} (${g.id})`); // prettier-ignore
  const { job } = jobs!;
  const mineNow = job?.step === 'server' && job.server === node;
  const stopped = mineNow && job.result !== null;
  const runs = mineNow && job.result === null;
  return (
    <>
      {!runs && (
        <Texts
          lines={[
            ...(u && u.total > 0 ? [t.update.waits(u.total, u.security)] : []),
            ...(alone || begun
              ? []
              : [mine.length === 0 ? t.empty.none : t.empty.text(mine.length)]),
            stopped ? t.whole.stopped : alone ? t.whole.alone : t.whole.text,
          ]}
        />
      )}
      <RunStep
        kind="updates"
        step="server"
        node={node}
        host={host}
        primary
        label={begun ? run.goOnWith(host) : undefined}
        confirm={
          begun
            ? undefined
            : alone
              ? t.whole.confirmAlone
              : off.length + again.length > 0
                ? [off.length > 0 && t.whole.confirm(off.join(', ')), again.length > 0 && t.whole.restarts(again.join(', ')), t.whole.goOn].filter(Boolean).join('\n\n') // prettier-ignore
                : undefined
        }
        byHand={run.stepwise}
        opens={stopped}
      >
        {children}
      </RunStep>
    </>
  );
}

/** Ceph is still told to leave its data alone, and no round is open any more. */
function NooutLeft({ config }: { config: ProjectConfig }) {
  const servers = useProject((s) => s.servers);
  const first = serverUpdates(config, servers)[0];
  if (!first || !nooutSet(servers)) return null;
  return <Noout kind="updates" config={config} node={first.node} host={first.host} off />;
}

/** The server is empty: whatever has to be done on it, done by hand. */
function Work({ round, config, server, onNext }: PartProps) {
  const m = useT().guided.maintenance;
  const servers = useProject((s) => s.servers);
  // A read made since then knows better than what was said on the way here.
  const now = seenRunning(round, server.host, config, servers);
  const still = now ?? round.still ?? [];
  const dates = useDateLocale();
  const time = (iso: string) => new Date(iso).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }); // prettier-ignore
  const read = servers[String(server.node)]?.collectedAt ?? '';
  const back = round.away !== undefined && read > goneSince(round);
  return (
    <>
      <div role="status">
        {round.away && (
          <CheckLines
            lines={[
              back
                ? { state: 'pass', text: m.isBack(server.host, time(read)) }
                : { state: 'unknown', text: m.isOff(server.host, time(round.away)) },
            ]}
          />
        )}
      </div>
      {still.length > 0 && <Banner tone="error" title={m.stillText(still.join(', '))} />}
      {!back && <Texts lines={m.workText.slice(round.away ? 2 : still.length > 0 ? 1 : 0)} />}
      {!round.away && (
        <RunStep kind="updates" step="off" node={server.node} host={server.host}>
          <Blocks blocks={[{ on: server.host, commands: 'poweroff' }]} />
        </RunStep>
      )}
      <Next label={m.done} onNext={onNext} quiet={round.away !== undefined && !back} />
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
  const wanted = (installed ? jobs?.job?.restart : undefined) ?? restart;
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
        label={wanted === false ? t.update.doneNoRestart : t.update.done}
        onNext={onNext}
        quiet={jobs !== null}
      />
    </>
  );
}

function CheckServer({ round, config, server, fresh, onNext }: PartProps & { fresh: boolean }) {
  const expert = useExpert();
  const t = useT().guided.updates;
  const locale = useLocale();
  const servers = useProject((s) => s.servers);
  const lines = afterUpdate(round, server.node, config, servers, locale);
  const bad = lines.some((l) => l.state === 'fail');
  // Reading comes first; a look of one's own counts too.
  const read = lines.some((l) => l.state === 'pass');
  // StrataProx has updated and read it, and all is well: there is nothing for anybody to say.
  const goesOn = fresh && lines.length > 0 && lines.every((l) => l.state === 'pass');
  const go = useRef(onNext);
  useEffect(() => {
    go.current = onNext;
  });
  useEffect(() => {
    if (goesOn) go.current();
  }, [goesOn]);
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
  const say = useNotice((s) => s.say);
  const [who, setWho] = useState(recordedBy);
  const pbs = config.backup.solution.includes('pbs');
  const third = config.cluster.qdevice === 'available';
  const others = pbs || third;
  const count = Object.keys(round.done).length;
  const servers = useProject((s) => s.servers);
  const home = useMemo(() => guestsBackHome(round, config, servers), [round, config, servers]);
  /** As last read: Ceph still leaves its data where it is. */
  const still = out && nooutSet(servers);
  const [did, setDid, didSaved] = useDraft(`maintenance ${round.startedAt}`);
  const finish = () => {
    if (still && !window.confirm(m.nooutStill)) return;
    if (home && home.away.length > 0 && !window.confirm(t.finish.sure(home.away.join(', ')))) return; // prettier-ignore
    rememberRecordedBy(who.trim());
    if (count > 0 && !out)
      record('operate.updates', localDay(), {
        title: engine.checklist['operate.updates'].title,
        who: who.trim(),
        note: t.finish.note(count, round.order.length),
      });
    if (out) {
      const title = m.finished(hostOf(round.order[0]!));
      record('maintenance', localDay(), {
        title,
        who: who.trim() || recordedBy(),
        note: did.trim(),
      });
      didSaved();
      say(title);
    }
    // Finished with guests elsewhere: that is remembered, as when it is given up.
    if (out && home && home.away.length > 0) projectStore.getState().giveUpRound();
    else setRound(undefined);
    // It was a step of the change: there it goes on, and there the next server waits.
    if (out && changeStepFor(projectStore.getState(), round.order[0]!, 'en')) return void (window.location.hash = toHash({ view: 'change' })); // prettier-ignore
    onDone();
  };
  return (
    <>
      {partsOf(config).includes('empty') && count > 0 && (
        <>
          {home ? (
            <CheckLines
              lines={[
                home.away.length === 0
                  ? { state: 'pass', text: t.finish.home(home.back) }
                  : { state: 'fail', text: t.finish.notHome(home.away.join(', ')) },
              ]}
            />
          ) : (
            <p className="text-sm">{t.finish.read}</p>
          )}
          {home && home.guests.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {home.guests.map((g) => (
                <li key={g.id}>
                  <a
                    href={toHash({ view: 'trouble', guest: g.id })}
                    className="text-accent-700 underline underline-offset-2 dark:text-accent-400"
                  >
                    {t.finish.start(g.name || String(g.id))}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <ReadLine primary={!home} />
        </>
      )}
      {/* With each server, StrataProx has taken it back itself. */}
      {canDeploy && !out ? (
        <NooutLeft config={config} />
      ) : (
        <Noout
          kind="updates"
          config={config}
          node={round.order[0]!}
          host={hostOf(round.order[0]!)}
          off
        />
      )}
      <Texts
        lines={[
          ...(others && !out ? [t.finish.others(pbs, third)] : []),
          ...(round.skipped.length > 0
            ? [t.finish.skipped(round.skipped.map(hostOf).join(', '))]
            : []),
          ...(out
            ? [home?.away.length === 0 ? m.finishSeen : m.finishText]
            : count > 0
              ? [t.finish.text]
              : []),
        ]}
      />
      {out && (
        <Field label={m.did} hint={m.didHint}>
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              value={did}
              maxLength={300}
              onChange={(e) => setDid(e.target.value)}
              className={`${inputClass} max-w-xl`}
            />
          )}
        </Field>
      )}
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
