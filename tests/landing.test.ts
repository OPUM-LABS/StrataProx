// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { countedCustomers, landingPage } from '../src/lib/landing.ts';
import { OWN_CUSTOMER } from '../src/lib/rights.ts';
import type { Route } from '../src/lib/routes.ts';

const home: Route = { view: 'home' };
const land = (p: Partial<Parameters<typeof landingPage>[0]>) =>
  landingPage({ first: false, customers: 1, projects: ['a'], open: { id: 'a', home }, ...p });

describe('where StrataProx opens without an address', () => {
  it('asks somebody new how to start', () => {
    expect(land({ first: true })).toEqual({ view: 'start' });
    // The page on GitHub has no customers at all.
    expect(land({ first: true, customers: 0 })).toEqual({ view: 'start' });
  });

  it('shows the only project, and else the list one can choose from', () => {
    expect(land({})).toEqual(home);
    expect(land({ customers: 0 })).toEqual(home);
    const question: Route = { view: 'wizard', step: 'servers' };
    expect(land({ open: { id: 'a', home: question } })).toEqual(question);
    expect(land({ projects: ['a', 'b'] })).toEqual({ view: 'projects' });
    // The state from before a change is open, not the project itself.
    expect(land({ open: { id: 'kept', home } })).toEqual({ view: 'projects' });
  });

  it('shows whoever has several customers who needs them', () => {
    expect(land({ customers: 2 })).toEqual({ view: 'customers' });
    expect(land({ customers: 3, projects: ['a', 'b'] })).toEqual({ view: 'customers' });
    // They were added, and nobody has a project yet.
    expect(land({ customers: 2, first: true })).toEqual({ view: 'customers' });
  });
});

describe('the customers that count', () => {
  const own = { id: OWN_CUSTOMER, name: '' };
  const nord = { id: '0a1b2c3d4e5f', name: 'Nordlicht' };
  it('leave out the own one as long as nothing is in it', () => {
    expect(countedCustomers([own, nord], () => false)).toEqual([nord]);
    expect(countedCustomers([own, nord], (id) => id === OWN_CUSTOMER)).toEqual([own, nord]);
    const named = { ...own, name: 'Our company' };
    expect(countedCustomers([named, nord], () => false)).toEqual([named, nord]);
    expect(countedCustomers([own], () => false)).toEqual([own]);
    expect(countedCustomers([], () => false)).toEqual([]);
  });
});
