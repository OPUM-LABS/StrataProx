// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { orderDocument } from '../src/engine/orderDocument.ts';
import {
  freeUnits,
  isFree,
  movedTo,
  nextFree,
  placesOf,
  powerStrips,
  rackDevices,
  rackPlan,
  rackRows,
  suggestedServerUnits,
  usedUnits,
  type RackPlan,
} from '../src/engine/rackPlan.ts';
import { roomWatts } from '../src/engine/power.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { stepOfField } from '../src/lib/designSteps.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, RacksConfig } from '../src/model/schema.ts';
import { renumberServers, withoutGoneServers } from '../src/model/serverOrder.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id = 'zfs-3-node', racks: Partial<RacksConfig> | null = {}): ProjectConfig => {
  const c = structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
  if (racks) c.racks = { use: 'existing', ...racks };
  return c;
};
const at = (plan: RackPlan) => Object.fromEntries(Object.entries(placesOf(plan)).map(([k, p]) => [k, p.at])); // prettier-ignore
const lines = (c: ProjectConfig) =>
  Object.fromEntries(billOfMaterials(c, planNetwork(c)).map((l) => [l.id, l]));

/** Nothing overlaps, nothing sticks out, and nothing is lost. */
function sound(c: ProjectConfig) {
  const plan = rackPlan(c)!;
  for (const r of plan.racks) {
    for (const d of r.devices) {
      expect(isFree(r, d.at, d.units, d.key), `${r.name} ${d.key}`).toBe(true);
      expect(d.room).toBe(r.room);
    }
    // The rows of the table are the whole rack, from the top.
    const rows = rackRows(r);
    expect(rows[0]!.to).toBe(r.units);
    expect(rows.at(-1)!.from).toBe(1);
    rows.slice(1).forEach((row, i) => expect(row.to).toBe(rows[i]!.from - 1));
  }
  const keys = [...plan.racks.flatMap((r) => r.devices), ...plan.homeless].map((d) => d.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.sort()).toEqual(rackDevices(c).map((d) => d.key).sort()); // prettier-ignore
  return plan;
}

describe('the racks', () => {
  it('are not there until someone says so', () => {
    expect(rackPlan(sample('zfs-3-node', null))).toBeNull();
    expect(rackPlan(sample('zfs-3-node', { use: 'none' }))).toBeNull();
  });

  it('take every sample, with room to spare in one rack per room', () => {
    for (const s of SAMPLES) {
      const plan = sound(sample(s.id));
      expect(plan.homeless, s.id).toEqual([]);
      expect(plan.racks.length, s.id).toBe(s.id === 'metro-4-node' ? 2 : 1);
    }
  });

  it('have the UPS at the bottom and the switches on top', () => {
    const c = sample();
    c.power = { ...c.power, ups: 'two', serverWatts: 400 };
    const places = at(sound(c));
    expect([places.ups1, places.ups2]).toEqual([1, 3]);
    expect([places['switch-0'], places['switch-1'], places.oob]).toEqual([42, 41, 40]);
    expect(places['server-1']).toBeLessThan(places['switch-0']!);
  });

  it('suggest the height by the disks, and take what the user says', () => {
    const c = sample();
    expect(suggestedServerUnits(c, 1)).toBe(1);
    c.storage.zfs = { ...c.storage.zfs, disksPerNode: 12 };
    expect(suggestedServerUnits(c, 1)).toBe(2);
    c.storage.zfs = { ...c.storage.zfs, disksPerNode: 4, media: 'hdd' };
    expect(suggestedServerUnits(c, 1)).toBe(2);
    c.racks!.units = { 'server-2': 4 };
    expect(rackDevices(c).filter((d) => d.kind === 'server').map((d) => d.units)).toEqual([2, 4, 2]); // prettier-ignore
  });

  it('keep every device where it is when one is moved', () => {
    const c = sample();
    const before = rackPlan(c)!;
    c.racks = movedTo(c, before, 'server-1', { rack: 0, at: 20 });
    expect(at(sound(c))).toEqual({ ...at(before), 'server-1': 20 });
    // A new server finds a free place around them.
    c.cluster.nodeCount = 4;
    const after = at(sound(c));
    expect(after['server-1']).toBe(20);
    expect(after['server-4']).toBeDefined();
  });

  it('arrange a device again where its place no longer fits', () => {
    const c = sample('zfs-3-node', { units: { 'server-1': 4 }, place: { 'server-1': { rack: 0, at: 41 }, 'server-2': { rack: 3, at: 1 } } }); // prettier-ignore
    expect(sound(c).homeless).toEqual([]);
  });

  it('find the next free place above and below', () => {
    const [rack] = rackPlan(sample())!.racks;
    const lowest = rack!.devices.at(-1)!;
    expect(lowest.at).toBe(1);
    expect(nextFree(rack!, lowest, false)).toBeNull();
    const up = nextFree(rack!, lowest, true)!;
    expect(isFree(rack!, up, lowest.units, lowest.key)).toBe(true);
  });

  it('say when something has no place, in the step that solves it', () => {
    const c = sample('zfs-3-node', { rooms: { a: [{ units: 6, name: '' }] } });
    const plan = sound(c);
    expect(plan.homeless.length).toBeGreaterThan(0);
    const find = (x: ProjectConfig) =>
      evaluate(x, {}).findings.find((f) => f.ruleId === 'rooms.rack-full');
    expect(find(c)).toMatchObject({ severity: 'warning', step: 'rooms' });
    expect(find(c)!.items).toHaveLength(plan.homeless.length);
    c.racks!.rooms = {
      a: [
        { units: 6, name: '' },
        { units: 42, name: 'Second' },
      ],
    };
    expect(find(c)).toBeUndefined();
    expect(sound(c).racks[1]!.name).toBe('Second');
    // A rack that is full is one unit short, not one too many.
    expect(usedUnits(rackPlan(c)!.racks[0]!)).toBeLessThanOrEqual(6);
  });

  it('take what the design does not know', () => {
    const c = sample('zfs-3-node', {
      own: [{ id: 'rack.1', name: 'Patch panel', room: 'a', units: 2, feeds: 0 }],
    });
    expect(sound(c).racks[0]!.devices.find((d) => d.key === 'rack.1')).toMatchObject({ units: 2 });
  });

  it('follow the servers when their order changes or one leaves', () => {
    const c = sample('zfs-3-node', {
      units: { 'server-1': 2, 'switch-0': 2 },
      place: { 'server-1': { rack: 0, at: 9 }, 'server-3': { rack: 0, at: 5 } },
    });
    const next = renumberServers(c, [2, 3, 1]);
    expect(next.racks).toMatchObject({
      units: { 'server-3': 2, 'switch-0': 2 },
      place: { 'server-3': { rack: 0, at: 9 }, 'server-2': { rack: 0, at: 5 } },
    });
    next.cluster.nodeCount = 2;
    expect(withoutGoneServers(next).racks).toEqual({
      ...{ use: 'existing', units: { 'switch-0': 2 }, place: { 'server-2': { rack: 0, at: 5 } } },
    });
  });
});

describe('power in the racks', () => {
  it('has two strips where devices have two power supplies', () => {
    const [rack] = rackPlan(sample())!.racks;
    const dual = rack!.devices.filter((d) => d.feeds === 2).length;
    expect(powerStrips(rack!)).toEqual({ count: 2, outlets: dual + 1 });
    const home = sample();
    home.meta.purpose = 'homelab';
    expect(powerStrips(rackPlan(home)!.racks[0]!).count).toBe(1);
    home.racks = { use: 'existing' };
    expect(lines(home).pdu).toMatchObject({ count: 1, reason: 'the plug must fit the socket' });
    expect(lines(sample()).pdu!.reason).toContain('one for each of the two');
  });

  it('adds up what a room draws', () => {
    const c = sample('metro-4-node');
    expect(roomWatts(c, 'a')).toBeNull();
    c.power = { ...c.power, serverWatts: 500, otherWatts: 300 };
    expect([roomWatts(c, 'a'), roomWatts(c, 'b')]).toEqual([1300, 1300]);
  });
});

describe('the rack on the order list', () => {
  it('needs rails, strips and cables, and the rack only when it is new', () => {
    const c = sample();
    expect(lines(sample('zfs-3-node', null)).rails).toBeUndefined();
    const list = lines(c);
    expect(list.rails).toMatchObject({ count: 3, each: 1, group: 'servers' });
    expect(list['rails-backup']!.count).toBe(1);
    expect(list.pdu!.count).toBe(2);
    expect(list['power-cable']!.count).toBe(rackDevices(c).reduce((n, d) => n + d.feeds, 0));
    expect(list['rack-42']).toBeUndefined();
    c.racks!.use = 'new';
    expect(lines(c)['rack-42']!.count).toBe(1);
  });

  it('does not order what the user added by hand', () => {
    const c = sample();
    const before = lines(c)['power-cable']!.count;
    c.racks!.own = [{ id: 'rack.1', name: 'Router', room: 'a', units: 1, feeds: 2 }];
    expect(lines(c)['power-cable']!.count).toBe(before);
    expect(Object.values(lines(c)).some((l) => l.item.includes('Router'))).toBe(false);
  });

  it('tells the sales department how high a server may be', () => {
    const c = sample();
    const doc = () =>
      orderDocument(c, billOfMaterials(c, planNetwork(c), 'en', { forSales: true }), 'en', NOW);
    // Nobody chose a height yet: a suggestion is no demand.
    expect(doc().blocks[0]!.rows[0]!.purpose).not.toContain('high');
    const n = c.cluster.nodeCount;
    c.racks!.units = Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`server-${i + 1}`, 1]),
    );
    expect(doc().blocks[0]!.rows[0]!.purpose).toContain('at most 1 rack unit high');
    expect(doc().blocks[0]!.rows.map((r) => r.item)).toContain('Rail kit');
    expect(doc().blocks.map((b) => b.title)).toContain('Rack and power');
    c.racks!.units = { 'server-1': 2 };
    expect(doc().blocks[0]!.rows[0]!.purpose).not.toContain('high');
  });

  it('is there already where the cluster runs', () => {
    const c = sample();
    c.meta.running = true;
    expect(toOrder(billOfMaterials(c, planNetwork(c)))).toEqual([]);
  });
});

describe('the racks elsewhere', () => {
  it('are a chapter of the technical documents, not of the overview', () => {
    const build = (level: 'overview' | 'design', racks: Partial<RacksConfig> | null = {}) => {
      const config = sample('metro-4-node', racks);
      config.report.level = level;
      return buildReport({ ...createDefaultProject(NOW), config }, { now: NOW });
    };
    expect(build('overview').available).not.toContain('racks');
    expect(build('design', null).available).not.toContain('racks');
    const chapter = build('design').report.chapters.find((c) => c.id === 'racks')!;
    expect(chapter.blocks.filter((b) => b.kind === 'table')).toHaveLength(2);
    expect(JSON.stringify(chapter.blocks)).toContain('pve1');
  });

  it('stay in the project file, and are no edit of a cluster that runs', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    const config = sample('zfs-3-node', null);
    config.meta.running = true;
    store.getState().loadProject({ ...createDefaultProject(NOW), config });
    store.getState().updateRacks({ use: 'new' });
    store.getState().updateRacks({ place: { oob: { rack: 0, at: 3 } } });
    const now = store.getState();
    expect(now.asRuns).toBeUndefined();
    const read = parseProjectFile(serializeProject({ ...createDefaultProject(NOW), config: now.config }, NOW)); // prettier-ignore
    if (!read.ok) throw new Error('file');
    expect(read.project.config.racks).toEqual({ use: 'new', place: { oob: { rack: 0, at: 3 } } });
    now.updateRacks({ place: undefined });
    expect(store.getState().config.racks).toEqual({ use: 'new' });
  });

  it('have a step of their own, with the rooms and the UPS', () => {
    for (const f of ['racks.use', 'rooms.servers', 'power.ups', 'storage.extra.0.room'])
      expect(stepOfField('operations', f)).toBe('rooms');
    expect(stepOfField('backup', 'security.admins')).toBe('operations');
  });
});

describe('a name nobody has given', () => {
  const own = [
    { id: 'rack.1', name: '', room: 'a' as const, units: 4, feeds: 0, placeholder: true as const },
    { id: 'rack.2', name: '', room: 'a' as const, units: 1, feeds: 0 },
    { id: 'rack.3', name: 'KVM', room: 'a' as const, units: 1, feeds: 1 },
  ];
  const names = (c: ProjectConfig, locale: 'en' | 'de') =>
    rackDevices(c, locale)
      .filter((d) => d.key.startsWith('rack.'))
      .map((d) => d.name);

  it('is in the language of now', () => {
    const c = sample('zfs-3-node', { own });
    expect(names(c, 'en')).toEqual(['Occupied', 'Patch panel', 'KVM']);
    expect(names(c, 'de')).toEqual(['Belegt', 'Patchpanel', 'KVM']);
  });

  it('is so too where it was saved in one language before', () => {
    const texts = ['Belegt', 'Patch panel', 'Occupied'];
    const c = sample('zfs-3-node', { own: own.map((o, i) => ({ ...o, name: texts[i]! })) });
    const file = parseProjectFile(serializeProject({ ...createDefaultProject(), config: c }));
    if (!file.ok) throw new Error(file.errors.join());
    // The last one is a device of the user's own with that name: it stays.
    expect(names(file.project.config, 'en')).toEqual(['Occupied', 'Patch panel', 'Occupied']);
    expect(names(file.project.config, 'de')).toEqual(['Belegt', 'Patchpanel', 'Occupied']);
  });
});

describe('a placeholder', () => {
  const taken = (units: number, more: Partial<RacksConfig> = {}) =>
    sample('zfs-3-node', { own: [{ id: 'rack.1', name: 'Others', room: 'a', units, feeds: 2, placeholder: true }], ...more }); // prettier-ignore

  it('takes up room and nothing else', () => {
    const plain = sample();
    const c = taken(10);
    const [without, plan] = [rackPlan(plain)!.racks[0]!, sound(c).racks[0]!];
    expect(usedUnits(plan) - usedUnits(without)).toBe(10);
    expect(freeUnits(without).all - freeUnits(plan).all).toBe(10);
    expect(plan.devices.find((d) => d.key === 'rack.1')).toMatchObject({ kind: 'taken', feeds: 0 });
    expect(powerStrips(plan)).toEqual(powerStrips(without));
    expect(lines(c)).toEqual(lines(plain));
  });

  it('shows when the devices of the project no longer fit', () => {
    const plan = rackPlan(taken(40, { place: { 'rack.1': { rack: 0, at: 1 } } }))!;
    expect(plan.homeless.length).toBeGreaterThan(0);
    expect(freeUnits(plan.racks[0]!).all).toBeLessThanOrEqual(2);
  });

  it('is kept with the project, and tells how much is free in one piece', () => {
    const c = taken(4, { place: { 'rack.1': { rack: 0, at: 20 } } });
    const file = parseProjectFile(serializeProject({ ...createDefaultProject(), config: c }));
    expect(file.ok && file.project.config.racks?.own?.[0]?.placeholder).toBe(true);
    const free = freeUnits(rackPlan(c)!.racks[0]!);
    expect(free.largest).toBeLessThan(free.all);
  });
});
