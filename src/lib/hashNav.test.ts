import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE, parseHash, toHash, type Route } from './hashNav.ts';

describe('hash navigation', () => {
  it.each<[string, Route]>([
    ['', DEFAULT_ROUTE],
    ['#', DEFAULT_ROUTE],
    ['#/wizard/storage', { view: 'wizard', step: 'storage' }],
    ['#/wizard/unknown', DEFAULT_ROUTE],
    ['#/output', { view: 'output', tab: 'summary' }],
    ['#/output/checklist', { view: 'output', tab: 'checklist' }],
    ['#/output/nope', { view: 'output', tab: 'summary' }],
    ['#/somewhere/else', DEFAULT_ROUTE],
  ])('parses %j', (hash, route) => expect(parseHash(hash)).toEqual(route));

  it('round-trips every route', () => {
    const routes: Route[] = [
      { view: 'wizard', step: 'backup' },
      { view: 'output', tab: 'config' },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
  });
});
