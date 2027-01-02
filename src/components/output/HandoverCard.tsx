// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useActivity } from '../../store/activity.ts';
import { useTasksOf } from '../operation/useOperation.ts';
import { useAccess } from '../../store/access.ts';
import { omit } from '../../lib/omit.ts';
import { useLibraryIndex, projectLibrary } from '../../store/projectLibrary.ts';
import { paperName, customerOfProject, withPaperCustomer } from '../../lib/paperCustomer.ts';
import { filedBefore } from '../../lib/inUse.ts';
import { ArrowRight, FileArchive, FileType } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { handoverPackage, handoverRecord, packageName, packRecord, signedRecord } from '../../engine/handoverPackage.ts'; // prettier-ignore
import { describedProject } from '../../engine/asBuilt.ts';
import { contextOf } from '../../engine/report/build.ts';
import { isSeenTo, NEEDS_SOMEBODY, openPoints } from '../../engine/report/openPoints.ts';
import { openReady, readiness, toHandOver } from '../../engine/readiness.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { isDone, isTest } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useDateLocale, useLocale, useT, type Locale } from '../../i18n/index.ts';
import type { ProjectData } from '../../model/schema.ts';
import { showDay } from '../../lib/days.ts';
import { setDeployMode, useDeployMode } from '../../lib/deployMode.ts';
import { downloadBytes } from '../../lib/download.ts';
import { goToElement } from '../../lib/focusField.ts';
import {
  FILED,
  handoverList,
  isInstalled,
  onceSteps,
  type HandoverId,
} from '../../lib/handover.ts';
import { deployProgress } from '../../lib/serviceTypes.ts';
import { localDay } from '../../lib/routines.ts';
import { toHash } from '../../lib/routes.ts';
import { goToPart } from '../../lib/places.ts';
import { canDeploy, hasService } from '../../lib/service.ts';
import { rememberTrip } from '../../lib/wayBack.ts';
import { createZip } from '../../lib/zip.ts';
import { useBrand } from '../../store/branding.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { saveWord, wordPicture } from '../docs/saveWord.ts';
import { SignedRecord } from '../files/SignedRecord.tsx';
import { HandoverReady } from '../operation/ReadyPanel.tsx';
import { TaskList } from '../operation/TaskList.tsx';
import { useNow } from '../operation/useOperation.ts';
import { useDeployment } from '../service/useDeployment.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { StepCircle } from '../ui/StepGuide.tsx';
import { DocumentLanguage } from './DocumentLanguage.tsx';
import { OpenPoints } from './OpenPoints.tsx';
import { OpenSteps } from './OpenSteps.tsx';
import { TestRuns } from './TestRuns.tsx';
import { signedScan } from '../../lib/signedScan.ts';
import { PlanSteps } from './PlanSteps.tsx';
import type { GoToPlan } from './usePlanTask.ts';

const pointsWith = (
  _self: unknown,
  p: ReturnType<typeof describedProject<ProjectData>>,
  locale: Locale,
  now: number,
) =>
  // prettier-ignore
  openPoints(contextOf(p, locale), now);

/** What a person says is done; everything else is read from the project. */
/** What was opened, by project, as long as the page stands. */
const opened = new Map<string, Partial<Record<HandoverId, boolean>>>();
const BY_HAND: readonly HandoverId[] = ['record', 'filed'];

/** Whether the installation can be handed over, and where to go for what is left. */
export function HandoverCard({ onGo }: { onGo: GoToPlan }) {
  const { docs, export: texts } = useT().output;
  const t = texts.handover;
  const ui = useLocale();
  const dates = useDateLocale();
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const routinesDone = useProject((s) => s.routinesDone);
  const signed = useProject((s) => s.recordSigned);
  const locale = useProject((s) => s.config.report.language) ?? ui;
  const running = useProject((s) => s.config.meta.running === true);
  const built = useProject((s) => s.deployed?.complete === true);
  const change = useProject((s) => s.change !== undefined);
  /** The change that came after the documents were filed. */
  const since = useProject(filedBefore);
  const fileAgain = useProject((s) => s.fileAgain);
  const setStep = useProject((s) => s.setChecklistStep);
  const setSigned = useProject((s) => s.setRecordSigned);
  const keepRecord = useProject((s) => s.keepRecord);
  const fromApp = useDeployMode() === 'app';
  // Asked whichever way is chosen now: one that was begun still has its key on the servers.
  const { state } = useDeployment(canDeploy && !running);
  const through = state ? deployProgress(state).every((p) => p.stage === 'done') : false;
  const deployment = state
    ? through
      ? ('ends' as const)
      : ('under' as const)
    : state === null && canDeploy && fromApp
      ? ('none' as const)
      : null;
  const installed = isInstalled(
    plan,
    ticks,
    running,
    state?.servers.some((s) => s.fingerprint) ?? false,
  );
  const project = useProject((s) => s);
  const brand = useBrand();
  const now = useNow();
  // The same points as on Home and under Operation, so that all three say the same.
  const { self } = useActivity();
  const ready = useMemo<[number, number]>(() => {
    const own = toHandOver(readiness(pickProjectData(project), { now, service: hasService, self }));
    return [own.length - openReady(own).length, own.length];
  }, [project, now, self]);
  /** Those of the record that need somebody and a day. */
  const all = useMemo(
    // `self` is asked of the service and comes later than the page: without it the point went away (round 31).
    () => pointsWith(self, describedProject(pickProjectData(project)), locale, now),
    [project, now, locale, self],
  );
  const points = all.filter((p) => NEEDS_SOMEBODY.has(p.kind));
  /** Of a warning somebody can see to it as well, instead of resolving or accepting it today. */
  const warnings = all.filter((p) => p.kind === 'warning' || p.kind === 'accepted');
  const results = useProject((s) => s.testResults);
  const list = handoverList({
    ...{ plan, ticks, routinesDone, running, change, deployment, ready },
    outdated: since !== undefined,
    signed: signed !== undefined,
    findings: warnings.filter((p) => p.kind === 'warning' && !isSeenTo(p, localDay())).length,
    broken: [points.filter((p) => isSeenTo(p, localDay())).length, points.length],
    tried: new Set(Object.keys(results ?? {})),
  });
  const left = list.filter((i) => !i.done).length;
  const next = list.find((i) => !i.done && !i.after)?.id;
  /** What somebody has opened, or works in, stays open: also when the last field of it is filled. */
  const project0 = project.config.meta.createdAt;
  const [shown, setShown] = useState<Partial<Record<HandoverId, boolean>>>(() => opened.get(project0) ?? {}); // prettier-ignore
  // Each of them sends to another page: whoever comes back finds open what they had opened.
  useEffect(() => {
    opened.set(project0, shown);
  }, [project0, shown]);
  /** The next one opens by itself when one is done, and not when something before it opens again. */
  const at = list.findIndex((i) => i.id === next);
  const [auto, setAuto] = useState({ at, id: next });
  if (at > auto.at) setAuto({ at, id: next });
  /** What was downloaded is what gets signed; since then the project may say something else. */
  const draft = project.handover?.kept;
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  const customer = customerOfProject(activeId, access);
  const moved = useMemo(() => {
    if (!draft) return false;
    try {
      const say = (r: { chapters: unknown }) => JSON.stringify(r.chapters).replace(/\d+/g, '#');
      // Without the line that it is signed: that is no change of what it says.
      // And with the name of the customer, as it was downloaded.
      const rest = withPaperCustomer(omit(pickProjectData(project), 'recordSigned'), customer);
      return say(JSON.parse(draft.text)) !== say(handoverRecord(rest, { locale, brand }));
    } catch {
      return false;
    }
  }, [draft, project, locale, brand, customer]);
  const [working, setWorking] = useState<'record' | 'package' | null>(null);
  const [failed, setFailed] = useState(false);
  const save = (what: 'record' | 'package', work: () => Promise<void>) => {
    setWorking(what);
    void work()
      .then(
        () => setFailed(false),
        () => setFailed(true),
      )
      .finally(() => setWorking(null));
  };
  const saveRecord = async () => {
    const project = withPaperCustomer(pickProjectData(projectStore.getState()), customerOfProject(projectLibrary().getIndex().activeId)); // prettier-ignore
    const name = `${fileSlug(paperName(project.config.meta.name))}-${t.recordFile}.docx`;
    const record = handoverRecord(project, { locale, brand });
    keepRecord(packRecord(record));
    await saveWord(name, record);
  };
  /** What was signed, whatever has changed since; the state of today has a name of its own. */
  const kept = signedRecord(useProject((s) => s));
  const saveSigned = async () => {
    if (!kept || !signed) return;
    await saveWord(
      `${fileSlug(paperName(project.config.meta.name))}-${t.recordFile}-${signed}.docx`,
      kept,
    );
  };
  /** The one that was downloaded last is what lies on the table; without one, it is that of now. */
  const sign = () => {
    const open = list.filter((i) => !i.done && i.id !== 'record' && i.id !== 'filed');
    if (open.length + points.length > 0 && !window.confirm(t.signOpen([...open.map((i) => `• ${t.items[i.id].title}`), ...(points.length > 0 ? [`• ${t.signPoints(points.length)}`] : [])].join('\n')))) return; // prettier-ignore
    const project = withPaperCustomer(pickProjectData(projectStore.getState()), customerOfProject(projectLibrary().getIndex().activeId)); // prettier-ignore
    setSigned(localDay(), packRecord(handoverRecord(project, { locale, brand })));
  };
  const savePackage = async () => {
    const project = withPaperCustomer(pickProjectData(projectStore.getState()), customerOfProject(projectLibrary().getIndex().activeId)); // prettier-ignore
    const scan = signed
      ? await signedScan(
          projectLibrary().getIndex().activeId,
          t.scanFile,
          project.handover?.kept?.madeAt,
        )
      : null;
    const files = await handoverPackage(project, {
      locale,
      brand,
      picture: wordPicture,
      scan,
      name: paperName(project.config.meta.name),
    });
    if (!signed) keepRecord(packRecord(handoverRecord(project, { locale, brand })));
    downloadBytes(packageName(paperName(project.config.meta.name), locale), createZip(files), 'application/zip'); // prettier-ignore
  };
  // Done just now they stay, to be undone where they were pressed.
  const today = localDay();
  /** Done already when the page was opened. */
  const [before] = useState(
    () => new Set(plan.operate.filter((s) => routinesDone?.[s.key] || isDone(ticks, s.key)).map((s) => s.key)), // prettier-ignore
  );
  const never = useTasksOf(plan.operate)
    .filter(
      (r) =>
        r.every && r.state !== 'waits' && (r.last ? r.last === today : !isDone(ticks, r.step.key)),
    )
    // What is open comes first, in the order of the plan; one that is done now stays where it was
    // pressed.
    .sort(
      (a, b) =>
        Number(before.has(a.step.key)) - Number(before.has(b.step.key)) ||
        plan.operate.indexOf(a.step) - plan.operate.indexOf(b.step),
    );
  /** What is left of an item, by name; what can be done right here is in it. */
  const parts: Partial<Record<HandoverId, ReactNode>> = {
    steps: <OpenSteps onGo={onGo} />,
    tests: running ? <TestRuns steps={plan.verify.filter(isTest)} inside /> : <OpenSteps onGo={onGo} tests />, // prettier-ignore
    once: <PlanSteps steps={onceSteps(plan)} level={3} logged />,
    ready: <HandoverReady onLeave={rememberTrip} />,
    broken: (
      <div className="flex flex-col items-start gap-3">
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => {
            rememberTrip();
            goToElement(toHash({ view: 'operation' }), []);
          }}
        >
          {t.repair}
        </Button>
        <div className="w-full">
          <OpenPoints points={points} more />
        </div>
      </div>
    ),
    findings: (
      <div className="flex flex-col items-start gap-3">
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => {
            rememberTrip();
            goToElement(toHash({ view: 'health' }), []);
          }}
        >
          {t.resolve}
        </Button>
        <div className="w-full">
          <OpenPoints points={warnings} />
        </div>
      </div>
    ),
    routines: never.length > 0 && <TaskList routines={never} />,
  };
  /** Their parts hold all there is to do: no other page is needed. */
  const HERE: readonly HandoverId[] = ['ready', 'once', 'routines', 'broken', 'findings', ...(running ? ['tests' as const] : [])]; // prettier-ignore
  const go: Record<HandoverId, () => void> = {
    change: () => goToElement(toHash({ view: 'change' }), []),
    steps: () => onGo('overview'),
    once: () => onGo('operate', 'op-once'),
    tests: () => onGo('verify', 'plan-tests'),
    // There each has its solution.
    broken: () => goToElement(toHash({ view: 'operation' }), []),
    findings: () => goToElement(toHash({ view: 'health' }), []),
    ready: () => goToPart('op-ready'),
    routines: () => onGo('operate', 'plan-routines'),
    deployment: () => {
      // It is ended where the servers are set up from the app.
      setDeployMode('app');
      if (through) onGo('node', 'deploy-end');
      else onGo('node');
    },
    record: sign,
    filed: () => (since === undefined ? setStep(FILED, true) : fileAgain()),
  };
  const undo: Partial<Record<HandoverId, () => void>> = {
    record: () => {
      if (window.confirm(t.unsign)) setSigned(null);
    },
    filed: () => setStep(FILED, false),
  };
  return (
    <FormSection
      id="plan-handover"
      title={t.title}
      locked={installed ? undefined : t.notYet}
      description={
        !installed
          ? undefined
          : left > 0
            ? t.text
            : signed
              ? t.handedOver(showDay(signed, dates))
              : t.ready
      }
      aside={installed && <span>{left === 0 ? t.complete : t.left(left)}</span>}
    >
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {list.map((item, i) => {
          const x: {
            title: string;
            done: string;
            open: (done: number, total: number, running?: boolean) => string;
          } = t.items[item.id];
          const waits = !item.done && item.after !== undefined;
          const byHand = BY_HAND.includes(item.id);
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                <StepCircle state={item.done ? 'done' : item.id === next ? 'now' : 'later'}>
                  {i + 1}
                </StepCircle>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {x.title}
                    <span className="sr-only">
                      , {item.done ? t.isDone : waits ? t.isLater : t.isOpen}
                    </span>
                  </p>
                  {item.id === 'record' && !waits && moved && draft && (
                    <p className="text-[13px]">
                      {(signed ? t.movedSigned : t.movedDraft)(
                        new Date(draft.madeAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }), // prettier-ignore
                      )}
                    </p>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {waits
                      ? t.after(t.items[item.after!].title)
                      : !item.done
                        ? item.id === 'filed' && since !== undefined
                          ? t.items.filed.outdated(since)
                          : x.open(...item.count, running)
                        : item.id === 'record' && signed
                          ? t.signedOn(showDay(signed, dates))
                          : item.id === 'tests' && item.count[0] < item.count[1]
                            ? t.testsRest(...item.count)
                            : x.done}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* Signed or not, it can be printed again. */}
                {item.id === 'record' && !waits && (
                  <Button
                    variant="secondary"
                    icon={<FileType className="h-4 w-4" aria-hidden />}
                    disabled={working !== null}
                    busy={working === 'record'}
                    onClick={() => save('record', kept ? saveSigned : saveRecord)}
                  >
                    {kept ? t.getSigned : t.getRecord}
                  </Button>
                )}
                {item.id === 'record' && kept && (
                  <Button
                    icon={<FileType className="h-4 w-4" aria-hidden />}
                    disabled={working !== null}
                    onClick={() => save('record', saveRecord)}
                  >
                    {t.getToday}
                  </Button>
                )}
                {!item.done && !waits && !HERE.includes(item.id) && (
                  <Button
                    variant={item.id === next ? 'primary' : 'secondary'}
                    icon={byHand ? undefined : <ArrowRight className="h-4 w-4" aria-hidden />}
                    onClick={() => {
                      if (!byHand) rememberTrip();
                      go[item.id]();
                    }}
                  >
                    {item.id === 'filed'
                      ? since === undefined
                        ? t.tick
                        : t.items.filed.again
                      : item.id === 'record'
                        ? t.isSigned
                        : t.go}
                    <span className="sr-only">: {x.title}</span>
                  </Button>
                )}
                {item.done && undo[item.id] && (
                  <Button variant="ghost" onClick={undo[item.id]}>
                    {t.untick}
                    <span className="sr-only">: {x.title}</span>
                  </Button>
                )}
              </div>
              {item.id === 'record' && !waits && hasService && (
                <SignedRecord onAdded={() => signed ?? sign()} />
              )}
              {(!item.done || HERE.includes(item.id)) && !waits && parts[item.id] && (
                <details
                  className="basis-full pl-10 text-sm"
                  open={shown[item.id] ?? item.id === auto.id}
                  onFocus={(e) => {
                    if (!(e.target instanceof HTMLElement && e.target.tagName === 'SUMMARY'))
                      setShown((s) => (s[item.id] ? s : { ...s, [item.id]: true }));
                  }}
                >
                  <summary
                    className="cursor-pointer font-medium"
                    onClick={(e) => {
                      e.preventDefault();
                      setShown((s) => ({ ...s, [item.id]: !(s[item.id] ?? item.id === auto.id) }));
                    }}
                  >
                    {HERE.includes(item.id) ? t.doHere : t.whatIsOpen}
                  </summary>
                  <div className="mt-2">{parts[item.id]}</div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-4 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/5 px-4 py-3">
        <div className="flex flex-col items-start gap-2">
          <h3 className="text-sm font-semibold">{t.package}</h3>
          <p className="text-sm">
            {t.packageText}
            {!running && !built && !change && ` ${t.packageConfiguration}`}
          </p>
          {!signed && <p className="text-sm">{t.packageEarly}</p>}
          <Button
            variant={next === 'filed' ? 'primary' : 'secondary'}
            icon={<FileArchive className="h-4 w-4" aria-hidden />}
            disabled={working !== null}
            busy={working === 'package'}
            onClick={() => save('package', savePackage)}
          >
            {t.getPackage}
          </Button>
        </div>
        <DocumentLanguage />
        <p role="status" className="text-sm text-red-700 empty:hidden dark:text-red-400">
          {failed && docs.failed}
        </p>
      </div>
    </FormSection>
  );
}
