import { ModeQuestion } from './ModeQuestion.tsx';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import { ClusterSchema, MAX_NODES, type ComputeConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);
const parseQdeviceAddress = zodParser(ClusterSchema.shape.qdeviceAddress);

/** The compute fields: 0 means "not specified" and shows as an empty field. */
const COMPUTE_FIELDS: {
  key: keyof ComputeConfig;
  max: number;
  label: 'cores' | 'ram' | 'vcpu' | 'guestRam';
  hint?: 'coresHint' | 'vcpuHint' | 'guestRamHint';
}[] = [
  { key: 'coresPerNode', max: 1024, label: 'cores', hint: 'coresHint' },
  { key: 'ramPerNodeGb', max: 65_536, label: 'ram' },
  { key: 'plannedVcpu', max: 1_000_000, label: 'vcpu', hint: 'vcpuHint' },
  { key: 'plannedRamGb', max: 10_000_000, label: 'guestRam', hint: 'guestRamHint' },
];
const formatOptional = (n: number) => (n === 0 ? '' : String(n));

export function ClusterStep() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const updateCompute = useProject((s) => s.updateCompute);
  const { cluster } = config;
  const d = useMemo(() => derive(config), [config]);
  const isCluster = cluster.deployment === 'cluster';
  const showQDevice = isCluster && (d.isEvenNodeCount || cluster.qdevice === 'available');
  const t = useT();
  const c = t.wizard.cluster;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <>
      {config.meta.mode === 'new' && <ModeQuestion />}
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
                    n === 1
                      ? { deployment: 'standalone' }
                      : { deployment: 'cluster', nodeCount: n },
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

      <FormSection title={g.questions.ha} terms={showQDevice ? ['ha', 'qdevice'] : ['ha']}>
        <Segmented
          field="cluster.haRequired"
          label={c.haRequired}
          hideLabel
          value={cluster.haRequired ? 'yes' : 'no'}
          onChange={(v) => update({ haRequired: v === 'yes' })}
          options={[
            { value: 'yes', label: g.questions.haYes },
            { value: 'no', label: g.questions.haNo },
          ]}
        />
        <Outcomes items={outcomes.ha} />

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

        {showQDevice && (
          <a
            href="#/output/qdevice"
            onClick={() => window.scrollTo({ top: 0 })}
            className="w-fit text-sm font-medium text-accent-700 hover:underline dark:text-accent-400"
          >
            {c.qdeviceGuide}
          </a>
        )}
      </FormSection>

      <FormSection title={g.questions.compute} description={t.wizard.compute.description}>
        <div className="grid gap-5 sm:grid-cols-2">
          {COMPUTE_FIELDS.map((f) => (
            <Field
              key={f.key}
              field={`cluster.compute.${f.key}`}
              label={t.wizard.compute[f.label]}
              hint={f.hint && t.wizard.compute[f.hint]}
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={cluster.compute[f.key]}
                  parse={integerParser(0, f.max, { emptyAs: 0 })}
                  format={formatOptional}
                  onCommit={(v) => updateCompute({ [f.key]: v })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          ))}
        </div>
        <Outcomes items={outcomes.compute} />
      </FormSection>
    </>
  );
}
