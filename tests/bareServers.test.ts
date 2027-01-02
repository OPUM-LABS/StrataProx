// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { bootDisksOf, dataDisksOf } from '../src/engine/bareDisks.ts';
import {
  bareFacts,
  keptAs,
  placeOf,
  placesFor,
  sameMachine,
  withBareServers,
  withoutMoved,
} from '../src/engine/bareServers.ts';
import { parseCollected } from '../src/engine/collector.ts';
import { raidTroubles } from '../src/engine/raidControllers.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { serverMarks } from '../src/engine/serverImport.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { nodeCompute } from '../src/model/derive.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { currentReads, type ServerFacts } from '../src/model/serverFacts.ts';
import { collected, machine, type BareDisk, type BareMachine } from './bareMachines.ts';

const read = (m: BareMachine): ServerFacts => {
  const r = parseCollected(collected(m));
  if (!r.ok) throw new Error(r.error);
  return bareFacts(r.value);
};
const placed = (...list: BareMachine[]) => list.map((m, i) => ({ node: i + 1, facts: read(m) }));
const plan = (edit: (c: ProjectConfig) => void = () => {}) => {
  const c = createDefaultConfig();
  edit(c);
  return c;
};
const kept = (c: ProjectConfig, list: { node: number; facts: ServerFacts }[]) =>
  Object.fromEntries(list.map((x) => [String(x.node), keptAs(c, x)]));
const three = () => placed(machine(1), machine(2), machine(3));

/** Servers without Proxmox VE, read by the installer ISO, in the design. */
describe('the hardware of servers that were read', () => {
  it('goes into the design, and nothing else changes', () => {
    const before = plan();
    const c = withBareServers(before, three());
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(nodeCompute(c, 3)).toMatchObject({ cores: 32, socketsPerNode: 2, ramPerNodeGb: 256 });
    expect(c.cluster.compute.nodes).toBeUndefined();
    expect(namedNics(c, 2).map((n) => [n.name, n.speed])).toEqual([
      ['eno1', '1G'],
      ['eno2', '1G'],
      ['eno3', '25G'],
      ['eno4', '25G'],
    ]);
    expect(c.storage).toMatchObject({ bootDisk: 'zfs-mirror', bootDiskGb: 480 });
    expect(c.storage.ceph).toMatchObject({ osdsPerNode: 4, osdSizeTb: 3.84, media: 'ssd' });
    expect(c.order?.models?.servers).toBe('Example Server 1000');
    // The installer is called proxmox and has an address of the DHCP server: neither is the server’s.
    expect(c.network.addressing).toEqual(before.network.addressing);
    expect(c.network.naming).toEqual(before.network.naming);
    expect(c.meta).toEqual(before.meta);
    // Looked at again, the design says what the servers have.
    const marks = serverMarks(c, kept(c, three()));
    expect(Object.values(marks).map((m) => m.state)).not.toContain('differs');
    expect(marks['storage.ceph.osdsPerNode']).toMatchObject({ state: 'from' });
    expect(marks['network.naming.pattern']).toBeUndefined();
  });

  it('gives a server its own where it has something else than most of them', () => {
    const other: BareMachine = {
      ...machine(2),
      ...{ ram: 512, speeds: [1000, 1000, 10000, 10000] },
      disks: machine(2).disks.slice(0, 4),
    };
    const list = placed(machine(1), other, machine(3));
    const c = withBareServers(plan(), list);
    expect(nodeCompute(c, 1).ramPerNodeGb).toBe(256);
    expect(nodeCompute(c, 2).ramPerNodeGb).toBe(512);
    expect(Object.keys(c.cluster.compute.nodes ?? {})).toEqual(['2']);
    expect(Object.keys(c.network.nodePorts ?? {})).toEqual(['2']);
    expect(namedNics(c, 2).map((n) => n.speed)).toEqual(['1G', '1G', '10G', '10G']);
    expect(c.storage.ceph.osdsPerNode).toBe(4);
    expect(c.storage.ceph.nodes).toEqual({ 2: { osdsPerNode: 2, osdSizeTb: 3.84, media: 'ssd' } });
    const marks = serverMarks(c, kept(c, list));
    expect(Object.values(marks).map((m) => m.state)).not.toContain('differs');
  });

  it('changes nothing about the others when one more is read later', () => {
    const two = placed(machine(1), machine(2));
    const c = withBareServers(plan(), two);
    const late = { node: 3, facts: read({ ...machine(3), ram: 128 }) };
    const next = withBareServers(c, [late], kept(c, two));
    expect([1, 2, 3].map((n) => nodeCompute(next, n).ramPerNodeGb)).toEqual([256, 256, 128]);
    // Read again with more memory: now it is as the others, and has nothing of its own.
    const again = withBareServers(next, [{ node: 3, facts: read(machine(3)) }], kept(next, two));
    expect(again.cluster.compute.nodes).toBeUndefined();
  });

  it('leaves a design with a shared storage without data disks', () => {
    const c = plan((x) => (x.storage.primary = 'shared-block'));
    expect(withBareServers(c, three()).storage.ceph).toEqual(c.storage.ceph);
  });

  it('counts for how the servers are, but not for how they run', () => {
    const servers = kept(plan(), three());
    expect(currentReads(servers)).toEqual({});
    const found = evaluate(plan(), {}, undefined, 'en', servers).findings.map((f) => f.ruleId);
    expect(found.filter((id) => id.startsWith('live.'))).toEqual([]);
  });
});

describe('which disks are for the system', () => {
  const disks = (...list: BareDisk[]) => read({ ...machine(1), disks: list }).disks;
  const some = (n: number, gb: number, more: Partial<BareDisk> = {}): BareDisk[] =>
    Array.from({ length: n }, (_, i) => ({ model: `M${gb}`, serial: `${gb}-${i}`, gb, bus: 'sata', ...more })); // prettier-ignore
  const boot = (list: BareDisk[], planned: 'single' | 'zfs-mirror' = 'zfs-mirror') =>
    bootDisksOf(disks(...list), planned).map((d) => d.name);

  it('are the smallest ones of which there are enough', () => {
    expect(boot([...some(4, 3840), ...some(2, 480)])).toEqual(['sde', 'sdf']);
    expect(boot([...some(1, 240), ...some(2, 480), ...some(4, 3840)])).toEqual(['sdb', 'sdc']);
    expect(boot([...some(4, 480), ...some(2, 7680)])).toEqual(['sda', 'sdb']);
    expect(boot([...some(4, 3840), ...some(2, 480)], 'single')).toEqual(['sde']);
    expect(boot(some(1, 480))).toEqual(['sda']);
    expect(boot([])).toEqual([]);
    // A stick, and a small card for a rescue system.
    expect(boot([...some(1, 64, { bus: 'usb' }), ...some(1, 16), ...some(2, 480)])).toEqual(['sdc', 'sdd']); // prettier-ignore
  });

  it('is a card made to start from, which mirrors by itself', () => {
    const boss = { model: 'DELLBOSS VD', serial: 'B', gb: 480, bus: 'sata' };
    expect(boot([...some(4, 960), boss])).toEqual(['sde']);
    const m = { ...machine(1), disks: [boss, ...some(4, 960)] };
    const c = withBareServers(plan(), [{ node: 1, facts: read(m) }]);
    expect(c.storage).toMatchObject({ bootDisk: 'hw-raid', bootDiskGb: 480 });
    expect(c.storage.ceph).toMatchObject({ osdsPerNode: 4, osdSizeTb: 0.96 });
  });

  it('and the others for data: those there are most of', () => {
    const list = disks(...some(2, 480), ...some(6, 7680, { bus: 'nvme' }), ...some(1, 960));
    expect(dataDisksOf(list, 'zfs-mirror')).toEqual({ set: { disks: 6, sizeTb: 7.68, media: 'nvme' }, mixed: true }); // prettier-ignore
    expect(dataDisksOf(disks(...some(2, 480)), 'zfs-mirror')).toBeNull();
  });
});

describe('which server a machine becomes', () => {
  const list = [1, 2, 3].map((n) => ({ id: `m${n}`, facts: read(machine(n)) }));

  it('is the next free one, in the order they reported', () => {
    expect(placesFor(list, {}, 3)).toEqual({ m1: 1, m2: 2, m3: 3 });
    // More machines than planned: servers are added.
    expect(placesFor(list, {}, 1)).toEqual({ m1: 1, m2: 2, m3: 3 });
    expect(placesFor(list, {}, 3, { m3: 1 })).toEqual({ m3: 1, m1: 2, m2: 3 });
  });

  it('stays what it is in the design, and what was read some other way', () => {
    const servers = { 3: { ...list[0]!.facts, host: 'pve3' } };
    expect(placeOf(servers, list[0]!.facts, 3)).toBe(3);
    expect(placeOf(servers, list[0]!.facts, 2)).toBeNull();
    expect(placesFor(list, servers, 3)).toEqual({ m1: 3, m2: 1, m3: 2 });
    expect(placesFor(list.slice(1), servers, 3)).toEqual({ m2: 1, m3: 2 });
    expect(sameMachine(list[0]!.facts, list[1]!.facts)).toBe(false);
  });

  it('leaves its old place when it becomes another one', () => {
    const [one, two, three] = list.map((x) => x.facts) as [ServerFacts, ServerFacts, ServerFacts];
    const servers = { 1: one, 2: two };
    // To an empty place, to that of another one, and both the other way round.
    expect(withoutMoved(servers, [{ node: 3, facts: one }])).toEqual({ 2: two });
    expect(withoutMoved(servers, [{ node: 2, facts: one }])).toEqual({ 2: two });
    expect(withoutMoved(servers, [{ node: 2, facts: one }, { node: 1, facts: two }])).toEqual({}); // prettier-ignore
    // Read again, or a new one: the others stay.
    expect(withoutMoved(servers, [{ node: 1, facts: one }, { node: 3, facts: three }])).toEqual(servers); // prettier-ignore
  });
});

describe('a RAID controller that keeps the disks to itself', () => {
  const MEGA = [{ driver: 'megaraid_sas', name: 'MegaRAID 3108 [PERC H730]' }];
  const with_ = (disks: Partial<BareDisk>[], cards: BareMachine['cards'] = MEGA) =>
    read({ ...machine(1), cards, disks: disks.map((d, i) => ({ model: 'ST1200MM0099', serial: `S${i}`, gb: 1200, bus: '', ...d })) }); // prettier-ignore

  it('is recognized by what the disks call themselves, or by where they hang', () => {
    const bundled = (f: ServerFacts) => f.raid?.filter((r) => r.state === 'bundled').flatMap((r) => r.disks); // prettier-ignore
    expect(bundled(with_([{ model: 'PERC H730P Adp', hctl: '0:2:0:0' }]))).toEqual(['sda']);
    // Nothing in the name, but MegaRAID keeps channel 2 for bundles.
    expect(bundled(with_([{ hctl: '6:2:0:0' }, { hctl: '6:2:1:0' }]))).toEqual(['sda', 'sdb']);
    const HPE = [{ driver: 'smartpqi', name: 'Smart Array P408i-a' }];
    expect(bundled(with_([{ model: 'LOGICAL VOLUME', hctl: '1:1:0:0' }], HPE))).toEqual(['sda']);
    const LSI = [{ driver: 'mpt3sas', cls: '0x010700', name: 'SAS3008' }];
    expect(bundled(with_([{ model: 'Logical Volume', hctl: '0:1:0:0' }], LSI))).toEqual(['sda']);
    expect(with_([{ hctl: '6:2:0:0' }]).raid?.[0]?.name).toContain('PERC H730');
  });

  it('is no problem when it passes the disks through, or is none', () => {
    expect(with_([{ hctl: '0:0:0:0' }, { hctl: '0:1:9:0' }]).raid).toEqual([]);
    const LSI = [{ driver: 'mpt3sas', cls: '0x010700', name: 'SAS3008' }];
    expect(with_([{ hctl: '0:0:4:0', bus: 'sas' }], LSI).raid).toEqual([]);
    // A card for more disks that has none yet.
    expect(with_([{ bus: 'nvme' }], LSI).raid).toEqual([]);
    // The mainboard does it in software: the disks come one by one.
    const INTEL = [{ driver: 'ahci', name: 'SATA RAID' }];
    expect(with_([{ bus: 'sata', hctl: '2:0:0:0' }], INTEL).raid).toEqual([]);
    expect(read(machine(1)).raid).toEqual([]);
  });

  it('says so when it shows no disks at all', () => {
    const f = with_([{ bus: 'nvme' }, { bus: 'usb', hctl: '3:0:0:0' }]);
    expect(f.raid).toMatchObject([{ state: 'empty', disks: [] }]);
  });

  it('is a finding where ZFS or Ceph needs the disks, and only there', () => {
    const f = with_([0, 1, 2, 3].map((i) => ({ hctl: `6:2:${i}:0` })));
    const finding = (c: ProjectConfig, facts: ServerFacts) =>
      evaluate(c, {}, undefined, 'en', { 1: facts }).findings.find((x) => x.ruleId === 'live.raid');
    expect(finding(plan(), f)).toMatchObject({
      severity: 'warning',
      items: [{ note: expect.stringContaining('sda, sdb, sdc, sdd') as string }],
    });
    const lvm = (bootDisk: 'hw-raid' | 'zfs-mirror') =>
      plan((c) => Object.assign(c.storage, { primary: 'local', bootDisk }));
    expect(finding(lvm('hw-raid'), f)).toBeUndefined();
    expect(raidTroubles(lvm('zfs-mirror'), { 1: f })[0]?.disks).toEqual(['sda', 'sdb']);
    // One to start from may be a bundle, when the design says so.
    const ceph = plan((c) => (c.storage.bootDisk = 'hw-raid'));
    expect(raidTroubles(ceph, { 1: f })[0]?.disks).toEqual(['sdb', 'sdc', 'sdd']);
    // On a server that runs, only disks that ZFS or Ceph really uses.
    const running = { ...f };
    delete running.bare;
    expect(finding(plan(), running)).toBeUndefined();
    const use = { kind: 'zfs' as const, name: 'tank', storages: [], disks: ['sdb', 'sdx'] };
    expect(raidTroubles(plan(), { 1: { ...running, diskUse: [use] } })[0]?.disks).toEqual(['sdb']);
  });
});
