// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import { storageDetails, type PlanStorage } from '../../model/extraStorage.ts';
import {
  CEPH_MEDIA,
  MAX_OSDS_PER_NODE,
  type CephMedia,
  type DiskSet,
  type SsdClass,
} from '../../model/schema.ts';
import { fewestDisks, oneDisk } from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { selectClass } from './diskSets.ts';

const parseDisk = decimalParser(0.1, 300, { unit: 'TB' });
const parseVolume = decimalParser(0.1, 10_000, { unit: 'TB' });

/** One figure with its unit behind it. */
export const Cell = ({ after, children }: { after?: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-sm">
    {children}
    {after && <span className="text-slate-600 dark:text-slate-400">{after}</span>}
  </span>
);

/** How many disks, how big and of which kind. */
export function SetCells({
  p,
  set,
  where,
  onChange,
}: {
  p: PlanStorage;
  set: DiskSet;
  /** Said to those who cannot see in which row it stands. */
  where: string;
  onChange: (set: DiskSet) => void;
}) {
  const config = useProject((s) => s.config);
  const t = useT();
  const d = t.storage.disks;
  const { layout } = storageDetails(config, p);
  const zfs = p.kind === 'zfs-replication' || p.kind === 'local-zfs';
  const count = (
    <NumberStepper
      value={set.disks}
      min={fewestDisks(config, p)}
      max={MAX_OSDS_PER_NODE}
      onChange={(disks) => onChange({ ...set, disks })}
      ariaLabel={d.countAria(p.id, where)}
    />
  );
  const size = (
    <ValidatedInput
      value={set.sizeTb}
      parse={oneDisk(p) ? parseVolume : parseDisk}
      onCommit={(sizeTb) => onChange({ ...set, sizeTb })}
      ariaLabel={d.sizeAria(p.id, where)}
      className="w-[4.5rem]"
      mono
    />
  );
  const media = (
    <Segmented
      label={d.mediaAria(p.id, where)}
      hideLabel
      value={set.media}
      options={CEPH_MEDIA.map((m) => ({ value: m, label: d.media[m] }))}
      onChange={(m: CephMedia) => onChange({ ...set, media: m })}
    />
  );
  return (
    <>
      {p.kind === 'ceph' ? (
        <>
          <span data-field="storage.ceph.osdsPerNode">
            <Cell after="×">{count}</Cell>
          </span>
          <span data-field="storage.ceph.osdSizeTb">
            <Cell after="TB">{size}</Cell>
          </span>
          <span data-field="storage.ceph.media">{media}</span>
        </>
      ) : zfs ? (
        <>
          <span data-field="storage.zfs.disksPerNode">
            <Cell after="×">{count}</Cell>
          </span>
          <span data-field="storage.zfs.diskSizeTb">
            <Cell after="TB">{size}</Cell>
          </span>
          <span data-field="storage.zfs.media">{media}</span>
        </>
      ) : (
        <>
          <Cell after="TB">{size}</Cell>
          {media}
        </>
      )}
      {zfs && layout === 'mirror' && set.disks % 2 === 1 && (
        <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
          {t.storage.capacity.oddDisks}
        </span>
      )}
    </>
  );
}

/** Consumer or enterprise: what the wear and the speed of small writes depend on. */
export function Grade({
  value,
  of,
  onChange,
}: {
  value: SsdClass | undefined;
  of: string;
  onChange: (value: SsdClass | undefined) => void;
}) {
  const t = useT().storage;
  const s = t.step.ssd;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <select
        aria-label={t.disks.gradeAria(of)}
        value={value ?? 'unknown'}
        onChange={(e) =>
          onChange(e.target.value === 'unknown' ? undefined : (e.target.value as SsdClass))
        }
        className={selectClass}
      >
        {(['enterprise', 'consumer', 'unknown'] as const).map((v) => (
          <option key={v} value={v}>
            {t.disks.grade[v]}
          </option>
        ))}
      </select>
      <Info of={t.disks.gradeAria(of)}>{s.description}</Info>
      {value === 'consumer' && (
        <span className="basis-full text-xs text-amber-800 dark:text-amber-300">
          {t.disks.consumerNote}
          <Info of={t.disks.gradeAria(of)}>{s.consumerHint}</Info>
        </span>
      )}
    </span>
  );
}
