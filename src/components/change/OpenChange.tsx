// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { wayBack } from '../../engine/wayBack.ts';
import { CheckHere } from './CheckHere.tsx';
import { signedInAs } from '../../lib/recordedBy.ts';
import { straysOf } from '../../lib/strays.ts';
import { currentServer } from '../../engine/updateRound.ts';
import { customerNameOf } from '../../lib/paperCustomer.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/routes.ts';
import { openRounds } from '../../lib/openRounds.ts';
import { onlyThere } from '../../lib/onlyThere.ts';
import { objections } from '../../engine/objections.ts';
import { GuestsInChange } from './GuestsInChange.tsx';
import { useGuestWork } from './useGuestWork.ts';
import { CircleCheck, ListPlus, Pencil, TriangleAlert, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { changedSince, guestsBack } from '../../engine/changeGuests.ts';
import { canBeRead, FRESH_MS, notAsPlanned } from '../../engine/changeChecks.ts';
import { changePicture } from '../../engine/changePicture.ts';
import { changePlanFor, buildChangePlan } from '../../engine/changePlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { believed, changeNext, type ChangeStage } from '../../lib/changeNext.ts';
import { canWait, doneSteps, tickedSteps, waitingChanges } from '../../lib/pausedChange.ts';
import { goesOnAfter, waitingSteps } from '../../lib/goesOn.ts';
import { lookOf, useChangeNews } from '../../store/changeNews.ts';
import { goToSection } from '../../lib/sections.ts';
import { MAX_PREPARED, type Change } from '../../model/schema.ts';
import { useAccess } from '../../store/access.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { changePlace } from '../../lib/filePlace.ts';
import { FilesAtTitled } from '../files/FilesAt.tsx';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { PlanSteps } from '../output/PlanSteps.tsx';
import { DeploymentReplaces } from '../service/StillOpen.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { StepCircle, StepGuide } from '../ui/StepGuide.tsx';
import { BeforeAfter } from './BeforeAfter.tsx';
import { Blocker } from './Blocker.tsx';
import { ChangeDetails } from './ChangeDetails.tsx';
import { WaitUntil } from './WaitUntil.tsx';
import { ServerCheck } from './ServerCheck.tsx';

/** So many guests are named before a change is cancelled. */
const NAMED = 8;
const short = (names: string[]) =>
  `${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ` … (${names.length})` : ''}`;

/** The open change: where it stands, what it changes, and its steps in their order. */
export function OpenChange({
  change,
  onEditTarget,
  onFinished,
}: {
  change: Change;
  onEditTarget: () => void;
  onFinished: (result: LibraryResult) => void;
}) {
  const config = useProject((s) => s.config);
  const ticks = useProject((s) => s.checklistState);
  const cancel = useProject((s) => s.cancelChange);
  const locale = useLocale();
  const dates = useDateLocale();
  const t = useT();
  const c = t.projects.change;
  const files = useProjectFiles();
  const servers = useProject((s) => s.servers);
  const news = useChangeNews((s) => s.set);
  const prepared = useProject((s) => s.prepared?.length ?? 0);
  const backupServer = useProject((s) => s.backupServer);
  const guests = useProject((s) => s.guests);
  const access = useAccess();
  const { activeId, projects } = useLibraryIndex();
  /** In its files: two customers often have a pve1. */
  const whose = customerNameOf(activeId, access);
  const plan = useMemo(
    () => changePlanFor(buildChangePlan(config, change, locale, servers, backupServer, guests), whose, locale), // prettier-ignore
    [config, change, locale, servers, backupServer, guests, whose],
  );
  /** The old one of a replacement while it runs: it goes in a second change. */
  const leaves =
    change.then && allNodes(change.before).find((n) => n.index === change.then!.remove);
  // What the target has on another server as well stays.
  const only = leaves ? onlyThere(change.before, leaves.index).filter((id) => onlyThere(config, leaves.index).includes(id)) : []; // prettier-ignore
  /** Out for the work on it, by a maintenance that is still open. */
  const away = useProject((s) => (s.updateRound?.for === 'maintenance' ? (currentServer(s.updateRound) ?? 0) : (straysOf(s)?.node ?? 0))); // prettier-ignore
  const against = useMemo(
    () => objections([...plan.change, ...plan.after], (k) => ticks[k] === true, change, config, servers, locale, guests, away), // prettier-ignore
    [plan, ticks, change, config, servers, locale, guests, away],
  );
  // A step of these two stages is what StrataProx can look at itself.
  const [opened] = useState(() => Date.now());
  const checked = Object.values(servers).some(
    (f) => Date.parse(f.collectedAt) > opened - FRESH_MS && !f.outdated,
  );
  const picture = useMemo(
    () => changePicture(change.before, config, plan.items, change, locale, plan.change, servers, change.guests && { before: change.guests, after: guests }), // prettier-ignore
    [change, config, plan, locale, servers, guests],
  );
  /** Guests to create or to change have pages of their own. */
  const guestWork = useGuestWork().length > 0;
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const others = access.projects[activeId]?.open ?? [];
  const waits = useMemo(
    () =>
      waitingChanges(change).map((p) => ({
        name: p.change.name,
        steps: waitingSteps(p, servers, locale),
      })),
    [change, servers, locale],
  );
  const next = changeNext(plan, believed(ticks, against), plan.onlyDesign || changedSince(guests, change.guests).size > 0); // prettier-ignore
  const blocked = plan.blockers.length > 0;
  /** As the history counts them. */
  const begun = doneSteps(ticks).length;
  /** Ticked, and no read has shown them as done. */
  const open = useMemo(() => plan.change.filter((s) => isDone(ticks, s.key) && !change.seen?.includes(s.key)), [plan, ticks, change]); // prettier-ignore
  const unseen = open.map((s) => s.title);
  /** A read could have shown these, and has not; the others only a person can look at. */
  const [late, byHand] = useMemo(() => [open.filter((s) => canBeRead(s.id)).map((s) => s.title), open.filter((s) => !canBeRead(s.id)).map((s) => s.title)], [open]); // prettier-ignore
  /** New critical findings and warnings: the target is less safe than the cluster today. */
  const riskier = plan.rules.added.filter((f) => f.severity !== 'info' && f.ruleId !== 'backup.slow-line'); // prettier-ignore
  const intro = {
    before: change.repair ? c.stages.before.introFailed : c.stages.before.intro,
    change: c.stages.change.intro,
    after: c.stages.after.intro,
  };
  /** A server is still out for this work, and its guests are elsewhere. */
  const round = useProject((s) => s.updateRound);
  const out = openRounds({ config, change, updateRound: round }).find((r) => r.kind === 'maintenance'); // prettier-ignore
  const finish = () => {
    // The same change can come twice, such as a disk of the same pool.
    const plain = c.beforeName(change.before.meta.name, change.name);
    const same = projects.filter((p) => p.name === plain || p.name.startsWith(`${plain} (`)).length;
    const name = same > 0 ? `${plain} (${same + 1})` : plain;
    const facts = picture.facts.map((f) => `${f.label}: ${f.from ?? '–'} → ${f.to ?? '–'}`);
    // Whoever says that it runs already has to see what all is in it.
    const all = facts.slice(0, NAMED).map((f) => `• ${f}`);
    const more = facts.length > NAMED ? [`… (${facts.length})`] : [];
    // What was to be looked at before it began is of no use any more: those are not named or counted.
    const seen = believed(ticks, against);
    const undone = next.stages.filter((s) => s.id === 'change' || s.id === 'after').flatMap((s) => s.steps.filter((x) => !isDone(seen, x.key)).map((x) => x.title)); // prettier-ignore
    const ask =
      undone.length > 0
        ? [c.finishOpen(undone.length, next.open - undone.length), ...(all.length > 0 ? [[c.finishAll, ...all, ...more].join('\n')] : [])] // prettier-ignore
        : [c.finishConfirm];
    // Every step can be ticked, and a server still be as it was.
    const { mine } = notAsPlanned(change, config, servers, guests, locale);
    const left = mine.slice(0, NAMED).map((l) => `• ${l.text}`);
    if (left.length > 0) ask.unshift([c.finishDiffers, ...left, ...(mine.length > NAMED ? [`… (${mine.length})`] : [])].join('\n')); // prettier-ignore
    if (byHand.length > 0) ask.unshift([c.finishByHand, ...byHand.slice(0, NAMED).map((x) => `• ${x}`)].join('\n')); // prettier-ignore
    if (late.length > 0) ask.unshift([c.finishUnseen, ...late.slice(0, NAMED).map((x) => `• ${x}`)].join('\n')); // prettier-ignore
    if (out) ask.unshift(c.finishOut(out.name));
    if (!window.confirm(ask.join('\n\n'))) return;
    const r = projectLibrary().finishChange(name, undone.length, facts, undone, unseen);
    onFinished(r);
    if (r.ok) {
      const now = pickProjectData(projectStore.getState());
      const of = projectLibrary().getIndex().activeId;
      news({ cancelled: null, finished: { of, name, next: goesOnAfter(change, now, locale) } });
    }
    window.scrollTo({ top: 0 });
  };
  const g = c.guide;
  const now: Record<ChangeStage, { title: string; text: string; go: () => void }> = {
    target: {
      title: g.target,
      text: plan.onlyDesign ? (guestWork ? c.onlyGuests : c.onlyDesign) : c.nothing,
      go: onEditTarget,
    },
    finish: out
      ? { title: g.backFirst(out.name), text: g.backFirstText, go: () => goToElement(toHash(out.route), []) } // prettier-ignore
      : {
          title: g.finish,
          text:
            plan.change.length + plan.unplanned.length > 0
              ? g.finishText
              : guestWork
                ? c.onlyGuests
                : g.finishPlain,
          go: () => goToSection('change-finish'),
        },
    ...(Object.fromEntries(
      next.stages
        .filter((s) => s.id === 'before' || s.id === 'change' || s.id === 'after')
        .map((s) => [
          s.id,
          {
            title: g.now(next.step?.title ?? ''),
            text:
              s.id !== 'change' && !checked
                ? g.canCheck
                : next.step && ticks[next.step.key] && against[next.step.key]
                  ? next.step.maintenance === away && away > 0
                    ? against[next.step.key]!
                    : g.objected(against[next.step.key]!)
                  : g.inStage(
                      c.stages[s.id as 'before'].title,
                      s.steps.findIndex((x) => x.key === next.step?.key) + 1 || s.done + 1,
                      s.steps.length,
                    ),
            go: () =>
              s.id !== 'change' && !checked
                ? goToSection('change-check')
                : next.step && goToSection(`plan-${next.step.key}`),
          },
        ]),
    ) as Record<'before' | 'change' | 'after', { title: string; text: string; go: () => void }>),
  };

  const replaced =
    change.repair?.kind === 'server'
      ? allNodes(change.before).find((n) => n.index === (change.repair as { node: number }).node)
      : undefined;

  return (
    <>
      {replaced && <DeploymentReplaces host={replaced.hostname} />}
      {waits.map(({ name, steps }, i) => (
        <Banner key={name} tone="info" title={c.paused.waits(name)}>
          <p>{i === 0 ? c.paused.goesOn : c.paused.goesOnThen(waits[i - 1]!.name)}</p>
          {steps.length > 0 && (
            <>
              <p>{c.paused.begun(steps.length)}</p>
              <ul className="mt-1 list-disc pl-5">
                {steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
        </Banner>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-slate-600 dark:text-slate-400">
          {c.started(date.format(new Date(change.startedAt)), change.by ?? '')}
        </span>
        {/* A repair leaves the design as it is. */}
        {!change.repair && (
          <Button icon={<Pencil className="h-4 w-4" aria-hidden />} onClick={onEditTarget}>
            {c.editTarget}
          </Button>
        )}
        {/* Done, but not ticked one by one. */}
        {!blocked && next.at !== 'target' && next.at !== 'finish' && (
          <Button onClick={finish}>{c.finishEarly}</Button>
        )}
        <Button
          variant="ghost"
          icon={<Undo2 className="h-4 w-4" aria-hidden />}
          onClick={() => {
            const { guests } = projectStore.getState();
            const { dropped, restored } = guestsBack(guests, change.guests);
            const ask = [
              // Whoever works on it right now would lose it as well.
              others.length > 0 && t.projects.sync.here(others.join(', ')),
              change.by &&
                signedInAs() &&
                change.by !== signedInAs().slice(0, 80) &&
                c.cancelOther(change.by),
              begun > 0 ? (replaced ? c.cancelDead(tickedSteps(ticks), replaced.hostname) : c.cancelStarted(tickedSteps(ticks), begun)) : c.cancelConfirm, // prettier-ignore
              change.sent && Object.keys(change.sent).length > 0 && c.cancelSent(Object.keys(change.sent).length), // prettier-ignore
              dropped.length > 0 && c.cancelDropped(short(dropped)),
              restored.length > 0 && c.cancelRestored(short(restored)),
              change.repair && picture.facts.length > 0 && c.cancelEdits(picture.facts.slice(0, NAMED).map((f) => `${f.label}: ${f.from ?? '–'} → ${f.to ?? '–'}`).join('; ')), // prettier-ignore
              change.prepared && prepared < MAX_PREPARED && c.cancelPrepared,
              change.paused && c.paused.backSoon(change.paused.change.name),
            ];
            if (!window.confirm(ask.filter(Boolean).join('\n\n'))) return;
            const project = structuredClone(pickProjectData(projectStore.getState()));
            const did = plan.change.filter((s) => ticks[s.key] === true);
            cancel(did.map((s) => s.title), wayBack(config, change, did, servers, guests, locale)); // prettier-ignore
            const now = pickProjectData(projectStore.getState());
            const of = projectLibrary().getIndex().activeId;
            news({ finished: null, cancelled: { of, project, after: lookOf(now), next: goesOnAfter(change, now, locale) } }); // prettier-ignore
          }}
        >
          {c.cancel}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <WaitUntil change={change} />
        {canWait(change) && (
          <Button
            variant="ghost"
            icon={<TriangleAlert className="h-4 w-4" aria-hidden />}
            onClick={() => goToSection('change-failed')}
          >
            {c.paused.open}
          </Button>
        )}
        <Button
          variant="ghost"
          icon={<ListPlus className="h-4 w-4" aria-hidden />}
          onClick={() => goToSection('change-prepared')}
        >
          {prepared > 0 ? c.prepared.titleCount(prepared) : c.prepared.title}
        </Button>
      </div>

      {plan.blockers.map((b) => (
        <Banner key={b.kind} tone="error" title={t.engine.change.blocked.title}>
          <Blocker blocker={b} />
        </Banner>
      ))}

      {!blocked && (
        <>
          <StepGuide
            title={g.title}
            steps={next.stages.map((s) => ({
              id: s.id,
              label: c.stages[s.id].title,
              state: s.state,
              ...(s.steps.length > 0 ? { note: g.count(s.done, s.steps.length) } : {}),
            }))}
            now={now[next.at]}
            go={now[next.at].go}
            away={next.at === 'target'}
          />

          {leaves && (
            <Banner tone="info" title={c.swapTwo(leaves.hostname)}>
              <p>{c.swapTwoText(leaves.hostname)}</p>
              {only.length > 0 && (
                <p className="mt-1 font-medium">{c.swapOnly(leaves.hostname, only.join(', '))}</p>
              )}
            </Banner>
          )}
          {riskier.length > 0 && (
            <Banner
              tone={riskier.some((f) => f.severity === 'critical') ? 'error' : 'warning'}
              title={c.riskier}
            >
              <p>{c.riskierText}</p>
              <ul className="mt-1 list-disc pl-5">
                {riskier.map((f) => (
                  <li key={f.ruleId}>
                    <span className="font-medium">{f.title}</span> — {f.detail}
                  </li>
                ))}
              </ul>
            </Banner>
          )}

          <GuestsInChange />

          <FormSection id="change-differs" title={c.differs}>
            <BeforeAfter picture={picture} />
            <ChangeDetails plan={plan} change={change} />
            <FilesAtTitled place={changePlace(change)} of={files} />
          </FormSection>

          {next.at !== 'target' && plan.change.length > 0 && (
            <ServerCheck
              change={change}
              unseen={late}
              byHand={byHand}
              at={next.at === 'finish' ? 'after' : next.at}
            />
          )}

          {plan.namesFrom && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {(change.repair?.kind === 'server' ? c.namesBefore : c.namesFrom)(
                date.format(new Date(plan.namesFrom)),
              )}
            </p>
          )}

          {next.stages.map((s, i) =>
            s.id === 'target' || s.id === 'finish' ? null : (
              <section
                key={s.id}
                id={`change-${s.id}`}
                aria-labelledby={`change-${s.id}-title`}
                className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <StepCircle state={s.state}>{i + 1}</StepCircle>
                  <div>
                    <h2
                      id={`change-${s.id}-title`}
                      className="text-lg font-semibold tracking-tight"
                    >
                      {c.stages[s.id].title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{intro[s.id]}</p>
                  </div>
                </div>
                {s.id === 'after' && <CheckHere />}
                <PlanSteps
                  steps={s.steps}
                  level={3}
                  now={next.step?.key ?? null}
                  against={against}
                />
              </section>
            ),
          )}

          <FormSection
            id="change-finish"
            title={c.finish}
            locked={
              next.at === 'finish'
                ? undefined
                : next.at === 'target'
                  ? g.finishAfterEdit
                  : g.finishAfter(next.open)
            }
          >
            <p className="text-sm">{g.finishDetail}</p>
            <div>
              <Button
                variant="primary"
                icon={<CircleCheck className="h-4 w-4" aria-hidden />}
                onClick={finish}
              >
                {c.finish}
              </Button>
            </div>
          </FormSection>
        </>
      )}
    </>
  );
}
