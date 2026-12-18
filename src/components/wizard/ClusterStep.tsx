import { ModeQuestion } from './ModeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import {
  derive,
  isTwoSites,
  serversAt,
  serversAtA,
  SITE_LETTER,
  siteName,
} from '../../model/derive.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ClusterSchema, SiteNameSchema, type ComputeConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseQdeviceAddress = zodParser(ClusterSchema.shape.qdeviceAddress);
const parseSiteName = zodParser(SiteNameSchema);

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
  const twoSites = isTwoSites(config);
  const hostName = (n: number) => allNodes(config)[n - 1]?.hostname ?? `#${n}`;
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
          <SubPanel title={t.common.termName.qdevice}>
            <PanelRow note={d.isEvenNodeCount ? c.qdeviceHintEven : c.qdeviceHintOdd}>
              <Segmented
                field="cluster.qdevice"
                label={c.qdeviceAvailable}
                value={cluster.qdevice}
                onChange={(qdevice) => update({ qdevice })}
                options={[
                  { value: 'available', label: c.qdeviceYes },
                  { value: 'none', label: c.qdeviceNo },
                ]}
              />
              {cluster.qdevice === 'available' && (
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
              )}
            </PanelRow>
            {cluster.qdevice === 'available' && config.network.switch.redundantSwitches && (
              <PanelRow cols={1}>
                <Toggle
                  field="cluster.qdeviceDualUplink"
                  label={c.qdeviceDualLabel}
                  description={c.qdeviceDualDescription}
                  checked={cluster.qdeviceDualUplink}
                  onChange={(qdeviceDualUplink) => update({ qdeviceDualUplink })}
                />
              </PanelRow>
            )}
            <PanelRow cols={1}>
              <a
                href="#/output/qdevice"
                onClick={() => window.scrollTo({ top: 0 })}
                className="w-fit text-sm font-medium text-accent-700 hover:underline dark:text-accent-400"
              >
                {c.qdeviceGuide}
              </a>
            </PanelRow>
          </SubPanel>
        )}
      </FormSection>

      {isCluster && cluster.nodeCount >= 2 && (
        <FormSection title={c.sites.title} description={c.sites.description}>
          <Segmented
            field="cluster.sites"
            label={c.sites.title}
            hideLabel
            value={cluster.sites.mode}
            onChange={(mode) =>
              update({
                sites: {
                  ...cluster.sites,
                  mode,
                  inA:
                    mode === 'two' && cluster.sites.mode === 'one'
                      ? Math.ceil(cluster.nodeCount / 2)
                      : cluster.sites.inA,
                },
              })
            }
            options={[
              { value: 'one', label: c.sites.one },
              { value: 'two', label: c.sites.two },
            ]}
          />
          {twoSites && (
            <SubPanel title={c.sites.two}>
              <PanelRow
                note={c.sites.split(
                  siteName(config, 0),
                  siteName(config, 1),
                  serversAt(config, 0)
                    .map((n) => hostName(n))
                    .join(', '),
                  serversAt(config, 1)
                    .map((n) => hostName(n))
                    .join(', '),
                )}
              >
                <Field field="cluster.sites.inA" label={c.sites.inA(siteName(config, 0))}>
                  {(id) => (
                    <NumberStepper
                      id={id}
                      value={serversAtA(config)}
                      min={1}
                      max={cluster.nodeCount - 1}
                      onChange={(inA) => update({ sites: { ...cluster.sites, inA } })}
                    />
                  )}
                </Field>
              </PanelRow>
              <PanelRow note={c.sites.namesHint}>
                {([0, 1] as const).map((i) => (
                  <Field
                    key={i}
                    field={`cluster.sites.names.${i}`}
                    label={c.sites.name(SITE_LETTER[i])}
                  >
                    {(id) => (
                      <ValidatedInput
                        id={id}
                        value={cluster.sites.names[i]}
                        parse={parseSiteName}
                        placeholder={c.sites.namePlaceholder(SITE_LETTER[i])}
                        onCommit={(n) => {
                          const names: [string, string] = [...cluster.sites.names];
                          names[i] = n;
                          update({ sites: { ...cluster.sites, names } });
                        }}
                        className="max-w-xs"
                      />
                    )}
                  </Field>
                ))}
              </PanelRow>
            </SubPanel>
          )}
        </FormSection>
      )}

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
