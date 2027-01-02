// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { METRICS_PORT } from '../../engine/monitoring.ts';
import { useT } from '../../i18n/index.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { InfluxNameSchema, MonitoringSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseServer = zodParser(MonitoringSchema.shape.server);
const parsePort = integerParser(1, 65_535);
const parseWord = zodParser(InfluxNameSchema);

/** A system that records and watches the servers' figures (v1.20). */
export function MonitoringSection() {
  const monitoring = useProject((s) => s.config.monitoring);
  const update = useProject((s) => s.updateMonitoring);
  const t = useT();
  const m = t.wizard.backup.monitoring;
  const a = t.admin.monitoring;
  const { system } = monitoring;

  return (
    <FormSection id="monitoring" title={t.wizard.guide.titles.monitoring}>
      <Segmented
        field="monitoring.system"
        label={m.system}
        hint={
          <span className="flex flex-col gap-1.5">
            {(['none', 'influxdb', 'graphite', 'agent'] as const).map((v) => (
              <span key={v}>
                <span className="font-medium">{m.options[v].label}:</span>{' '}
                {m.options[v].description}
              </span>
            ))}
          </span>
        }
        value={system}
        onChange={(next) => update({ system: next })}
        options={(['none', 'influxdb', 'graphite', 'agent'] as const).map((v) => ({
          value: v,
          label: m.options[v].label,
        }))}
      />
      {system !== 'none' && (
        <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
          <PanelRow>
            <Field label={m.server} hint={m.serverHint} field="monitoring.server">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={monitoring.server}
                  parse={parseServer}
                  onCommit={(server) => update({ server })}
                  mono
                />
              )}
            </Field>
            {system !== 'agent' && (
              <Field label={a.port}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    value={monitoring.port ?? METRICS_PORT[system]}
                    parse={parsePort}
                    onCommit={(port) =>
                      update({ port: port === METRICS_PORT[system] ? undefined : port })
                    }
                    className="max-w-28"
                    mono
                  />
                )}
              </Field>
            )}
            {system === 'influxdb' &&
              (['organization', 'bucket'] as const).map((k) => (
                <Field key={k} label={a[k]}>
                  {(id) => (
                    <ValidatedInput
                      id={id}
                      value={monitoring[k] ?? 'proxmox'}
                      parse={parseWord}
                      onCommit={(v) => update({ [k]: v === 'proxmox' ? undefined : v })}
                      mono
                    />
                  )}
                </Field>
              ))}
          </PanelRow>
        </div>
      )}
    </FormSection>
  );
}
