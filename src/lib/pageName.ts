// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import type { Guest } from '../model/guests.ts';
import type { Route } from './routes.ts';

/** What a page is called: in the title of the browser tab, and where a way leads back to it. Pure. */
export function pageName(route: Route, t: Messages, guests: readonly Guest[] = []): string {
  const o = t.output.operation;
  switch (route.view) {
    case 'home':
      return t.home.title;
    case 'wizard':
      return t.common.steps[route.step].title;
    case 'output':
      return route.tab === 'overview'
        ? t.app.topBar.deploymentPlan
        : t.output.view.stages[route.tab].title;
    case 'guests':
      if (route.guide) return t.guests.rail.guide;
      if (route.table) return t.guests.table.title;
      return guests.find((g) => g.id === route.guest)?.name || t.guests.title;
    case 'moves':
      return t.moves.title;
    case 'services':
      return t.services.title;
    case 'health':
      return t.health.title;
    case 'customers':
      return t.customers.title;
    case 'projects':
      return t.projects.page.title;
    case 'start':
      return t.projects.start.title;
    case 'open':
      return t.projects.openLink.title;
    case 'import':
      return t.projects.importCluster.title;
    case 'compare':
      return t.projects.compareView.title;
    case 'change':
      return t.app.topBar.change;
    case 'docs':
      return t.app.topBar.documentation;
    case 'ups':
      return t.ups.title;
    case 'access':
      return t.service.access.title;
    case 'files':
      return t.files.title;
    case 'snippets':
      return t.snippets.title;
    case 'log':
      return t.journal.title;
    case 'backups':
      return t.selfBackup.title;
    case 'deploy':
      return t.service.deploy.title;
    case 'operation':
      return o.today;
    case 'maintenance':
      return t.guided.maintenance.card;
    case 'trouble':
      return t.trouble.title;
    case 'bring-back':
      return t.trouble.back.title;
    case 'servers':
      return t.servers.title;
    case 'tasks':
      return t.output.view.routines.title;
    case 'updates':
      return t.guided.updates.section;
    case 'security':
      return t.security.title;
    case 'loss':
      return o.loss;
    case 'ceph':
      return t.ceph.title;
    case 'check':
      return o.against;
    case 'connections':
      return t.service.reads.connections;
    case 'restore-test':
      return t.guided.restore.title;
    case 'nic-names':
      return t.guided.nics.title;
    case 'rebuild':
      return t.projects.rebuild.title;
  }
}
