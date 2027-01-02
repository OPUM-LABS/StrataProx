// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { switchWord } from '../../engine/switchNames.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { storageSwitches, switchedStorages } from '../../engine/switchFailure.ts';
import { useT } from '../../i18n/index.ts';
import { isMetro, isNvme } from '../../model/derive.ts';
import { storageDetails, type PlanStorage } from '../../model/extraStorage.ts';
import { networkSwitches } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { storageTone } from './storageTone.ts';

/** A NAS or SAN as the device it is: how much is on it, what for, and how the servers reach it. */
export function SharedDevice({ p, at }: { p: PlanStorage; at: number }) {
  const config = useProject((s) => s.config);
  const t = useT();
  const s = t.storage.step;
  const { sizeTb, arrayDisks } = storageDetails(config, p);
  const metro = p.main && isMetro(config.storage);
  const how =
    p.kind === 'shared-file'
      ? p.fileProtocol === 'nfs'
        ? 'NFS'
        : 'SMB/CIFS'
      : `${isNvme(p.blockProtocol) ? 'NVMe/' : ''}${s.sanTransports[p.blockProtocol]}`;
  const letters = switchedStorages(config).some((x) => x.id === p.id)
    ? storageSwitches(config, p).map((i) => switchWord(config, i))
    : [];
  const facts = [
    metro ? s.metro.metro : '',
    how,
    // With one switch there is nothing to tell apart.
    letters.length > 0 && networkSwitches(config).length > 1
      ? t.wizard.uplinks.ways(letters.join(' + '), letters.length)
      : '',
  ];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-slate-300 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900">
      <span aria-hidden className="flex flex-col gap-1">
        {(metro ? [0, 1] : [0]).map((i) => (
          <span
            key={i}
            className={`flex h-9 w-24 items-center gap-1 rounded-xs border-2 px-1.5 ${storageTone(at)}`}
          >
            {/* The front of any array: it says nothing about how many disks there are. */}
            {[0, 1, 2, 3, 4].map((x) => (
              <span key={x} className="h-5 flex-1 rounded-xs bg-current opacity-20" />
            ))}
            <span className="h-1 w-1 rounded-full bg-emerald-600" />
          </span>
        ))}
      </span>
      <span className="flex min-w-0 flex-1 basis-52 flex-col gap-0.5 text-sm">
        <span>
          <span translate="no" className="font-mono font-semibold wrap-anywhere">
            {p.id}
          </span>{' '}
          {t.storage.list.kinds[p.kind as 'shared-file' | 'shared-block']}
          {' · '}
          {sizeTb > 0
            ? t.storage.list.usable(t.common.num(formatTb(sizeTb)))
            : t.storage.list.sizeOpen}
        </span>
        {arrayDisks && <span>{arrayDisks}</span>}
        <span className="text-[13px] text-slate-600 dark:text-slate-400">
          {p.content.map((c) => s.extra.contents[c]).join(', ')}
        </span>
        <span className="text-[13px] text-slate-600 dark:text-slate-400">
          {facts.filter(Boolean).join(' · ')}
        </span>
      </span>
    </li>
  );
}
