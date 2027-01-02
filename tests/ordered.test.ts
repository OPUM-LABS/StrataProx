// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import type { BomLine } from '../src/engine/billOfMaterials.ts';
import { orderKey, orderState } from '../src/lib/ordered.ts';

const isOrdered = (l: BomLine[], ticks: Record<string, boolean>) =>
  orderState(l, {}, ticks).ordered;
const line = (count: number, item: string) => ({ count, item }) as BomLine;

describe('what to order', () => {
  it('is done when there is nothing to order', () => {
    expect(isOrdered([], {})).toBe(true);
  });

  it('is done once somebody says so, for this list only', () => {
    const list = [line(3, 'Server'), line(12, 'SSD 3.84 TB')];
    expect(isOrdered(list, {})).toBe(false);
    const ticks = { [orderKey(list)]: true };
    expect(isOrdered(list, ticks)).toBe(true);
    expect(isOrdered([line(4, 'Server'), list[1]!], ticks)).toBe(false);
    expect(isOrdered([list[0]!], ticks)).toBe(false);
  });
});
