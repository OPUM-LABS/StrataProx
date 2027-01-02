// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { customerName } from './lib/rightsText.ts';
import { keepPlaces, rememberPlace } from './store/historyPlace.ts';
import { sayFromTab, useFromTab } from './store/taken.ts';
import { PassingBanner } from './components/ui/PassingBanner.tsx';
import type { FreeStart } from './model/freeStart.ts';
import type { StartValues } from './model/startValues.ts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { lastStep, rememberStep } from './lib/lastStep.ts';
import { HealthLine, HealthSidebar } from './components/health/HealthSidebar.tsx';
import { HomeView } from './components/home/HomeView.tsx';
import { HealthView } from './components/health/HealthView.tsx';
import { ActivityPanel } from './components/layout/ActivityPanel.tsx';
import { PageTitle } from './components/layout/PageTitle.tsx';
import { PageGuard } from './components/layout/PageGuard.tsx';
import { OnThisPage } from './components/layout/OnThisPage.tsx';
import { WayBack } from './components/layout/WayBack.tsx';
import { Followers } from './components/layout/Followers.tsx';
import { StepRail } from './components/layout/StepRail.tsx';
import { AppFooter } from './components/layout/AppFooter.tsx';
import { ChangeRail } from './components/layout/ChangeRail.tsx';
import { TopBar } from './components/layout/TopBar.tsx';
import { PageFileDrop } from './components/import/PageFileDrop.tsx';
import type { CollectorText } from './store/takeReads.ts';
import { fileKind, isBrokenProject } from './engine/collector.ts';
import { openProjectFile, type ImportOutcome } from './store/openProjectFile.ts';
import { importSession, setImportSession, useImportSession } from './store/importSession.ts';
import { ChangeView } from './components/change/ChangeView.tsx';
import { ImportClusterView } from './components/import/ImportClusterView.tsx';
import { StartView } from './components/start/StartView.tsx';
import { AccessView } from './components/access/AccessView.tsx';
import { ProjectsView } from './components/projects/ProjectsView.tsx';
import { CustomersView } from './components/customers/CustomersView.tsx';
import { CompareView } from './components/compare/CompareView.tsx';
import { isHandedOver, isInUse } from './lib/inUse.ts';
import { AsItRuns } from './store/asItRuns.ts';
import { HeldEdit } from './components/change/HeldEdit.tsx';
import { Settle } from './components/output/Settle.tsx';
import { ForeignRead } from './components/layout/ForeignRead.tsx';
import { OpenShared } from './components/layout/OpenShared.tsx';
import { OutputView } from './components/output/OutputView.tsx';
import { PlanRail } from './components/output/PlanRail.tsx';
import { DocsRail } from './components/docs/DocsRail.tsx';
import { DocsView } from './components/docs/DocsView.tsx';
import { FilesView } from './components/files/FilesView.tsx';
import { SnippetsView } from './components/snippets/SnippetsView.tsx';
import { ConnectionsView } from './components/operation/ConnectionsView.tsx';
import { DesignCheckView } from './components/operation/DesignCheckView.tsx';
import { RestoreTestView } from './components/guided/RestoreTestView.tsx';
import { SecurityView } from './components/security/SecurityView.tsx';
import { NicNamesView } from './components/guided/NicNamesView.tsx';
import { UpdatesView } from './components/guided/UpdatesView.tsx';
import { RebuildView } from './components/operation/RebuildView.tsx';
import { OperationRail } from './components/operation/OperationRail.tsx';
import { LossView } from './components/operation/LossView.tsx';
import { OperationView } from './components/operation/OperationView.tsx';
import { BringBackView } from './components/operation/BringBackView.tsx';
import { NotYet } from './components/operation/NotYet.tsx';
import { TroubleView } from './components/operation/TroubleView.tsx';
import { ServersView } from './components/operation/ServersView.tsx';
import { CephView } from './components/operation/CephView.tsx';
import { TasksView } from './components/operation/TasksView.tsx';
import { operationPage, topTab } from './lib/places.ts';
import { GuestsRail } from './components/guests/GuestsRail.tsx';
import { GuestsView } from './components/guests/GuestsView.tsx';
import { JournalView } from './components/access/JournalView.tsx';
import { BackupView } from './components/backup/BackupView.tsx';
import { MovesView } from './components/moves/MovesView.tsx';
import { ServicesView } from './components/services/ServicesView.tsx';
import { PrintDocument } from './components/docs/PrintDocument.tsx';
import { isBuilt } from './engine/changePicture.ts';
import { useDateLocale, useDocumentLang, useT } from './i18n/index.ts';
import { JobReads } from './components/guided/JobReads.tsx';
import { ProjectSyncBanner } from './components/service/ProjectSyncBanner.tsx';
import { ReadWindow } from './components/service/ReadWindow.tsx';
import { Banner } from './components/ui/Banner.tsx';
import { Button } from './components/ui/Button.tsx';
import { BackupStep } from './components/wizard/BackupStep.tsx';
import { OperationsStep } from './components/wizard/OperationsStep.tsx';
import { ClusterStep } from './components/wizard/ClusterStep.tsx';
import { NetworkStep } from './components/wizard/NetworkStep.tsx';
import { ServersStep } from './components/wizard/ServersStep.tsx';
import { STEP_META } from './components/wizard/steps.ts';
import { goToElement, showField } from './lib/focusField.ts';
import { StepLayout } from './components/wizard/StepLayout.tsx';
import { RoomsStep } from './components/wizard/RoomsStep.tsx';
import { StorageStep } from './components/wizard/StorageStep.tsx';
import { setDeployMode } from './lib/deployMode.ts';
import { UpsView } from './components/ups/UpsView.tsx';
import { replaceRoute, useRoute, type WizardStep } from './lib/hashNav.ts';
import { countedCustomers, landingPage } from './lib/landing.ts';
import { makesProject } from './lib/making.ts';
import { usePrintMode } from './lib/printing.ts';
import { SignedOut } from './components/service/SignedOut.tsx';
import { hasService } from './lib/service.ts';
import { STORAGE_PREFIX } from './lib/appInfo.ts';
import type { Sample } from './model/samples.ts';
import type { ProjectData } from './model/schema.ts';
import {
  homeOf,
  isEmptyProject,
  namedProject,
  newProject,
  type FirstAnswers,
} from './store/newProject.ts';
import { useAccess, workFor } from './store/access.ts';
import { copiesOfOthers, useProjectSync } from './store/serviceProjects.ts';
import { projectLibrary, type LibraryResult, useLibraryIndex } from './store/projectLibrary.ts';
import {
  BACKUP_KEY,
  pickProjectData,
  projectStore,
  useProject,
  useSaveFailed,
} from './store/projectStore.ts';

const DISCLAIMER_KEY = `${STORAGE_PREFIX}:disclaimer`;

const STEP_COMPONENTS: Record<WizardStep, () => React.JSX.Element> = {
  servers: ServersStep,
  cluster: ClusterStep,
  network: NetworkStep,
  storage: StorageStep,
  backup: BackupStep,
  rooms: RoomsStep,
  operations: OperationsStep,
};

export default function App() {
  useDocumentLang();
  const t = useT();
  const dateLocale = useDateLocale();
  const [route, navigate] = useRoute();
  const imports = useImportSession();
  const { activeId, projects } = useLibraryIndex();
  const fromTab = useFromTab();
  const projectName = useProject((x) => x.config.meta.name);
  useEffect(keepPlaces, []);
  const hash = window.location.hash;
  useEffect(() => rememberPlace(activeId), [hash, activeId]);
  const printing = usePrintMode();
  const restoreError = useProject((s) => s.restoreError);
  const restoredFrom = useProject((s) => s.restoredFrom);
  const saveFailed = useSaveFailed();
  const dismissRestoreError = useProject((s) => s.dismissRestoreError);
  /** With the project that was open then: on the page of another one it says nothing any more. */
  const [outcome, setOutcome] = useState<{ of: string; is: ImportOutcome } | null>(null);
  const importOutcome =
    outcome && (outcome.is.ok ? outcome.is.name === projectName : outcome.of === activeId)
      ? outcome.is
      : null;
  const setImportOutcome = (is: ImportOutcome | null) => setOutcome(is && { of: activeId, is });
  const noOutcome = useCallback(() => setOutcome(null), []);
  const [libraryError, setLibraryProblem] = useState<{ error: string } | null>(null);
  // A new object each time: the same problem once more comes into sight again.
  const setLibraryError = (error: string | null) =>
    setLibraryProblem(error === null ? null : { error });
  const [disclaimerSeen, setDisclaimerSeen] = useState(
    () => localStorage.getItem(DISCLAIMER_KEY) === 'seen',
  );
  const live = useProject((s) => s);
  /** Nobody carries out its plan any more: it is found under the changes. */
  const runs = isHandedOver(live);
  const built = isBuilt(live.config, live.servers, live.checklistState, live.deployed);
  const empty = useMemo(() => isEmptyProject(pickProjectData(live)), [live]);
  /** Nobody has a project yet: the page starts with what there is, not with a finished design. */
  const first = empty && projects.length === 1;
  /** Someone came without an address: where to is only known once the service told what there is. */
  const arriving = window.location.hash === '';
  const access = useAccess();
  const { status } = useProjectSync();
  /** It does not answer: then with what this browser knows. */
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);
  const known = !hasService || status !== 'starting' || waited;
  /** Just signed in, and the projects are still on their way: an empty one would look like a loss. */
  const [others] = useState(copiesOfOthers);
  const filling = hasService && status === 'starting' && first;
  useEffect(() => {
    if (!arriving || !known) return;
    const ids = projects
      .map((e) => e.id)
      .filter((id) => !projectLibrary().read(id)?.config.meta.kept);
    const own = (customer: string) =>
      !first && ids.some((id) => access.projects[id]?.customer === customer);
    const open = pickProjectData(projectStore.getState());
    replaceRoute(
      landingPage({
        first,
        customers: countedCustomers(access.customers, own).length,
        projects: ids,
        open: { id: activeId, home: homeOf(open) },
      }),
    );
  }, [arriving, known, first, projects, access, activeId]);
  // Whoever looked at another page first finds the choice again, not an empty project.
  const unborn = known && first && route.view !== 'wizard';
  useEffect(() => {
    if (unborn && !arriving && route.view === 'home') replaceRoute({ view: 'start' });
  }, [unborn, arriving, route.view]);
  // For whom a project is made was chosen for these pages; the next one asks again.
  const makes = route.view === 'start' || route.view === 'import';
  useEffect(() => {
    if (!makes) workFor(null);
  }, [makes]);
  /** Opens a project that was just made or loaded. */
  const openNew = (project: ProjectData): LibraryResult => {
    const r = projectLibrary().begin(project);
    setLibraryError(r.ok ? null : r.error);
    return r;
  };
  const making = makesProject(route, imports, activeId);
  // Only the design and the change have a prepared one; every other page is about the cluster.
  const preparing = live.preparing !== undefined;
  const { leavePrepared } = live;
  const ownPage = ['wizard', 'health', 'change', 'ups', 'access', 'projects', 'customers'].includes(
    route.view,
  );
  useEffect(() => {
    if (preparing && !ownPage && !making) leavePrepared();
  }, [preparing, ownPage, making, leavePrepared]);
  /** Its first page, or its first question. */
  const showOpenProject = () => navigate(homeOf(pickProjectData(projectStore.getState())));
  /** Collector files dropped where it is not clear what they are for. */
  const [dropped, setDropped] = useState<CollectorText[]>([]);
  const openProject = (text: string, name = ''): boolean => {
    const r = openProjectFile(text, name);
    if ('library' in r) setLibraryError(r.library.ok ? null : r.library.error);
    else setImportOutcome(r);
    return 'ok' in r && r.ok;
  };
  /** New files for the import page: the same source once more is a newer read of it. */
  const toImport = (files: CollectorText[]) => {
    const { files: before } = importSession();
    setImportSession({
      files: [...before.filter((f) => !files.some((l) => l.source === f.source)), ...files],
      projectId: null,
    });
  };
  /** Files that are none of ours, or a project that is cut off: said, and nothing else is done. */
  const sayUnknown = (files: CollectorText[]) => {
    const unknown = files.filter((f) => fileKind(f.text) === 'unknown');
    const c = t.projects.importCluster;
    const say = (f: CollectorText) => (isBrokenProject(f.text) ? c.broken : c.notOurs)(f.source);
    if (unknown.length > 0) setImportOutcome({ ok: false, errors: unknown.map(say) });
  };
  const dropFiles = (files: CollectorText[]) => {
    sayUnknown(files);
    const opened = files
      .filter((f) => fileKind(f.text) === 'project')
      .map((f) => openProject(f.text))
      .some(Boolean);
    const collected = files.filter((f) => fileKind(f.text) === 'collector');
    if (collected.length === 0) {
      // Its own page, not the one that makes another project.
      if (opened && making) showOpenProject();
      return;
    }
    if (route.view === 'import') toImport(collected);
    else setDropped(collected);
  };
  // The page of its own is now part of the deployment plan.
  useEffect(() => {
    if (route.view !== 'deploy') return;
    setDeployMode('app');
    navigate({ view: 'output', tab: 'node' });
  }, [route.view, navigate]);
  const createProject = (answers: FirstAnswers, free: FreeStart | null, start: StartValues) => {
    // On to the first question that the start page has not asked.
    if (openNew(namedProject(answers, new Date(), free, start)).ok)
      showField('servers', 'cluster.nodeCount');
  };
  const pickSample = (sample: Sample) => {
    const project = sample.build();
    // Its name is on every document, so it is in the language of whoever opens it.
    project.config.meta.name = t.app.samples.items[sample.id]?.title ?? sample.title;
    project.config.meta.name = projectLibrary().freeName(project.config.meta.name);
    if (openNew(project).ok) navigate({ view: 'home' });
  };
  /** Files on the start page: a project opens, what the collector wrote goes to the import. */
  const startWithFiles = (files: CollectorText[], name: string) => {
    const saved = files.filter((f) => fileKind(f.text) === 'project');
    const rest = files.filter((f) => fileKind(f.text) === 'collector');
    // Of several, each keeps its own name.
    const called = saved.length === 1 ? name : '';
    const opened = saved.map((f) => openProject(f.text, called)).some(Boolean);
    sayUnknown(files);
    if (rest.length > 0) {
      toImport(rest);
      navigate({ view: 'import' });
    } else if (opened) showOpenProject();
  };

  const firstStep = STEP_META[0]!.id;
  const goToStep = (step: WizardStep) => navigate({ view: 'wizard', step });
  const step = route.view === 'wizard' ? route.step : null;
  // Coming back from another page, one goes on where one was.
  useEffect(() => {
    if (step) rememberStep(activeId, step);
  }, [activeId, step]);
  const StepComponent = step ? STEP_COMPONENTS[step] : null;
  /** The page of Operation this one is or belongs to. */
  const operation = operationPage(route.view);
  // A running cluster hands over with its documents; its plan is for another cluster like it.
  const handsOver = runs && route.view === 'output' && route.tab === 'export';
  /**
   * These are about the cluster as it runs, also while a change is open. The design and the
   * change itself show its target, and what is ordered for it.
   */
  const asItRuns =
    isInUse(live) &&
    (operation !== null ||
      route.view === 'home' ||
      route.view === 'docs' ||
      // Commands are for the servers as they are.
      route.view === 'snippets' ||
      (route.view === 'output' && route.tab !== 'order'));
  // Pages that are not about the open project, or need all the width.
  const fullWidth =
    route.view === 'home' ||
    route.view === 'start' ||
    route.view === 'projects' ||
    route.view === 'customers' ||
    route.view === 'compare' ||
    route.view === 'open' ||
    route.view === 'import' ||
    route.view === 'deploy' ||
    route.view === 'access' ||
    route.view === 'log' ||
    route.view === 'backups' ||
    (route.view === 'guests' && route.table === true);

  // The document needs the room, and Operation has the state of the cluster itself.
  const withHealth =
    !fullWidth &&
    !operation &&
    !handsOver &&
    route.view !== 'docs' &&
    route.view !== 'files' &&
    route.view !== 'snippets' &&
    route.view !== 'ups' &&
    route.view !== 'nic-names' &&
    route.view !== 'health';

  // Beside the design each change shows at once what it means; elsewhere one line is enough.
  const beside = withHealth && step !== null;

  // At the first start, and until it is confirmed where the commands and scripts are.
  const notice = !disclaimerSeen && (
    <Banner tone="warning" title={t.app.disclaimer.title}>
      <p>{hasService ? t.app.disclaimer.dataService : t.app.disclaimer.data}</p>
      <p className="mt-1">{t.app.disclaimer.commands}</p>
      <Button
        className="mt-2"
        onClick={() => {
          localStorage.setItem(DISCLAIMER_KEY, 'seen');
          setDisclaimerSeen(true);
        }}
      >
        {t.app.disclaimer.ok}
      </Button>
    </Banner>
  );

  // Once it is back, nobody has to hear any more that it is gone.
  const backAgain = fromTab?.what === 'deleted' && projects.some((p) => p.id === fromTab.id);
  const other = fromTab !== null &&
    !backAgain &&
    (fromTab.what === 'deleted' || fromTab.id === activeId) && ( // prettier-ignore
      // On top, where somebody looks whose page has just become another one.
      <div className="sticky top-[var(--header-h,4rem)] z-[15] mx-auto w-full max-w-[1920px] px-4 pt-4 sm:px-6">
        {/* It lies over the page: what scrolls by must not show through it. */}
        <div className="rounded-lg bg-white shadow-lg dark:bg-slate-950">
          <Banner
            tone={fromTab.what === 'deleted' ? 'warning' : 'info'}
            title={
              fromTab.what === 'deleted'
                ? t.app.taken(fromTab.name, projectName)
                : t.app.changedElsewhere(fromTab.name)
            }
            onDismiss={() => sayFromTab(null)}
          >
            {fromTab.what === 'deleted' && hasService && (
              <Button onClick={() => goToElement('#/projects', ['[data-part="deleted"]'])}>
                {t.projects.versions.deletedTitle}
              </Button>
            )}
          </Banner>
        </div>
      </div>
    );

  /** On the page of a customer, the header must not show the cluster of another one. */
  const theirs = route.view === 'customers' && route.customer !== undefined && access.projects[activeId]?.customer !== route.customer ? access.customers.find((c) => c.id === route.customer) : undefined; // prettier-ignore
  const foreign = theirs ? customerName(theirs, t) : '';

  // Somebody else signed in at this browser: what the one before left is never shown to them.
  if (arriving || (others && status === 'starting'))
    return <p className="p-6 text-sm">{t.projects.versions.loading}</p>;
  return (
    <AsItRuns value={asItRuns}>
      <div className="flex min-h-screen flex-col print:hidden">
        <a
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
          className="sr-only z-50 rounded-md bg-accent-500 px-3 py-2 text-sm font-medium text-slate-950 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t.app.skipToContent}
        </a>
        <TopBar
          tab={topTab(route, runs, built)}
          built={built}
          view={route.view}
          making={making || unborn}
          foreign={foreign}
          onOpenProject={first ? null : showOpenProject}
          onShowProject={showOpenProject}
          onViewChange={(v) =>
            navigate(
              v === 'wizard'
                ? { view: 'wizard', step: lastStep(activeId) ?? firstStep }
                : v === 'home' || v === 'docs' || v === 'guests' || v === 'operation'
                  ? { view: v }
                  : { view: 'output', tab: 'overview' },
            )
          }
          onOpenSamples={() => navigate({ view: 'start', with: 'sample' })}
          onLibraryResult={(r) => setLibraryError(r.ok ? null : r.error)}
          onCreate={() => navigate({ view: 'start' })}
          onImport={() => navigate({ view: 'import' })}
          onPlanChange={() => navigate({ view: 'change' })}
          onAccess={() => navigate({ view: 'access' })}
        />
        {other}

        <div
          className={`mx-auto grid w-full max-w-[1920px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 ${fullWidth ? '' : !beside ? 'lg:grid-cols-[220px_minmax(0,1fr)]' : 'lg:grid-cols-[220px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_340px] 2xl:grid-cols-[260px_minmax(0,1fr)_380px]'}`}
        >
          {!fullWidth && (
            <div className="lg:sticky lg:top-[calc(var(--header-h,4rem)+1rem)] lg:self-start">
              {operation && !(operation === 'connections' && !built) ? (
                <OperationRail current={operation} />
              ) : route.view === 'wizard' ||
                route.view === 'connections' ||
                route.view === 'health' ||
                route.view === 'ups' ? (
                // Setting up a UPS is a part of the step where it is chosen.
                <StepRail
                  current={route.view === 'ups' ? 'rooms' : step}
                  page={route.view}
                  connections={hasService && !built}
                  onSelect={goToStep}
                />
              ) : route.view === 'docs' ||
                route.view === 'files' ||
                route.view === 'snippets' ||
                handsOver ? (
                <DocsRail
                  current={
                    route.view === 'files' || route.view === 'snippets'
                      ? route.view
                      : handsOver
                        ? 'output'
                        : 'docs'
                  }
                />
              ) : route.view === 'guests' || route.view === 'moves' || route.view === 'services' ? (
                <GuestsRail />
              ) : route.view === 'output' && !runs ? (
                <PlanRail
                  current={route.tab}
                  onSelect={(tab) => navigate({ view: 'output', tab })}
                />
              ) : (
                <ChangeRail
                  plan={route.view === 'output' ? route.tab : null}
                  nics={route.view === 'nic-names'}
                  onPlan={(tab) => navigate({ view: 'output', tab })}
                />
              )}
            </div>
          )}

          <main
            id="main"
            tabIndex={-1}
            className="flex min-w-0 flex-col gap-4 outline-none max-lg:pb-20 print:pb-0"
          >
            <JobReads key={activeId} />
            <ProjectSyncBanner quiet={route.view === 'projects' || route.view === 'customers'} />
            {/* Someone new reads first what to do. */}
            {!first && route.view === 'output' && notice}
            {restoreError && (
              <Banner
                tone="warning"
                title={t.app.restoreErrorTitle}
                onDismiss={dismissRestoreError}
              >
                {restoredFrom
                  ? t.app.restoredCopyBody(
                      new Date(restoredFrom).toLocaleString(dateLocale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                      BACKUP_KEY,
                      t.common.validationError(restoreError),
                    )
                  : t.app.restoreErrorBody(BACKUP_KEY, t.common.validationError(restoreError))}
              </Banner>
            )}
            {saveFailed && (
              // In sight wherever somebody types: all of it would be gone.
              <div className="sticky top-[calc(var(--header-h,4rem)+0.5rem)] z-10 rounded-lg bg-white shadow-lg dark:bg-slate-900">
                <Banner tone="error" title={t.app.saveFailedTitle}>
                  <p>{hasService ? t.app.saveFailedService : t.app.saveFailedBody}</p>
                </Banner>
              </div>
            )}
            {libraryError && (
              <Banner
                tone="error"
                title={t.projects.failed}
                shows={libraryError}
                onDismiss={() => setLibraryError(null)}
              >
                {t.projects.failedBody(t.common.validationError(libraryError.error))}
              </Banner>
            )}
            {dropped.length > 0 && (
              <Banner
                tone="info"
                title={t.projects.importCluster.dropped}
                onDismiss={() => setDropped([])}
              >
                <p>{t.projects.importCluster.droppedText}</p>
                <Button
                  className="mt-2"
                  onClick={() => {
                    setImportSession({ files: dropped, projectId: null });
                    setDropped([]);
                    navigate({ view: 'import' });
                  }}
                >
                  {t.projects.importCluster.droppedNew}
                </Button>
              </Banner>
            )}
            {importOutcome?.ok === true && (
              <PassingBanner title={t.projects.imported(importOutcome.name)} onGone={noOutcome} />
            )}
            {importOutcome?.ok === false && (
              <Banner
                tone="error"
                title={t.app.importFailed}
                shows={outcome}
                onDismiss={() => setImportOutcome(null)}
              >
                <ul className="list-disc space-y-0.5 pl-4 font-mono text-xs">
                  {importOutcome.errors.map((e) => (
                    <li key={e}>{t.common.validationError(e)}</li>
                  ))}
                </ul>
              </Banner>
            )}

            {filling && (
              <p role="status" className="mx-auto w-full max-w-6xl text-sm">
                {t.projects.versions.loading}
              </p>
            )}
            {!filling && (
              <PageGuard about={`${activeId} ${window.location.hash}`}>
                {withHealth && <HealthLine route={route} />}
                {step && StepComponent ? (
                  <StepLayout
                    step={step}
                    onNavigate={goToStep}
                    onFinish={() => navigate({ view: 'output', tab: 'overview' })}
                  >
                    <StepComponent />
                  </StepLayout>
                ) : route.view === 'output' ? (
                  <OutputView
                    tab={route.tab}
                    onTabChange={(tab) => navigate({ view: 'output', tab })}
                    onPlanChange={() => navigate({ view: 'change' })}
                  />
                ) : route.view === 'home' ? (
                  <HomeView key={activeId} />
                ) : route.view === 'docs' ? (
                  <DocsView />
                ) : route.view === 'files' ? (
                  <FilesView />
                ) : route.view === 'snippets' ? (
                  <SnippetsView key={activeId} />
                ) : route.view === 'operation' ? (
                  <OperationView key={activeId} />
                ) : route.view === 'trouble' ? (
                  <TroubleView
                    key={`${activeId} ${route.guest} ${route.node}`}
                    guest={route.guest}
                    node={route.node}
                  />
                ) : route.view === 'bring-back' ? (
                  <BringBackView key={`${activeId} ${route.guest}`} guest={route.guest} />
                ) : route.view === 'maintenance' ? (
                  <UpdatesView key={activeId} only={route.node} />
                ) : route.view === 'servers' ? (
                  <ServersView key={activeId} node={route.node} />
                ) : route.view === 'tasks' ? (
                  <TasksView key={activeId} />
                ) : route.view === 'ceph' ? (
                  <CephView key={activeId} />
                ) : route.view === 'loss' ? (
                  <LossView key={`${activeId} ${route.guest}`} guest={route.guest} />
                ) : route.view === 'connections' ? (
                  <ConnectionsView key={activeId} />
                ) : route.view === 'check' ? (
                  built ? (
                    <DesignCheckView key={activeId} />
                  ) : (
                    <NotYet view="check" />
                  )
                ) : route.view === 'restore-test' ? (
                  <RestoreTestView key={activeId} onBack={() => navigate({ view: 'loss' })} />
                ) : route.view === 'security' ? (
                  <SecurityView key={activeId} />
                ) : route.view === 'nic-names' ? (
                  <NicNamesView key={activeId} onBack={() => navigate({ view: 'change' })} />
                ) : !built && route.view === 'updates' ? (
                  <NotYet view="updates" />
                ) : route.view === 'updates' ? (
                  <UpdatesView key={activeId} />
                ) : route.view === 'rebuild' ? (
                  <RebuildView
                    key={activeId}
                    onCreate={(project) => {
                      if (openNew(project).ok) navigate({ view: 'output', tab: 'overview' });
                    }}
                    onBack={() => navigate({ view: 'loss' })}
                  />
                ) : route.view === 'health' ? (
                  <HealthView key={activeId} />
                ) : route.view === 'guests' ? (
                  <GuestsView />
                ) : route.view === 'moves' ? (
                  <MovesView key={activeId} />
                ) : route.view === 'services' ? (
                  <ServicesView key={activeId} />
                ) : route.view === 'change' ? (
                  <ChangeView
                    key={activeId}
                    onEditTarget={() => navigate({ view: 'wizard', step: firstStep })}
                    onDone={(r) => setLibraryError(r.ok ? null : r.error)}
                    repair={route.repair}
                    removing={route.remove}
                  />
                ) : route.view === 'start' ? (
                  <StartView
                    chosen={route.with}
                    first={first}
                    suggestedName={projectLibrary().freeName(newProject().config.meta.name)}
                    onChoose={(what) => navigate({ view: 'start', with: what })}
                    onRunning={() => navigate({ view: 'import' })}
                    onCreate={createProject}
                    onSample={pickSample}
                    onFiles={startWithFiles}
                    onBack={() => navigate({ view: 'projects' })}
                  />
                ) : route.view === 'projects' ? (
                  <ProjectsView
                    onOpen={navigate}
                    onCreate={() => navigate({ view: 'start' })}
                    onImport={() => navigate({ view: 'import' })}
                    onCompare={(a, b) => navigate({ view: 'compare', a: { id: a }, b: { id: b } })}
                    onResult={(r) => setLibraryError(r.ok ? null : r.error)}
                  />
                ) : route.view === 'customers' ? (
                  <CustomersView
                    id={route.customer}
                    onOpen={navigate}
                    onCreate={() => navigate({ view: 'start' })}
                    onResult={(r) => setLibraryError(r.ok ? null : r.error)}
                  />
                ) : route.view === 'compare' ? (
                  <CompareView
                    a={route.a ?? null}
                    b={route.b ?? null}
                    onChange={(a, b) => navigate({ view: 'compare', a, b })}
                    onOpened={(r, home) => {
                      setLibraryError(r.ok ? null : r.error);
                      if (r.ok) navigate(home);
                    }}
                    onBack={() => navigate({ view: 'projects' })}
                  />
                ) : route.view === 'import' ? (
                  <ImportClusterView
                    onCreate={openNew}
                    onProjectFile={(text) => {
                      if (openProject(text)) showOpenProject();
                    }}
                    onFiles={toImport}
                    onOpenOperation={() => navigate({ view: 'operation' })}
                    onOpenWizard={() => navigate({ view: 'wizard', step: 'servers' })}
                    onOpenGuests={() => navigate({ view: 'guests' })}
                    onBack={() => navigate({ view: first ? 'start' : 'projects' })}
                  />
                ) : route.view === 'ups' ? (
                  <UpsView onBack={() => navigate({ view: 'wizard', step: 'rooms' })} />
                ) : route.view === 'access' ? (
                  <AccessView />
                ) : route.view === 'log' ? (
                  <JournalView />
                ) : route.view === 'backups' ? (
                  <BackupView />
                ) : route.view === 'open' ? (
                  <OpenShared
                    key={route.payload}
                    payload={route.payload}
                    onDone={(r) => {
                      if (r && !r.ok) setLibraryError(r.error);
                      navigate({ view: 'home' });
                    }}
                  />
                ) : null}
              </PageGuard>
            )}
            {first && notice && <div className="mx-auto w-full max-w-6xl">{notice}</div>}
          </main>

          {beside && (
            <div className="hidden lg:sticky lg:top-[calc(var(--header-h,4rem)+1rem)] lg:block lg:self-start">
              <PageGuard about={`${activeId} ${step}`}>
                <HealthSidebar step={step!} />
              </PageGuard>
            </div>
          )}
        </div>
        <AppFooter className="mx-auto w-full max-w-[1920px] px-4 py-4 sm:px-6" />
      </div>
      {printing && <PrintDocument />}
      {hasService && <SignedOut />}
      <ActivityPanel making={making} view={route.view} />
      <ReadWindow key={`window ${activeId}`} />
      <Followers key={activeId} view={route.view} />
      <ForeignRead />
      <HeldEdit />
      <Settle key={`settle ${activeId}`} />
      <OnThisPage />
      <WayBack key={`way ${activeId}`} route={route} />
      <PageTitle route={route} making={making || unborn} />
      <PageFileDrop onFiles={dropFiles} />
    </AsItRuns>
  );
}
