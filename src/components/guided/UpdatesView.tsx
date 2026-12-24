import { ArrowDown, Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  afterUpdate,
  backBlocks,
  beforeRound,
  checkCommands,
  currentServer,
  emptyBlocks,
  giveUpBlocks,
  needsRestart,
  nextPart,
  partsOf,
  serverUpdates,
  setNoout,
  skipServer,
  startRound,
  unsetNoout,
  UPDATE_COMMANDS,
  usesHa,
  type RoundPart,
  type ServerUpdates,
} from '../../engine/updateRound.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { recordedBy, rememberRecordedBy } from '../../lib/recordedBy.ts';
import { localDay } from '../../lib/routines.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { ProjectConfig, UpdateRound } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { GuidePart, Track } from '../ui/GuidePart.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';
import { WaitingUpdates } from '../operation/WaitingUpdates.tsx';
import { Blocks } from './Blocks.tsx';
import { GuideHeader } from './GuideHeader.tsx';
import { ReadAgain } from './ReadAgain.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const STEPS = ['before', 'servers', 'after'] as const;

/** Updates, one server after the other (engine/updateRound.ts). Its state is in the project. */
export function UpdatesView() {
  const t = useT().guided.updates;
  const round = useProject((s) => s.updateRound);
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
  const hostOf = (node: number) => list.find((s) => s.node === node)?.host ?? String(node);
  const at = !round ? 'before' : now === null ? 'after' : 'servers';
  const stateOf = (id: (typeof STEPS)[number]): StepState => {
    const d = STEPS.indexOf(id) - STEPS.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const finished = round ? Object.keys(round.done).length : 0;
  const progress = round && t.progress(finished, round.order.length);
  const next = () => {
    if (!round) return;
    const after = nextPart(round, config, new Date());
    setRound(after);
    const node = currentServer(after);
    goToGuide(node === null ? 'updates-after' : `updates-${node}-${after.part}`);
  };

  return (
    <div className="flex w-full max-w-5xl flex-col gap-6">
      <GuideHeader
        title={t.title}
        intro={partsOf(config).includes('empty') ? t.intro : t.introAlone}
      />
      <WaitingUpdates />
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
        <Before config={config} started={round !== undefined} />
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
              {state === 'now' && (
                <ServerPart
                  round={round}
                  config={config}
                  server={list.find((s) => s.node === node) ?? { node, host: hostOf(node), updates: null }} // prettier-ignore
                  onNext={next}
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
            onDone={() => (window.location.hash = toHash({ view: 'operation' }))}
          />
        )}
      </GuidePart>

      {round && at !== 'after' && <GiveUp round={round} config={config} />}
    </div>
  );
}

/** What the last read says about being short of one server, and the start. */
function Before({ config, started }: { config: ProjectConfig; started: boolean }) {
  const t = useT().guided.updates;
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
    );
  }, [edited, servers, change, asRuns, checklistState, backupServer, clock, locale]);
  const planned = useMemo(() => startRound(config, servers, new Date()), [config, servers]);
  const hosts = new Map(serverUpdates(config, servers).map((s) => [s.node, s.host]));
  const bad = lines.some((l) => l.state === 'fail');
  const noout = setNoout(config);
  const begin = () => {
    const round = startRound(config, servers, new Date());
    setRound(round);
    goToGuide(`updates-${round.order[0]}`);
  };
  return (
    <>
      <p className={muted}>{t.beforeText}</p>
      <CheckLines lines={lines} />
      <details className="text-sm" open={bad && !started ? true : undefined}>
        <summary className="cursor-pointer font-medium">{t.readAgain}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <ReadAgain />
        </div>
      </details>
      {noout && (
        <div>
          <p className="text-sm">{t.noout}</p>
          <Commands text={noout} />
        </div>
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
              {bad ? t.beginAnyway : t.begin}
            </Button>
            {bad && <p className={muted}>{t.notWell}</p>}
          </div>
        </>
      )}
    </>
  );
}

/** The parts of the server it is the turn of. */
function ServerPart({
  round,
  config,
  server,
  onNext,
  onSkip,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  server: ServerUpdates;
  onNext: () => void;
  onSkip: () => void;
}) {
  const t = useT().guided.updates;
  const parts = partsOf(config);
  const at = parts.indexOf(round.part);
  const stateOf = (p: RoundPart): StepState => {
    const d = parts.indexOf(p) - at;
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const props = { round, config, server, onNext };
  return (
    <div
      data-guide={`updates-${server.node}-${round.part}`}
      className="flex scroll-mt-40 flex-col gap-3"
    >
      <Track steps={parts.map((p) => ({ label: t.parts[p], state: stateOf(p) }))} />
      <h4 className="text-sm font-semibold">{t.parts[round.part]}</h4>
      {round.part === 'empty' && <Empty {...props} />}
      {round.part === 'update' && <Update {...props} />}
      {round.part === 'check' && <CheckServer {...props} />}
      {round.part === 'back' && <Back {...props} />}
      {at === 0 && (
        <div>
          <Button variant="ghost" onClick={onSkip}>
            {t.skip}
          </Button>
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

function Next({ label, onNext, quiet }: { label: string; onNext: () => void; quiet?: boolean }) {
  return (
    <div>
      <Button
        variant={quiet ? 'secondary' : 'primary'}
        icon={<Check className="h-4 w-4" aria-hidden />}
        onClick={onNext}
      >
        {label}
      </Button>
    </div>
  );
}

function Texts({ lines }: { lines: string[] }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}

function Empty({ round, config, server, onNext }: PartProps) {
  const t = useT().guided.updates;
  const mine = round.guests.filter((g) => g.node === server.host);
  const by = (how: (typeof mine)[number]['how']) => mine.filter((g) => g.how === how);
  const blocks = emptyBlocks(round, server.host, config);
  return (
    <>
      <Texts
        lines={[
          mine.length === 0 ? t.empty.none : t.empty.text(mine.length),
          ...(by('ha').length > 0 ? [t.empty.ha(by('ha').length)] : []),
          ...(by('move').length > 0 ? [t.empty.move(by('move').length)] : []),
          ...(mine.some((g) => g.how !== 'stop' && g.type === 'container')
            ? [t.empty.container]
            : []),
          ...(by('stop').length > 0
            ? [t.empty.stop(by('stop').map((g) => `${g.name} (${g.id})`).join(', '))] // prettier-ignore
            : []),
        ]}
      />
      <Blocks blocks={blocks} />
      {mine.length > 0 && (
        <div>
          <p className="text-sm">{t.empty.wait}</p>
          <Commands text={'qm list | grep running\npct list | grep running'} />
        </div>
      )}
      <Next label={t.empty.done} onNext={onNext} />
    </>
  );
}

function Update({ config, server, onNext }: PartProps) {
  const t = useT().guided.updates;
  const u = server.updates;
  const restart = needsRestart(u);
  return (
    <>
      <Texts
        lines={[
          ...(u && u.total > 0 ? [t.update.waits(u.total, u.security)] : []),
          ...(partsOf(config).includes('empty') ? [] : [t.update.alone]),
          t.update.keep,
          t.update.ask,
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
      <Blocks blocks={[{ on: server.host, commands: UPDATE_COMMANDS }]} />
      <div>
        <p className="text-sm">
          {restart
            ? t.update.restartYes
            : restart === false
              ? t.update.restartNo
              : t.update.restartMaybe}
        </p>
        {restart !== false && <Commands text="reboot" />}
      </div>
      <Next label={t.update.done} onNext={onNext} />
    </>
  );
}

function CheckServer({ round, config, server, onNext }: PartProps) {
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
      <ReadAgain />
      <details className="text-sm">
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

function Back({ round, config, server, onNext }: PartProps) {
  const t = useT().guided.updates;
  const mine = round.guests.filter((g) => g.node === server.host);
  const has = (how: (typeof mine)[number]['how']) => mine.some((g) => g.how === how);
  const lines = [
    ...(usesHa(round, config) ? [t.backText.ha] : []),
    ...(has('move') ? [t.backText.move] : []),
    ...(has('stop') ? [t.backText.stop] : []),
  ];
  return (
    <>
      <Texts lines={lines.length > 0 ? lines : [t.backText.none]} />
      <Blocks blocks={backBlocks(round, server.host, config)} />
      <Next label={t.backText.done} onNext={onNext} />
    </>
  );
}

function After({
  round,
  config,
  hostOf,
  onDone,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  hostOf: (node: number) => string;
  onDone: () => void;
}) {
  const { guided, engine } = useT();
  const t = guided.updates;
  const record = useProject((s) => s.recordRoutine);
  const setRound = useProject((s) => s.setUpdateRound);
  const [who, setWho] = useState(recordedBy);
  const noout = unsetNoout(config);
  const others = config.backup.solution.includes('pbs') || config.cluster.qdevice === 'available';
  const count = Object.keys(round.done).length;
  const finish = () => {
    rememberRecordedBy(who.trim());
    if (count > 0)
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
      {noout && (
        <div>
          <p className="text-sm">{t.finish.noout}</p>
          <Commands text={noout} />
        </div>
      )}
      <Texts
        lines={[
          ...(others ? [t.finish.others] : []),
          ...(round.skipped.length > 0
            ? [t.finish.skipped(round.skipped.map(hostOf).join(', '))]
            : []),
          ...(count > 0 ? [t.finish.text] : []),
        ]}
      />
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
      <Next label={t.finish.done} onNext={finish} />
    </>
  );
}

/** The way out in the middle: what is moved or switched has to go back first. */
function GiveUp({ round, config }: { round: UpdateRound; config: ProjectConfig }) {
  const t = useT().guided.updates.giveUp;
  const servers = useProject((s) => s.servers);
  const setRound = useProject((s) => s.setUpdateRound);
  const [open, setOpen] = useState(false);
  const blocks = giveUpBlocks(round, config, servers);
  if (!open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.title}
        </Button>
      </div>
    );
  return (
    <section className="flex flex-col gap-3 rounded-md border border-slate-300 p-4 dark:border-slate-700">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="text-sm">{blocks.length > 0 ? t.text : t.nothing}</p>
      <Blocks blocks={blocks} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setRound(undefined)}>{t.go}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t.keep}
        </Button>
      </div>
    </section>
  );
}
