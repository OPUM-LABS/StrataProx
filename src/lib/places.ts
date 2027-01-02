// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { goToElement } from './focusField.ts';
import { toHash, type Route } from './routes.ts';
import { goToSection } from './sections.ts';

/** The pages under Operation; the left column shows them all, whichever is open. */
export const OPERATION_VIEWS = [
  'operation',
  'trouble',
  'servers',
  'tasks',
  'updates',
  'security',
  'loss',
  'ceph',
  'check',
  'connections',
] as const;
export type OperationView = (typeof OPERATION_VIEWS)[number];

/** Which of them a page belongs to; null = not to Operation. */
export const operationPage = (view: Route['view']): OperationView | null =>
  view === 'restore-test' || view === 'rebuild' || view === 'bring-back'
    ? 'loss'
    : view === 'maintenance'
      ? 'servers'
      : (OPERATION_VIEWS as readonly string[]).includes(view)
        ? (view as OperationView)
        : null;

/** Where the parts of Operation are, so that one can be reached from everywhere. */
export const PARTS = {
  'op-today': 'operation',
  'plan-routines': 'tasks',
  'op-once': 'tasks',
  'op-log': 'tasks',
  'op-mail': 'tasks',
  'op-updates': 'updates',
  'op-health': 'operation',
  'op-memory': 'servers',
  'op-access': 'security',
  history: 'operation',
  'op-back': 'loss',
  'op-ready': 'loss',
  'guest-backups': 'loss',
  'backup-server': 'loss',
  'connected-servers': 'connections',
  'connected-devices': 'connections',
} as const satisfies Record<string, OperationView>;
export type Part = keyof typeof PARTS;

const selectorOf = (id: string) => `[data-section="${CSS.escape(id)}"], #${CSS.escape(id)}`;

/** Goes to a part of Operation, on this page or on its own. */
export function goToPart(id: Part): void {
  if (document.querySelector(`[data-section="${CSS.escape(id)}"]`)) return goToSection(id);
  goToElement(toHash({ view: PARTS[id] }), [selectorOf(id)]);
}

export type TopTab = 'home' | 'wizard' | 'guests' | 'output' | 'operation' | 'change' | 'docs';
/** The tab of the top bar a page is under; null = under none, as it is not about the project. */
export function topTab(route: Route, running: boolean, built = true): TopTab | null {
  // Before there is a cluster the servers are read for the design.
  if (route.view === 'connections' && !built) return 'wizard';
  if (operationPage(route.view)) return 'operation';
  if (route.view === 'health' || route.view === 'ups') return 'wizard';
  if (route.view === 'nic-names') return 'change';
  if (route.view === 'files' || route.view === 'snippets') return 'docs';
  if (route.view === 'moves' || route.view === 'services') return 'guests';
  if (route.view === 'output' && running) return route.tab === 'export' ? 'docs' : 'change';
  return isTab(route.view) ? route.view : null;
}
const isTab = (view: Route['view']): view is TopTab & Route['view'] =>
  ['home', 'wizard', 'guests', 'output', 'operation', 'change', 'docs'].includes(view);
