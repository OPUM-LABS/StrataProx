/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
    expect(tab({ view: 'security' })).toEqual(['operation', 'operation']);
    expect(tab({ view: 'health' })).toEqual(['wizard', 'wizard']);
    expect(tab({ view: 'ups' })).toEqual(['wizard', 'wizard']);
    expect(tab({ view: 'guests', table: true })).toEqual(['guests', 'guests']);
    // The plan of a cluster that runs is for another one like it.
    expect(tab({ view: 'output', tab: 'node' })).toEqual(['output', 'change']);
    expect(tab({ view: 'output', tab: 'export' })).toEqual(['output', 'docs']);
    for (const view of ['projects', 'start', 'access', 'import'] as const) expect(tab({ view })).toEqual([null, null]); // prettier-ignore
  });
});
