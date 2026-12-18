import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Advanced } from '../ui/Advanced.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { useOutcomes } from './useOutcomes.ts';

export function BackupStep() {
  const backup = useProject((s) => s.config.backup);
  const update = useProject((s) => s.updateBackup);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const usesPbs = backup.solution === 'pbs' || backup.solution === 'pbs+veeam';
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const { outcomes, advanced } = useOutcomes();
  const solutionLabel = t.common.labels.backupSolution;

  return (
    <>
      <FormSection title={g.questions.backup} terms={['pbs', 'offsite']}>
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
              value: 'none',
              label: b.noneLabel,
              description: b.noneDescription,
            },
          ]}
        />

        {usesPbs && (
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
        )}

        {backup.solution !== 'none' && (
          <Toggle
            field="backup.offsiteCopy"
            label={b.offsiteLabel}
            description={usesPbs ? b.offsitePbs : b.offsiteOther}
            checked={backup.offsiteCopy}
            onChange={(offsiteCopy) => update({ offsiteCopy })}
          />
        )}
        <Outcomes items={outcomes.backup} />
      </FormSection>

      <Advanced summary={advanced.backup}>
        <FormSection title={b.repoTitle}>
          <Segmented
            field="backup.repository"
            label={b.repoLabel}
            variant="cards"
            value={backup.repository}
            onChange={(repository) => update({ repository })}
            options={[
              {
                value: 'enterprise',
                label: b.enterpriseLabel,
                description: b.enterpriseDescription,
              },
              {
                value: 'no-subscription',
                label: b.noSubLabel,
                description: b.noSubDescription,
              },
            ]}
          />
        </FormSection>

        <FormSection title={b.featuresTitle}>
          <Toggle
            field="backup.features.gpuPassthrough"
            label={b.gpuLabel}
            description={b.gpuDescription}
            checked={backup.features.gpuPassthrough}
            onChange={(gpuPassthrough) => updateFeatures({ gpuPassthrough })}
          />
          <Toggle
            field="backup.features.nestedVirt"
            label={b.nestedLabel}
            description={b.nestedDescription}
            checked={backup.features.nestedVirt}
            onChange={(nestedVirt) => updateFeatures({ nestedVirt })}
          />
          <Toggle
            field="backup.features.vlanAwareBridges"
            label={b.vlanAwareLabel}
            description={b.vlanAwareDescription}
            checked={backup.features.vlanAwareBridges}
            onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
          />
        </FormSection>
      </Advanced>
    </>
  );
}
