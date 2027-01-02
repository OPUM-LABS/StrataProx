// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { likelyHours, migrationTb } from '../../engine/migration.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepBody } from '../output/PlanSteps.tsx';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { QuietContext } from '../ui/short.ts';
import { StepText } from '../ui/StepText.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** What is to be moved, over which line, and what it costs today (v1.20). */
export function OldPlatform({ startsFolded }: { startsFolded: boolean }) {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateMigration);
  const t = useT();
  const m = t.wizard.backup.migration;
  const { migration } = config;
  const tb = migrationTb(config);
  const hours = likelyHours(config);
  return (
    <QuietContext value={true}>
      <FormSection id="moves-old" title={t.moves.old} startsFolded={startsFolded}>
        <div className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
          <PanelRow
            note={
              tb === null || hours === null ? m.noData : m.data(t.common.num(String(tb)), ...hours)
            }
            always
          >
            <Field label={m.vms} hint={m.vmsHint} field="migration.vms">
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={migration.vms}
                  min={0}
                  max={5000}
                  onChange={(vms) => update({ vms })}
                />
              )}
            </Field>
            <Segmented
              field="migration.link"
              label={m.link}
              hint={t.moves.evenings.lineHint}
              value={migration.link}
              onChange={(link) => update({ link })}
              options={(['1G', '10G', '25G'] as const).map((v) => ({
                value: v,
                label: v.replace('G', ' GbE'),
              }))}
            />
          </PanelRow>
          <PanelRow cols={1}>
            <Field
              label={m.oldPerYear}
              hint={m.oldPerYearHint(config.order?.currency ?? 'EUR')}
              field="migration.oldPerYear"
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={migration.oldPerYear ?? 0}
                  min={0}
                  max={100_000_000}
                  step={1000}
                  onChange={(n) => update({ oldPerYear: n })}
                />
              )}
            </Field>
          </PanelRow>
          {migration.source === 'vmware' && (
            <PanelRow cols={1}>
              <Toggle
                field="migration.vsan"
                label={m.vsan}
                description={m.vsanDescription}
                checked={migration.vsan}
                onChange={(vsan) => update({ vsan })}
              />
            </PanelRow>
          )}
          <PanelRow cols={1}>
            <Toggle
              field="migration.windows"
              label={m.windows}
              description={m.windowsDescription}
              checked={migration.windows}
              onChange={(windows) => update({ windows })}
            />
          </PanelRow>
        </div>
      </FormSection>
    </QuietContext>
  );
}

/** The whole move to read before anything is bought. */
export function MoveStepsAhead() {
  const m = useT().wizard.backup.migration;
  const steps = useDeploymentPlan().operate.filter((s) => s.id.startsWith('migrate.'));
  if (steps.length === 0) return null;
  return (
    <Fold title={m.stepsTitle(steps.length)} text={m.stepsText}>
      <ol className="flex flex-col gap-5">
        {steps.map((s, i) => (
          <li key={s.key} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">
              {i + 1}. {s.title}
            </h3>
            <StepText text={s.detail} className="text-sm" />
            <StepBody step={s} />
          </li>
        ))}
      </ol>
    </Fold>
  );
}
