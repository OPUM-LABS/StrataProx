// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { isTwoSites } from '../../model/derive.ts';
import type { PlanStorage } from '../../model/extraStorage.ts';
import { EXTRA_KINDS, type ExtraKind, type PrimaryStorage } from '../../model/schema.ts';
import { kindBlockedAt } from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { InactiveNote } from '../ui/InactiveNote.tsx';
import type { PictureOf } from '../ui/Picture.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/** From the servers' own disks to devices beside them. */
const ORDER: readonly ExtraKind[] = [
  ...(['local-zfs', 'local-lvm', 'local-dir', 'ceph'] as const),
  ...(['shared-block', 'shared-file'] as const),
] satisfies readonly (typeof EXTRA_KINDS)[number][];
const ABOUT: Record<ExtraKind, PrimaryStorage> = {
  'local-zfs': 'zfs-replication',
  'local-lvm': 'local',
  'local-dir': 'local',
  ceph: 'ceph',
  'shared-block': 'shared-block',
  'shared-file': 'shared-file',
};

const PICTURE: Record<ExtraKind, PictureOf> = {
  'local-zfs': 'storage-zfs',
  'local-lvm': 'storage-lvm',
  'local-dir': 'storage-dir',
  ceph: 'storage-ceph',
  'shared-block': 'storage-san',
  'shared-file': 'storage-nas',
};

/** The kinds a storage can be of, each with what it is and whom it suits. */
export function KindPicker({
  p,
  value,
  onPick,
}: {
  /** null = a new one. */
  p: PlanStorage | null;
  value: ExtraKind | null;
  onPick: (kind: ExtraKind) => void;
}) {
  const config = useProject((s) => s.config);
  const t = useT().storage;
  const s = t.step;
  const blocked = ORDER.map((k) => kindBlockedAt(config, p, k)).find((b) => b !== null);
  return (
    <div className="flex flex-col gap-2">
      <Segmented
        label={t.list.kindQuestion}
        variant="cards"
        columns={3}
        value={value}
        onChange={onPick}
        options={ORDER.map((kind) => ({
          value: kind,
          label: t.list.kinds[kind],
          picture: PICTURE[kind],
          line: t.list.kindLine[kind],
          disabled: kindBlockedAt(config, p, kind) !== null,
          description: (
            <>
              <span className="block">
                {ABOUT[kind] === 'local' ? s.extra.kindDesc[kind] : s.primaryDesc[ABOUT[kind]]}
              </span>
              {kind !== ABOUT[kind] && ABOUT[kind] === 'local' && (
                <span className="mt-1.5 block">
                  {t.capacity.localTypeDesc[kind === 'local-dir' ? 'dir' : 'lvm-thin']}
                </span>
              )}
              <span className="mt-1.5 block font-medium">{s.suits[ABOUT[kind]]}</span>
              {isTwoSites(config) && (
                <span className="mt-1.5 block font-medium">{s.twoRooms[ABOUT[kind]]}</span>
              )}
            </>
          ),
        }))}
      />
      {blocked && <InactiveNote text={s.extra.blocked[blocked]} />}
    </div>
  );
}
