// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEVICE_MAKERS, makerSaying, versionSaid } from '../src/engine/deviceMakers.ts';
import { attacksOn, type KnownAttack, lookAgain, lookedToday, newAttacks, notNoted, seenDevices, stateOf, versionOf } from '../src/engine/handDevices.ts'; // prettier-ignore
import { factsOf } from '../src/engine/collector.ts';
import { DeviceSchema, type HandDevice } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';

import { Projects } from '../service/projects.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { fakeCluster } from './clusterFixture.ts';

const device = (more: Partial<HandDevice> = {}): HandDevice => ({
  ...{ name: 'edge', maker: 'fortinet', makerName: '', model: '60F', version: '7.4.2' },
  ...{ every: 90, looked: '2026-09-20', ...more },
});
const attack = (id: string, maker: string, product: string, day: string): KnownAttack => ({ id, maker, product, title: '', day }); // prettier-ignore

describe('what a switch says about itself', () => {
  it.each([
    ['MikroTik RouterOS 7.16.2 (stable) CRS326-24G-2S+', 'mikrotik', '7.16.2'],
    ['Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E3, RELEASE SOFTWARE (fc3)', 'cisco', '15.2(7)E3'], // prettier-ignore
    ['Cisco Nexus Operating System (NX-OS) Software 10.2(5)', 'cisco', '10.2(5)'],
    ['Arista Networks EOS version 4.30.1F running on an Arista Networks DCS-7050SX3', 'arista', '4.30.1F'], // prettier-ignore
    ['Juniper Networks, Inc. ex2300-24t Ethernet Switch, kernel JUNOS 21.4R3-S5.4, Build date: x', 'juniper', '21.4R3-S5.4'], // prettier-ignore
    ['HP J9727A 2920-24G-PoE+ Switch, revision WB.16.10.0012, ROM WB.16.03', 'hpe', 'WB.16.10.0012'], // prettier-ignore
    ['Aruba JL659A 6300M FL.10.13.1000', 'hpe', 'FL.10.13.1000'],
    ['USW-Pro-24-PoE, 7.1.26.15869, Linux 3.6.5', 'ubiquiti', '7.1.26.15869'],
    ['FortiSwitch-124F v7.4.2,build0801', 'fortinet', '7.4.2'],
    ['JetStream 24-Port Gigabit L2+ Managed Switch with 4 SFP Slots', 'tplink', ''],
    ['IPFire 2.29 (x86_64) - Core Update 207', 'ipfire', ''],
    ['A switch, Linux 5.10.0', undefined, ''],
  ])('%s', (text, maker, version) => {
    expect([makerSaying(text)?.id, versionSaid(text)]).toEqual([maker, version]);
  });

  it('each maker has a name of its own and a safe link', () => {
    expect(new Set(DEVICE_MAKERS.map((m) => m.id)).size).toBe(DEVICE_MAKERS.length);
    expect(new Set(DEVICE_MAKERS.map((m) => m.name)).size).toBe(DEVICE_MAKERS.length);
    for (const m of DEVICE_MAKERS) if (m.url) expect(m.url).toMatch(/^https:\/\//);
  });
});

describe('devices the servers see', () => {
  it('come with what the switch says, read from LLDP', () => {
    const bridge = { type: 'Bridge', enabled: true };
    const [raw] = fakeCluster();
    const chassis = { 'core-1': { capability: bridge, descr: 'MikroTik RouterOS 7.16.2\n (stable)' } }; // prettier-ignore
    const unnamed = { id: { type: 'mac', value: 'x' }, capability: [bridge], descr: 'A switch' };
    const quiet = { 'core-2': { capability: bridge } };
    const lldp = { lldp: { interface: [{ a: { chassis } }, { b: { chassis: unnamed } }, { c: { chassis: quiet } }] } }; // prettier-ignore
    const facts = factsOf({ ...raw, network: { ...(raw as { network: object }).network, lldp } } as never); // prettier-ignore
    expect(facts.live.neighbours).toEqual([
      { nic: 'a', name: 'core-1', about: 'MikroTik RouterOS 7.16.2 (stable)' },
      { nic: 'b', name: '', about: 'A switch' },
      { nic: 'c', name: 'core-2' },
    ]);
  });

  const server = (host: string, bios: string, neighbours: object[], hardware: object = {}) =>
    ({
      host,
      hardware: { vendor: 'Dell Inc.', product: 'PowerEdge R650', serial: '', board: '', bios, ...hardware }, // prettier-ignore
      live: { neighbours },
    }) as unknown as ServerFacts;
  const core = { nic: 'eno1', name: 'core-1', about: 'MikroTik RouterOS 7.16.2 (stable) CRS326' };
  const servers = {
    0: server('pve1', '1.2.0 · 01/02/2026', [core, { nic: 'eno2', name: 'pve2.example.com' }]),
    1: server('pve2', '1.3.0 · 05/02/2026', [{ ...core, nic: 'x' }, { nic: 'y', name: 'box', about: 'Debian GNU/Linux 13' }]), // prettier-ignore
  } as unknown as Record<string, ServerFacts>;

  it('are its switches and the firmware of each model, once', () => {
    const seen = seenDevices({ servers });
    expect(seen.map((s) => [s.key, s.maker?.id, s.version, s.hosts])).toEqual([
      ['switch:core-1', 'mikrotik', '7.16.2', ['pve1', 'pve2']],
      ['bios:Dell Inc. PowerEdge R650', 'dell', '1.2.0, 1.3.0', ['pve1', 'pve2']],
    ]);
    const noted = device({ seen: 'switch:core-1', version: '7.15' });
    expect(notNoted({ servers, devices: [{ hand: noted }] }).map((s) => s.kind)).toEqual(['bios']);
    expect(versionOf(noted, seen)).toEqual({ version: '7.16.2', read: true });
    expect(versionOf(noted, [])).toEqual({ version: '7.15', read: false });
  });

  it('a board whose maker filled in nothing is known by the board; a VM is none', () => {
    const blank = { vendor: 'System manufacturer', product: 'System Product Name', board: 'ASUSTeK PRIME X570-P' }; // prettier-ignore
    const [one, ...more] = seenDevices({
      servers: { 0: server('a', '5', [], blank), 1: server('b', '1', [], { vendor: 'QEMU' }) },
    });
    expect(more).toEqual([]);
    expect(one).toMatchObject({ name: 'ASUSTeK PRIME X570-P', maker: { id: 'asus' }, hosts: ['a'] }); // prettier-ignore
  });
});

describe('a device somebody looks after', () => {
  const all = [
    attack('CVE-1', 'Fortinet', 'FortiOS', '2026-09-01'),
    attack('CVE-2', 'Fortinet', 'FortiOS', '2026-09-18'),
    attack('CVE-3', 'Fortinet', 'FortiOS', '2026-12-20'),
    attack('CVE-4', 'Fortinet', 'FortiClient EMS', '2026-12-20'),
    attack('CVE-5', 'Acme Networks', 'Box', '2026-12-20'),
  ];
  const ids = (list: KnownAttack[]) => list.map((a) => a.id);

  it('is due after its days, not before', () => {
    expect(stateOf(device(), [], '2026-12-18')).toMatchObject({ next: '2026-12-19', due: false });
    expect(stateOf(device(), [], '2026-12-19').due).toBe(true);
    expect(lookAgain([device()], '2026-12-18', 'en')).toEqual([]);
    expect(lookAgain([device()], '2026-12-19', 'de')).toEqual([
      { key: 'look:edge:2026-12-19', text: 'Nach neuer Firmware schauen: edge (Fortinet 60F 7.4.2)' }, // prettier-ignore
    ]);
  });

  it('is warned of its maker only, also of an entry that came late', () => {
    expect(ids(attacksOn(device(), all))).toEqual(['CVE-3', 'CVE-2', 'CVE-1']);
    expect(ids(newAttacks(device(), all))).toEqual(['CVE-3', 'CVE-2']);
    expect(ids(newAttacks(device({ maker: '', makerName: 'acme' }), all))).toEqual(['CVE-5']);
    expect(newAttacks(device({ maker: '', makerName: 'Bcme' }), all)).toEqual([]);
  });

  it('after a look what was there is known, and what comes for the same days is new', () => {
    const looked = lookedToday(device(), all, '2026-12-21');
    expect(looked).toMatchObject({ looked: '2026-12-21', known: ['CVE-3'] });
    expect(newAttacks(looked, all)).toEqual([]);
    const late = attack('CVE-6', 'Fortinet', 'FortiOS', '2026-12-19');
    expect(ids(newAttacks(looked, [...all, late]))).toEqual(['CVE-6']);
  });

  it('is either connected or looked after', () => {
    expect(DeviceSchema.safeParse({ hand: device() }).success).toBe(true);
    expect(DeviceSchema.safeParse({ of: 'oob' }).success).toBe(false);
    expect(DeviceSchema.safeParse({ connection: '0123456789abcdef', hand: device() }).success).toBe(false); // prettier-ignore
  });

  it('is in the mail of the night, also without any server', () => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-hand-'));
    try {
      const projects = new Projects(dir, () => {}, () => Date.parse('2026-12-24T03:00:00Z')); // prettier-ignore
      const id = '11111111-1111-4111-8111-111111111111';
      const save = (hand: HandDevice, revision: number | null) =>
        projects.save(id, revision, serializeProject({ ...createDefaultProject(), devices: [{ hand }] })); // prettier-ignore
      save(device(), null);
      const asked: unknown[] = [];
      const nights = projects.nightReports('en', () => [], (ids, byHand) => (asked.push([ids, byHand]), [])); // prettier-ignore
      expect(asked).toEqual([[[], [device()]]]);
      expect(nights).toHaveLength(1);
      expect(nights[0]!.due.map((d) => d.text)).toEqual(['Look for new firmware: edge (Fortinet 60F 7.4.2)']); // prettier-ignore
      save(device({ looked: '2026-12-23' }), 1);
      expect(projects.nightReports('en')).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
