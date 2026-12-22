import { Factory, ServerCog } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { keepPlace } from '../../lib/scroll.ts';
import { setFolded } from '../../lib/sections.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/** “New or existing”: switches between planning new hardware and existing servers. */
export function ModeQuestion() {
  const t = useT();
  const m = t.wizard.mode;
  const mode = useProject((s) => s.config.meta.mode);
  const updateMeta = useProject((s) => s.updateMeta);
  return (
    <FormSection
      id="mode"
      title={t.wizard.guide.titles.mode}
      question={m.question}
      field="meta.mode"
    >
      <Segmented
        field="meta.mode"
        label={m.question}
        hideLabel
        variant="cards"
        columns={2}
        value={mode}
        onChange={(next) => {
          // On the other page too: there it may start folded.
          setFolded(['mode'], false);
          keepPlace('[data-section="mode"]', () => {
            updateMeta({ mode: next });
            // The Servers step comes first for existing servers.
            window.location.hash = toHash({
              view: 'wizard',
              step: next === 'existing' ? 'servers' : 'cluster',
            });
          });
        }}
        options={[
          {
            value: 'new',
            label: m.newLabel,
            description: m.newDescription,
            icon: <Factory className="h-4 w-4" aria-hidden />,
          },
          {
            value: 'existing',
            label: m.existingLabel,
            description: m.existingDescription,
            icon: <ServerCog className="h-4 w-4" aria-hidden />,
          },
        ]}
      />
    </FormSection>
  );
}
