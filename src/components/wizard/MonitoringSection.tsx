import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { MonitoringSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseServer = zodParser(MonitoringSchema.shape.server);

/** A system that records and watches the servers' figures (v1.20). */
export function MonitoringSection() {
  const monitoring = useProject((s) => s.config.monitoring);
  const update = useProject((s) => s.updateMonitoring);
  const t = useT();
  const m = t.wizard.backup.monitoring;
  const g = t.wizard.guide;

  return (
    <FormSection id="monitoring" title={g.titles.monitoring} question={g.questions.monitoring}>
      <Segmented
        field="monitoring.system"
        label={m.system}
        hideLabel
        variant="cards"
        columns={2}
        value={monitoring.system}
        onChange={(system) => update({ system })}
        options={(['none', 'influxdb', 'graphite', 'agent'] as const).map((v) => ({
          value: v,
          ...m.options[v],
        }))}
      />
      {monitoring.system !== 'none' && (
        <Field label={m.server} hint={m.serverHint} field="monitoring.server">
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={monitoring.server}
              parse={parseServer}
              onCommit={(server) => update({ server })}
              className="max-w-80"
              mono
            />
          )}
        </Field>
      )}
    </FormSection>
  );
}
