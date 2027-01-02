// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { currentLocale, MESSAGES } from '../../i18n/index.ts';
import { freeStart } from '../../engine/clusterFit.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { withStartValues } from '../../model/startValues.ts';
import { fitClusters } from '../customers/useFitClusters.ts';
import { getAccess, startValuesOf } from '../../store/access.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';

/** Empties the open project after asking. What it was stays as a version where StrataProx keeps them. */
export async function resetOpenProject(): Promise<void> {
  const t = MESSAGES[currentLocale()].app.topBar;
  const sync = serviceProjects();
  // Sent first, so that the last changes are in that version too.
  await sync?.pass();
  const { status, local } = sync?.view() ?? { status: 'offline', local: [] };
  const { activeId } = projectLibrary().getIndex();
  const access = getAccess();
  const kept = status === 'synced' && !local.includes(activeId);
  if (!window.confirm(kept ? t.resetConfirmKept : t.resetConfirm)) return;
  const customer = access.projects[activeId]?.customer ?? null;
  const start = startValuesOf(customer);
  const others = customer
    ? fitClusters(access, projectLibrary().list(), activeId, customer, activeId)
    : [];
  const free =
    others.length > 0 ? freeStart(others, withStartValues(createDefaultConfig(), start)) : null;
  const { name } = projectStore.getState().config.meta;
  projectStore.getState().resetProject(start, { name, free });
}
