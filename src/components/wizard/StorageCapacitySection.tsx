import { GuestData } from './GuestData.tsx';
import { useMemo } from 'react';
import { formatTb, pct } from '../../engine/cephCapacity.ts';
import {
  MIN_DISKS,
  storageCapacity,
  TARGET_FILL,
  type StorageCapacity,
} from '../../engine/storageCapacity.ts';
import { useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import { isMetro } from '../../model/derive.ts';
import {
  CEPH_MEDIA,
  MAX_OSDS_PER_NODE,
  type LocalStorage,
  type ZfsConfig,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { SsdQuestion } from './SsdQuestion.tsx';
import { ServerPick } from './ServerPick.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { CapacityCard } from './CapacityCard.tsx';

const parseDisk = decimalParser(0.1, 100, { unit: 'TB' });
const parseBootDisk = decimalParser(0, 100, { unit: 'TB', emptyAs: 0 });
const parseTb = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const parseLocal = decimalParser(0, 10_000, { unit: 'TB', emptyAs: 0 });
const formatOptional = (n: number) => (n === 0 ? '' : String(n));

/** Disks and space of a main storage other than Ceph: ZFS from its disks, a SAN or NAS as given. */
export function StorageCapacitySection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateStorage);
  const { storage } = config;
  const cap = useMemo(() => storageCapacity(config), [config]);
  const t = useT();
  const c = t.storage.capacity;
  const zfs = storage.primary === 'zfs-replication';
  const local = storage.primary === 'local';
  const metro = isMetro(storage);

  return (
    <FormSection
      id="storage-capacity"
      title={zfs ? c.zfsTitle : local ? c.localTitle : c.sharedTitle}
      description={
        zfs
          ? c.zfsDescription
          : local
            ? c.localDescription
            : c.sharedDescription[storage.primary === 'shared-block' ? 'san' : 'nas']
      }
    >
      {zfs && <ZfsDisks />}
      {local && <LocalDisks />}
      <SsdQuestion field="storage.dataSsd" place="main" />
      {(zfs || local) && (
        <ServerPick nodes={storage.mainNodes} onChange={(mainNodes) => update({ mainNodes })} />
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        {local && (
          <Field field="storage.local.sizeTb" label={c.localSize} hint={c.localSizeHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={storage.local.sizeTb}
                parse={parseLocal}
                format={formatOptional}
                onCommit={(sizeTb) => update({ local: { ...storage.local, sizeTb } })}
                className="max-w-40"
                mono
              />
            )}
          </Field>
        )}
        {!zfs && !local && (
          <Field
            field="storage.sharedCapacityTb"
            label={c.sharedCapacity}
            hint={metro ? `${c.sharedCapacityHint} ${c.sharedMetroHint}` : c.sharedCapacityHint}
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={storage.sharedCapacityTb}
                parse={parseTb}
                format={formatOptional}
                onCommit={(sharedCapacityTb) => update({ sharedCapacityTb })}
                className="max-w-40"
                mono
              />
            )}
          </Field>
        )}
        <Field
          field="storage.plannedDataTb"
          label={t.storage.ceph.plannedLabel}
          hint={t.storage.ceph.plannedHint}
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={storage.plannedDataTb}
              parse={parseTb}
              format={formatOptional}
              onCommit={(plannedDataTb) => update({ plannedDataTb })}
              placeholder={t.storage.ceph.plannedPlaceholder}
              className="max-w-40"
              mono
            />
          )}
        </Field>
      </div>
      <GuestData
        value={storage.plannedDataTb}
        onTake={(plannedDataTb) => update({ plannedDataTb })}
      />
      {cap && <Space cap={cap} />}
    </FormSection>
  );
}

function LocalDisks() {
  const local = useProject((s) => s.config.storage.local);
  const update = useProject((s) => s.updateStorage);
  const set = (patch: Partial<LocalStorage>) => update({ local: { ...local, ...patch } });
  const c = useT().storage.capacity;

  return (
    <>
      <Segmented
        field="storage.local.type"
        label={c.localType}
        variant="cards"
        value={local.type}
        onChange={(type) => set({ type })}
        options={(['lvm-thin', 'dir'] as const).map((v) => ({
          value: v,
          label: c.localTypes[v],
          description: c.localTypeDesc[v],
        }))}
      />
      <Segmented
        field="storage.local.place"
        label={c.place}
        variant="cards"
        value={local.place}
        onChange={(place) => set({ place })}
        options={[
          { value: 'own', label: c.placeOwn, description: c.placeOwnDesc },
          { value: 'system', label: c.placeSystem, description: c.placeSystemDesc },
        ]}
      />
    </>
  );
}

function ZfsDisks() {
  const zfs = useProject((s) => s.config.storage.zfs);
  const update = useProject((s) => s.updateStorage);
  const set = (patch: Partial<ZfsConfig>) => update({ zfs: { ...zfs, ...patch } });
  const t = useT();
  const c = t.storage.capacity;
  const ceph = t.storage.ceph;

  return (
    <>
      <Segmented
        field="storage.zfs.place"
        label={c.place}
        variant="cards"
        value={zfs.place}
        onChange={(place) => set({ place })}
        options={[
          { value: 'own', label: c.placeOwn, description: c.placeOwnDesc },
          { value: 'system', label: c.placeSystem, description: c.placeSystemDesc },
        ]}
      />
      {zfs.place === 'system' ? (
        <Field field="storage.zfs.systemDiskTb" label={c.systemDisk}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={zfs.systemDiskTb}
              parse={parseBootDisk}
              format={formatOptional}
              onCommit={(systemDiskTb) => set({ systemDiskTb })}
              className="max-w-40"
              mono
            />
          )}
        </Field>
      ) : (
        <>
          <Segmented
            field="storage.zfs.layout"
            label={c.layout}
            variant="cards"
            columns={3}
            value={zfs.layout}
            onChange={(layout) =>
              set({ layout, disksPerNode: Math.max(zfs.disksPerNode, MIN_DISKS[layout]) })
            }
            options={(['mirror', 'raidz1', 'raidz2'] as const).map((l) => ({
              value: l,
              label: c.layouts[l],
              description: c.layoutDesc[l],
              badge: l === 'mirror' ? t.storage.step.recommended : undefined,
            }))}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              field="storage.zfs.disksPerNode"
              label={c.disks}
              always={zfs.layout === 'mirror' && zfs.disksPerNode % 2 === 1}
              hint={
                zfs.layout === 'mirror' && zfs.disksPerNode % 2 === 1 ? c.oddDisks : c.disksHint
              }
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={zfs.disksPerNode}
                  min={MIN_DISKS[zfs.layout]}
                  max={MAX_OSDS_PER_NODE}
                  onChange={(disksPerNode) => set({ disksPerNode })}
                />
              )}
            </Field>
            <Field field="storage.zfs.diskSizeTb" label={ceph.diskSize} hint={ceph.diskSizeHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={zfs.diskSizeTb}
                  parse={parseDisk}
                  onCommit={(diskSizeTb) => set({ diskSizeTb })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          </div>
          <Segmented
            field="storage.zfs.media"
            label={ceph.diskType}
            value={zfs.media}
            onChange={(media) => set({ media })}
            options={CEPH_MEDIA.map((m) => ({ value: m, label: t.common.labels.cephMedia[m] }))}
          />
        </>
      )}
    </>
  );
}

function Space({ cap }: { cap: StorageCapacity }) {
  const zfs = useProject((s) => s.config.storage.zfs);
  const servers = useProject((s) =>
    s.config.cluster.deployment === 'cluster' ? s.config.cluster.nodeCount : 1,
  );
  const t = useT();
  const c = t.storage.capacity;
  const ceph = t.storage.ceph;
  const tb = (n: number) => t.common.num(formatTb(n));
  const { plannedTb, plannedFill } = cap;
  const own = cap.kind === 'zfs' && zfs.place === 'own';

  return (
    <CapacityCard
      stats={[
        ...(cap.rawTb !== null && cap.poolTb !== null
          ? [{ label: ceph.raw, value: tb(cap.rawTb), sub: c.rawSub(servers, tb(cap.poolTb)) }]
          : []),
        {
          label: ceph.usable,
          value: tb(cap.usableTb),
          sub: cap.twoRooms
            ? c.usableTwoRooms
            : cap.replicated
              ? c.usableReplicated
              : c.usableAlone,
        },
        {
          label: ceph.planAtMost,
          value: tb(cap.recommendedTb),
          sub: c.planAtMostSub(pct(TARGET_FILL)),
        },
      ]}
      planned={{
        label: ceph.plannedData,
        value: plannedTb === null ? '—' : tb(plannedTb),
        sub: plannedFill === null ? ceph.notSpecified : ceph.ofUsable(pct(plannedFill)),
      }}
      plannedTone={
        plannedTb === null
          ? 'none'
          : plannedTb > cap.usableTb
            ? 'full'
            : plannedTb > cap.recommendedTb
              ? 'over'
              : 'ok'
      }
      plannedFill={plannedFill}
      safe={TARGET_FILL}
      scale={c.barScale(pct(TARGET_FILL))}
      usable={tb(cap.usableTb)}
    >
      {[
        cap.twoRooms && c.noteTwoRooms,
        cap.replicated && c.noteReplica,
        own && zfs.layout !== 'mirror' && c.noteRaidz,
        cap.kind === 'zfs' && !own && c.noteSystem,
        c.noteReserve,
        cap.kind === 'zfs' && c.noteZfsFull,
      ]
        .filter(Boolean)
        .join(' ')}
    </CapacityCard>
  );
}
