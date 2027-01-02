// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useReallyDone } from '../operation/useReallyDone.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useAccess } from '../../store/access.ts';
import { customerNameOf } from '../../lib/paperCustomer.ts';
import { fileFor } from '../../engine/scriptFor.ts';
import { fileSlug } from '../../lib/fileSlug.ts';
import { reachedByOthers } from '../../engine/serverLoss.ts';
import { offNow } from '../../engine/serverState.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { useGuestCover } from '../operation/useGuestCover.ts';
import {
  Wrench,
  ArrowRight,
  CalendarClock,
  ChevronRight,
  CircleAlert,
  ListChecks,
  TerminalSquare,
} from 'lucide-react';
import { useMemo, useContext, type ReactNode } from 'react';
import { FILED } from '../../lib/handover.ts';
import { isHandedOver } from '../../lib/inUse.ts';
import { StepsLocked } from './stepsLocked.ts';
import { isDone, type PlanEmbed, type PlanStep } from '../../engine/deploymentPlan.ts';
import { useExpert } from '../../lib/expert.ts';
import type { SetupScript } from '../../engine/setupScript.ts';
import { againstDisk } from '../../engine/diskRoles.ts';
import { blanksIn, fillBlanks, valuesOf, type Blank } from '../../lib/blanks.ts';
import { useBlanks } from '../../store/blanks.ts';
import { Blanks } from './Blanks.tsx';
import { EraseCommands } from './EraseCommands.tsx';
import { useLocale, useT } from '../../i18n/index.ts';
import { keepInView, setFolded } from '../../lib/sections.ts';
import { signedInAs } from '../../lib/recordedBy.ts';
import { localDay } from '../../lib/routines.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { StepCommands } from '../ui/StepCommands.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { StepText } from '../ui/StepText.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';

/** Commands longer than this fold to a header like a file. */
const MAX_INLINE_LINES = 12;

/** Ordered, tickable steps of one plan stage, each in a frame with the files it needs. */
export function PlanSteps({
  steps,
  level = 2,
  now,
  logged = false,
  none = true,
  against = {},
}: {
  steps: PlanStep[];
  level?: 2 | 3;
  /**
   * Steps that must keep their order: the key of the one whose turn it is, null = of none here.
   * Those after it are folded, to read ahead, and cannot be ticked yet.
   */
  now?: string | null;
  /** Tasks of the page “Operation”: who did them, and when, is kept in its log. */
  logged?: boolean;
  /** Says so when there are none. */
  none?: boolean;
  /** What the servers say against a step that is ticked, by its key. */
  against?: Record<string, string>;
}) {
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const record = useProject((s) => s.recordRoutine);
  const reallyDone = useReallyDone();
  const toggle = (step: PlanStep, done: boolean) => {
    if (logged && done && !reallyDone(step.id)) return;
    if (logged)
      record(step.key, done ? localDay() : null, { title: step.title, who: signedInAs() });
    // Taken back, a read may still tick it.
    if (!logged || !done) setStep(step.key, done);
  };
  const t = useT();
  if (steps.length === 0 && !none) return null;
  if (steps.length === 0)
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.output.view.nothingToDo}</p>
    );
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, i) => (
        <PlanStepItem
          key={step.key}
          n={steps.length > 1 ? i + 1 : null}
          step={step}
          level={level}
          done={isDone(state, step.key)}
          turn={now === undefined ? undefined : step.key === now ? 'now' : 'later'}
          against={against[step.key]}
          onToggle={(v) => toggle(step, v)}
        />
      ))}
    </ol>
  );
}

function PlanStepItem({
  n,
  step,
  level,
  done,
  turn,
  against,
  onToggle,
}: {
  /** Position in the list; null for a step on its own. */
  n: number | null;
  step: PlanStep;
  level: 2 | 3;
  done: boolean;
  /** Only where the steps keep their order. */
  turn: 'now' | 'later' | undefined;
  against: string | undefined;
  onToggle: (done: boolean) => void;
}) {
  const t = useT();
  const id = `plan-${step.key}`;
  /** Written switched off, and on since: whoever takes over reads this step first (round 32). */
  const nowOn = useProject(
    (s) =>
      step.id === 'security.firewall' &&
      (s.checklistState['operate.firewall-on'] === true ||
        Object.values(s.servers).some((f) => f.firewall?.on)),
  );
  const later = turn === 'later' && !done;
  // What a script did stays a record; what a person ticked, that person can take back.
  const handedOver = useProject(isHandedOver);
  const locked = useContext(StepsLocked) && done && (step.kind !== 'hand' || handedOver);
  return (
    <li>
      <FormSection
        id={id}
        title={n === null ? step.title : `${n}. ${step.title}`}
        level={level}
        done={done && !against}
        startsFolded={(done && !against) || later}
        description={<StepText text={step.detail} />}
        lead={
          <input
            type="checkbox"
            checked={done}
            disabled={later || locked}
            title={later ? t.output.view.notYet : locked ? t.output.view.ended.record : undefined}
            aria-label={t.output.view.doneLabel(step.title)}
            onChange={(e) => {
              const { checked } = e.target;
              keepInView(e.target.closest<HTMLElement>('[data-section]')!, () => {
                // Ticked, the step folds; unticked, it opens.
                setFolded([id], null);
                onToggle(checked);
              });
            }}
            className="h-5 w-5 shrink-0 cursor-pointer accent-accent-500 disabled:cursor-not-allowed disabled:opacity-70"
          />
        }
        aside={
          turn && !done ? (
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-medium ${turn === 'now' ? 'bg-accent-500 text-slate-950' : 'bg-slate-500/10 text-slate-800 dark:text-slate-300'}`}
            >
              {turn === 'later' && step.id === FILED
                ? t.output.view.filedLater
                : t.output.view.turn[turn]}
            </span>
          ) : (
            step.every && (
              <span className="inline-flex items-center gap-1 rounded bg-slate-500/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 dark:text-slate-300">
                <CalendarClock className="h-3 w-3" aria-hidden />
                {t.output.view.every[step.every]}
              </span>
            )
          )
        }
      >
        {done && against && (
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{against}</p>
        )}
        {nowOn && <p className="text-sm font-medium">{t.output.view.firewallSince}</p>}
        <StepBody step={step} />
      </FormSection>
    </li>
  );
}

/** Commands, files and views of a step. */
export function StepBody({ step: given }: { step: PlanStep }) {
  const t = useT();
  const locale = useLocale();
  const { activeId } = useLibraryIndex();
  const whose = customerNameOf(activeId, useAccess());
  const change = useProject((s) => s.change?.startedAt ?? '');
  const values = useBlanks((s) => s.given);
  // The steps of a repair are about one and the same disk.
  const scope = `${change} ${given.id.startsWith('change.repair.') ? 'repair' : given.id}`;
  const blanks = given.id.startsWith('change.') && given.commands ? blanksIn(given.commands) : [];
  const tooMany = (b: Blank) =>
    b === 'CEPH-DISK' &&
    (given.disksPlanned ?? 0) > 0 &&
    (valuesOf(b, values[`${scope} ${b}`] ?? '', given.keep)?.length ?? 0) > given.disksPlanned!;
  /** A disk that cannot be the one never gets into a command. */
  const isWrong = (b: Blank) =>
    given.diskRules !== undefined &&
    againstDisk(b, values[`${scope} ${b}`] ?? '', given.diskRules, Object.fromEntries(blanks.map((x) => [x, values[`${scope} ${x}`] ?? ''])), locale) !== ''; // prettier-ignore
  const step =
    blanks.length === 0
      ? given
      : {
          ...given,
          commands: fillBlanks(
            given.commands!,
            // More disks than are missing: one of them is another's, and nobody here can tell which.
            Object.fromEntries(
              blanks.map((b) => [
                b,
                tooMany(b) || isWrong(b) ? '' : (values[`${scope} ${b}`] ?? ''),
              ]),
            ),
            given.keep,
          ),
        };
  const commandLines = step.commands?.split('\n').length ?? 0;
  return (
    <>
      {blanks.length > 0 && (
        <Blanks
          of={blanks}
          scope={scope}
          keep={given.keep ?? []}
          rules={given.diskRules}
          listed={given.disks ?? []}
          planned={given.disksPlanned ?? 0}
        />
      )}
      {step.maintenance !== undefined && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            icon={<Wrench className="h-4 w-4" aria-hidden />}
            onClick={() => (window.location.hash = toHash({ view: 'maintenance', node: step.maintenance! }))} // prettier-ignore
          >
            {t.output.view.byRoundGo}
          </Button>
          <p className="min-w-0 flex-1 text-sm">{t.output.view.byRound}</p>
        </div>
      )}
      {step.commands &&
        (step.listing || step.maintenance !== undefined || commandLines > MAX_INLINE_LINES ? (
          <CodeBlock
            foldable
            title={step.listing?.title ?? t.output.view.commands}
            code={step.commands}
            // Commands for several servers, one after the other, with looks between them: no script.
            filename={step.listing?.download ?? `${[whose && fileSlug(whose), step.id.replace(/\./g, '-')].filter(Boolean).join('-')}.txt`} // prettier-ignore
            saved={step.listing ? fileFor('.txt', step.commands ?? '', whose, locale) : fileFor('.txt', `# ${step.title}\n# ${t.output.view.noScript}\n\n${step.commands}\n`, whose, locale)} // prettier-ignore
          />
        ) : (
          <StepCommands text={step.commands} />
        ))}
      {step.erase && <EraseCommands text={step.erase} />}
      {step.files.map((f) => (
        <CodeBlock key={f.name} foldable title={f.name} code={f.code} filename={f.download} />
      ))}
      {step.embed === 'guest-backups' ? (
        <WithoutBackup />
      ) : (
        step.embed && <EmbedFold embed={step.embed} />
      )}
    </>
  );
}

/** Steps done elsewhere (by a script or the check): one line each, the manual way folded. */
function CompactSteps({
  steps,
  byHand,
  reasons = {},
}: {
  steps: PlanStep[];
  byHand: string;
  /** Why a step is not ticked. */
  reasons?: Record<string, string[]>;
}) {
  const expert = useExpert();
  const past = useContext(StepsLocked);
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const t = useT();
  return (
    <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
      {steps.map((step) => {
        const done = isDone(state, step.key);
        return (
          <li key={step.key} data-plan-step={step.key} className="flex items-start gap-3 py-2.5">
            <input
              type="checkbox"
              checked={done}
              // A check can stop being right; what a script has set up stays a record.
              disabled={past && done && step.kind !== 'check'}
              title={past && done && step.kind !== 'check' ? t.output.view.ended.record : undefined}
              aria-label={t.output.view.doneLabel(step.title)}
              onChange={(e) => setStep(step.key, e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-accent-500 disabled:cursor-not-allowed disabled:opacity-70"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-sm font-medium">{step.title}</p>
              {!done && reasons[step.key] && (
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  {reasons[step.key]!.join(' ')}
                </p>
              )}
              <details className="group/hand print:hidden" open={expert || undefined}>
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400">
                  <ChevronRight
                    className="h-3.5 w-3.5 transition-transform group-open/hand:rotate-90"
                    aria-hidden
                  />
                  {byHand}
                  <span className="sr-only">: {step.title}</span>
                </summary>
                <div className="mt-2 flex flex-col gap-3">
                  <StepText
                    text={step.detail}
                    className="text-sm text-slate-600 dark:text-slate-400"
                  />
                  <StepBody step={step} />
                </div>
              </details>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The steps you do yourself, under their own heading. */
export function HandSteps({ steps }: { steps: PlanStep[] }) {
  const t = useT();
  const hand = steps.filter((s) => s.kind === 'hand');
  if (hand.length === 0) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="plan-by-hand">
      <div>
        <h2 id="plan-by-hand" className="text-lg font-semibold">
          {t.output.view.hand.title}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.output.view.hand.text}</p>
      </div>
      <PlanSteps steps={hand} level={3} />
    </section>
  );
}

/**
 * From the app: what its scripts do, ticked by themselves. Once they have run, what they left out
 * is no part of what is done: it stands above, by itself.
 */
export function AppSteps({
  steps,
  ran,
  onServers,
}: {
  steps: PlanStep[];
  /** All scripts are through. */
  ran: boolean;
  /** To the page where the scripts run. */
  onServers?: () => void;
}) {
  const t = useT();
  const state = useProject((s) => s.checklistState);
  const own = steps.filter((s) => s.kind === 'script');
  const left = own.filter((s) => !isDone(state, s.key));
  const done = own.filter((s) => isDone(state, s.key));
  const { byApp } = t.output.view;
  const icon = (
    <TerminalSquare className="h-5 w-5 text-accent-700 dark:text-accent-400" aria-hidden />
  );
  if (own.length === 0) return null;
  // Still under way: some of it is done, the rest comes.
  if (left.length > 0 && !ran)
    return (
      <FormSection
        id="plan-by-app"
        title={byApp.todo.title}
        // Nothing in it is for the reader: it opens for whoever is curious.
        startsFolded
        description={byApp.todo.text}
        lead={icon}
      >
        <CompactSteps steps={own} byHand={t.output.view.script.byHand} />
      </FormSection>
    );
  return (
    <>
      {left.length > 0 && (
        <FormSection
          id="plan-left"
          title={byApp.left.title(left.length)}
          description={onServers ? byApp.left.text : byApp.left.ended}
          lead={<CircleAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden />}
        >
          <CompactSteps steps={left} byHand={t.output.view.script.byHand} />
          {onServers && (
            <div>
              <Button onClick={onServers}>{byApp.left.again}</Button>
            </div>
          )}
        </FormSection>
      )}
      {done.length > 0 && (
        <FormSection
          id="plan-by-app"
          title={byApp.done.title}
          startsFolded
          description={byApp.done.text}
          done
          lead={icon}
        >
          <CompactSteps steps={done} byHand={t.output.view.script.byHand} />
        </FormSection>
      )}
    </>
  );
}

/** The steps a read of the servers proves; those it does not, with the reason. */
export function CheckedSteps({
  steps,
  reasons,
  ran,
  children,
}: {
  steps: PlanStep[];
  /** What the last read says about those that do not pass, by step. */
  reasons: Record<string, string[]>;
  /** The servers are set up, so what is open now needs a look. */
  ran: boolean;
  /** Reads the servers again, right here. */
  children: ReactNode;
}) {
  const t = useT();
  const state = useProject((s) => s.checklistState);
  const c = t.output.view.checked;
  const checked = steps.filter((s) => s.kind === 'check');
  if (checked.length === 0) return null;
  const open = checked.some((s) => !isDone(state, s.key));
  return (
    <FormSection
      id={`plan-checked-${checked[0]!.key}`}
      title={c.title}
      startsFolded={!open || !ran}
      description={c.text}
      done={!open}
      lead={<ListChecks className="h-5 w-5 text-accent-700 dark:text-accent-400" aria-hidden />}
    >
      <CompactSteps steps={checked} byHand={c.byHand} reasons={reasons} />
      {open && children}
    </FormSection>
  );
}

/** Who has no backup, with the way to the page that makes one. */
function WithoutBackup() {
  const t = useT().output.view.withoutBackup;
  const cover = useGuestCover();
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const before = useProject((s) => s.change?.before ?? s.config);
  const change = useProject((s) => s.change);
  const off = useMemo(() => {
    const out = new Set(offNow(servers));
    // The one a repair is about is dead, also where nobody has read the servers since.
    const dead = change?.repair?.kind === 'server' ? servers[String(change.repair.node)] : undefined; // prettier-ignore
    if (dead && dead.collectedAt < change!.startedAt) out.add(dead.host);
    return out;
  }, [servers, change]);
  // The last run that failed leaves a guest with an old backup only.
  const all = (cover ?? []).filter((c) => c.job === false || c.newest === null || c.missed);
  // Nobody can save what is on a server that is off.
  const away = all.filter((c) => off.has(c.guest.node) && c.newest === null);
  /** There is an old one; it can be saved again once it runs elsewhere. */
  const failed = all.filter((c) => off.has(c.guest.node) && c.newest !== null && c.missed);
  const lost = (c: (typeof all)[number]) => !reachedByOthers(before, guests.find((g) => g.id === c.guest.id)); // prettier-ignore
  const [bare, gone, later] = [all.filter((c) => !off.has(c.guest.node)), away.filter(lost), away.filter((c) => !lost(c))]; // prettier-ignore
  const names = (list: typeof all) => list.map((c) => `${c.guest.name || c.guest.id} (${c.guest.id})`).join(', '); // prettier-ignore
  if (bare.length + away.length + failed.length === 0) return null;
  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      {gone.length > 0 && <p>{t.gone(names(gone))}</p>}
      {later.length > 0 && <p>{t.later(names(later))}</p>}
      {failed.length > 0 && <p>{t.failed(names(failed))}</p>}
      {bare.length > 0 && <p>{t.who(names(bare))}</p>}
      {bare.length > 0 && (
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => goToPart('guest-backups')}
        >
          {t.go}
        </Button>
      )}
    </div>
  );
}

const EMBED: Record<PlanEmbed, () => ReactNode> = {
  'network-matrix': () => <NetworkMatrix />,
  'qdevice-guide': () => <QDeviceGuideView />,
  'guest-backups': () => <WithoutBackup />,
};

function EmbedFold({ embed }: { embed: PlanEmbed }) {
  const t = useT();
  return (
    <details className="group/fold bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 bg-white px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent-500 group-open/fold:border-b group-open/fold:border-slate-200 dark:bg-slate-900 dark:group-open/fold:border-slate-800">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open/fold:rotate-90"
          aria-hidden
        />
        {t.output.view.embeds[embed]}
      </summary>
      <div className="p-4">{EMBED[embed]()}</div>
    </details>
  );
}

export type ScriptKind = 'server' | 'cluster' | 'single' | 'pbs';

/** A script as one step: how to run it, what it does (each ticked), and the script itself. */
export function ScriptCard({
  script,
  kind,
  host,
  address,
  steps,
  locked,
}: {
  script: SetupScript;
  kind: ScriptKind;
  host: string;
  address: string | null;
  /** All steps of the stage; those of this script are shown. */
  steps: PlanStep[];
  /** Its turn has not come yet, with the reason. */
  locked?: string;
}) {
  const t = useT();
  const s = t.output.view.script;
  const state = useProject((p) => p.checklistState);
  const setStep = useProject((p) => p.setChecklistStep);
  const own = steps.filter((x) => x.script === script.filename);
  const open = own.filter((x) => !isDone(state, x.key));
  /** It has run, and the cluster is in use: nobody should take it for something to run again. */
  const past = useContext(StepsLocked) && own.length > 0 && open.length === 0;
  const { title, text } = {
    server: { title: s.title(host), text: s.text },
    cluster: { title: s.clusterTitle(host), text: s.clusterText },
    single: { title: s.singleTitle(host), text: s.singleText },
    pbs: { title: s.pbsTitle, text: s.pbsText },
  }[kind];
  const usage = [
    s.copy,
    `scp ${script.filename} root@${address || host}:`,
    s.dryRun,
    `bash ${script.filename}`,
    s.apply,
    `bash ${script.filename} --apply`,
    ...(kind === 'pbs' && script.covers.includes('backup.offsite')
      ? [s.offsite, `bash ${script.filename} --offsite --apply`]
      : []),
  ].join('\n');
  return (
    <FormSection
      id={kind === 'server' ? `plan-script-${host}` : `plan-${kind}-script`}
      title={title}
      locked={locked}
      description={<InlineCode text={text} />}
      done={own.length > 0 && open.length === 0}
      lead={<TerminalSquare className="h-5 w-5 text-accent-700 dark:text-accent-400" aria-hidden />}
    >
      {!past && <Commands text={usage} />}
      {!past && (
        <CodeBlock foldable title={script.filename} code={script.code} filename={script.filename} />
      )}
      {own.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{s.does}</h3>
          <CompactSteps steps={own} byHand={s.byHand} />
          {open.length > 0 ? (
            <Button variant="primary" onClick={() => open.forEach((x) => setStep(x.key, true))}>
              {s.tickAll(open.length)}
            </Button>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">{s.allTicked}</p>
          )}
        </div>
      )}
    </FormSection>
  );
}

/** The QDevice guide in the overview, when the cluster would gain from one. */
export function QDeviceSuggestion() {
  const t = useT();
  return (
    <FormSection id="plan-qdevice-guide" title={t.output.view.embeds['qdevice-guide']} startsFolded>
      <QDeviceGuideView />
    </FormSection>
  );
}
