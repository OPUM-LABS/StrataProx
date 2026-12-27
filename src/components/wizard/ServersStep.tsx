import { useT } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { readsServers } from '../../lib/serverState.ts';
import { useLoadedReads } from '../../store/loadedReads.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorPanel } from './InventoryDialog.tsx';
import { PurposeQuestion } from './PurposeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';
import { ServerStateQuestion } from './ServerStateQuestion.tsx';

/** The first step of every project: what it is for, how far the servers are, and how many. */
export function ServersStep() {
  const t = useT();
  const there = useProject(isInUse);
  const asked = useProject((s) => readsServers(s.config, Object.keys(s.servers).length));
  // Read from the panel, also when nobody said that they are there.
  const waiting = useLoadedReads(useLibraryIndex().activeId).length > 0;
  return (
    <>
      <PurposeQuestion />
      {!there && <ServerStateQuestion />}
      <ServerCountQuestion />
      {(asked || waiting) && (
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
