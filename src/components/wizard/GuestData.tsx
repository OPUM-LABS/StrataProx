// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { formatTb } from '../../engine/cephCapacity.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/**
 * Takes the size of the guests' disks over as the planned data. Once, not for good: disks are
 * rarely full, and measured data of a running cluster is the better number.
 */
export function GuestData({ value, onTake }: { value: number; onTake: (tb: number) => void }) {
  const t = useT();
  const dataTb = useProject((s) => s.config.cluster.compute.counted?.mainTb ?? 0);
  if (dataTb === 0 || dataTb === value) return null;
  return (
    <div>
      <Button onClick={() => onTake(dataTb)}>
        {t.storage.ceph.fromGuests(
          t.common.num(formatTb(dataTb)),
          t.common.num(String(Math.round((dataTb * 1e12) / 2 ** 30))),
        )}
      </Button>
    </div>
  );
}
