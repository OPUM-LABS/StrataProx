import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { isTwoSites } from '../../model/derive.ts';
import { ONE_ROOM, splitRooms } from '../../model/rooms.ts';
import { followsCount } from '../../model/suggested.ts';
import { ClusterSchema, MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { QDeviceGuideView } from '../output/QDeviceGuideView.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { qdeviceSwitch } from '../../engine/switchFailure.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { pickedIndex } from '../../model/switches.ts';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);

/** “Servers & quorum”: how many there are, and who breaks a tie. */
export function ServerCountQuestion() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const updateMeta = useProject((s) => s.updateMeta);
  const updateRooms = useProject((s) => s.updateRooms);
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
          always={cluster.nodeCount > 16}
          hint={
            !isCluster
              ? undefined
              : cluster.nodeCount > 16
                ? c.nodeCountHintLarge
                : c.nodeCountHintOdd
          }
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
          <Field label={c.clusterName} hint={c.clusterNameHint} always>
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
        <Segmented
          field="meta.pveVersion"
          label={t.app.topBar.pveVersion}
          value={String(config.meta.pveVersion) as '9' | '8'}
          options={[
            { value: '9', label: '9' },
            { value: '8', label: '8' },
          ]}
          onChange={(v) => updateMeta({ pveVersion: Number(v) as 8 | 9 })}
        />
      </div>
      {isCluster && (
        <Segmented
          label={c.oneRoom.title}
          hint={c.oneRoom.hint}
          value={isTwoSites(config) ? 'two' : 'one'}
          onChange={(v) => updateRooms(v === 'two' ? splitRooms(config) : ONE_ROOM)}
          options={[
            { value: 'one', label: c.oneRoom.one },
            { value: 'two', label: c.oneRoom.two },
          ]}
        />
      )}
      <Outcomes items={outcomes.servers} />
      {followsCount(config) && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {c.suggested[!isCluster ? 'one' : cluster.nodeCount === 2 ? 'two' : 'more']}{' '}
          {c.suggested.follows}
        </p>
      )}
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
          </PanelRow>
          {cluster.qdevice === 'available' && config.network.switch.redundantSwitches && (
            <PanelRow cols={1}>
              <UplinkSwitches
                field="cluster.qdeviceDualUplink"
                label={c.qdeviceDualLabel}
                hint={c.qdeviceDualDescription}
                dual={cluster.qdeviceDualUplink}
                current={qdeviceSwitch(config)}
                pairStart={pickedIndex(config, cluster.qdeviceUplink)}
                onChange={({ dual, pick }) =>
                  update({ qdeviceDualUplink: dual, qdeviceUplink: pick })
                }
              />
            </PanelRow>
          )}
          <PanelRow cols={1}>
            <Fold title={c.qdeviceGuide} text={c.qdeviceGuideText}>
              <QDeviceGuideView explain />
            </Fold>
          </PanelRow>
        </SubPanel>
      )}
    </FormSection>
  );
}
