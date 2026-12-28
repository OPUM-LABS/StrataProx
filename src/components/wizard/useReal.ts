import { useMemo } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { besideProxmox, diskDifferences, realUses, type RealUse } from '../../engine/realStorage.ts'; // prettier-ignore
import { isInUse } from '../../lib/inUse.ts';
import { planStorages } from '../../model/extraStorage.ts';
import { useProject } from '../../store/projectStore.ts';
import { BOOT_TONE, storageTone } from './storageTone.ts';

/**
 * The storages as the last read found them, for a cluster in use. With an open change the design
 * is what is to come, so nothing of it is said there.
 */
export function useReal() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const on = useProject((s) => isInUse(s) && !s.change);
  return useMemo(() => {
    const uses = new Map<number, RealUse[]>();
    if (on)
      for (const { index } of allNodes(config)) {
        const found = realUses(servers, index);
        if (found) uses.set(index, found);
      }
    const beside = on ? besideProxmox(servers) : [];
    const plan = planStorages(config);
    /** The same colour on its card and in every server. */
    const toneOf = (u: RealUse) => {
      if (u.kind === 'system') return BOOT_TONE;
      const at = plan.findIndex((p) => u.storages.includes(p.id));
      if (at >= 0) return storageTone(at);
      const place = beside.findIndex((b) => b.on.includes(u) || (b.kind === u.kind && b.name === (u.kind === 'folder' ? (u.path ?? u.name) : u.name))); // prettier-ignore
      return storageTone(plan.length + Math.max(0, place));
    };
    return { uses, beside, toneOf, differ: on ? diskDifferences(config, servers) : [] };
  }, [config, servers, on]);
}
