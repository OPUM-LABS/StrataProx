// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE, parseHash, toHash, type Route } from './hashNav.ts';

describe('hash navigation', () => {
  it.each<[string, Route]>([
    ['', DEFAULT_ROUTE],
    ['#', DEFAULT_ROUTE],
    ['#/home', { view: 'home' }],
    ['#/customers', { view: 'customers' }],
    ['#/customers/own', { view: 'customers', customer: 'own' }],
    ['#/customers/0a1b2c3d4e5f', { view: 'customers', customer: '0a1b2c3d4e5f' }],
    ['#/customers/../x', { view: 'customers' }],
    ['#/design/storage', { view: 'wizard', step: 'storage' }],
    ['#/access', { view: 'access' }],
    ['#/log', { view: 'log' }],
    ['#/backups', { view: 'backups' }],
    ['#/design/operations', { view: 'wizard', step: 'operations' }],
    // Links from before the page was called Design.
    ['#/wizard/storage', { view: 'wizard', step: 'storage' }],
    ['#/wizard/unknown', DEFAULT_ROUTE],
    ['#/output', { view: 'output', tab: 'overview' }],
    ['#/output/node', { view: 'output', tab: 'node' }],
    ['#/output/nope', { view: 'output', tab: 'overview' }],
    // Tabs of the old deployment plan
    ['#/output/summary', { view: 'output', tab: 'overview' }],
    ['#/output/checklist', { view: 'output', tab: 'prepare' }],
    ['#/output/config', { view: 'output', tab: 'node' }],
    ['#/output/qdevice', { view: 'output', tab: 'cluster' }],
    ['#/output/', { view: 'output', tab: 'overview' }],
    ['#/output/constructor', { view: 'output', tab: 'overview' }],
    ['#/somewhere/else', DEFAULT_ROUTE],
    ['#/guests', { view: 'guests' }],
    ['#/guests/100', { view: 'guests', guest: 100 }],
    ['#/guests/guide', { view: 'guests', guide: true }],
    ['#/guests/table', { view: 'guests', table: true }],
    ['#/guests/99', { view: 'guests' }],
    ['#/guests/web', { view: 'guests' }],
  ])('parses %j', (hash, route) => expect(parseHash(hash)).toEqual(route));

  it('round-trips every route', () => {
    const routes: Route[] = [
      { view: 'wizard', step: 'backup' },
      { view: 'output', tab: 'cluster' },
      { view: 'guests', guest: 100 },
      { view: 'customers', customer: '0a1b2c3d4e5f' },
      { view: 'customers' },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
  });
});
