// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { groupActivity } from '../../lib/activityGroups.ts';
import { useActivity } from '../../store/activity.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';

/** `making`: a new project is being made, so nothing of the open one is shown as its own. */
export function useActivityGroups(making: boolean, away = '') {
  const { items, hidden } = useActivity();
  const { activeId } = useLibraryIndex();
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const devices = useProject((s) => s.devices);
  return useMemo(() => {
    const connections = [follows, backup, ...(devices ?? []).map((d) => d.connection)];
    return groupActivity(items, making ? null : { id: activeId, connections: new Set(connections.filter((c) => c !== undefined && c !== null)) }, hidden, away); // prettier-ignore
  }, [items, hidden, activeId, follows, backup, devices, making, away]);
}
