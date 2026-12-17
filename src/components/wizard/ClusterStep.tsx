import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import { ClusterSchema, MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Callout } from './Callout.tsx';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);
const parseQdeviceAddress = zodParser(ClusterSchema.shape.qdeviceAddress);

export function ClusterStep() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const { cluster } = config;
  const d = useMemo(() => derive(config), [config]);
  const isCluster = cluster.deployment === 'cluster';
  const showQDevice = isCluster && (d.isEvenNodeCount || cluster.qdevice === 'available');
  const t = useT();
  const c = t.wizard.cluster;

  return (
    <>
      <FormSection title={c.deploymentType}>
        <Segmented
          field="cluster.deployment"
          label={c.howManyHosts}
          variant="cards"
          value={cluster.deployment}
          onChange={(deployment) => update({ deployment })}
          options={[
            {
              value: 'standalone',
              label: c.standaloneLabel,
              description: c.standaloneDescription,
            },
            {
              value: 'cluster',
              label: c.clusterLabel,
              description: c.clusterDescription,
            },
          ]}
        />

        {isCluster && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              field="cluster.nodeCount"
              label={c.nodeCount}
              hint={cluster.nodeCount > 16 ? c.nodeCountHintLarge : c.nodeCountHintOdd}
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={cluster.nodeCount}
                  min={2}
                  max={MAX_NODES}
                  onChange={(nodeCount) => update({ nodeCount })}
                />
              )}
            </Field>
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
          </div>
        )}
      </FormSection>

      <FormSection title={c.highAvailability}>
        <Toggle
          field="cluster.haRequired"
          label={c.haRequired}
          description={c.haDescription}
          checked={cluster.haRequired}
          onChange={(haRequired) => update({ haRequired })}
        />

        {showQDevice && (
          <Segmented
            field="cluster.qdevice"
            label={c.qdeviceAvailable}
            value={cluster.qdevice}
            onChange={(qdevice) => update({ qdevice })}
            options={[
              { value: 'available', label: c.qdeviceYes },
              { value: 'none', label: c.qdeviceNo },
            ]}
            hint={d.isEvenNodeCount ? c.qdeviceHintEven : c.qdeviceHintOdd}
          />
        )}

        {showQDevice && cluster.qdevice === 'available' && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              field="cluster.qdeviceAddress"
              label={c.qdeviceAddress}
              hint={c.qdeviceAddressHint}
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={cluster.qdeviceAddress}
                  parse={parseQdeviceAddress}
                  onCommit={(qdeviceAddress) => update({ qdeviceAddress })}
                  placeholder={c.qdeviceAddressPlaceholder}
                  mono
                />
              )}
            </Field>
          </div>
        )}

        {isCluster && (
          <Callout>
            <strong>{c.quorumLabel}</strong>{' '}
            {c.quorumVotes(d.expectedVotes, d.hasQDevice, d.quorum)}{' '}
            <strong>{c.nodeFailures(d.toleratedNodeFailures)}</strong>
            {c.quorumEnd}
            {showQDevice && (
              <>
                {' '}
                <a
                  href="#/output/qdevice"
                  onClick={() => window.scrollTo({ top: 0 })}
                  className="font-medium text-accent-700 dark:text-accent-400 hover:underline dark:text-accent-400"
                >
                  {c.qdeviceGuide}
                </a>
              </>
            )}
          </Callout>
        )}
      </FormSection>
    </>
  );
}
