// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ImportSession } from '../store/importSession.ts';
import type { Route } from './routes.ts';

/**
 * Whether the page makes a new project that is not there yet. The project that was open before
 * is not shown there, as it would look like the one in the making. Pure.
 */
export const makesProject = (
  route: Route,
  imported: Pick<ImportSession, 'projectId'>,
  activeId: string | null,
): boolean =>
  route.view === 'start' ||
  route.view === 'open' ||
  // Once it is created, the import page tells what is open in it.
  (route.view === 'import' && (imported.projectId === null || imported.projectId !== activeId));
