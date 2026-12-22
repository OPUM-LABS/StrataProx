import { useEffect, useState } from 'react';
import { HealthSidebar } from './components/layout/HealthSidebar.tsx';
import { SamplesDialog } from './components/layout/SamplesDialog.tsx';
import { StepRail } from './components/layout/StepRail.tsx';
import { AppFooter } from './components/layout/AppFooter.tsx';
import { ChangeRail } from './components/layout/ChangeRail.tsx';
import { TopBar } from './components/layout/TopBar.tsx';
import { PageFileDrop } from './components/import/PageFileDrop.tsx';
import type { CollectorText } from './components/wizard/CollectorInput.tsx';
import { fileKind } from './engine/collector.ts';
import { openProjectFile, type ImportOutcome } from './store/openProjectFile.ts';
import { setImportSession, importSession } from './store/importSession.ts';
import { ChangeView } from './components/change/ChangeView.tsx';
import { ImportClusterView } from './components/import/ImportClusterView.tsx';
import { CompareView } from './components/compare/CompareView.tsx';
import { OpenShared } from './components/layout/OpenShared.tsx';
import { OutputView } from './components/output/OutputView.tsx';
import { PlanRail } from './components/output/PlanRail.tsx';
import { DocsRail } from './components/docs/DocsRail.tsx';
import { DocsView } from './components/docs/DocsView.tsx';
import { OperationRail } from './components/operation/OperationRail.tsx';
import { OperationView } from './components/operation/OperationView.tsx';
import { GuestsRail } from './components/guests/GuestsRail.tsx';
import { GuestsView } from './components/guests/GuestsView.tsx';
import { PrintDocument } from './components/docs/PrintDocument.tsx';
import { useDocumentLang, useT } from './i18n/index.ts';
import { ProjectSyncBanner } from './components/service/ProjectSyncBanner.tsx';
import { Banner } from './components/ui/Banner.tsx';
import { Button } from './components/ui/Button.tsx';
import { BackupStep } from './components/wizard/BackupStep.tsx';
import { OperationsStep } from './components/wizard/OperationsStep.tsx';
import { ClusterStep } from './components/wizard/ClusterStep.tsx';
import { NetworkStep } from './components/wizard/NetworkStep.tsx';
import { ServersStep } from './components/wizard/ServersStep.tsx';
import { stepsFor } from './components/wizard/steps.ts';
import { StepLayout } from './components/wizard/StepLayout.tsx';
import { StorageStep } from './components/wizard/StorageStep.tsx';
import { setDeployMode } from './lib/deployMode.ts';
import { UpsView } from './components/ups/UpsView.tsx';
import { useRoute, type WizardStep } from './lib/hashNav.ts';
import { usePrintMode } from './lib/printing.ts';
import { useSignedOut } from './lib/service.ts';
import { STORAGE_PREFIX } from './lib/appInfo.ts';
import type { Sample } from './model/samples.ts';
import type { ProjectData } from './model/schema.ts';
import { projectLibrary, type LibraryResult, useLibraryIndex } from './store/projectLibrary.ts';
import { BACKUP_KEY, projectStore, useProject } from './store/projectStore.ts';

const WELCOME_KEY = `${STORAGE_PREFIX}:welcome`;
const DISCLAIMER_KEY = `${STORAGE_PREFIX}:disclaimer`;

const STEP_COMPONENTS: Record<WizardStep, () => React.JSX.Element> = {
  servers: ServersStep,
  cluster: ClusterStep,
  network: NetworkStep,
  storage: StorageStep,
  backup: BackupStep,
  operations: OperationsStep,
};

export default function App() {
  useDocumentLang();
  const t = useT();
  const [route, navigate] = useRoute();
  const { activeId } = useLibraryIndex();
  const printing = usePrintMode();
  const signedOut = useSignedOut();
  const restoreError = useProject((s) => s.restoreError);
  const dismissRestoreError = useProject((s) => s.dismissRestoreError);
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [welcomeDismissed, setWelcomeDismissed] = useState(
    () => localStorage.getItem(WELCOME_KEY) === 'dismissed',
  );
  const [disclaimerSeen, setDisclaimerSeen] = useState(
    () => localStorage.getItem(DISCLAIMER_KEY) === 'seen',
  );
  const pristine = useProject((s) => s.config.meta.createdAt === s.config.meta.updatedAt);
  const dismissWelcome = () => {
    localStorage.setItem(WELCOME_KEY, 'dismissed');
    setWelcomeDismissed(true);
  };
  /**
   * An untouched project is simply replaced; otherwise the new one becomes a project of its
   * own and the open one stays in the list.
   */
  const openNew = (project: ProjectData): LibraryResult => {
    if (pristine) projectStore.getState().loadProject(project);
    else {
      const added = projectLibrary().add(project);
      setLibraryError(added.ok ? null : added.error);
      if (!added.ok) return added;
    }
    dismissWelcome();
    return { ok: true };
  };
  /** Collector files dropped where it is not clear what they are for. */
  const [dropped, setDropped] = useState<CollectorText[]>([]);
  const openProject = (text: string) => {
    const r = openProjectFile(text);
    if ('library' in r) setLibraryError(r.library.ok ? null : r.library.error);
    else setImportOutcome(r);
  };
  /** New files for the import page: the same source once more is a newer read of it. */
  const toImport = (files: CollectorText[]) => {
    const { files: before } = importSession();
    setImportSession({
      files: [...before.filter((f) => !files.some((l) => l.source === f.source)), ...files],
      projectId: null,
    });
  };
  const dropFiles = (files: CollectorText[]) => {
    const unknown = files.filter((f) => fileKind(f.text) === 'unknown');
    if (unknown.length > 0)
      setImportOutcome({
        ok: false,
        errors: unknown.map((f) => t.projects.importCluster.notOurs(f.source)),
      });
    files.filter((f) => fileKind(f.text) === 'project').forEach((f) => openProject(f.text));
    const collected = files.filter((f) => fileKind(f.text) === 'collector');
    if (collected.length === 0) return;
    if (route.view === 'import') toImport(collected);
    else setDropped(collected);
  };
  // The page of its own is now part of the deployment plan.
  useEffect(() => {
    if (route.view !== 'deploy') return;
    setDeployMode('app');
    navigate({ view: 'output', tab: 'node' });
  }, [route.view, navigate]);
  const pickSample = (sample: Sample) => {
    if (!openNew(sample.build()).ok) return;
    setSamplesOpen(false);
    navigate({ view: 'wizard', step: 'cluster' });
  };
  const pickMode = (next: 'new' | 'existing') => {
    projectStore.getState().updateMeta({ mode: next });
    dismissWelcome();
    navigate({ view: 'wizard', step: next === 'existing' ? 'servers' : 'cluster' });
  };

  const mode = useProject((s) => s.config.meta.mode);
  const firstStep = stepsFor(mode)[0]!.id;
  const goToStep = (step: WizardStep) => navigate({ view: 'wizard', step });
  // The Servers step exists only for existing servers.
  const step =
    route.view === 'wizard' && route.step === 'servers' && mode !== 'existing'
      ? 'cluster'
      : route.view === 'wizard'
        ? route.step
        : null;
  const StepComponent = step ? STEP_COMPONENTS[step] : null;
  // Pages without the step rail and the health sidebar.
  const fullWidth =
    route.view === 'compare' ||
    route.view === 'open' ||
    route.view === 'import' ||
    route.view === 'deploy' ||
    route.view === 'ups';

  // The document needs the room, and the Operation page has the health of the cluster itself.
  const withHealth = !fullWidth && route.view !== 'docs' && route.view !== 'operation';

  return (
    <>
      <div className="flex min-h-screen flex-col print:hidden">
        <a
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
          className="sr-only z-50 rounded-md bg-accent-500 px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t.app.skipToContent}
        </a>
        <TopBar
          view={route.view}
          onViewChange={(v) =>
            navigate(
              v === 'wizard'
                ? { view: 'wizard', step: firstStep }
                : v === 'docs' || v === 'guests' || v === 'operation'
                  ? { view: v }
                  : { view: 'output', tab: 'overview' },
            )
          }
          onOpenSamples={() => setSamplesOpen(true)}
          onLibraryResult={(r) => setLibraryError(r.ok ? null : r.error)}
          onCompare={() => navigate({ view: 'compare' })}
          onImport={() => navigate({ view: 'import' })}
          onPlanChange={() => navigate({ view: 'change' })}
          onDeploy={() => {
            setDeployMode('app');
            navigate({ view: 'output', tab: 'node' });
          }}
        />

        <div
          className={`mx-auto grid w-full max-w-[1920px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 ${fullWidth ? '' : !withHealth ? 'lg:grid-cols-[220px_minmax(0,1fr)]' : 'lg:grid-cols-[220px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_340px] 2xl:grid-cols-[260px_minmax(0,1fr)_380px]'}`}
        >
          {!fullWidth && (
            <div className="lg:sticky lg:top-[calc(var(--header-h,4rem)+1rem)] lg:self-start">
              {route.view === 'wizard' ? (
                <StepRail current={step} onSelect={goToStep} />
              ) : route.view === 'change' ? (
                <ChangeRail />
              ) : route.view === 'docs' ? (
                <DocsRail />
              ) : route.view === 'operation' ? (
                <OperationRail />
              ) : route.view === 'guests' ? (
                <GuestsRail />
              ) : (
                <PlanRail
                  current={route.tab}
                  onSelect={(tab) => navigate({ view: 'output', tab })}
                />
              )}
            </div>
          )}

          <main id="main" tabIndex={-1} className="flex min-w-0 flex-col gap-4 outline-none">
            <ProjectSyncBanner />
            {signedOut && (
              <Banner tone="warning" title={t.service.signedOut.title}>
                <p>{t.service.signedOut.text}</p>
                <Button className="mt-2" onClick={() => window.location.reload()}>
                  {t.service.signedOut.again}
                </Button>
              </Banner>
            )}
            {!disclaimerSeen && (
              <Banner tone="warning" title={t.app.disclaimer.title}>
                <p>{t.app.disclaimer.data}</p>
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
            )}
            {pristine && !welcomeDismissed && route.view === 'wizard' && (
              <Banner tone="info" title={t.app.welcome.title} onDismiss={dismissWelcome}>
                <span className="mt-1 mb-2 flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => pickMode('new')}>
                    {t.wizard.mode.newLabel}
                  </Button>
                  <Button onClick={() => pickMode('existing')}>
                    {t.wizard.mode.existingLabel}
                  </Button>
                  <Button onClick={() => navigate({ view: 'import' })}>
                    {t.projects.importCluster.welcome}
                  </Button>
                </span>
                {t.app.welcome.before}{' '}
                <button
                  type="button"
                  onClick={() => setSamplesOpen(true)}
                  className="font-medium underline underline-offset-2"
                >
                  {t.app.welcome.link}
                </button>{' '}
                {t.app.welcome.after}
              </Banner>
            )}
            {restoreError && (
              <Banner
                tone="warning"
                title={t.app.restoreErrorTitle}
                onDismiss={dismissRestoreError}
              >
                {t.app.restoreErrorBody(BACKUP_KEY, t.common.validationError(restoreError))}
              </Banner>
            )}
            {libraryError && (
              <Banner
                tone="error"
                title={t.projects.failed}
                onDismiss={() => setLibraryError(null)}
              >
                {t.projects.failedBody(libraryError)}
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
              <Banner
                tone="success"
                title={t.projects.imported(importOutcome.name)}
                onDismiss={() => setImportOutcome(null)}
              />
            )}
            {importOutcome?.ok === false && (
              <Banner
                tone="error"
                title={t.app.importFailed}
                onDismiss={() => setImportOutcome(null)}
              >
                <ul className="list-disc space-y-0.5 pl-4 font-mono text-xs">
                  {importOutcome.errors.map((e) => (
                    <li key={e}>{t.common.validationError(e)}</li>
                  ))}
                </ul>
              </Banner>
            )}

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
            ) : route.view === 'docs' ? (
              <DocsView />
            ) : route.view === 'operation' ? (
              <OperationView key={activeId} />
            ) : route.view === 'guests' ? (
              <GuestsView />
            ) : route.view === 'change' ? (
              <ChangeView
                onEditTarget={() => navigate({ view: 'wizard', step: firstStep })}
                onDone={(r) => setLibraryError(r.ok ? null : r.error)}
                repair={route.repair}
              />
            ) : route.view === 'compare' ? (
              <CompareView
                onOpened={(r) => {
                  setLibraryError(r.ok ? null : r.error);
                  if (r.ok) navigate({ view: 'output', tab: 'overview' });
                }}
                onBack={() => navigate({ view: 'output', tab: 'overview' })}
              />
            ) : route.view === 'import' ? (
              <ImportClusterView
                onCreate={openNew}
                onProjectFile={openProject}
                onFiles={toImport}
                onOpenWizard={() => navigate({ view: 'wizard', step: 'servers' })}
                onOpenGuests={() => navigate({ view: 'guests' })}
                onBack={() => navigate({ view: 'wizard', step: firstStep })}
              />
            ) : route.view === 'ups' ? (
              <UpsView onBack={() => navigate({ view: 'wizard', step: 'operations' })} />
            ) : route.view === 'open' ? (
              <OpenShared
                key={route.payload}
                payload={route.payload}
                onDone={(r) => {
                  if (r && !r.ok) setLibraryError(r.error);
                  dismissWelcome();
                  navigate({ view: 'output', tab: 'overview' });
                }}
              />
            ) : null}
          </main>

          {withHealth && (
            <div className="lg:sticky lg:top-[calc(var(--header-h,4rem)+1rem)] lg:self-start">
              <HealthSidebar step={step ?? undefined} />
            </div>
          )}
        </div>
        <AppFooter className="mx-auto w-full max-w-[1920px] px-4 py-4 sm:px-6" />
      </div>
      <SamplesDialog open={samplesOpen} onPick={pickSample} onClose={() => setSamplesOpen(false)} />
      {printing && <PrintDocument />}
      <PageFileDrop onFiles={dropFiles} />
    </>
  );
}
