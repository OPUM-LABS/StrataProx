// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { isNumber, isoName, nextNumber, plainName, projectCode } from '../src/lib/ownNumbers.ts';

describe('the numbers of customers and projects', () => {
  it('begin without a zero, each kind with a length of its own', () => {
    expect(nextNumber('customers', [])).toBe('10001');
    expect(nextNumber('projects', [])).toBe('100001');
    expect(nextNumber('customers', ['10001', '10002'])).toBe('10003');
  });

  it('count on from those somebody typed, with their length', () => {
    expect(nextNumber('customers', ['10001', '204511'])).toBe('204512');
    expect(nextNumber('customers', ['000123'])).toBe('000124');
    // One that is no number counts for nothing, and a taken one is left out.
    expect(nextNumber('customers', ['K-17', '10001'])).toBe('10002');
    expect(nextNumber('customers', ['0'])).toBe('10001');
    // Nothing comes after the highest: from the start again.
    expect(nextNumber('customers', ['9999999999', '10001'])).toBe('10002');
  });

  it('are up to ten digits or letters', () => {
    for (const n of ['1', '000123', 'K-1042', '1234567890']) expect(isNumber(n), n).toBe(true);
    for (const n of ['', '12345678901', '-1', '1-', 'a b', '1/2', 'ü1', '../1']) expect(isNumber(n), n).toBe(false); // prettier-ignore
  });

  it('name the installer ISO', () => {
    expect(projectCode('10001', '100001')).toBe('10001-100001');
    const of = (name: string) => isoName('proxmox-ve_9.3-1.iso', { code: '10001-100001', name });
    expect(of('New site')).toBe('proxmox-ve_9.3-1_10001-100001_new-site.iso');
    expect(of('Zürich / Straße "2"')).toBe('proxmox-ve_9.3-1_10001-100001_zurich-strasse-2.iso');
    expect(of('東京')).toBe('proxmox-ve_9.3-1_10001-100001.iso');
    expect(of('x'.repeat(200)).length).toBeLessThan(90);
    expect(isoName('proxmox-ve_9.3-1.iso', null)).toBe('proxmox-ve_9.3-1-strataprox.iso');
    expect(plainName('a\n$(rm) `b`')).toBe('a rm b');
  });
});
