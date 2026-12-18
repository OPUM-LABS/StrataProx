import { useState } from 'react';
import { HealthSidebar } from './components/layout/HealthSidebar.tsx';
import { SamplesDialog } from './components/layout/SamplesDialog.tsx';
import { StepRail } from './components/layout/StepRail.tsx';
import { AppFooter } from './components/layout/AppFooter.tsx';
import { ChangeRail } from './components/layout/ChangeRail.tsx';
import { TopBar, type ImportOutcome } from './components/layout/TopBar.tsx';
import { ChangeView } from './components/change/ChangeView.tsx';
import { CompareView } from './components/compare/CompareView.tsx';
import { OpenShared } from './components/layout/OpenShared.tsx';
import { OutputView } from './components/output/OutputView.tsx';
import { PlanRail } from './components/output/PlanRail.tsx';
import { PrintDocument } from './components/output/PrintDocument.tsx';
import { LocaleOverride, useDocumentLang, useT } from './i18n/index.ts';
import { Banner } from './components/ui/Banner.tsx';
import { Button } from './components/ui/Button.tsx';
import { BackupStep } from './components/wizard/BackupStep.tsx';
import { ClusterStep } from './components/wizard/ClusterStep.tsx';
import { NetworkStep } from './components/wizard/NetworkStep.tsx';
import { ServersStep } from './components/wizard/ServersStep.tsx';
import { stepsFor } from './components/wizard/steps.ts';
import { StepLayout } from './components/wizard/StepLayout.tsx';
import { StorageStep } from './components/wizard/StorageStep.tsx';
import { useRoute, type WizardStep } from './lib/hashNav.ts';
import { usePrintMode, usePrintOptions } from './lib/printing.ts';
import { STORAGE_PREFIX } from './lib/appInfo.ts';
import type { Sample } from './model/samples.ts';
import { projectLibrary } from './store/projectLibrary.ts';
import { BACKUP_KEY, projectStore, useProject } from './store/projectStore.ts';

const WELCOME_KEY = `${STORAGE_PREFIX}:welcome`;

const STEP_COMPONENTS: Record<WizardStep, () => React.JSX.Element> = {
  servers: ServersStep,
  cluster: ClusterStep,
  network: NetworkStep,
  storage: StorageStep,
  backup: BackupStep,
};

export default function App() {
  useDocumentLang();
  const t = useT();
  const [route, navigate] = useRoute();
  const printing = usePrintMode();
  const printOptions = usePrintOptions();
  const restoreError = useProject((s) => s.restoreError);
  const dismissRestoreError = useProject((s) => s.dismissRestoreError);
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const changeName = useProject((s) => s.change?.name ?? null);
  const [welcomeDismissed, setWelcomeDismissed] = useState(
    () => localStorage.getItem(WELCOME_KEY) === 'dismissed',
  );
  const pristine = useProject((s) => s.config.meta.createdAt === s.config.meta.updatedAt);
  const dismissWelcome = () => {
    localStorage.setItem(WELCOME_KEY, 'dismissed');
    setWelcomeDismissed(true);
  };
  const pickSample = (sample: Sample) => {
    // An untouched project is simply replaced; otherwise the sample becomes a project of its
    // own and the open one stays in the list.
    if (pristine) projectStore.getState().loadProject(sample.build());
    else {
      const added = projectLibrary().add(sample.build());
      setLibraryError(added.ok ? null : added.error);
      if (!added.ok) return;
    }
    setSamplesOpen(false);
    dismissWelcome();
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
  const fullWidth = route.view === 'compare' || route.view === 'open';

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
                : { view: 'output', tab: 'overview' },
            )
          }
          onImport={setImportOutcome}
          onOpenSamples={() => setSamplesOpen(true)}
          onLibraryResult={(r) => setLibraryError(r.ok ? null : r.error)}
          onCompare={() => navigate({ view: 'compare' })}
          onPlanChange={() => navigate({ view: 'change' })}
        />

        <div
          className={`mx-auto grid w-full max-w-[1920px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 ${fullWidth ? '' : 'lg:grid-cols-[220px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_340px] 2xl:grid-cols-[260px_minmax(0,1fr)_380px]'}`}
        >
          {!fullWidth && (
            <div className="lg:sticky lg:top-20 lg:self-start">
              {route.view === 'wizard' ? (
                <StepRail current={step} onSelect={goToStep} />
              ) : route.view === 'change' ? (
                <ChangeRail />
              ) : (
                <PlanRail
                  current={route.tab}
                  onSelect={(tab) => navigate({ view: 'output', tab })}
                />
              )}
            </div>
          )}

          <main id="main" tabIndex={-1} className="flex min-w-0 flex-col gap-4 outline-none">
            {pristine && !welcomeDismissed && route.view === 'wizard' && (
              <Banner tone="info" title={t.app.welcome.title} onDismiss={dismissWelcome}>
                <span className="mt-1 mb-2 flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => pickMode('new')}>
                    {t.wizard.mode.newLabel}
                  </Button>
                  <Button onClick={() => pickMode('existing')}>
                    {t.wizard.mode.existingLabel}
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
            {changeName && route.view !== 'change' && (
              <Banner tone="info" title={t.projects.change.banner(changeName)}>
                <span className="mt-1 mb-1 block">{t.projects.change.bannerText}</span>
                <Button variant="primary" onClick={() => navigate({ view: 'change' })}>
                  {t.projects.change.open}
                </Button>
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
              />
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

          {!fullWidth && (
            <div className="lg:sticky lg:top-20 lg:self-start">
              <HealthSidebar step={step ?? undefined} />
            </div>
          )}
        </div>
        <AppFooter className="mx-auto w-full max-w-[1920px] px-4 py-4 sm:px-6" />
      </div>
      <SamplesDialog open={samplesOpen} onPick={pickSample} onClose={() => setSamplesOpen(false)} />
      {printing && (
        // In the language chosen in the export panel (the UI's by default).
        <LocaleOverride.Provider value={printOptions.locale}>
          <PrintDocument />
        </LocaleOverride.Provider>
      )}
    </>
  );
}
