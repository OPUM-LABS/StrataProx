// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { likeBefore } from '../src/lib/likeBefore.ts';
import type { InstallMachine } from '../src/lib/serviceTypes.ts';

const machine = (n: number, more: Partial<InstallMachine> = {}): InstallMachine => ({
  id: `m${n}`,
  ...{ firstSeen: '', lastSeen: '', serial: `S${n}`, vendor: 'Dell Inc.', model: 'R660' },
  nics: ['eno1', 'eno2'].map((name, i) => ({ name, mac: `52:54:00:00:0${n}:0${i}` })),
  ...{ assigned: null, answeredAt: null, reported: null, firstBootAt: null },
  ...more,
});
const assigned = (server: number, at: string, more = {}) => ({
  assigned: {
    ...{ server, managementMac: `52:54:00:00:0${server}:01`, at },
    bootDisks: { property: 'list' as const, pattern: 'sda sdb' },
    ...more,
  },
});

describe('filling in a machine as the one before', () => {
  const third = machine(3);
  it('takes port and disks of the last one of the same make', () => {
    const list = [machine(1, assigned(1, '2026-12-26T14')), machine(2, assigned(2, '2026-12-26T15')), third]; // prettier-ignore
    expect(likeBefore(third, list)).toEqual({
      server: 2,
      // The same port, with its own address.
      mac: '52:54:00:00:03:01',
      disks: { property: 'list', pattern: 'sda sdb' },
    });
  });

  it('takes nothing where it would be a guess', () => {
    const before = assigned(1, '2026-12-26T14');
    expect(likeBefore(third, [third, machine(1)])).toBeNull();
    expect(likeBefore(third, [third, machine(1, { ...before, model: 'R760' })])).toBeNull();
    const others = [{ name: 'ens1', mac: '52:54:00:00:01:01' }];
    expect(likeBefore(third, [third, machine(1, { ...before, nics: others })])).toBeNull();
    // Another disk has another serial number.
    const serial = assigned(1, '', { bootDisks: { property: 'ID_SERIAL', pattern: 'S3Z*' } });
    expect(likeBefore(third, [third, machine(1, serial)])).toBeNull();
    // Without a make or names nothing tells that they are alike.
    const plain = machine(4, { model: '' });
    expect(likeBefore(plain, [plain, machine(1, { ...before, model: '' })])).toBeNull();
  });
});
