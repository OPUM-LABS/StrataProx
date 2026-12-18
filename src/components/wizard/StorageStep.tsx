import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { SAN_PROTOCOL_LABEL, sanPortSpeed } from '../../model/derive.ts';
import { SAN_PORT_SPEEDS, SAN_PROTOCOLS } from '../../model/schema.ts';
import { Field } from '../ui/Field.tsx';
import { Advanced } from '../ui/Advanced.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { Callout } from './Callout.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { CephCapacitySection } from './CephCapacitySection.tsx';

export function StorageStep() {
  const storage = useProject((s) => s.config.storage);
  const isCluster = useProject((s) => s.config.cluster.deployment === 'cluster');
  const nodeCount = useProject((s) => s.config.cluster.nodeCount);
  const pveVersion = useProject((s) => s.config.meta.pveVersion);
  const update = useProject((s) => s.updateStorage);
  const isMesh = isCluster && storage.storageTopology === 'full-mesh';
  const t = useT();
  const s = t.storage.step;
  const g = t.wizard.guide;
  const { outcomes, advanced } = useOutcomes();
  const labels = t.common.labels;

  return (
    <>
      <FormSection title={g.questions.storage} terms={['ceph', 'zfsReplication']}>
        <Segmented
          field="storage.primary"
          label={s.primaryLabel}
          hideLabel
          variant="cards"
          value={storage.primary}
          onChange={(primary) => update({ primary })}
          options={[
            {
              value: 'zfs-replication',
              label: labels.primaryStorage['zfs-replication'],
              description: s.primaryDesc['zfs-replication'],
            },
            {
              value: 'ceph',
              label: labels.primaryStorage['ceph'],
              description: s.primaryDesc['ceph'],
            },
            {
              value: 'shared-block',
              label: labels.primaryStorage['shared-block'],
              description: s.primaryDesc['shared-block'],
            },
            {
              value: 'shared-file',
              label: labels.primaryStorage['shared-file'],
              description: s.primaryDesc['shared-file'],
            },
          ]}
        />

        {storage.primary === 'shared-block' && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Segmented
              label={s.sanProtocol}
              value={storage.sharedBlockProtocol}
              onChange={(sharedBlockProtocol) =>
                update(
                  sharedBlockProtocol === 'iscsi'
                    ? { sharedBlockProtocol }
                    : {
                        sharedBlockProtocol,
                        sanPortSpeed: sanPortSpeed({ ...storage, sharedBlockProtocol })!.speed,
                      },
                )
              }
              options={SAN_PROTOCOLS.map((p) => ({ value: p, label: SAN_PROTOCOL_LABEL[p] }))}
            />
            <Field field="storage.multipathPaths" label={s.multipathLabel} hint={s.multipathHint}>
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={storage.multipathPaths}
                  min={1}
                  max={8}
                  onChange={(multipathPaths) => update({ multipathPaths })}
                />
              )}
            </Field>
            {storage.sharedBlockProtocol !== 'iscsi' && (
              <Segmented
                label={s.sanSpeed}
                hint={s.sanSpeedHint[storage.sharedBlockProtocol]}
                mono
                value={sanPortSpeed(storage)!.speed}
                onChange={(sanPortSpeed) => update({ sanPortSpeed })}
                options={SAN_PORT_SPEEDS[storage.sharedBlockProtocol].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            )}
          </div>
        )}

        {storage.primary === 'shared-file' && (
          <Segmented
            label={s.fileProtocol}
            value={storage.sharedFileProtocol}
            onChange={(sharedFileProtocol) => update({ sharedFileProtocol })}
            options={[
              { value: 'nfs', label: 'NFS' },
              { value: 'smb', label: 'SMB / CIFS' },
            ]}
          />
        )}
        <Outcomes items={outcomes.primary} />
      </FormSection>

      {storage.primary === 'ceph' && <CephCapacitySection />}

      <FormSection title={g.questions.boot} field="storage.bootDisk">
        <Segmented
          field="storage.bootDisk"
          label={s.bootLabel}
          hideLabel
          variant="cards"
          value={storage.bootDisk}
          onChange={(bootDisk) => update({ bootDisk })}
          options={[
            {
              value: 'zfs-mirror',
              label: s.bootMirror,
              description: s.bootMirrorDesc,
              badge: s.recommended,
            },
            {
              value: 'hw-raid',
              label: s.bootHwRaid,
              description: s.bootHwRaidDesc,
            },
            {
              value: 'single',
              label: s.bootSingle,
              description: s.bootSingleDesc,
            },
          ]}
        />
        <Outcomes items={outcomes.boot} />
      </FormSection>

      <Advanced summary={advanced.storage}>
        <FormSection title={s.networkTitle} terms={isCluster ? ['fullMesh', 'jumbo'] : ['jumbo']}>
          <Toggle
            field="storage.dedicatedStorageNetwork"
            label={s.dedicatedLabel}
            description={s.dedicatedDesc}
            checked={storage.dedicatedStorageNetwork}
            onChange={(dedicatedStorageNetwork) => update({ dedicatedStorageNetwork })}
          />

          {isCluster && (
            <Segmented
              field="storage.storageTopology"
              label={s.topologyLabel}
              variant="cards"
              value={storage.storageTopology}
              onChange={(storageTopology) => update({ storageTopology })}
              options={[
                {
                  value: 'switched',
                  label: s.switched,
                  description: s.switchedDesc,
                },
                {
                  value: 'full-mesh',
                  label: s.fullMesh,
                  description: s.fullMeshDesc(nodeCount - 1),
                },
              ]}
            />
          )}

          {isMesh && (
            <>
              <Segmented
                field="storage.meshMode"
                label={s.meshModeLabel}
                variant="cards"
                value={storage.meshMode}
                onChange={(meshMode) => update({ meshMode })}
                options={[
                  {
                    value: 'frr-openfabric',
                    label: labels.meshMode['frr-openfabric'],
                    badge: s.recommended,
                    description: s.meshModeDesc['frr-openfabric'],
                  },
                  {
                    value: 'frr-ospf',
                    label: labels.meshMode['frr-ospf'],
                    description: s.meshModeDesc['frr-ospf'],
                  },
                  {
                    value: 'routed-simple',
                    label: labels.meshMode['routed-simple'],
                    description: s.meshModeDesc['routed-simple'],
                  },
                  {
                    value: 'broadcast-bond',
                    label: labels.meshMode['broadcast-bond'],
                    description: s.meshModeDesc['broadcast-bond'],
                  },
                ]}
                columns={2}
              />
              <Callout>
                {pveVersion === 9 ? (
                  <>
                    {s.pve9Before} <strong>{s.pve9Fabric}</strong> {s.pve9After}
                  </>
                ) : (
                  <>
                    {s.pve8Install} <code>frr</code>
                    {s.pve8Enable} <code>/etc/frr/daemons</code> {s.pve8Deploy}{' '}
                    <code>/etc/frr/frr.conf</code> {s.pve8After}
                  </>
                )}{' '}
                {s.corosyncOff}
              </Callout>
            </>
          )}
        </FormSection>
      </Advanced>
    </>
  );
}
