import { useState } from 'react';
import { HealthSidebar } from './components/layout/HealthSidebar.tsx';
import { SamplesDialog } from './components/layout/SamplesDialog.tsx';
import { StepRail } from './components/layout/StepRail.tsx';
import { TopBar, type ImportOutcome } from './components/layout/TopBar.tsx';
import { OutputView } from './components/output/OutputView.tsx';
import { PrintDocument } from './components/output/PrintDocument.tsx';
import { Banner } from './components/ui/Banner.tsx';
import { BackupStep } from './components/wizard/BackupStep.tsx';
import { ClusterStep } from './components/wizard/ClusterStep.tsx';
import { NetworkStep } from './components/wizard/NetworkStep.tsx';
import { StepLayout } from './components/wizard/StepLayout.tsx';
import { StorageStep } from './components/wizard/StorageStep.tsx';
import { useRoute, type WizardStep } from './lib/hashNav.ts';
import { usePrintMode } from './lib/printing.ts';
import { STORAGE_PREFIX } from './lib/appInfo.ts';
import type { Sample } from './model/samples.ts';
import { projectStore, useProject } from './store/projectStore.ts';

const WELCOME_KEY = `${STORAGE_PREFIX}:welcome`;

const STEP_COMPONENTS: Record<WizardStep, () => React.JSX.Element> = {
  cluster: ClusterStep,
  network: NetworkStep,
  storage: StorageStep,
  backup: BackupStep,
};

export default function App() {
  const [route, navigate] = useRoute();
  const printing = usePrintMode();
  const restoreError = useProject((s) => s.restoreError);
  const dismissRestoreError = useProject((s) => s.dismissRestoreError);
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(
    () => localStorage.getItem(WELCOME_KEY) === 'dismissed',
  );
  const pristine = useProject((s) => s.config.meta.createdAt === s.config.meta.updatedAt);
  const dismissWelcome = () => {
    localStorage.setItem(WELCOME_KEY, 'dismissed');
    setWelcomeDismissed(true);
  };
  const pickSample = (sample: Sample) => {
    if (!pristine && !window.confirm(`Replace the current project with "${sample.title}"?`)) return;
    projectStore.getState().loadProject(sample.build());
    setSamplesOpen(false);
    dismissWelcome();
    navigate({ view: 'wizard', step: 'cluster' });
  };

  const goToStep = (step: WizardStep) => navigate({ view: 'wizard', step });
  const StepComponent = route.view === 'wizard' ? STEP_COMPONENTS[route.step] : null;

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
          Skip to content
        </a>
        <TopBar
          view={route.view}
          onViewChange={(v) =>
            navigate(
              v === 'wizard'
                ? { view: 'wizard', step: 'cluster' }
                : { view: 'output', tab: 'summary' },
            )
          }
          onImport={setImportOutcome}
          onOpenSamples={() => setSamplesOpen(true)}
        />

        <div
          className={`mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 ${
            route.view === 'wizard'
              ? 'lg:grid-cols-[220px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_340px]'
              : 'lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]'
          }`}
        >
          {route.view === 'wizard' && (
            <div className="lg:sticky lg:top-20 lg:self-start">
              <StepRail current={route.step} onSelect={goToStep} />
            </div>
          )}

          <main id="main" tabIndex={-1} className="flex min-w-0 flex-col gap-4 outline-none">
            {pristine && !welcomeDismissed && route.view === 'wizard' && (
              <Banner tone="info" title="New here?" onDismiss={dismissWelcome}>
                Adjust the defaults step by step, or{' '}
                <button
                  type="button"
                  onClick={() => setSamplesOpen(true)}
                  className="font-medium underline underline-offset-2"
                >
                  start from a sample project
                </button>{' '}
                (3-node Ceph, 2-node homelab with QDevice, full mesh, SAN…).
              </Banner>
            )}
            {restoreError && (
              <Banner
                tone="warning"
                title="Saved project not restored"
                onDismiss={dismissRestoreError}
              >
                {restoreError}
              </Banner>
            )}
            {importOutcome?.ok === true && (
              <Banner
                tone="success"
                title={`Imported "${importOutcome.name}"`}
                onDismiss={() => setImportOutcome(null)}
              />
            )}
            {importOutcome?.ok === false && (
              <Banner
                tone="error"
                title="Import failed — the current project was not changed"
                onDismiss={() => setImportOutcome(null)}
              >
                <ul className="list-disc space-y-0.5 pl-4 font-mono text-xs">
                  {importOutcome.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Banner>
            )}

            {route.view === 'wizard' && StepComponent ? (
              <StepLayout
                step={route.step}
                onNavigate={goToStep}
                onFinish={() => navigate({ view: 'output', tab: 'summary' })}
              >
                <StepComponent />
              </StepLayout>
            ) : route.view === 'output' ? (
              <OutputView
                tab={route.tab}
                onTabChange={(tab) => navigate({ view: 'output', tab })}
              />
            ) : null}
          </main>

          <div className="lg:sticky lg:top-20 lg:self-start">
            <HealthSidebar />
          </div>
        </div>
      </div>
      <SamplesDialog open={samplesOpen} onPick={pickSample} onClose={() => setSamplesOpen(false)} />
      {printing && <PrintDocument />}
    </>
  );
}
