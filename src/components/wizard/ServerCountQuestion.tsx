import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { ClusterSchema, MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);

/** “How many Proxmox servers?”: first question in both modes, above the mode choice. */
export function ServerCountQuestion() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const { cluster } = config;
  const isCluster = cluster.deployment === 'cluster';
  const t = useT();
  const c = t.wizard.cluster;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <FormSection field="cluster.deployment" title={g.questions.servers} terms={['quorum']}>
      <div className="flex flex-wrap items-start gap-x-8 gap-y-5">
        <Field
          field="cluster.nodeCount"
          label={c.nodeCount}
          hint={isCluster && cluster.nodeCount > 16 ? c.nodeCountHintLarge : c.nodeCountHintOdd}
        >
          {(id, hint) => (
            <NumberStepper
              id={id}
              describedBy={hint}
              value={isCluster ? cluster.nodeCount : 1}
              min={1}
              max={MAX_NODES}
              onChange={(n) =>
                update(
                  n === 1 ? { deployment: 'standalone' } : { deployment: 'cluster', nodeCount: n },
                )
              }
            />
          )}
        </Field>
        {isCluster && (
          <Field label={c.clusterName} hint={c.clusterNameHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={cluster.clusterName}
                parse={parseClusterName}
                onCommit={(clusterName) => update({ clusterName })}
                mono
              />
            )}
          </Field>
        )}
      </div>
      <Outcomes items={outcomes.servers} />
    </FormSection>
  );
}
