// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newGuest } from '../src/engine/guestList.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { pageName } from '../src/lib/pageName.ts';
import { OPERATION_VIEWS, operationPage, PARTS, topTab } from '../src/lib/places.ts';
import { parseHash, toHash, type Route } from '../src/lib/routes.ts';

const sources = (dir: string): string =>
  readdirSync(dir, { withFileTypes: true })
    .map((f) =>
      f.isDirectory() ? sources(join(dir, f.name)) : readFileSync(join(dir, f.name), 'utf8'),
    ) // prettier-ignore
    .join('\n');

describe('the pages under Operation', () => {
  it('have an address each', () => {
    for (const view of OPERATION_VIEWS) {
      expect(toHash({ view })).toBe(`#/${view}`);
      expect(parseHash(`#/${view}`)).toEqual({ view });
      expect(operationPage(view)).toBe(view);
    }
  });

  it('what is started on one of them belongs to it', () => {
    expect([operationPage('restore-test'), operationPage('rebuild')]).toEqual(['loss', 'loss']);
    expect([operationPage('health'), operationPage('guests')]).toEqual([null, null]);
  });

  it('every part somebody can be sent to is somewhere', () => {
    const all = sources('src/components');
    for (const id of Object.keys(PARTS)) expect(all, id).toMatch(new RegExp(`id="${id}"`));
  });
});

describe('the tab of the top bar', () => {
  const tab = (route: Route) => [topTab(route, false), topTab(route, true)];
  it('is marked on every page of a project', () => {
    expect(tab({ view: 'home' })).toEqual(['home', 'home']);
    expect(tab({ view: 'security' })).toEqual(['operation', 'operation']);
    expect(tab({ view: 'health' })).toEqual(['wizard', 'wizard']);
    expect(tab({ view: 'ups' })).toEqual(['wizard', 'wizard']);
    expect(tab({ view: 'guests', table: true })).toEqual(['guests', 'guests']);
    // The plan of a cluster that runs is for another one like it.
    expect(tab({ view: 'output', tab: 'node' })).toEqual(['output', 'change']);
    expect(tab({ view: 'output', tab: 'export' })).toEqual(['output', 'docs']);
    // The servers are read for the design as long as there is no cluster.
    expect([topTab({ view: 'connections' }, false, false), topTab({ view: 'connections' }, true)]).toEqual(['wizard', 'operation']); // prettier-ignore
    for (const view of ['projects', 'customers', 'start', 'access', 'log', 'import'] as const) expect(tab({ view })).toEqual([null, null]); // prettier-ignore
  });
});

describe('the name of a page', () => {
  const en = MESSAGES.en;
  it('is there for every one, in both languages', () => {
    const views = ['home', 'customers', ...OPERATION_VIEWS, 'restore-test', 'rebuild', 'health', 'projects', 'docs', 'import', 'ups', 'access', 'log', 'deploy', 'start', 'compare', 'change', 'guests'] as const; // prettier-ignore
    for (const t of [en, MESSAGES.de]) {
      const names = views.map((view) => pageName({ view } as Route, t));
      expect(names.filter((n) => !n.trim())).toEqual([]);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('says which step, stage and guest it is', () => {
    expect(pageName({ view: 'wizard', step: 'backup' }, en)).toBe('Backup');
    expect(pageName({ view: 'output', tab: 'verify' }, en)).toBe('Verify');
    const guest = { ...newGuest('linux', []), name: 'dns' };
    expect(pageName({ view: 'guests', guest: guest.id }, en, [guest])).toBe('dns');
    // One that is gone.
    expect(pageName({ view: 'guests', guest: 999 }, en, [guest])).toBe(en.guests.title);
  });
});
