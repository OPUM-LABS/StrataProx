import { useT } from '../../i18n/index.ts';
import { useAccess } from '../../store/access.ts';
import { StartValuesForm } from '../customers/StartValuesForm.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** What new projects of every customer begin with. */
export function StartValuesPanel() {
  const t = useT().startValues;
  const access = useAccess();
  if (!access.known) return null;
  return (
    <FormSection id="access-start" title={t.title} description={t.intro}>
      <StartValuesForm id="" values={access.start ?? {}} />
    </FormSection>
  );
}
