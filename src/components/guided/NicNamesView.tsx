import { ArrowDown, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  afterRename,
  beforeRename,
  cardRows,
  keptCards,
  nameProblem,
  peersOf,
  renamesOf,
  startNicRound,
  type CardRow,
} from '../../engine/nicRename.ts';
import { NIC_SCRIPT, nicRenameScript, nicScriptBlock } from '../../engine/nicRenameScript.ts';
import {
  beforeRound,
  checkCommands,
  currentServer,
  nextPart,
  partsOf,
  serverUpdates,
  setNoout,
  skipServer,
  unsetNoout,
  UPDATE_COMMANDS,
  type RoundPart,
} from '../../engine/updateRound.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { NicRound, ProjectConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { inputClass } from '../ui/Field.tsx';
import { GuidePart, Track } from '../ui/GuidePart.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';
import { Blocks } from './Blocks.tsx';
import { GuideHeader } from './GuideHeader.tsx';
import { Back, Empty, GiveUp, Next, Texts, type PartProps } from './RoundParts.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const STEPS = ['before', 'servers', 'after'] as const;

/** New names for the network cards, one server after the other (engine/nicRename.ts). */
export function NicNamesView({ onBack }: { onBack: () => void }) {
  const T = useT();
  const t = T.guided.nics;
  const u = T.guided.updates;
  const round = useProject((s) => s.nicRound);
  const setRound = useProject((s) => s.setNicRound);
  const renamed = useProject((s) => s.cardsRenamed);
  const edited = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const config = useMemo(
    () => runningState({ config: edited, servers, change, asRuns }).config,
    [edited, servers, change, asRuns],
  );
  const rows = useMemo(() => cardRows(config, servers), [config, servers]);
  const hosts = new Map(serverUpdates(config, servers).map((s) => [s.node, s.host]));
  const hostOf = (node: number) => hosts.get(node) ?? String(node);
  const header = (
    <GuideHeader title={t.title} intro={t.intro} back={{ to: T.app.topBar.change, go: onBack }} />
  );
  if (!round && rows.length === 0)
    return (
      <div className="flex w-full flex-col gap-6">
        {header}
        <Banner tone="info" title={t.noRead}>
          <p>{t.onlyRunning}</p>
        </Banner>
        <ReadLine primary />
      </div>
    );
  if (!round && Object.keys(renamesOf(rows)).length === 0)
    return (
      <div className="flex w-full flex-col gap-6">
        {header}
        <Banner tone="success" title={t.nothing} />
        <Names rows={rows} onName={null} />
      </div>
    );

  const now = round ? currentServer(round) : null;
  const at = !round ? 'before' : now === null ? 'after' : 'servers';
  const stateOf = (id: (typeof STEPS)[number]): StepState => {
    const d = STEPS.indexOf(id) - STEPS.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const next = () => {
    if (!round || now === null) return;
    // From here on the names are those the server has.
    if (round.part === 'check') {
      const list = round.names[String(now)] ?? [];
      const read = servers[String(now)];
      // It went on although the server has its old names: then the design keeps them too.
      const old = read && Date.parse(read.collectedAt) > Date.parse(round.since) && read.nics.some((n) => n.name === list[0]?.from); // prettier-ignore
      if (!old) renamed(now, list);
    }
    const after = nextPart(round, config, new Date());
    setRound(after);
    const node = currentServer(after);
    goToGuide(node === null ? 'nics-after' : `nics-${node}-${after.part}`);
  };
  const progress = round && u.progress(Object.keys(round.done).length, round.order.length);
  return (
    <div className="flex w-full flex-col gap-6">
      {header}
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
                title: u.nowServer(hostOf(now!), t.parts[round!.part]),
                text: t.nowText[round!.part],
              }
            : t.now[at]
        }
        go={() => goToGuide(at === 'servers' ? `nics-${now}-${round!.part}` : `nics-${at}`)}
      />

      <GuidePart id="nics-before" label="1" title={t.steps.before} state={stateOf('before')}>
        <Before config={config} rows={rows} round={round} hostOf={hostOf} />
      </GuidePart>

      <GuidePart
        id="nics-servers"
        label="2"
        title={t.steps.servers}
        state={stateOf('servers')}
        {...(round ? {} : { locked: u.locked.servers })}
      >
        {round?.order.map((node, i) => {
          const skipped = round.skipped.includes(node);
          const done = round.done[String(node)] !== undefined;
          const state: StepState = done || skipped ? 'done' : node === now ? 'now' : 'later';
          return (
            <GuidePart
              key={node}
              id={`nics-${node}`}
              label={`2.${i + 1}`}
              title={hostOf(node)}
              state={skipped ? 'open' : state}
              startsOpen={state === 'now'}
              {...(state === 'later' ? { locked: u.locked.server } : {})}
              {...(skipped ? { note: u.skipped } : {})}
            >
              {state === 'now' && (
                <ServerPart
                  round={round}
                  config={config}
                  node={node}
                  host={hostOf(node)}
                  onNext={next}
                  onSkip={() => setRound(skipServer(round, config, new Date()))}
                />
              )}
            </GuidePart>
          );
        })}
      </GuidePart>

      <GuidePart
        id="nics-after"
        label="3"
        title={t.steps.after}
        state={stateOf('after')}
        {...(at === 'after' ? {} : { locked: u.locked.after })}
      >
        {round && at === 'after' && (
          <After
            round={round}
            config={config}
            hostOf={hostOf}
            onDone={() => {
              setRound(undefined);
              window.location.hash = toHash({ view: 'change' });
            }}
          />
        )}
      </GuidePart>

      {round && at !== 'after' && (
        <GiveUp round={round} config={config} text={t.giveUp} onGo={() => setRound(undefined)} />
      )}
    </div>
  );
}

/** Each network with its name, and what every server calls the card there now. */
function Names({
  rows,
  onName,
}: {
  rows: readonly CardRow[];
  /** null = only to look at. */
  onName: ((key: string, name: string) => void) | null;
}) {
  const t = useT().guided.nics;
  const nodes = [...new Map(rows.flatMap((r) => r.cards.map((c) => [c.node, c.host]))).entries()].sort((a, b) => a[0] - b[0]); // prettier-ignore
  const what = ({ use }: CardRow) =>
    use.kind === 'free' ? t.table.free : use.kind === 'bond' ? t.table.bond(use.name) : use.name;
  const head = 'py-1.5 pr-4 font-medium';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <th scope="col" className={head}>
              {t.table.network}
            </th>
            <th scope="col" className={head}>
              {t.table.name}
            </th>
            {nodes.map(([node, host]) => (
              <th key={node} scope="col" className={head}>
                {host}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const wrong = onName ? nameProblem(rows, r) : null;
            const id = `nic-${r.key.replace(/\W/g, '-')}`;
            return (
              <tr
                key={r.key}
                className="border-b border-slate-200 align-top last:border-0 dark:border-slate-800"
              >
                <th scope="row" className="py-2.5 pr-4 text-left font-normal">
                  {what(r)}
                </th>
                <td className="py-1.5 pr-4">
                  {onName ? (
                    <>
                      <input
                        aria-label={t.table.nameOf(what(r))}
                        aria-invalid={wrong ? true : undefined}
                        aria-describedby={wrong ? id : undefined}
                        value={r.name}
                        maxLength={15}
                        spellCheck={false}
                        onChange={(e) => onName(r.key, e.target.value.trim())}
                        className={`${inputClass} max-w-36 font-mono`}
                      />
                      {wrong && (
                        <p id={id} className="mt-1 max-w-56 text-xs text-red-700 dark:text-red-400">
                          {t.problems[wrong]}
                        </p>
                      )}
                    </>
                  ) : (
                    <span className="inline-block py-1 font-mono">{r.name}</span>
                  )}
                </td>
                {nodes.map(([node]) => {
                  const card = r.cards.find((c) => c.node === node);
                  const stays = card && (card.name === r.name || /^nic\d+$/.test(card.name));
                  return (
                    <td key={node} className="py-2.5 pr-4 font-mono">
                      {card?.name ?? '–'}
                      {stays && (
                        <span className="font-sans text-xs text-slate-600 dark:text-slate-400">
                          {' '}
                          ({t.table.stays})
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Before({
  config,
  rows: proposed,
  round,
  hostOf,
}: {
  config: ProjectConfig;
  rows: readonly CardRow[];
  round: NicRound | undefined;
  hostOf: (node: number) => string;
}) {
  const T = useT();
  const t = T.guided.nics;
  const u = T.guided.updates;
  const locale = useLocale();
  const clock = useNow();
  const setRound = useProject((s) => s.setNicRound);
  const edited = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const checklistState = useProject((s) => s.checklistState);
  const backupServer = useProject((s) => s.backupServer);
  const updating = useProject((s) => s.updateRound !== undefined);
  /** Typed in here, by what the cards are there for. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const lines = useMemo(() => {
    const now = Math.max(clock, ...Object.values(servers).map((f) => Date.parse(f.collectedAt) || 0)); // prettier-ignore
    const project = { config: edited, servers, change, asRuns, checklistState, backupServer };
    return [
      ...beforeRound(project, now, locale, false),
      ...beforeRename(config, servers, { updates: updating }, locale),
    ];
  }, [config, edited, servers, change, asRuns, checklistState, backupServer, updating, clock, locale]); // prettier-ignore
  if (round) return <p className={muted}>{u.running(Object.keys(round.done).length, round.order.length)}</p>; // prettier-ignore
  const rows = proposed.map((r) => ({ ...r, name: typed[r.key] ?? r.name }));
  const names = renamesOf(rows);
  const planned = startNicRound(config, servers, names, new Date());
  const kept = keptCards(rows);
  const all = [...new Set(rows.flatMap((r) => r.cards.map((c) => c.node)))].sort((a, b) => a - b);
  const same = all.filter((n) => !names[String(n)]);
  const bad = lines.some((l) => l.state === 'fail');
  const wrong = rows.some((r) => nameProblem(rows, r) !== null);
  const noout = setNoout(config);
  // Without these the tool cannot work at all.
  const impossible = beforeRename(config, servers, { updates: updating }, locale).some((l) => l.state === 'fail'); // prettier-ignore
  return (
    <>
      <Names rows={rows} onName={(key, name) => setTyped((was) => ({ ...was, [key]: name }))} />
      {kept.length > 0 && (
        <p className="text-sm">
          {t.kept(kept.map(({ card }) => `${card.name} (${card.host})`).join(', '))}
        </p>
      )}
      <CheckLines lines={lines} />
      <ReadLine primary={bad} />
      {noout && (
        <div>
          <p className="text-sm">{u.noout}</p>
          <Commands text={noout} />
        </div>
      )}
      <Texts
        lines={[
          ...(planned.order.length > 1 ? [t.order(planned.order.map(hostOf).join(', '))] : []),
          ...(same.length > 0 ? [t.same(same.map(hostOf).join(', '))] : []),
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={bad ? 'secondary' : 'primary'}
          icon={<ArrowDown className="h-4 w-4" aria-hidden />}
          disabled={wrong || impossible || planned.order.length === 0}
          onClick={() => {
            setRound(planned);
            goToGuide(`nics-${planned.order[0]}`);
          }}
        >
          {bad && !impossible ? u.beginAnyway : u.begin}
        </Button>
        {bad && <p className={muted}>{u.notWell}</p>}
      </div>
    </>
  );
}

type NicPartProps = Omit<PartProps, 'round'> & { round: NicRound; node: number };

function ServerPart({ onSkip, ...props }: NicPartProps & { onSkip: () => void }) {
  const T = useT();
  const t = T.guided.nics;
  const { round, config, node } = props;
  const parts = partsOf(config);
  const at = parts.indexOf(round.part);
  const stateOf = (p: RoundPart): StepState => {
    const d = parts.indexOf(p) - at;
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  return (
    <div data-guide={`nics-${node}-${round.part}`} className="flex scroll-mt-40 flex-col gap-3">
      <Track steps={parts.map((p) => ({ label: t.parts[p], state: stateOf(p) }))} />
      <h4 className="text-sm font-semibold">{t.parts[round.part]}</h4>
      {round.part === 'empty' && <Empty {...props} />}
      {round.part === 'update' && <Rename {...props} />}
      {round.part === 'check' && <CheckServer {...props} />}
      {round.part === 'back' && <Back {...props} />}
      {at === 0 && (
        <div>
          <Button variant="ghost" onClick={onSkip}>
            {T.guided.updates.skip}
          </Button>
        </div>
      )}
    </div>
  );
}

const run = (arg: string) => `bash /root/${NIC_SCRIPT} ${arg}`;

function Rename({ round, config, node, host, onNext }: NicPartProps) {
  const T = useT();
  const t = T.guided.nics.rename;
  const locale = useLocale();
  const servers = useProject((s) => s.servers);
  const renames = round.names[String(node)] ?? [];
  const peers = peersOf(node, servers);
  const waiting = serverUpdates(config, servers).find((s) => s.node === node)?.updates?.total ?? 0;
  const block = nicScriptBlock(nicRenameScript(host, renames, peers, locale));
  return (
    <>
      <ul className="font-mono text-sm">
        {renames.map((r) => (
          <li key={r.from}>
            {r.from} → {r.to}
          </li>
        ))}
      </ul>
      {!partsOf(config).includes('empty') && <p className="text-sm">{t.alone}</p>}
      {waiting > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t.updates(waiting)}</summary>
          <div className="mt-2">
            <Blocks blocks={[{ on: host, commands: UPDATE_COMMANDS }]} />
          </div>
        </details>
      )}
      <CodeBlock
        title={`${t.scriptTitle}: ${host}`}
        description={t.script}
        code={block}
        filename={`${host}-${NIC_SCRIPT}`}
        foldable
      />
      <div>
        <p className="text-sm">{t.look}</p>
        <Blocks blocks={[{ on: host, commands: run('--apply') }]} />
      </div>
      <Banner tone="warning" title={t.dont} />
      <div>
        <p className="text-sm">{t.restart}</p>
        <Commands text="reboot" />
        <p className={`mt-1 ${muted}`}>{peers.length > 0 ? t.net : t.noPeers}</p>
      </div>
      <Undo />
      <Next label={t.done} onNext={onNext} />
    </>
  );
}

function Undo() {
  const t = useT().guided.nics.rename;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">{t.undoTitle}</summary>
      <p className="mt-2">{t.undo}</p>
      <Commands text={run('--undo')} />
    </details>
  );
}

function CheckServer({ round, config, node, onNext }: NicPartProps) {
  const t = useT().guided.updates;
  const locale = useLocale();
  const servers = useProject((s) => s.servers);
  const lines = afterRename(round, node, config, servers, locale);
  const bad = lines.some((l) => l.state === 'fail');
  const read = lines.some((l) => l.state === 'pass');
  return (
    <>
      <p className="text-sm">{t.check.text}</p>
      <div aria-live="polite">
        <CheckLines lines={lines} />
      </div>
      <ReadLine primary={!read} />
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">{t.check.byHand}</summary>
        <Commands text={`ip -br link\nbridge link\n${checkCommands(config)}`} />
      </details>
      <Undo />
      {bad && (
        <p className="flex items-center gap-2 text-sm font-medium text-red-700 dark:text-red-400">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
          {t.check.wrong}
        </p>
      )}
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
  onDone,
}: {
  round: NicRound;
  config: ProjectConfig;
  hostOf: (node: number) => string;
  onDone: () => void;
}) {
  const T = useT();
  const t = T.guided.nics.finish;
  const noout = unsetNoout(config);
  const done = round.order.filter((n) => round.done[String(n)]);
  return (
    <>
      {noout && (
        <div>
          <p className="text-sm">{T.guided.updates.finish.noout}</p>
          <Commands text={noout} />
        </div>
      )}
      <Texts
        lines={[
          ...(done.length > 0 ? [t.text] : []),
          ...(round.skipped.length > 0 ? [t.skipped(round.skipped.map(hostOf).join(', '))] : []),
        ]}
      />
      {done.length > 0 && (
        <>
          <p className="text-sm">{t.tidy}</p>
          <Blocks blocks={done.map((n) => ({ on: hostOf(n), commands: run('--done') }))} />
        </>
      )}
      <Next label={t.done} onNext={onDone} />
    </>
  );
}
