import { storageSwitch, switchCount, switchedStorages } from '../../engine/switchFailure.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import {
  isMetro,
  isNvme,
  isTwoSites,
  METRO_NAMES,
  sanPortSpeed,
  usesHba,
} from '../../model/derive.ts';
import {
  METRO_VENDORS,
  SAN_PORT_SPEEDS,
  type MetroVendor,
  type PrimaryStorage,
  type SanProtocol,
} from '../../model/schema.ts';

const SCSI_PROTOCOLS = ['iscsi', 'fc', 'sas'] as const satisfies readonly SanProtocol[];
const NVME_PROTOCOLS = [
  'nvme-tcp',
  'nvme-roce',
  'nvme-fc',
] as const satisfies readonly SanProtocol[];
/** Switching between SCSI and NVMe keeps the transport where both have it (TCP↔iSCSI, FC↔FC). */
const FAMILY_SWITCH: Record<SanProtocol, Record<'scsi' | 'nvme', SanProtocol>> = {
  iscsi: { scsi: 'iscsi', nvme: 'nvme-tcp' },
  fc: { scsi: 'fc', nvme: 'nvme-fc' },
  sas: { scsi: 'sas', nvme: 'nvme-tcp' },
  'nvme-tcp': { scsi: 'iscsi', nvme: 'nvme-tcp' },
  'nvme-roce': { scsi: 'iscsi', nvme: 'nvme-roce' },
  'nvme-fc': { scsi: 'fc', nvme: 'nvme-fc' },
};
import { integerParser } from '../../lib/parsers.ts';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { OutcomeTags, Outcomes } from '../ui/Outcomes.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { pickedIndex } from '../../model/switches.ts';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { useInactive } from './useInactive.ts';
import { CephCapacitySection } from './CephCapacitySection.tsx';
import { StorageCapacitySection } from './StorageCapacitySection.tsx';
import { ZfsCacheSection } from './ZfsCacheSection.tsx';
import { SsdQuestion } from './SsdQuestion.tsx';
import { SsdWearSection } from './SsdWearSection.tsx';
import { ExtraStorageSection } from './ExtraStorageSection.tsx';
import { hasCeph } from '../../model/extraStorage.ts';

const parseBootGb = integerParser(0, 100_000, { emptyAs: 0 });

/** From the disks up: those of the system, the storage of the VMs, its disks, and what comes on top. */
export function StorageStep() {
  const config = useProject((s) => s.config);
  const storage = useProject((s) => s.config.storage);
  const twoSites = useProject((s) => isTwoSites(s.config));
  const update = useProject((s) => s.updateStorage);
  const ceph = useProject((s) => hasCeph(s.config));
  // A NAS or Ethernet SAN with two switches to connect it to: which kinds, and whether the
  // main storage is one of them (then the toggle sits with it, else under the extras).
  const switched = useProject((s) =>
    switchCount(s.config) > 1
      ? switchedStorages(s.config)
          .map((p) => (p.main ? 'main-' : '') + p.kind)
          .join(' ')
      : '',
  );
  const nvme = isNvme(storage.sharedBlockProtocol);
  const mirror = storage.sanMirror;
  const metro = isMetro(storage);
  /** The VMs are on the boot disks, whose size is then asked with their storage. */
  const onSystem = storage.primary === 'zfs-replication' && storage.zfs.place === 'system';
  const hba = usesHba(storage.sharedBlockProtocol) ? storage.sharedBlockProtocol : null;
  /** A new protocol; on HBAs, a port speed it offers (the default when the old one does not fit). */
  const setProtocol = (sharedBlockProtocol: SanProtocol) =>
    update(
      usesHba(sharedBlockProtocol)
        ? {
            sharedBlockProtocol,
            sanPortSpeed: sanPortSpeed({ ...storage, sharedBlockProtocol })!.speed,
          }
        : { sharedBlockProtocol },
    );
  const t = useT();
  const s = t.storage.step;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const off = useInactive();
  const labels = t.common.labels;

  /** What it is, and for whom: the second is what one chooses by. */
  const about = (kind: PrimaryStorage) => (
    <>
      <span className="block">{s.primaryDesc[kind]}</span>
      <span className="mt-1.5 block font-medium text-slate-800 dark:text-slate-200">
        {s.suits[kind]}
      </span>
      {twoSites && (
        <span className="mt-1.5 block font-medium text-accent-700 dark:text-accent-400">
          {s.twoRooms[kind]}
        </span>
      )}
    </>
  );

  /** Two uplinks for the NAS and Ethernet SANs, one on each switch (default on). */
  const nas = switched.includes('shared-file');
  const san = switched.includes('shared-block');
  const dualUplink = (
    <UplinkSwitches
      field="storage.sharedDualUplink"
      label={s.sharedDualLabel(nas, san)}
      hint={s.sharedDualDesc}
      dual={storage.sharedDualUplink}
      current={storageSwitch(config)}
      pairStart={pickedIndex(config, storage.sharedUplink)}
      onChange={({ dual, pick }) => update({ sharedDualUplink: dual, sharedUplink: pick })}
    />
  );

  return (
    <>
      <FormSection
        id="boot"
        title={g.titles.boot}
        question={g.questions.boot}
        field="storage.bootDisk"
      >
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
        {onSystem ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{s.bootSizeSystem}</p>
        ) : (
          <Field field="storage.bootDiskGb" label={s.bootSize} hint={s.bootSizeHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={storage.bootDiskGb}
                parse={parseBootGb}
                format={(gb) => (gb === 0 ? '' : String(gb))}
                onCommit={(bootDiskGb) => update({ bootDiskGb })}
                className="max-w-40"
                mono
              />
            )}
          </Field>
        )}
        <SsdQuestion field="storage.bootSsd" />
        <Outcomes items={outcomes.boot} />
      </FormSection>

      <FormSection
        id="storage"
        title={g.titles.storage}
        question={g.questions.storage}
        terms={['ceph', 'zfsReplication']}
      >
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
              description: about('zfs-replication'),
            },
            {
              value: 'local',
              label: labels.primaryStorage['local'],
              description: about('local'),
            },
            {
              value: 'ceph',
              label: labels.primaryStorage['ceph'],
              description: about('ceph'),
            },
            {
              value: 'shared-block',
              label: labels.primaryStorage['shared-block'],
              description: about('shared-block'),
            },
            {
              value: 'shared-file',
              label: labels.primaryStorage['shared-file'],
              description: about('shared-file'),
            },
          ]}
        />

        <SubPanel
          title={labels.primaryStorage[storage.primary]}
          meta={<OutcomeTags items={outcomes.primary} />}
        >
          {storage.primary === 'shared-block' && (
            <>
              <PanelRow
                cols={hba ? 3 : 2}
                note={
                  [
                    storage.sharedBlockProtocol === 'nvme-roce'
                      ? s.roceHint
                      : hba
                        ? s.sanSpeedHint[hba]
                        : undefined,
                    twoSites && !nvme ? s.sasTwoSites : undefined,
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
              >
                <Segmented
                  label={s.sanFamily}
                  value={nvme ? 'nvme' : 'scsi'}
                  onChange={(f) => setProtocol(FAMILY_SWITCH[storage.sharedBlockProtocol][f])}
                  options={[
                    { value: 'scsi', label: s.sanFamilies.scsi },
                    { value: 'nvme', label: s.sanFamilies.nvme },
                  ]}
                />
                <Segmented
                  field="storage.sharedBlockProtocol"
                  label={s.sanTransport}
                  value={storage.sharedBlockProtocol}
                  onChange={setProtocol}
                  options={(nvme ? NVME_PROTOCOLS : SCSI_PROTOCOLS).map((p) => ({
                    value: p,
                    label: s.sanTransports[p],
                    // Chosen before the second site: stays selectable to switch away from.
                    disabled: p === 'sas' && twoSites && storage.sharedBlockProtocol !== 'sas',
                  }))}
                />
                {hba && (
                  <Segmented
                    label={s.sanSpeed}
                    mono
                    value={sanPortSpeed(storage)!.speed}
                    onChange={(sanPortSpeed) => update({ sanPortSpeed })}
                    options={SAN_PORT_SPEEDS[hba].map((v) => ({ value: v, label: v }))}
                  />
                )}
              </PanelRow>
              <PanelRow note={metro ? `${s.metro.pathsHint} ${s.metro.hint}` : s.multipathHint}>
                <Field
                  field="storage.multipathPaths"
                  label={metro ? s.metro.pathsLabel : s.multipathLabel}
                >
                  {(id) => (
                    <NumberStepper
                      id={id}
                      value={storage.multipathPaths}
                      min={1}
                      max={8}
                      onChange={(multipathPaths) => update({ multipathPaths })}
                    />
                  )}
                </Field>
                <Segmented
                  field="storage.sanMirror"
                  label={s.metro.arrays}
                  value={mirror.mode}
                  onChange={(mode) => update({ sanMirror: { ...mirror, mode } })}
                  options={[
                    { value: 'single', label: s.metro.single },
                    { value: 'metro', label: s.metro.metro },
                  ]}
                  inactive={off('storage.sanMirror')}
                />
              </PanelRow>
              {metro && (
                <PanelRow note={s.metro.witnessDesc}>
                  <Field label={s.metro.vendor} field="storage.sanMirror.vendor">
                    {(id) => (
                      <select
                        id={id}
                        value={mirror.vendor}
                        onChange={(e) =>
                          update({
                            sanMirror: { ...mirror, vendor: e.target.value as MetroVendor },
                          })
                        }
                        className="h-[34px] w-full max-w-72 rounded-sm border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        {METRO_VENDORS.map((v) => (
                          <option key={v} value={v}>
                            {METRO_NAMES[v]?.feature ?? s.metro.other}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <div className="@lg:pt-7">
                    <Toggle
                      field="storage.sanMirror.witness"
                      label={s.metro.witness(
                        METRO_NAMES[mirror.vendor]?.witness ?? s.metro.witnessOther,
                      )}
                      checked={mirror.witness}
                      onChange={(witness) => update({ sanMirror: { ...mirror, witness } })}
                    />
                  </div>
                </PanelRow>
              )}
            </>
          )}
          {storage.primary === 'shared-file' && (
            <PanelRow cols={1}>
              <Segmented
                label={s.fileProtocol}
                value={storage.sharedFileProtocol}
                onChange={(sharedFileProtocol) => update({ sharedFileProtocol })}
                options={[
                  { value: 'nfs', label: 'NFS' },
                  { value: 'smb', label: 'SMB / CIFS' },
                ]}
              />
            </PanelRow>
          )}
          {switched.includes('main-') && <PanelRow cols={1}>{dualUplink}</PanelRow>}
        </SubPanel>
      </FormSection>

      {storage.primary !== 'ceph' && <StorageCapacitySection />}
      {ceph && <CephCapacitySection />}

      <ExtraStorageSection>
        <SsdQuestion field="storage.dataSsd" place="extra" />
        {switched && !switched.includes('main-') && dualUplink}
      </ExtraStorageSection>

      <SsdWearSection />
      <ZfsCacheSection />
    </>
  );
}
