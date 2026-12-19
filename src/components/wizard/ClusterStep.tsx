import { ModeQuestion } from './ModeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { type ComputeConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { RoomsSection } from './RoomsSection.tsx';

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
  const t = useT();
  const c = t.wizard.cluster;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <>
      {/* Existing servers: these two open the Servers step instead. */}
      {config.meta.mode === 'new' && (
        <>
          <ServerCountQuestion />
          <ModeQuestion />
        </>
      )}

      <FormSection id="ha" title={g.titles.ha} question={g.questions.ha} terms={['ha']}>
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
      </FormSection>

      <RoomsSection />

      <FormSection
        id="compute"
        title={g.titles.compute}
        question={g.questions.compute}
        description={t.wizard.compute.description}
      >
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
