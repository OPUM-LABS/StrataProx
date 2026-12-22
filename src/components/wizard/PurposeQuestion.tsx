import { useT } from '../../i18n/index.ts';
import { isHomelab } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { PurposeCards } from './PurposeCards.tsx';

/** “Production or homelab”: how strictly the health checks rate missing redundancy. */
export function PurposeQuestion() {
  const t = useT();
  const homelab = useProject((s) => isHomelab(s.config));
  const updateMeta = useProject((s) => s.updateMeta);
  return (
    <FormSection
      id="purpose"
      title={t.wizard.guide.titles.purpose}
      question={t.wizard.purpose.question}
    >
      <PurposeCards
        field="meta.purpose"
        value={homelab ? 'homelab' : 'production'}
        onChange={(purpose) => updateMeta({ purpose })}
      />
    </FormSection>
  );
}
