// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Repeat2, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { planDevices, deviceConflicts } from '../../engine/addressPlan.ts';
import { MIN_DISKS } from '../../model/storageEdit.ts';
import { storageSwitch, switchCount, switchedStorages } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { zfsHelps } from '../../engine/zfsAdvice.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { decimalParser, zodParser } from '../../lib/parsers.ts';
import {
  derive,
  isMetro,
  isNvme,
  isTwoSites,
  METRO_NAMES,
  sanPortSpeed,
  usesHba,
} from '../../model/derive.ts';
import {
  holdsDisks,
  storageNodes,
  CONTENT_BY_KIND,
  isLocal,
  storageDetails,
  zfsReplication,
  type PlanStorage,
} from '../../model/extraStorage.ts';
import {
  ArrayDisksSchema,
  METRO_VENDORS,
  SAN_PORT_SPEEDS,
  type MetroVendor,
  type SanProtocol,
} from '../../model/schema.ts';
import {
  kindOf,
  mainBlocked,
  removeBlocked,
  withArrayDisks,
  withBlockProtocol,
  withContent,
  withCopies,
  withData,
  withFileProtocol,
  withKind,
  withLayout,
  withMainNamed,
  withMirror,
  withNasControllers,
  withoutStorage,
  withPaths,
  withPortSpeed,
  withServers,
  withSize,
  withUplink,
} from '../../model/storageEdit.ts';
import { pickedIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Explained } from '../ui/Explained.tsx';
import { Field } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { OutcomeTags } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { GuestData } from './GuestData.tsx';
import { KindPicker } from './KindPicker.tsx';
import { parseDevice } from './parseDevice.ts';
import { ServerPick } from './ServerPick.tsx';
import { StorageDisks } from './StorageDisks.tsx';
import { StorageName } from './StorageName.tsx';
import { StorageSpace } from './StorageSpace.tsx';
import { storageTone } from './storageTone.ts';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useInactive } from './useInactive.ts';
import { useOutcomes } from './useOutcomes.ts';
import { Unfold } from '../ui/Unfold.tsx';

const SCSI = ['iscsi', 'fc', 'sas'] as const satisfies readonly SanProtocol[];
const NVME = ['nvme-tcp', 'nvme-roce', 'nvme-fc'] as const satisfies readonly SanProtocol[];
/** Switching between SCSI and NVMe keeps the transport where both have it (TCP↔iSCSI, FC↔FC). */
const FAMILY: Record<SanProtocol, Record<'scsi' | 'nvme', SanProtocol>> = {
  iscsi: { scsi: 'iscsi', nvme: 'nvme-tcp' },
  fc: { scsi: 'fc', nvme: 'nvme-fc' },
  sas: { scsi: 'sas', nvme: 'nvme-tcp' },
  'nvme-tcp': { scsi: 'iscsi', nvme: 'nvme-tcp' },
  'nvme-roce': { scsi: 'iscsi', nvme: 'nvme-roce' },
  'nvme-fc': { scsi: 'fc', nvme: 'nvme-fc' },
};
const parseTb = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const parseArrayDisks = zodParser(ArrayDisksSchema);
const optional = (n: number) => (n === 0 ? '' : String(n));
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/** One storage of the design: what it is, what it holds, how much, and where it is. */
export function StorageCard({ p, at }: { p: PlanStorage; at: number }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const t = useT();
  const s = t.storage.step;
  const l = t.storage.list;
  const [picking, setPicking] = useState(false);
  const { outcomes } = useOutcomes();
  const inUse = useProject((x) => isInUse(x) || !!x.change);
  const d = storageDetails(config, p);
  const kind = kindOf(p);
  const noMain = p.index === undefined ? null : mainBlocked(config, p.index);
  const noRemove = removeBlocked(config, p);
  const local = isLocal(p) || p.kind === 'zfs-replication';
  const contents = CONTENT_BY_KIND[kind];
  const what =
    p.kind === 'shared-file'
      ? `${l.kinds[kind]} · ${p.fileProtocol === 'nfs' ? 'NFS' : 'SMB/CIFS'}`
      : l.kinds[kind];

  return (
    <article
      data-field={p.index === undefined ? undefined : `storage.extra.${p.index}`}
      data-storage={p.id}
      aria-label={p.id}
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-1">
        <span aria-hidden className={`h-4 w-4 shrink-0 rounded-xs border-2 ${storageTone(at)}`} />
        <StorageName p={p} />
        {p.main ? (
          <span className="inline-flex items-center gap-1 rounded-sm bg-accent-500/14 px-2 py-0.5 text-xs font-medium text-slate-900 dark:text-slate-100">
            <Star className="h-3 w-3" aria-hidden />
            <Explained text={l.newVmsHint} className="cursor-help">
              {l.newVms}
            </Explained>
          </span>
        ) : (
          p.index !== undefined &&
          // One for ISO images or backups is no place for a VM: whoever wants that says so there first.
          holdsDisks(p) &&
          (noMain ? (
            noMain === 'metro' && <span className={muted}>{l.noMain.metro}</span>
          ) : (
            <Button
              variant="ghost"
              className="px-2! py-1!"
              icon={<Star className="h-3.5 w-3.5" aria-hidden />}
              onClick={() =>
                change(
                  (c) => withMainNamed(c, p.id, inUse),
                  // Which one it is means nothing to the servers, unless it now holds more.
                  p.content.includes('images'),
                )
              }
            >
              {l.makeMain}
            </Button>
          ))
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            className="px-2! py-1!"
            icon={<Repeat2 className="h-4 w-4" aria-hidden />}
            aria-expanded={picking}
            onClick={() => setPicking(!picking)}
          >
            {l.changeKind}
          </Button>
          {noRemove ? (
            <Explained
              text={l.noRemove[noRemove]}
              ariaLabel={s.extra.remove(p.id)}
              className="cursor-help rounded-sm p-1.5 text-slate-500 opacity-60 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </Explained>
          ) : (
            <Button
              variant="danger"
              className="px-1.5! py-1.5!"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              aria-label={s.extra.remove(p.id)}
              title={s.extra.remove(p.id)}
              onClick={() => change((c) => withoutStorage(c, p))}
            />
          )}
        </span>
      </header>

      <div className="flex flex-col gap-2 px-4 pb-3.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {p.main ? <span data-field="storage.primary">{what}</span> : <span>{what}</span>}
          {p.main && <OutcomeTags items={outcomes.primary} />}
        </div>
        <StorageSpace p={p} />
      </div>

      <Unfold open={picking}>
        <div className="border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <KindPicker
            p={p}
            value={kind}
            onPick={(next) => {
              change((c) => withKind(c, p, next));
              setPicking(false);
            }}
          />
        </div>
      </Unfold>

      <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {(local || p.kind === 'ceph') && <StorageDisks p={p} />}
        {local && <OnServers p={p} />}
        {contents.length > 2 && <Holds p={p} />}
        {p.kind === 'shared-block' && <San p={p} />}
        {p.kind === 'shared-file' && (
          <PanelRow>
            <Segmented
              label={s.fileProtocol}
              value={p.fileProtocol}
              onChange={(next) => change((c) => withFileProtocol(c, p, next))}
              options={[
                { value: 'nfs', label: 'NFS' },
                { value: 'smb', label: 'SMB / CIFS' },
              ]}
            />
            <Address p={p} />
          </PanelRow>
        )}
        {p.kind === 'shared-file' && p.main && (
          <PanelRow cols={1}>
            <Toggle
              field="storage.nasControllers"
              label={s.nasControllers}
              description={s.nasControllersText}
              checked={config.storage.nasControllers === 2}
              onChange={(two) => change((c) => withNasControllers(c, two))}
            />
          </PanelRow>
        )}
        {(p.kind === 'shared-block' || p.kind === 'shared-file') && <Uplink p={p} />}
        <PanelRow>
          {(p.kind === 'shared-block' || p.kind === 'shared-file') && (
            <Field
              field="storage.sharedCapacityTb"
              label={t.storage.capacity.sharedCapacity}
              hint={
                p.main && isMetro(config.storage)
                  ? `${t.storage.capacity.sharedCapacityHint} ${t.storage.capacity.sharedMetroHint}`
                  : t.storage.capacity.sharedCapacityHint
              }
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={d.sizeTb}
                  parse={parseTb}
                  format={optional}
                  onCommit={(tb) => change((c) => withSize(c, p, tb))}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          )}
          {(p.kind === 'shared-block' || p.kind === 'shared-file') && (
            <Field field="storage.arrayDisks" label={l.arrayDisks} hint={l.arrayDisksHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={d.arrayDisks}
                  parse={parseArrayDisks}
                  // Only noted: nothing on the servers depends on it.
                  onCommit={(text) => change((c) => withArrayDisks(c, p.id, text), true)}
                  placeholder={l.arrayDisksExample}
                />
              )}
            </Field>
          )}
          {p.kind === 'ceph' && (
            <Segmented
              field="storage.ceph.replicas"
              label={t.storage.ceph.replicas}
              value={String(config.storage.ceph.replicas) as '2' | '3'}
              onChange={(v) =>
                change((c) => ({
                  ...c,
                  storage: {
                    ...c.storage,
                    ceph: { ...c.storage.ceph, replicas: v === '2' ? 2 : 3 },
                  },
                }))
              }
              options={[
                { value: '3', label: t.storage.ceph.replicas3 },
                { value: '2', label: t.storage.ceph.replicas2 },
              ]}
            />
          )}
          <PlannedData p={p} dataTb={d.dataTb} />
        </PanelRow>
      </div>
    </article>
  );
}

/** What the guests put on it: the number the bar shows. */
function PlannedData({ p, dataTb }: { p: PlanStorage; dataTb: number }) {
  const change = useProject((s) => s.changeStorages);
  const c = useT().storage.ceph;
  const set = (tb: number) => change((x) => withData(x, p, tb));
  const input = (id: string, hint: string | undefined) => (
    <ValidatedInput
      id={id}
      describedBy={hint}
      value={dataTb}
      parse={parseTb}
      format={optional}
      onCommit={set}
      placeholder={c.plannedPlaceholder}
      className="max-w-40"
      mono
    />
  );
  return (
    <div className="flex flex-col gap-2">
      {p.kind === 'ceph' ? (
        <Field field="storage.ceph.plannedDataTb" label={c.plannedLabel} hint={c.plannedHint}>
          {input}
        </Field>
      ) : (
        <Field field="storage.plannedDataTb" label={c.plannedLabel} hint={c.plannedHint}>
          {input}
        </Field>
      )}
      {p.main && <GuestData value={dataTb} onTake={set} />}
    </div>
  );
}

function Holds({ p }: { p: PlanStorage }) {
  const change = useProject((s) => s.changeStorages);
  const x = useT().storage.step.extra;
  return (
    <PanelRow cols={1}>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          {x.content}
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {CONTENT_BY_KIND[kindOf(p)].map((c) => {
            const on = p.content.includes(c);
            return (
              <label key={c} className="inline-flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  // New VMs need a place for their disks.
                  disabled={on && (p.content.length === 1 || (p.main && c === 'images'))}
                  onChange={() =>
                    change((cfg) =>
                      withContent(
                        cfg,
                        p,
                        on ? p.content.filter((v) => v !== c) : [...p.content, c],
                      ),
                    )
                  }
                  className="h-4 w-4 accent-accent-500"
                />
                {x.contents[c]}
              </label>
            );
          })}
        </div>
      </fieldset>
    </PanelRow>
  );
}

/** A storage on the servers' own disks: how they are joined, and which servers have it. */
function OnServers({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const t = useT().storage;
  const c = t.capacity;
  const several = derive(config).nodeCount > 1;
  const { place, layout, sizeTb } = storageDetails(config, p);
  const zfs = kindOf(p) === 'local-zfs';
  const layouts = zfs && place === 'own';
  const size = !zfs && place === 'system';
  // Without VMs on it, nothing stands still with its server.
  const guests = p.content.includes('images') || p.content.includes('rootdir');
  return (
    <>
      {(several || layouts || size) && (
        <PanelRow
          note={several && guests && p.kind !== 'zfs-replication' ? t.list.staysLocal : undefined}
        >
          {layouts && (
            <Segmented
              field="storage.zfs.layout"
              label={c.layout}
              hint={(['mirror', 'raidz1', 'raidz2'] as const)
                .map((x) => `${c.layouts[x]}: ${c.layoutDesc[x]}`)
                .join(' ')}
              value={layout}
              onChange={(next) => change((x) => withLayout(x, p, next))}
              options={(Object.keys(MIN_DISKS) as (keyof typeof MIN_DISKS)[]).map((x) => ({
                value: x,
                label: c.layouts[x],
              }))}
            />
          )}
          {size && (
            <Field field="storage.local.sizeTb" label={c.localSize} hint={c.localSizeHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={sizeTb}
                  parse={parseTb}
                  format={optional}
                  onCommit={(tb) => change((x) => withSize(x, p, tb))}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          )}
          {several && (
            <ServerPick
              nodes={p.nodes}
              onChange={(nodes) => change((x) => withServers(x, p, nodes))}
            />
          )}
          {several && p.kind === 'zfs-replication' && storageNodes(config, p).length > 1 && (
            <Toggle
              label={t.list.copies}
              description={t.list.copiesHint}
              checked={zfsReplication(config) === 'yes'}
              onChange={(on) => change((x) => withCopies(x, on))}
            />
          )}
        </PanelRow>
      )}
      {p.kind === 'zfs-replication' && !zfsHelps(config) && (
        <PanelRow cols={1}>
          <Explained
            text={`${t.step.zfsCache.ram.unknown} ${t.step.zfsCache.slog.ssd} ${t.step.zfsCache.l2arc.ssd}`}
            className="w-fit cursor-help border-b border-dotted border-current/60 text-[13px] text-slate-600 dark:text-slate-400"
          >
            {t.list.cacheNotNeeded}
          </Explained>
        </PanelRow>
      )}
    </>
  );
}

function San({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const off = useInactive();
  const s = useT().storage.step;
  const twoSites = isTwoSites(config);
  const protocol = p.blockProtocol;
  const nvme = isNvme(protocol);
  const hba = usesHba(protocol) ? protocol : null;
  const mirror = config.storage.sanMirror;
  const metro = p.main && isMetro(config.storage);
  const set = (next: SanProtocol) => change((c) => withBlockProtocol(c, p, next));
  return (
    <>
      <PanelRow
        cols={hba ? 3 : 2}
        note={
          [
            protocol === 'nvme-roce' ? s.roceHint : hba ? s.sanSpeedHint[hba] : undefined,
            twoSites && !nvme ? s.sasTwoSites : undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        <Segmented
          label={s.sanFamily}
          value={nvme ? 'nvme' : 'scsi'}
          onChange={(f) => set(FAMILY[protocol][f])}
          options={[
            { value: 'scsi', label: s.sanFamilies.scsi },
            { value: 'nvme', label: s.sanFamilies.nvme },
          ]}
        />
        <Segmented
          field="storage.sharedBlockProtocol"
          label={s.sanTransport}
          value={protocol}
          onChange={set}
          options={(nvme ? NVME : SCSI).map((x) => ({
            value: x,
            label: s.sanTransports[x],
            // Chosen before the second site: stays selectable to switch away from.
            disabled: x === 'sas' && twoSites && protocol !== 'sas',
          }))}
        />
        {hba && (
          <Segmented
            label={s.sanSpeed}
            mono
            value={sanPortSpeed({ sharedBlockProtocol: hba, sanPortSpeed: p.sanPortSpeed })!.speed}
            onChange={(speed) => change((c) => withPortSpeed(c, p, speed))}
            options={SAN_PORT_SPEEDS[hba].map((v) => ({ value: v, label: v }))}
          />
        )}
      </PanelRow>
      <PanelRow note={metro ? `${s.metro.pathsHint} ${s.metro.hint}` : s.multipathHint}>
        <Field field="storage.multipathPaths" label={metro ? s.metro.pathsLabel : s.multipathLabel}>
          {(id) => (
            <NumberStepper
              id={id}
              value={p.paths}
              min={1}
              max={8}
              onChange={(paths) => change((c) => withPaths(c, p, paths))}
            />
          )}
        </Field>
        {p.main && (
          <Segmented
            field="storage.sanMirror"
            label={s.metro.arrays}
            value={mirror.mode}
            onChange={(mode) => change((c) => withMirror(c, { mode }))}
            options={[
              { value: 'single', label: s.metro.single },
              { value: 'metro', label: s.metro.metro },
            ]}
            inactive={off('storage.sanMirror')}
          />
        )}
      </PanelRow>
      {metro && (
        <PanelRow note={s.metro.witnessDesc}>
          <Field label={s.metro.vendor} field="storage.sanMirror.vendor">
            {(id) => (
              <select
                id={id}
                value={mirror.vendor}
                onChange={(e) => {
                  const vendor = e.target.value as MetroVendor;
                  change((c) => withMirror(c, { vendor }));
                }}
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
              label={s.metro.witness(METRO_NAMES[mirror.vendor]?.witness ?? s.metro.witnessOther)}
              checked={mirror.witness}
              onChange={(witness) => change((c) => withMirror(c, { witness }))}
            />
          </div>
        </PanelRow>
      )}
      {!hba && (
        <PanelRow>
          <Address p={p} />
        </PanelRow>
      )}
    </>
  );
}

/** Its addresses: the same as under Networking → Addresses. */
function Address({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setDeviceAddresses);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT();
  const ip = t.wizard.ipPlan;
  const mine = useMemo(
    () =>
      planDevices(config, plan, locale).filter(
        (d) => (d.ref.kind === 'nas' || d.ref.kind === 'portal') && d.ref.extra === p.index,
      ),
    [config, plan, locale, p.index],
  );
  /** What already has it is said where it is entered (round 32). */
  const taken = useMemo(() => deviceConflicts(config, plan, locale), [config, plan, locale]);
  return mine.map((d, i) => (
    <Field
      key={d.key}
      label={mine.length === 1 ? t.storage.list.address : t.storage.list.portal(i + 1)}
      hint={i === 0 ? t.storage.list.addressHint : undefined}
    >
      {(id, hint) => (
        <>
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={d.address}
            parse={parseDevice}
            onCommit={(address) => set([{ ref: d.ref, address }])}
            placeholder={d.suggestion ? ip.suggestion(d.suggestion) : undefined}
            className="max-w-60"
            mono
          />
          {taken
            .filter((x) => x.key === d.key)
            .map((x) => (
              <p key={x.other} role="alert" className="text-sm text-red-700 dark:text-red-400">
                {t.wizard.addressTable.inUse(x.other)}
              </p>
            ))}
        </>
      )}
    </Field>
  ));
}

function Uplink({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const s = useT().storage.step;
  if (switchCount(config) < 2 || !switchedStorages(config).some((x) => x.id === p.id)) return null;
  const { uplink } = storageDetails(config, p);
  return (
    <PanelRow cols={1}>
      <UplinkSwitches
        field="storage.sharedDualUplink"
        label={s.sharedDualLabel(p.kind === 'shared-file', p.kind === 'shared-block')}
        hint={s.sharedDualDesc}
        dual={uplink.dual}
        current={storageSwitch(config, p)}
        pairStart={pickedIndex(config, uplink.pick)}
        onChange={(next) => change((c) => withUplink(c, p, next))}
      />
    </PanelRow>
  );
}
