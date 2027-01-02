// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { formatTb } from '../../engine/cephCapacity.ts';
import type { RealDisk } from '../../engine/realStorage.ts';
import { useT } from '../../i18n/index.ts';

/** `2 × 7.68 TB SSD`; different ones one after the other. */
export function useDisksText() {
  const t = useT();
  const { media, group } = t.storage.disks;
  const { usb } = t.storage.real;
  return (set: readonly RealDisk[]) => {
    const groups = new Map<string, number>();
    for (const d of set) {
      const kind = `${media[d.media]}${d.bus === 'usb' ? ` ${usb}` : ''}`;
      const key = `${t.common.num(formatTb(d.sizeTb))}|${kind}`;
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    return [...groups]
      .map(([key, n]) => {
        const [size, kind] = key.split('|') as [string, string];
        return n === 1 ? `${size} ${kind}` : group(n, size, kind);
      })
      .join(' + ');
  };
}
