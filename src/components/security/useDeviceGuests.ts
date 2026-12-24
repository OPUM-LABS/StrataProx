import { useMemo } from 'react';
import { onceEach } from '../../engine/onceEach.ts';
import type { Security } from './useSecurity.ts';

/** Which VM of the cluster a connected device is, by its connection. */
export function useDeviceGuests({ states, ids }: Security): ReadonlyMap<string, number> {
  return useMemo(() => {
    const all = (states ?? []).map((s, i) => ({ id: ids[i]!, report: s.report }));
    const known = all.filter((x) => x.report !== null);
    const once = onceEach(known.map((x) => x.report!));
    return new Map(
      known.flatMap(({ id }, i) => {
        const guest = once[i]!.machines.find((m) => m.kind === 'device')?.id;
        return guest === undefined ? [] : [[id, guest] as const];
      }),
    );
  }, [states, ids]);
}
