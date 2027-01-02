// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { projectLibrary } from './projectLibrary.ts';
import { parseHash } from '../lib/routes.ts';

/**
 * “Back” shows the page of the project it was shown with: without this, the design of one cluster
 * had that of another in its place, and only the small name on top told (round 24). Each entry of
 * the browser's history knows its project.
 */
const OF = 'strataprox:project';
/** These are about all projects, or about none. */
const NOBODYS = new Set(['projects', 'customers', 'access', 'log', 'start', 'import', 'open', 'snippets', 'backups']); // prettier-ignore

const stateOf = (): Record<string, unknown> =>
  typeof window.history.state === 'object' && window.history.state !== null
    ? (window.history.state as Record<string, unknown>)
    : {};

/** The page at hand belongs to the project that is open now. */
export function rememberPlace(activeId: string): void {
  if (stateOf()[OF] === activeId) return;
  window.history.replaceState({ ...stateOf(), [OF]: activeId }, '');
}

/** Called for “Back” and “Forward”; a page opened anew knows no project yet. */
function onPop(): void {
  const id = stateOf()[OF];
  const lib = projectLibrary();
  const { activeId, projects } = lib.getIndex();
  if (typeof id !== 'string' || id === activeId || NOBODYS.has(parseHash(window.location.hash).view)) return; // prettier-ignore
  if (projects.some((p) => p.id === id)) lib.switchTo(id);
}

export function keepPlaces(): () => void {
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
}
