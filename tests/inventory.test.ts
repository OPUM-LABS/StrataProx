// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  applyInventory,
  compareInventory,
  inventoryNicGroups,
  type Inventory,
} from '../src/engine/inventory.ts';
import { namedNics } from '../src/model/nicNames.ts';
import type { NicGroup } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** A server with these ports; null = the port tells no speed, as virtual cards do. */
const server = (ports: Record<string, number | null>): Inventory => ({
  host: 'pve1',
  disks: [],
  nics: Object.entries(ports).map(([name, mbps]) => ({
    name,
    mac: '',
    speedMbps: mbps,
    maxMbps: mbps,
    state: 'up',
    driver: '',
    firmware: '',
  })),
});
const plan = (nicGroups: NicGroup[]) => cleanConfig({ network: { nicGroups } });
const texts = (c: ReturnType<typeof plan>, inv: Inventory) =>
  compareInventory(c, 1, inv).map((l) => l.text);

describe('ports that tell no speed', () => {
  it('keep the planned speed, and with it the port assignment', () => {
    const c = plan([{ count: 3, speed: '10G' }]);
    c.network.portLayout = [
      { ports: ['0.0'], roles: ['management', 'frontend'] },
      { ports: ['0.1'], roles: ['corosync'] },
      { ports: ['0.2'], roles: ['storage'] },
    ];
    const inv = server({ nic0: null, nic1: null, nic2: null });
    expect(applyInventory(c, 1, inv).network).toEqual(c.network);
    expect(compareInventory(c, 1, inv).filter((l) => l.kind === 'change')).toEqual([]);
    expect(texts(c, inv).join()).toContain('nic0 does not tell its speed');
  });

  it('go by name, then to the planned ports left over', () => {
    const c = plan([
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ]);
    // nic1 is up at 1G, so eno9 is the other 1G port.
    const inv = server({ eno9: null, nic1: 1000, nic2: null, nic3: 10000 });
    expect(inventoryNicGroups(inv, namedNics(c, 1))).toEqual([
      { count: 2, speed: '1G', names: ['eno9', 'nic1'] },
      { count: 2, speed: '10G', names: ['nic2', 'nic3'] },
    ]);
  });

  it('count as 1 GbE when the server has other ports than planned', () => {
    const c = plan([{ count: 3, speed: '10G' }]);
    for (const inv of [server({ nic0: null, nic1: null }), server({ a: 25000, b: null, c: null })])
      expect(texts(c, inv).join()).toContain('it counts as 1 GbE');
  });
});
