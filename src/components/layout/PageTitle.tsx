// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect } from 'react';
import { useT } from '../../i18n/index.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import type { Route } from '../../lib/hashNav.ts';
import { pageName } from '../../lib/pageName.ts';
import { useProject } from '../../store/projectStore.ts';
import { useActivityGroups } from './useActivityGroups.ts';

/** Pages that are not about the open project. */
const OWN: readonly Route['view'][] = [
  'projects',
  'customers',
  'start',
  'open',
  'import',
  'compare',
  'access',
  'log',
  'backups',
];

/**
 * The title of the browser tab: what waits for an answer, the page, and the project. So several
 * tabs, the history and bookmarks tell apart; the browser also names a printed PDF after it.
 */
export function PageTitle({ route, making }: { route: Route; making: boolean }) {
  const t = useT();
  const guests = useProject((s) => s.guests);
  const project = useProject((s) => s.config.meta.name);
  const { waiting } = useActivityGroups(making);
  const parts = [pageName(route, t, guests), OWN.includes(route.view) || making ? '' : project];
  const title = [...parts.filter(Boolean), APP_NAME].join(' · ');
  const full = waiting.length > 0 ? `(${waiting.length}) ${title}` : title;
  useEffect(() => {
    document.title = full;
  }, [full]);
  return null;
}
