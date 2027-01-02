// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('the ISOs downloaded in this browser', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const load = () => import('../src/lib/fetchedIso.ts');

  it('knows one that was downloaded, also after a reload, but not one built anew', async () => {
    const one = await load();
    expect(one.wasFetched('2026-12-26T14:00:00Z')).toBe(false);
    one.noteFetched('2026-12-26T14:00:00Z');
    expect(one.wasFetched('2026-12-26T14:00:00Z')).toBe(true);
    vi.resetModules();
    const again = await load();
    expect(again.wasFetched('2026-12-26T14:00:00Z')).toBe(true);
    expect(again.wasFetched('2026-12-26T15:00:00Z')).toBe(false);
  });

  it('works for this visit when the browser keeps nothing, or something broken', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => '{broken',
      setItem: () => {
        throw new Error('blocked');
      },
    });
    const { noteFetched, wasFetched } = await load();
    expect(wasFetched('a')).toBe(false);
    noteFetched('a');
    expect(wasFetched('a')).toBe(true);
  });
});
