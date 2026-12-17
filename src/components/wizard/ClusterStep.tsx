import { useMemo } from 'react';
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

  return (
    <>
      <FormSection title="Deployment type">
        <Segmented
          field="cluster.deployment"
          label="How many Proxmox VE hosts?"
          variant="cards"
          value={cluster.deployment}
          onChange={(deployment) => update({ deployment })}
          options={[
            {
              value: 'standalone',
              label: 'Standalone node',
              description:
                'A single host. No Corosync, no quorum, no live migration between hosts.',
            },
            {
              value: 'cluster',
              label: 'Multi-node cluster',
              description:
                'Hosts joined with pvecm. Shared configuration (pmxcfs), live migration, optional HA.',
            },
          ]}
        />

        {isCluster && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              field="cluster.nodeCount"
              label="Number of nodes"
              hint={
                cluster.nodeCount > 16
                  ? 'Large cluster: Corosync needs dedicated, redundant links and careful tuning.'
                  : 'Odd node counts (3, 5, 7…) keep a clear majority without a QDevice.'
              }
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
            <Field
              label="Cluster name"
              hint="Max. 15 characters; cannot be changed after creation."
            >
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

      <FormSection title="High availability">
        <Toggle
          field="cluster.haRequired"
          label="High Availability (HA) required"
          description="ha-manager restarts guests on surviving nodes after a node failure. Needs a quorate cluster (≥ 3 votes), fencing via watchdog, and shared or replicated storage."
          checked={cluster.haRequired}
          onChange={(haRequired) => update({ haRequired })}
        />

        {showQDevice && (
          <Segmented
            field="cluster.qdevice"
            label="External QDevice / witness available?"
            value={cluster.qdevice}
            onChange={(qdevice) => update({ qdevice })}
            options={[
              { value: 'available', label: 'Yes, available' },
              { value: 'none', label: 'No' },
            ]}
            hint={
              d.isEvenNodeCount
                ? 'With an even number of nodes a split leaves both halves without a majority. A small external host running corosync-qnetd (VM elsewhere, Raspberry Pi, PBS host) adds the tie-breaking vote.'
                : 'With an odd node count a QDevice is not recommended — it adds no tie-break value.'
            }
          />
        )}

        {showQDevice && cluster.qdevice === 'available' && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              field="cluster.qdeviceAddress"
              label="Witness (QDevice) IP"
              hint="Optional. Fills the commands in the QDevice guide and checklist."
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={cluster.qdeviceAddress}
                  parse={parseQdeviceAddress}
                  onCommit={(qdeviceAddress) => update({ qdeviceAddress })}
                  placeholder="e.g. 10.10.10.5"
                  mono
                />
              )}
            </Field>
          </div>
        )}

        {isCluster && (
          <Callout>
            <strong>Quorum:</strong> {d.expectedVotes} votes{d.hasQDevice ? ' (incl. QDevice)' : ''}
            , {d.quorum} needed for quorum — the cluster survives{' '}
            <strong>
              {d.toleratedNodeFailures} node failure{d.toleratedNodeFailures === 1 ? '' : 's'}
            </strong>
            .
            {showQDevice && (
              <>
                {' '}
                <a
                  href="#/output/qdevice"
                  onClick={() => window.scrollTo({ top: 0 })}
                  className="font-medium text-accent-700 dark:text-accent-400 hover:underline dark:text-accent-400"
                >
                  QDevice &amp; 2-node HA guide →
                </a>
              </>
            )}
          </Callout>
        )}
      </FormSection>
    </>
  );
}
