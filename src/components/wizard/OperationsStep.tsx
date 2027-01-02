// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { hasBackup } from '../../model/backupTargets.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { QuietContext } from '../ui/short.ts';
import { ManagerSection } from './ManagerSection.tsx';
import { MonitoringSection } from './MonitoringSection.tsx';
import { PeopleSection } from './PeopleSection.tsx';
import { ProtectionSection } from './ProtectionSection.tsx';
import { ToldSection } from './ToldSection.tsx';

/** Who looks after it and how: the last step, as it needs the others. */
export function OperationsStep() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateOperations);
  const t = useT();
  const b = t.wizard.backup;
  const every = t.output.view.every;
  const { operations } = config;
  return (
    <QuietContext value={true}>
      <PeopleSection />
      <ToldSection />
      <ProtectionSection />
      <MonitoringSection />
      <ManagerSection />
      <FormSection id="operate" title={t.wizard.guide.titles.operate}>
        <Segmented
          field="operations.updateEvery"
          label={b.updateEvery}
          hint={b.updateEveryHint}
          value={operations.updateEvery}
          onChange={(updateEvery) => update({ updateEvery })}
          options={(['week', 'month', 'quarter'] as const).map((v) => ({
            value: v,
            label: every[v],
          }))}
        />
        {hasBackup(config) && (
          <Segmented
            field="operations.restoreTestEvery"
            label={b.restoreTestEvery}
            hint={b.restoreTestEveryHint}
            value={operations.restoreTestEvery}
            onChange={(restoreTestEvery) => update({ restoreTestEvery })}
            options={(['month', 'quarter', 'year'] as const).map((v) => ({
              value: v,
              label: every[v],
            }))}
          />
        )}
      </FormSection>
    </QuietContext>
  );
}
