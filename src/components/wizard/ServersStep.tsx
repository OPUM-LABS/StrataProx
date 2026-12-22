import { useT } from '../../i18n/index.ts';
import { readsServers } from '../../lib/serverState.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorPanel } from './InventoryDialog.tsx';
import { PurposeQuestion } from './PurposeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';
import { ServerStateQuestion } from './ServerStateQuestion.tsx';

/** The first step of every project: what it is for, how far the servers are, and how many. */
export function ServersStep() {
  const t = useT();
  const running = useProject((s) => s.config.meta.running === true);
  const reads = useProject((s) => readsServers(s.config, Object.keys(s.servers).length));
  return (
    <>
      <PurposeQuestion />
      {!running && <ServerStateQuestion />}
      <ServerCountQuestion />
      {reads && (
        <FormSection
          id="inventory"
          field="inventory"
          title={t.wizard.inventory.stepTitle}
          description={t.wizard.inventory.intro}
        >
          <CollectorPanel />
        </FormSection>
      )}
    </>
  );
}
