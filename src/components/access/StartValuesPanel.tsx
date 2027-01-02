// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
