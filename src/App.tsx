import { useState } from 'react';
import { HealthSidebar } from './components/layout/HealthSidebar.tsx';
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
import { useProject } from './store/projectStore.ts';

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

  const goToStep = (step: WizardStep) => navigate({ view: 'wizard', step });
  const StepComponent = route.view === 'wizard' ? STEP_COMPONENTS[route.step] : null;

  return (
    <>
      <div className="flex min-h-screen flex-col print:hidden">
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

          <main className="flex min-w-0 flex-col gap-4">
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
      {printing && <PrintDocument />}
    </>
  );
}
