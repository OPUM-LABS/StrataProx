import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { ClusterSchema, MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { qdeviceSwitch } from '../../engine/switchFailure.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);
const parseQdeviceAddress = zodParser(ClusterSchema.shape.qdeviceAddress);

/** “Servers & quorum”: first question in both modes, above the mode choice. */
export function ServerCountQuestion() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const { cluster } = config;
  const isCluster = cluster.deployment === 'cluster';
  // Offered for every cluster: the tie-breaker for an even count, an extra vote for an odd
  // one (e.g. a stretched cluster of 2 + 1 servers).
  const even = cluster.nodeCount % 2 === 0;
  const t = useT();
  const c = t.wizard.cluster;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <FormSection
      id="servers"
      field="cluster.deployment"
      title={g.titles.servers}
      question={g.questions.servers}
      terms={isCluster ? ['quorum', 'qdevice'] : ['quorum']}
    >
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
      {isCluster && (
        <SubPanel title={t.common.termName.qdevice}>
          <PanelRow note={even ? c.qdeviceHintEven : c.qdeviceHintOdd(cluster.nodeCount - 1)}>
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
              <UplinkSwitches
                field="cluster.qdeviceDualUplink"
                label={c.qdeviceDualLabel}
                hint={c.qdeviceDualDescription}
                dual={cluster.qdeviceDualUplink}
                current={qdeviceSwitch(config)}
                onChange={({ dual, pick }) =>
                  update({ qdeviceDualUplink: dual, qdeviceUplink: pick })
                }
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
  );
}
