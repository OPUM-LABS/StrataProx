import { useCallback } from 'react';
import { movedGuests, namesOf } from '../../engine/guestReach.ts';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

type Edit = (c: ProjectConfig) => ProjectConfig;

/** Asks first when VMs would lose their network by it, or come out in one of the servers. */
export function useAskForVms(): (edit: Edit) => boolean {
  const T = useT();
  return useCallback(
    (edit) => {
      const { config, guests } = projectStore.getState();
      const all = movedGuests(config, edit(config), guests);
      if (all.length === 0) return true;
      const t = T.wizard.bridges.vms;
      const label = T.common.labels.trafficRole;
      const cut = all.filter((m) => m.into === null);
      const into = [...new Set(all.flatMap((m) => m.into ?? []))];
      const lines = [
        ...(cut.length > 0 ? [t.cut(namesOf(cut))] : []),
        ...into.map((r) => t.into(namesOf(all.filter((m) => m.into === r)), label[r])),
      ];
      return window.confirm([...lines, t.sure].join('\n\n'));
    },
    [T],
  );
}

/** An edit of the ports or bridges, after that question. */
export function useSafeEdit(): (edit: Edit) => void {
  const change = useProject((s) => s.changeHardware);
  const ask = useAskForVms();
  return useCallback((edit) => void (ask(edit) && change(edit)), [ask, change]);
}
