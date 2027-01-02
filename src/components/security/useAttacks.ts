// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo, useState } from 'react';
import type { KnownAttack } from '../../engine/handDevices.ts';
import { hasService } from '../../lib/service.ts';
import { knownAttacks } from '../../lib/serviceApi.ts';
import type { HandDevice } from '../../model/schema.ts';

/** What is attacked of the makers of these devices; `on`: whether somebody looks at all. */
export function useAttacks(devices: readonly HandDevice[]) {
  const [round, setRound] = useState(0);
  const [got, setGot] = useState<{ on: boolean; attacks: KnownAttack[] } | null>(null);
  const names = useMemo(
    () => [...new Set(devices.flatMap((d) => (d.maker ? [] : [d.makerName])))].sort().join('\n'),
    [devices],
  );
  const some = devices.length > 0;
  useEffect(() => {
    if (!hasService || !some) return;
    let gone = false;
    let timer = 0;
    const ask = (left: number) =>
      knownAttacks(names ? names.split('\n') : []).then(
        ({ on, at, attacks }) => {
          if (gone) return;
          setGot({ on, attacks });
          // The first time the list is still being fetched.
          if (on && !at && left > 0) timer = window.setTimeout(() => void ask(left - 1), 3000);
        },
        () => undefined,
      );
    void ask(5);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [names, some, round]);
  return { on: got?.on, attacks: got?.attacks ?? [], again: () => setRound((n) => n + 1) };
}
