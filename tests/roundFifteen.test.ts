import { describe, expect, it } from 'vitest';
import { bareFacts } from '../src/engine/bareServers.ts';
import { maintenanceRoom } from '../src/engine/cables.ts';
import { cableTables, cableTablesText } from '../src/engine/cableTable.ts';
import { factsOf } from '../src/engine/collector.ts';
import { keepKnown } from '../src/engine/measuredPower.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { withJacksFound } from '../src/engine/placesKept.ts';
import { switchFaces, withDrawn, withGroups } from '../src/engine/switchFaces.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { withSecondRoom } from '../src/model/roomEdit.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { withMaintenance, withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { collected, machine } from './bareMachines.ts';

const sample = (id: string) =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(new Date(0)));
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

it('what the ISO saw of the RAID controller stays when a later read says nothing of it', () => {
  const iso = { ...bareFacts(factsOf(JSON.parse(collected(machine(1))) as never)), raid: [] };
  const { raid, devices, bare, ...rest } = iso;
  expect([raid, devices, bare]).toEqual([[], undefined, true]);
  expect(keepKnown(iso, rest).raid).toEqual([]);
  // One that tells something counts.
  const told = [{ name: 'PERC', state: 'bundled' as const, disks: ['sda'] }];
  expect(keepKnown(iso, { ...rest, raid: told }).raid).toEqual(told);
  // Another machine in its place is another matter.
  expect(keepKnown(iso, { ...rest, host: 'x', hardware: { ...rest.hardware, serial: 'OTHER' } }).raid).toBeUndefined(); // prettier-ignore
});

describe('ports that are only suggested', () => {
  const texts = MESSAGES.en.engine.checklist['prep.switches'];
  it('stand in brackets in the lists, as in the picture', () => {
    const { config } = sample('ceph-3-node');
    const tables = cableTables(config, planNetwork(config));
    const [a] = facesOf(config);
    const first = a!.ports.find((p) => p.cable?.key.startsWith('server-1/'))!;
    const row = tables[0]!.rows.find((r) => r.key === first.cable!.key)!;
    expect([row.at, row.suggested]).toEqual(['', first.label]);
    expect(cableTablesText(tables, texts.ports)).toContain(`(${first.label})`);
    expect(exportMarkdown(sample('ceph-3-node'))).toContain('A port in brackets');
  });
  it('and nowhere once the cluster runs', () => {
    const { config } = sample('ceph-3-node');
    config.meta.running = true;
    const rows = cableTables(config, planNetwork(config)).flatMap((t) => t.rows);
    expect(rows.every((r) => r.at === '' && r.suggested === undefined)).toBe(true);
  });
});

describe('an RJ45 cable in a slot', () => {
  const full = (rooms: boolean) => {
    const p = sample(rooms ? 'san-4-node' : 'ceph-3-node');
    let c = withMaintenance(withSwitchCount(p.config, 2), 'shared');
    if (rooms) {
      c = withSecondRoom(c);
      c.rooms.servers = ['a', 'a', 'b', 'b'];
      c.rooms.switches = ['a', 'b'];
      c.rooms.storage = 'a';
    }
    return { p, c };
  };
  const slots = (c: ProjectConfig) =>
    facesOf(c).flatMap((f) => f.ports.flatMap((x) => (x.cable?.plug === 'rj45' && x.misfit && x.cable.of !== 'peer' ? [`${f.id} ${x.cable.key}`] : []))); // prettier-ignore

  it('gets the jack that becomes free on its switch', () => {
    const { p, c } = full(false);
    for (const f of facesOf(c)) c.switchFaces = withDrawn(c.switchFaces, f);
    const jacks = facesOf(c).map((f) => f.ports.filter((x) => x.plug === 'rj45' && x.cable).length);
    (['0', '1'] as const).forEach((id, i) => {
      c.switchFaces!.faces[id]!.groups = [
        { count: jacks[i]! - 1, speed: '1G', name: '' },
        { count: 24, speed: '10G', name: '' },
      ];
      delete c.switchFaces!.faces[id]!.plugs;
    });
    p.config = c;
    const store = createProjectStore(memory());
    store.getState().loadProject(p);
    // Somebody arranges them, one cable is left for a slot.
    const { config } = store.getState();
    const [a] = facesOf(config);
    const place = Object.fromEntries(a!.ports.flatMap((x) => (x.cable ? [[x.cable.key, x.number]] : []))); // prettier-ignore
    store.getState().setSwitchFaces({ ...config.switchFaces!, faces: { ...config.switchFaces!.faces, '0': { ...config.switchFaces!.faces['0']!, place } } }); // prettier-ignore
    const stuck = slots(store.getState().config).filter((x) => x.startsWith('0 '));
    expect(stuck.length).toBeGreaterThan(0);
    // Two more jacks: it moves by itself.
    const now = facesOf(store.getState().config)[0]!;
    const [first, second] = now.groups;
    store.getState().setSwitchFaces(withGroups(store.getState().config.switchFaces, now, [{ ...first!, count: first!.count + 4 }, second!])); // prettier-ignore
    store.getState().updateCluster({ nodeCount: 3 });
    expect(slots(store.getState().config).filter((x) => x.startsWith('0 '))).toEqual([]);
  });
  describe('where one belongs to a device of the other room', () => {
    // Switch B stands in room B with one jack too few. Controller B of the SAN stands in room A.
    const [san, own] = ['oob/san-san-lvm-B', 'oob/bmc-4'];
    const scene = (edit: (c: ProjectConfig) => void = () => undefined) => {
      const { c } = full(true);
      for (const f of facesOf(c)) c.switchFaces = withDrawn(c.switchFaces, f);
      const used = facesOf(c)[1]!.cables.filter((k) => k.plug === 'rj45').length;
      for (const [id, count] of [
        ['0', 24],
        ['1', used - 1],
      ] as const) {
        const face = c.switchFaces!.faces[id]!;
        face.groups = [{ count, speed: '1G', name: '' }, { count: 24, speed: '10G', name: '' }]; // prettier-ignore
        delete face.plugs;
        delete face.place;
      }
      edit(c);
      const before = structuredClone(c);
      before.network.oob.placement = 'none';
      return { c, next: withJacksFound(before, c) };
    };
    const on = (x: ProjectConfig, key: string) =>
      facesOf(x).find((f) => f.cables.some((k) => k.key === key))?.id;
    const stuck = (x: ProjectConfig) =>
      facesOf(x)[1]!.ports.flatMap((k) =>
        k.misfit && k.cable?.of === 'mgmt' ? [k.cable.key] : [],
      );

    it('goes to the switch there when it is the one without a jack', () => {
      const { c, next } = scene();
      expect(stuck(c)).toEqual([san]);
      expect([on(next, san), on(next, own), stuck(next)]).toEqual(['0', '1', []]);
    });
    it('leaves its jack to one of this room', () => {
      const { c, next } = scene((x) => void (x.switchFaces!.faces['1']!.place = { [san]: 6 }));
      expect(stuck(c)).toEqual([own]);
      expect([on(next, san), on(next, own), stuck(next)]).toEqual(['0', '1', []]);
    });
    it('stays where somebody put it by hand, and on a cluster that runs', () => {
      const byHand = scene((x) => void (x.network.jackKept = [san]));
      expect(on(byHand.next, san)).toBe('1');
      const runs = scene((x) => void (x.meta.running = true));
      expect(on(runs.next, san)).toBe('1');
    });
  });
  it('may go to a switch in the room of its device, not to one in the other', () => {
    const { c } = full(true);
    const guest = oobPlan(c).ports.find((x) => x.switch === 1 && maintenanceRoom(c, x.id) === 'a')!;
    c.network.jackOn = { [`oob/${guest.id}`]: '0' };
    expect(oobPlan(c).ports.find((x) => x.id === guest.id)!.switch).toBe(0);
    c.network.jackOn = { 'oob/bmc-1': '1' };
    expect(oobPlan(c).ports.find((x) => x.id === 'bmc-1')!.switch).toBe(0);
  });
});
