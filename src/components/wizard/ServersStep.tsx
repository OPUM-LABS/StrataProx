import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { BaseInstallSection } from './BaseInstallSection.tsx';
import { CollectorPanel } from './InventoryDialog.tsx';
import { ModeQuestion } from './ModeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';

/** First step for existing servers: read each server with the collector (PLAN.md v1.4 item 2). */
export function ServersStep() {
  const t = useT();
  const waits = useProject((s) => !s.config.install.done && Object.keys(s.servers).length === 0);
  return (
    <>
      <ServerCountQuestion />
      <ModeQuestion />
      <BaseInstallSection />
      <FormSection
        id="inventory"
        field="inventory"
        {...(waits ? { locked: t.wizard.install.waits } : {})}
        title={t.wizard.inventory.stepTitle}
        description={t.wizard.inventory.intro}
      >
        <CollectorPanel />
      </FormSection>
    </>
  );
}
