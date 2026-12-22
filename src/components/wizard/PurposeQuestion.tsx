import { Building2, FlaskConical } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { isHomelab } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/** “Production or homelab”: how strictly the health checks rate missing redundancy. */
export function PurposeQuestion() {
  const t = useT();
  const p = t.wizard.purpose;
  const homelab = useProject((s) => isHomelab(s.config));
  const updateMeta = useProject((s) => s.updateMeta);
  return (
    <FormSection id="purpose" title={t.wizard.guide.titles.purpose} question={p.question}>
      <Segmented
        field="meta.purpose"
        label={p.question}
        hideLabel
        variant="cards"
        columns={2}
        value={homelab ? 'homelab' : 'production'}
        onChange={(purpose) => updateMeta({ purpose })}
        options={[
          {
            value: 'production',
            label: p.production,
            description: p.productionDescription,
            icon: <Building2 className="h-4 w-4" aria-hidden />,
          },
          {
            value: 'homelab',
            label: p.homelab,
            description: p.homelabDescription,
            icon: <FlaskConical className="h-4 w-4" aria-hidden />,
          },
        ]}
      />
    </FormSection>
  );
}
