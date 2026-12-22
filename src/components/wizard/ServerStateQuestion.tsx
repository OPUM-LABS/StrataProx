import { useT } from '../../i18n/index.ts';
import { keepPlace } from '../../lib/scroll.ts';
import { keptAs, serverState } from '../../lib/serverState.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { ServerStateCards } from './ServerStateCards.tsx';

/**
 * How far the servers are: whether they are ordered, installed and read follows from it. Not
 * asked of a running cluster. Nothing here leads to the deployment plan: the installation needs
 * names, addresses and disks that the design has not asked for yet.
 */
export function ServerStateQuestion() {
  const t = useT();
  const state = useProject((s) => serverState(s.config));
  const updateMeta = useProject((s) => s.updateMeta);
  const updateInstall = useProject((s) => s.updateInstall);
  return (
    <FormSection
      id="mode"
      title={t.wizard.guide.titles.mode}
      question={t.wizard.mode.question}
      field="meta.mode"
    >
      <ServerStateCards
        field="meta.mode"
        value={state}
        onChange={(next) =>
          // What is still open stands above, and changes with the answer.
          keepPlace('[data-section="mode"]', () => {
            const { meta, install } = keptAs(next);
            updateMeta(meta);
            updateInstall(install);
          })
        }
      />
    </FormSection>
  );
}
