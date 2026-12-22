import { ModeQuestion } from './ModeQuestion.tsx';
import { PurposeQuestion } from './PurposeQuestion.tsx';
import { ServerCountQuestion } from './ServerCountQuestion.tsx';
import { useT } from '../../i18n/index.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { MAX_SOCKETS, OrderModelSchema, type ComputeConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { allNodes } from '../../engine/networkRenderer.ts';
import { without } from '../../lib/records.ts';
import { nodeCompute } from '../../model/derive.ts';
import { OwnServers } from './OwnServers.tsx';
import { LicensingSection } from './LicensingSection.tsx';
import { WindowsSection } from './WindowsSection.tsx';
import { MigrationSection } from './MigrationSection.tsx';
import { formatGb } from '../../engine/computeSizing.ts';
import { useRoute } from '../../lib/hashNav.ts';
import { useGuestLoad } from '../guests/useGuestLoad.ts';
import { Button } from '../ui/Button.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** The compute fields: 0 means "not specified" and shows as an empty field. */
interface ComputeFieldProps {
  field: Exclude<keyof ComputeConfig, 'socketsPerNode' | 'nodes' | 'loadFrom'>;
  max: number;
  label: 'cores' | 'ram' | 'vcpu' | 'guestRam';
  hint?: 'coresHint' | 'vcpuHint' | 'guestRamHint';
}
const HARDWARE_FIELDS: ComputeFieldProps[] = [
  { field: 'coresPerSocket', max: 1024, label: 'cores', hint: 'coresHint' },
  { field: 'ramPerNodeGb', max: 65_536, label: 'ram' },
];
const LOAD_FIELDS: ComputeFieldProps[] = [
  { field: 'plannedRamGb', max: 10_000_000, label: 'guestRam', hint: 'guestRamHint' },
  { field: 'plannedVcpu', max: 1_000_000, label: 'vcpu', hint: 'vcpuHint' },
];
const parseModel = zodParser(OrderModelSchema);
const formatOptional = (n: number) => (n === 0 ? '' : String(n));

export function ClusterStep() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const updateCompute = useProject((s) => s.updateCompute);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const setModel = useProject((s) => s.setOrderModel);
  const { cluster } = config;
  const { features } = config.backup;
  const t = useT();
  const c = t.wizard.cluster;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <>
      <PurposeQuestion />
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

      <FormSection
        id="compute"
        title={g.titles.compute}
        question={g.questions.compute}
        description={t.wizard.compute.description}
      >
        <SubPanel title={t.wizard.compute.hardwareTitle}>
          <PanelRow cols={3}>
            <Field
              field="cluster.compute.socketsPerNode"
              label={t.wizard.compute.sockets}
              hint={t.wizard.compute.socketsHint}
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={cluster.compute.socketsPerNode}
                  min={1}
                  max={MAX_SOCKETS}
                  onChange={(socketsPerNode) => updateCompute({ socketsPerNode })}
                />
              )}
            </Field>
            {HARDWARE_FIELDS.map((f) => (
              <ComputeField key={f.field} {...f} />
            ))}
          </PanelRow>
          <PanelRow cols={1}>
            <Field
              field="order.models.servers"
              label={t.wizard.compute.model}
              hint={t.wizard.compute.modelHint}
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={config.order?.models?.servers ?? ''}
                  parse={parseModel}
                  onCommit={(model) => setModel('servers', model)}
                  placeholder={t.wizard.compute.modelExample}
                />
              )}
            </Field>
          </PanelRow>
          <PanelRow cols={1}>
            <Outcomes items={outcomes.guestRoom} />
          </PanelRow>
        </SubPanel>
        <OwnServers
          title={t.wizard.ownServers.compute}
          note={t.wizard.ownServers.computeNote}
          field="cluster.compute.nodes"
          rows={allNodes(config)
            .filter((n) => cluster.compute.nodes?.[String(n.index)])
            .map((n) => {
              const c = nodeCompute(config, n.index);
              return {
                node: n.index,
                host: n.hostname,
                lines: [
                  t.wizard.ownServers.hardware(c.socketsPerNode, c.coresPerSocket, c.ramPerNodeGb),
                ],
              };
            })}
          onReset={(node) => updateCompute({ nodes: without(cluster.compute.nodes, node) })}
        />
        <SubPanel title={t.wizard.compute.loadTitle}>
          <PanelRow cols={1}>
            <Segmented
              field="cluster.compute.loadFrom"
              label={t.wizard.compute.loadFrom}
              value={cluster.compute.loadFrom ?? 'own'}
              onChange={(loadFrom) => updateCompute({ loadFrom })}
              options={[
                { value: 'guests', label: t.wizard.compute.fromGuests },
                { value: 'own', label: t.wizard.compute.fromOwn },
              ]}
            />
          </PanelRow>
          {cluster.compute.loadFrom === 'guests' ? (
            <GuestSum />
          ) : (
            <PanelRow note={t.wizard.compute.loadNote}>
              {LOAD_FIELDS.map((f) => (
                <ComputeField key={f.field} {...f} />
              ))}
            </PanelRow>
          )}
          {outcomes.load.length > 0 && (
            <PanelRow cols={1}>
              <Outcomes items={outcomes.load} />
            </PanelRow>
          )}
        </SubPanel>
      </FormSection>

      <FormSection id="features" title={t.wizard.backup.featuresTitle}>
        <Toggle
          field="backup.features.gpuPassthrough"
          label={t.wizard.backup.gpuLabel}
          description={t.wizard.backup.gpuDescription}
          checked={features.gpuPassthrough}
          onChange={(gpuPassthrough) => updateFeatures({ gpuPassthrough })}
        />
        <Toggle
          field="backup.features.nestedVirt"
          label={t.wizard.backup.nestedLabel}
          description={t.wizard.backup.nestedDescription}
          checked={features.nestedVirt}
          onChange={(nestedVirt) => updateFeatures({ nestedVirt })}
        />
      </FormSection>

      <MigrationSection />
      <LicensingSection />
      <WindowsSection />
    </>
  );
}

/** The load as the sum of the VMs and containers; it is changed on their page. */
function GuestSum() {
  const t = useT();
  const c = t.wizard.compute;
  const { load } = useGuestLoad();
  const [, navigate] = useRoute();
  return (
    <div
      data-field="cluster.compute.plannedRamGb"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5"
    >
      <div className="min-w-0 text-sm">
        <p className="font-medium" data-field="cluster.compute.plannedVcpu">
          {load.count === 0
            ? c.noGuests
            : c.guestSum(load.count, load.cores, t.common.num(formatGb(load.memoryGb)))}
        </p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{c.guestSumNote}</p>
      </div>
      <Button onClick={() => navigate({ view: 'guests' })}>{t.guests.title}</Button>
    </div>
  );
}

function ComputeField({ field, max, label, hint }: ComputeFieldProps) {
  const value = useProject((s) => s.config.cluster.compute[field]);
  const update = useProject((s) => s.updateCompute);
  const c = useT().wizard.compute;
  return (
    <Field field={`cluster.compute.${field}`} label={c[label]} hint={hint && c[hint]}>
      {(id, describedBy) => (
        <ValidatedInput
          id={id}
          describedBy={describedBy}
          value={value}
          parse={integerParser(0, max, { emptyAs: 0 })}
          format={formatOptional}
          onCommit={(v) => update({ [field]: v })}
          className="max-w-40"
          mono
        />
      )}
    </Field>
  );
}
