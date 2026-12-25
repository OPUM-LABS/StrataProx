import { likelyHours, migrationTb } from '../../engine/migration.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { MigrationSteps } from './MigrationSteps.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** VMs that move here from another platform (v1.20). */
export function MigrationSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateMigration);
  const t = useT();
  const m = t.wizard.backup.migration;
  const g = t.wizard.guide;
  const { migration } = config;
  const tb = migrationTb(config);
  const hours = likelyHours(config);

  return (
    <FormSection id="migration" title={g.titles.migration} question={g.questions.migration}>
      <Segmented
        field="migration.source"
        label={m.source}
        hideLabel
        variant="cards"
        columns={3}
        value={migration.source}
        onChange={(source) => update({ source })}
        options={(['none', 'vmware', 'hyperv'] as const).map((v) => ({
          value: v,
          ...m.sources[v],
        }))}
      />
      {migration.source !== 'none' && (
        <SubPanel title={m.sources[migration.source].label}>
          <PanelRow
            cols={2}
            note={
              tb === null || hours === null ? m.noData : m.data(t.common.num(String(tb)), ...hours)
            }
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
        </SubPanel>
      )}
      {migration.source !== 'none' && <MigrationSteps />}
      {migration.source !== 'none' && (
        <a
          href={toHash({ view: 'moves' })}
          className="w-fit text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {t.moves.toPage}
        </a>
      )}
    </FormSection>
  );
}
