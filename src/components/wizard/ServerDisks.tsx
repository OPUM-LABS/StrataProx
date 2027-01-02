// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { formatTb } from '../../engine/cephCapacity.ts';
import { useT } from '../../i18n/index.ts';
import {
  bootDiskGb,
  disksOn,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
} from '../../model/extraStorage.ts';
import type { DiskSet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { BOOT_TONE, storageTone } from './storageTone.ts';

/** More than this many of a kind are drawn as some and a number. */
const DRAWN = 12;

/** The front of one server with its disks, each in the colour of the storage it belongs to. */
export function ServerDisks({ node }: { node: number }) {
  const config = useProject((s) => s.config);
  const t = useT();
  const d = t.storage.disks;
  const num = t.common.num;
  const { gb } = bootDiskGb(config);
  const size = (tb: number) => num(formatTb(tb));
  const { bootDisk } = config.storage;
  const groups: {
    key: string;
    tone: string;
    name: string;
    mono: boolean;
    count: number;
    size: string;
    kind: string;
    /** Nobody has said which disks. */
    open?: boolean;
  }[] = [
    {
      ...{ key: 'boot', tone: BOOT_TONE, name: d.system, mono: false },
      count: bootDisk === 'single' ? 1 : 2,
      size: gb === 0 ? '?' : gb >= 1000 ? size(gb / 1000) : `${num(String(gb))} GB`,
      kind: bootDisk === 'hw-raid' ? 'RAID 1' : 'SSD',
    },
  ];
  planStorages(config).forEach((p, at) => {
    if (p.kind === 'shared-block' || p.kind === 'shared-file') return;
    if (isLocal(p) || p.kind === 'zfs-replication') {
      if (storageDetails(config, p).place === 'system') return;
    }
    if (!storageNodes(config, p).includes(node)) return;
    const set: DiskSet | null = disksOn(config, p, node);
    groups.push({
      ...{ key: p.id, tone: storageTone(at), name: p.id, mono: true },
      count: set?.disks ?? 1,
      size: set ? size(set.sizeTb) : '?',
      kind: set ? d.media[set.media] : '',
      open: !set,
    });
  });
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-3 rounded-sm bg-slate-100 px-3 py-2.5 dark:bg-slate-950">
      {groups.map((g) => (
        <li key={g.key} className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px]">
            <span className={g.mono ? 'font-mono' : ''}>{g.name}</span>
            <span className="text-slate-600 dark:text-slate-400">
              {' '}
              {g.open ? d.notGiven : d.group(g.count, g.size, g.kind)}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-1" aria-hidden>
            {Array.from({ length: Math.min(g.count, DRAWN) }, (_, i) => (
              <span
                key={i}
                className={`flex h-11 w-7 flex-col justify-between rounded-xs border-2 p-0.5 ${g.tone} ${g.open ? 'border-dashed' : ''}`}
              >
                <span className="h-1 w-full rounded-full bg-current opacity-25" />
                <span className="h-1 w-1 self-end rounded-full bg-emerald-600" />
              </span>
            ))}
            {g.count > DRAWN && <span className="text-[13px] font-medium">+{g.count - DRAWN}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
