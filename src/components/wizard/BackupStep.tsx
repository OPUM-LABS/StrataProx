import { backupHosts, backupSwitch } from '../../engine/switchFailure.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { backupLabel } from '../../model/labels.ts';
import { BackupSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { OutcomeTags } from '../ui/Outcomes.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { BackupPlanSection } from './BackupPlanSection.tsx';
import { BackupServerSection } from './BackupServerSection.tsx';
import { GuestBackupsSection } from './GuestBackupsSection.tsx';
import { pickedIndex } from '../../model/switches.ts';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseProduct = zodParser(BackupSchema.shape.product.unwrap());

export function BackupStep() {
  const backup = useProject((s) => s.config.backup);
  const update = useProject((s) => s.updateBackup);
  const updateRooms = useProject((s) => s.updateRooms);
  const config = useProject((s) => s.config);
  // A second NIC on the other switch: needs two switches and a backup host on site.
  const canDualUplink =
    config.network.switch.redundantSwitches &&
    backupHosts(config).some((h) => h === 'veeam' || backup.pbsPlacement !== 'remote');
  const usesPbs = backup.solution === 'pbs' || backup.solution === 'pbs+veeam';
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const solutionLabel = t.common.labels.backupSolution;

  return (
    <>
      <FormSection
        id="backup"
        title={g.titles.backup}
        question={g.questions.backup}
        terms={['pbs', 'offsite']}
      >
        <Segmented
          field="backup.solution"
          label={b.solution}
          hideLabel
          variant="cards"
          columns={2}
          value={backup.solution}
          onChange={(solution) => update({ solution })}
          options={[
            {
              value: 'pbs',
              label: solutionLabel.pbs,
              description: b.pbsDescription,
            },
            {
              value: 'veeam',
              label: solutionLabel.veeam,
              description: b.veeamDescription,
            },
            {
              value: 'pbs+veeam',
              label: solutionLabel['pbs+veeam'],
              description: b.pbsVeeamDescription,
            },
            {
              value: 'other',
              label: solutionLabel.other,
              description: b.otherDescription,
            },
            {
              value: 'none',
              label: b.noneLabel,
              description: b.noneDescription,
            },
          ]}
        />

        <SubPanel
          title={backup.solution === 'none' ? b.noneLabel : backupLabel(backup, solutionLabel)}
          meta={<OutcomeTags items={outcomes.backup} />}
        >
          {backup.solution === 'other' && (
            <PanelRow cols={1} note={b.otherNote}>
              <Field label={b.product} field="backup.product" hint={b.productHint}>
                {(id, describedBy) => (
                  <ValidatedInput
                    id={id}
                    describedBy={describedBy}
                    value={backup.product ?? ''}
                    parse={parseProduct}
                    placeholder={b.productExample}
                    onCommit={(product) => update({ product })}
                    className="max-w-xs"
                  />
                )}
              </Field>
            </PanelRow>
          )}
          {usesPbs && (
            <PanelRow cols={1}>
              <Segmented
                field="backup.pbsPlacement"
                label={b.placement}
                variant="cards"
                columns={3}
                value={backup.pbsPlacement}
                onChange={(pbsPlacement) => update({ pbsPlacement })}
                options={[
                  {
                    value: 'dedicated',
                    label: b.dedicatedLabel,
                    description: b.dedicatedDescription,
                  },
                  {
                    value: 'vm',
                    label: b.vmLabel,
                    description: b.vmDescription,
                  },
                  {
                    value: 'remote',
                    label: b.remoteLabel,
                    description: b.remoteDescription,
                  },
                ]}
              />
            </PanelRow>
          )}
          {canDualUplink && (
            <PanelRow cols={1}>
              <UplinkSwitches
                field="backup.dualUplink"
                label={b.dualUplinkLabel}
                hint={b.dualUplinkDescription}
                dual={backup.dualUplink}
                current={backupSwitch(config)}
                pairStart={pickedIndex(config, config.backup.uplink)}
                onChange={({ dual, pick }) => update({ dualUplink: dual, uplink: pick })}
              />
            </PanelRow>
          )}
          {backup.solution !== 'none' && (
            <PanelRow cols={1}>
              <Toggle
                field="backup.offsiteCopy"
                label={b.offsiteLabel}
                description={
                  usesPbs
                    ? b.offsitePbs
                    : backup.solution === 'other'
                      ? b.offsiteProduct
                      : b.offsiteOther
                }
                checked={backup.offsiteCopy}
                onChange={(offsiteCopy) => update({ offsiteCopy })}
              />
              {backup.offsiteCopy && (
                <Segmented
                  label={b.offsiteWhere}
                  hint={b.offsiteWhereHint}
                  value={config.rooms.offsite}
                  onChange={(offsite) => updateRooms({ offsite })}
                  options={[
                    { value: 'external', label: b.offsiteExternal },
                    { value: 'building', label: b.offsiteBuilding },
                  ]}
                />
              )}
            </PanelRow>
          )}
          {usesPbs && (
            <PanelRow cols={1}>
              <Toggle
                field="backup.encrypt"
                label={b.encryptLabel}
                description={b.encryptDescription}
                always
                checked={backup.encrypt}
                onChange={(encrypt) => update({ encrypt })}
              />
            </PanelRow>
          )}
        </SubPanel>
      </FormSection>

      {usesPbs && <BackupServerSection />}
      {usesPbs && <BackupPlanSection />}
      {backup.solution !== 'none' && <GuestBackupsSection />}
    </>
  );
}
