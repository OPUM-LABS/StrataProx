// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/* eslint-disable @typescript-eslint/no-explicit-any -- raw output of the collector */
import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { readPlugs } from '../src/engine/cabling.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { deviceLabel } from '../src/engine/deviceList.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { switchesInOrder } from '../src/engine/rackPlan.ts';
import { roomLinks } from '../src/engine/roomLinks.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withSwitchCopy } from '../src/engine/switchCopy.ts';
import { suggestedGroups, switchFaces, type SwitchFace, withGroups, withItem, withPortSpeed } from '../src/engine/switchFaces.ts'; // prettier-ignore
import { switchCabling } from '../src/engine/switchFailure.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { canGo, maintenanceOf, switchParts, withAbility, withMaintenance, withoutSwitch, withoutSwitches, withPortsOn, withSwitchCount, withSwitchRoom, type Maintenance } from '../src/model/switchEdit.ts'; // prettier-ignore
import { actsAsOneWith, allSwitches, canLacp, canVlan, letterOf, MAX_SWITCHES, networkSwitches, onlyForMaintenance, pairFrom, switchId, switchKey, THIRD_SWITCH, uplinkOf } from '../src/model/switches.ts'; // prettier-ignore
import { fakeCluster } from './clusterFixture.ts';

/** Whether two switches have the same ports, whatever is plugged in. */
const samePorts = (a: SwitchFace, b: SwitchFace): boolean => {
  const of = (f: SwitchFace) => JSON.stringify(f.ports.map((p) => [p.label, p.group, p.speed]));
  return of(a) === of(b);
};

/** Three servers with a NAS on ports of its own. */
const base = (): ProjectConfig => {
  const c = createDefaultProject(new Date('2026-12-27T10:00:00Z')).config;
  c.storage.primary = 'shared-file';
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 4, speed: '10G' },
  ];
  return c;
};
const linkOf = (c: ProjectConfig, role: string) => {
  const plan = planNetwork(c);
  return plan.links.find((l) => l.name === plan.assignments.find((a) => a.role === role)!.link)!;
};
const letters = (c: ProjectConfig) =>
  allSwitches(c)
    .map((i) => letterOf(c, i))
    .join('');
const named = (c: ProjectConfig, names: Record<string, string>): ProjectConfig => ({
  ...c,
  network: { ...c.network, naming: { ...c.network.naming, devices: names } },
});
/** Storage on a pair of its own, D and E. */
const storagePair = () => {
  let c = withSwitchCount(base(), 5);
  c = withAbility(c, 3, { with: 4 });
  c = withPortsOn(c, linkOf(c, 'storage').members, [3, 4]);
  c.storage.sharedUplink = '3';
  return c;
};

/** Everything that is made of a design, as one that ends in an error would be seen here. */
function everything(c: ProjectConfig) {
  const parsed = ProjectConfigSchema.safeParse(JSON.parse(JSON.stringify(c)));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues[0]));
  expect(parsed.data).toEqual(JSON.parse(JSON.stringify(c)));
  const plan = planNetwork(c);
  const there = allSwitches(c);
  for (const list of Object.values(switchCabling(c, plan)))
    for (const i of list) expect(there).toContain(i);
  const ports = switchPortPlan(c, plan);
  expect(ports.switches.map((s) => s.index)).toEqual(networkSwitches(c));
  const faces = switchFaces(c, plan, {}, 'en', true);
  expect(faces).toHaveLength(there.length);
  // Every cable is in one switch, and none is in two.
  const ends = faces.flatMap((f) => f.cables.filter((x) => x.of !== 'peer' && x.of !== 'own').map((x) => x.key)); // prettier-ignore
  expect(new Set(ends).size).toBe(ends.length);
  expect(new Set(faces.map((f) => f.title)).size).toBe(faces.length);
  const topo = buildTopology(c, plan, 'en');
  const boxes = topo.boxes.filter((b) => /^switch\d$/.test(b.id));
  expect(boxes).toHaveLength(networkSwitches(c).length);
  for (const a of boxes)
    for (const b of boxes) if (a.x < b.x) expect(a.x + a.w).toBeLessThanOrEqual(b.x + 0.01);
  for (const o of failureOptions(c, plan)) simulateFailure(c, plan, o.scenario);
  cableRuns(c, plan);
  roomLinks(c, plan);
  billOfMaterials(c, plan, 'de');
  evaluate(c);
}

describe('any number of switches', () => {
  it('begins with three: two for the servers and one for remote maintenance', () => {
    const c = base();
    expect([letters(c), onlyForMaintenance(c), networkSwitches(c)]).toEqual(['ABC', true, [0, 1]]);
    expect(deviceLabel(c, 'oob', 'en')).toBe('Switch C');
    expect(maintenanceOf(c)).toBe(THIRD_SWITCH);
  });

  it('adds up to eight and takes them away again, without a trace', () => {
    const c = base();
    for (let n = 1; n <= MAX_SWITCHES; n++) {
      const next = withSwitchCount(c, n);
      expect(letters(next)).toBe('ABCDEFGH'.slice(0, n));
      everything(next);
    }
    expect(allSwitches(withSwitchCount(c, 99))).toHaveLength(MAX_SWITCHES);
    expect(allSwitches(withSwitchCount(c, 0))).toHaveLength(1);
    expect(withSwitchCount(withSwitchCount(c, 7), 3)).toEqual(c);
  });

  it('gives servers with one switch a second way first', () => {
    const c = withSwitchCount(base(), 1);
    expect([networkSwitches(c), c.network.oob.placement]).toEqual([[0], 'shared']);
    expect(withSwitchCount(c, 2).network.switch.redundantSwitches).toBe(true);
  });

  it('plugs nothing into a further one by itself', () => {
    const plan = (c: ProjectConfig) => switchCabling(c, planNetwork(c));
    expect(plan(withSwitchCount(base(), 6))).toEqual(plan(base()));
  });
});

describe('storage on switches of its own', () => {
  it('stands apart from the others, with LACP over the two that act as one', () => {
    const c = storagePair();
    everything(c);
    expect(linkOf(c, 'storage').bondMode).toBe('802.3ad');
    expect(switchCabling(c, planNetwork(c))[linkOf(c, 'storage').name]).toEqual([3, 4]);
    const failed = (index: number) => simulateFailure(c, planNetwork(c), { kind: 'switch', index });
    expect(failed(3).effects.map((e) => e.text).join()).toContain('keeps serving over its ports on Switch E'); // prettier-ignore
    expect(
      failed(0)
        .effects.map((e) => e.text)
        .join(),
    ).not.toContain('nas-vm');
    // The NAS follows, and each pair has its two cables.
    const at = (id: string) => switchFaces(c, planNetwork(c), {}, 'en').find((f) => f.id === id)!;
    expect(at('4').cables.map((x) => x.key)).toContain('nas-nas-vm/2');
    expect(at('0').cables.some((x) => x.key.startsWith('nas'))).toBe(false);
    expect(cableRuns(c, planNetwork(c)).find((r) => r.use === 'peer')!.count).toBe(4);
  });

  it('uses one port as a spare where the two do not act as one', () => {
    const c = withAbility(storagePair(), 3, { with: null });
    expect([canLacp(c, 3), actsAsOneWith(c, 3)]).toEqual([true, [3]]);
    expect(linkOf(c, 'storage').bondMode).toBe('active-backup');
    // The other bond stays as it is.
    expect(linkOf(c, 'vm').bondMode).toBe('802.3ad');
  });

  it('stops when both of its ports are on one switch that fails', () => {
    let c = storagePair();
    c = withPortsOn(c, linkOf(c, 'storage').members, [3]);
    const sim = simulateFailure(c, planNetwork(c), { kind: 'switch', index: 3 });
    expect(sim.verdict).toBe('outage');
  });

  it('goes down with its room, and the rest does not', () => {
    let c = storagePair();
    c.rooms.servers = ['a', 'a', 'b'];
    for (const i of [3, 4]) c = withSwitchRoom(c, i, 'b');
    expect(c.rooms.moreSwitches).toEqual(['b', 'b']);
    everything(c);
    const { lost } = simulateFailure(c, planNetwork(c), { kind: 'site', site: 1 });
    expect(lost.switches).toEqual([3, 4]);
    expect(lost.links).toEqual([linkOf(c, 'storage').name]);
  });
});

describe('what one switch can do', () => {
  it('is said for each, and the first two still say what the servers can count on', () => {
    let c = withAbility(withSwitchCount(base(), 4), 3, { vlan: false });
    expect([canVlan(c, 0), canVlan(c, 3), c.network.switch.vlan8021q]).toEqual([true, false, true]);
    c = withAbility(c, 1, { vlan: false });
    expect([canVlan(c, 0), canVlan(c, 1), canVlan(c, 2), c.network.switch.vlan8021q]).toEqual([true, false, true, false]); // prettier-ignore
    everything(c);
    // And back again.
    c = withAbility(withAbility(c, 1, { vlan: true }), 3, { vlan: true });
    expect(c).toEqual(withSwitchCount(base(), 4));
  });

  it('is LACP on both without acting as one: then a bond has a spare', () => {
    const c = withAbility(base(), 0, { with: null });
    expect([canLacp(c, 0), canLacp(c, 1), c.network.switch.lacp8023ad]).toEqual([true, true, false]); // prettier-ignore
    expect(linkOf(c, 'vm').bondMode).toBe('active-backup');
    expect(withAbility(c, 1, { with: 0 })).toEqual(base());
  });

  it('can be a stack of three', () => {
    let c = withAbility(withSwitchCount(base(), 5), 3, { with: 1 });
    c = withAbility(c, 4, { with: 3 });
    expect(actsAsOneWith(c, 0)).toEqual([0, 1, 3, 4]);
    everything(c);
    expect(actsAsOneWith(withAbility(c, 3, { lacp: false }), 4)).toEqual([4]);
  });

  it('is a problem where several networks need tags and it has none', () => {
    const c = withAbility(storagePair(), 3, { vlan: false });
    const found = () => evaluate(c).findings.find((f) => f.ruleId === 'network.switch-vlan');
    const tagged = switchPortPlan(c, planNetwork(c)).switches.find((s) => s.index === 3)!.rows[0]!.tagged; // prettier-ignore
    if (tagged.length > 0) expect(found()).toMatchObject({ severity: 'critical' });
    else expect(found()).toBeUndefined();
    const vm = withPortsOn(c, linkOf(c, 'vm').members, [3, 4]);
    const f = evaluate(vm).findings.find((x) => x.ruleId === 'network.switch-vlan');
    expect(f!.title).toContain('Switch D');
  });
});

describe('remote maintenance', () => {
  it('goes to the switch somebody chooses, and the one it was on stays', () => {
    const c = withMaintenance(base(), 1);
    expect([letters(c), maintenanceOf(c), networkSwitches(c)]).toEqual(['ABC', 1, [0, 1, 2]]);
    everything(c);
    const oob = oobPlan(c);
    expect(oob.ports.filter((p) => p.id.startsWith('bmc-')).every((p) => p.switch === 1)).toBe(true); // prettier-ignore
    // The switch itself needs no cable to itself.
    expect(oob.ports.find((p) => p.id === 'switch-1')!.cabled).toBe(false);
    expect(evaluate(c).findings.some((f) => f.ruleId === 'network.oob-shared')).toBe(true);
    expect(withMaintenance(c, THIRD_SWITCH)).toEqual(base());
  });

  it('shares its switch with a bond that is put there', () => {
    let c = withSwitchCount(base(), 4);
    c = withPortsOn(c, linkOf(c, 'storage').members, [THIRD_SWITCH, 3]);
    expect([onlyForMaintenance(c), maintenanceOf(c), letters(c)]).toEqual([false, 2, 'ABCD']);
    expect(c.network.oob.vlan).toBeNull();
    everything(c);
    // Alone again, it is as before.
    expect(onlyForMaintenance(withPortsOn(c, linkOf(c, 'storage').members, null))).toBe(true);
  });

  it('keeps every switch when it is not planned', () => {
    for (const to of ['none', 'shared'] as Maintenance[]) {
      const c = withMaintenance(base(), to);
      expect([letters(c), maintenanceOf(c)]).toEqual(['ABC', to]);
      everything(c);
    }
  });
});

describe('a switch that goes', () => {
  const drawn = () => {
    let c = named(storagePair(), { 'switch-0': 'core-1', 'switch-1': 'core-2', oob: 'office', 'switch-3': 'san-1', 'switch-4': 'san-2' }); // prettier-ignore
    c.racks = { use: 'existing', place: { 'switch-4': { rack: 0, at: 20 } } };
    let faces = c.switchFaces;
    const list = switchFaces(c, planNetwork(c), {}, 'en');
    for (const f of list) faces = withGroups(faces, f, suggestedGroups(f.cables));
    c = { ...c, switchFaces: faces! };
    const last = switchFaces(c, planNetwork(c), {}, 'en').find((f) => f.id === '4')!;
    const { next, id } = withItem(c.switchFaces, last, last.ports.length);
    return { c: { ...c, switchFaces: next }, id };
  };

  it('takes along what was said about it, and the others keep theirs', () => {
    const { c, id } = drawn();
    everything(c);
    const next = withoutSwitch(c, 1);
    everything(next);
    expect(next.network.naming.devices).toEqual({ 'switch-0': 'core-1', oob: 'office', 'switch-1': 'san-1', 'switch-3': 'san-2' }); // prettier-ignore
    expect(next.racks!.place).toEqual({ 'switch-3': { rack: 0, at: 20 } });
    expect(next.switchFaces!.own).toMatchObject([{ id, on: '3' }]);
    expect(next.storage.sharedUplink).toBe('b');
    // The storage is still on the same two.
    expect(switchCabling(next, planNetwork(next))[linkOf(next, 'storage').name]).toEqual([1, 3]);
    expect(actsAsOneWith(next, 3)).toEqual([1, 3]);
  });

  it('leaves its ports to StrataProx', () => {
    const next = withoutSwitch(withoutSwitch(storagePair(), 4), 3);
    expect([letters(next), next.network.portSwitch, next.storage.sharedUplink]).toEqual(['ABC', undefined, null]); // prettier-ignore
    expect(withoutSwitch(base(), 7)).toEqual(base());
  });

  it('for remote maintenance closes its gap', () => {
    const next = withoutSwitch(storagePair(), THIRD_SWITCH);
    expect([networkSwitches(next), next.network.oob.placement]).toEqual([[0, 1, 2, 3], 'shared']);
    expect(switchCabling(next, planNetwork(next))[linkOf(next, 'storage').name]).toEqual([2, 3]);
    everything(next);
  });
});

describe('their order', () => {
  it('is that of the rack, with the unit, or as somebody puts them', () => {
    const c = base();
    const order = (x: ProjectConfig) => switchesInOrder(x).map((o) => switchKey(o.index));
    expect(order(c)).toEqual(['switch-0', 'switch-1', 'oob']);
    c.network.switch.order = ['oob', '0'];
    expect(order(c)).toEqual(['oob', 'switch-0', 'switch-1']);
    c.racks = { use: 'existing', place: { 'switch-1': { rack: 0, at: 42 }, oob: { rack: 0, at: 41 } } }; // prettier-ignore
    expect(order(c)).toEqual(['switch-1', 'oob', 'switch-0']);
    expect(switchesInOrder(c)[0]!.place!.unit).toBe(42);
    expect(switchFaces(c, planNetwork(c), {}, 'en').map((f) => f.id)).toEqual(['1', 'oob', '0']);
  });
});

describe('edits one after the other', () => {
  it('never leave a design that cannot be drawn, planned or saved', () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    let c = base();
    for (let i = 0; i < 160; i++) {
      const there = allSwitches(c);
      const some = there[pick(there.length)]!;
      const links = planNetwork(c).links;
      const { members } = links[pick(links.length)]!;
      const general = networkSwitches(c);
      const edits: (() => ProjectConfig)[] = [
        () => withSwitchCount(c, 1 + pick(MAX_SWITCHES)),
        () => withoutSwitch(c, some),
        () => withAbility(c, some, { vlan: pick(2) === 0 }),
        () => withAbility(c, some, { lacp: pick(2) === 0 }),
        () => withAbility(c, some, { with: pick(3) ? there.filter((x) => x !== some)[0] ?? null : null }), // prettier-ignore
        () => withMaintenance(c, (['none', 'shared', some] as Maintenance[])[pick(3)]!),
        () => withPortsOn(c, members, pick(4) ? pairFrom(c, general[pick(general.length)]!) : null),
        () => withSwitchRoom(c, some, pick(2) ? 'a' : 'b'),
        () => ({ ...c, backup: { ...c.backup, uplink: uplinkOf(general.at(-1)!) } }),
      ];
      c = edits[pick(edits.length)]!();
      everything(c);
    }
  }, 60_000);
});

describe('a cluster that is read', () => {
  it('has as many switches as its servers see, each port at its own', () => {
    const raw = fakeCluster((s: any) => {
      const nics: string[] = s.network.nics.map((n: any) => n.name);
      const to = (nic: string, name: string) => ({ [nic]: { chassis: { [name]: {} }, port: { id: { type: 'ifname', value: `Gi1/0/${nics.indexOf(nic) + 1}` } } } }); // prettier-ignore
      const names = ['core-a', 'core-b', 'san-a', 'san-b'];
      s.network.lldp = { lldp: { interface: nics.map((n, i) => to(n, names[i % names.length]!)) } };
    });
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const c = r.project.config;
    const seen = new Set(Object.values(r.project.servers).flatMap((f) => (f.live.neighbours ?? []).map((n) => n.name))); // prettier-ignore
    expect(allSwitches(c)).toHaveLength(seen.size);
    expect(new Set(Object.values(c.network.naming.devices ?? {}))).toEqual(seen);
    everything(c);
    const { plugs, order } = readPlugs(c, planNetwork(c), r.project.servers);
    expect(plugs.filter((p) => order[p.planned] !== p.name)).toEqual([]);
    expect(exportMarkdown(r.project)).toContain('san-a');
  });
});

describe('a switch that goes', () => {
  const start = () => withSwitchCount(createDefaultProject(new Date(0)).config, 4);
  it('tells what somebody set on it, and nothing on one nobody touched', () => {
    const c = start();
    expect(switchParts(c, 3)).toEqual([]);
    c.network.naming.devices = { 'switch-3': 'core-4' };
    c.racks = { use: 'existing', place: { 'switch-3': { rack: 0, at: 9 } } };
    c.power.watts = { 'switch-3': 90 };
    c.switchFaces = {
      faces: { d: { groups: [{ count: 8, speed: '10G', name: '' }], place: { x: 1 } } },
      own: [{ id: 'port.1', on: 'd', name: 'AP', note: '' }],
    } as never;
    const id = switchId(3);
    c.switchFaces = JSON.parse(JSON.stringify(c.switchFaces).replaceAll('"d"', `"${id}"`)); // prettier-ignore
    expect(switchParts(c, 3)).toEqual(['name', 'ports', 'cables', 'devices', 'rack', 'watts']);
    expect(switchParts(c, 1)).toEqual([]);
  });

  it('can be any of them; those behind it keep what is theirs', () => {
    const c = start();
    c.network.naming.devices = { 'switch-1': 'second', 'switch-3': 'fourth' };
    const next = withoutSwitches(c, [1]);
    expect(allSwitches(next)).toHaveLength(3);
    expect(Object.values(next.network.naming.devices ?? {})).toEqual(['fourth']);
    expect(allSwitches(withoutSwitches(c, [1, 3]))).toHaveLength(2);
    expect(canGo(withSwitchCount(c, 1), 0)).toBe(false);
  });
});

describe('a duplicated switch', () => {
  const faces = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
  const face = (c: ProjectConfig, index: number) => faces(c).find((f) => f.id === switchId(index))!;

  it('has the ports, speeds and abilities of the other one, and nothing plugged in', () => {
    let c = withSwitchCount(base(), 4);
    const from = allSwitches(c).at(-1)!;
    c.switchFaces = withGroups(c.switchFaces, face(c, from), [{ count: 24, speed: '1G', name: '' }, { count: 4, speed: '10G', name: 'sfp' }]); // prettier-ignore
    c.switchFaces = withPortSpeed(c.switchFaces, face(c, from), face(c, from).ports.slice(0, 8), '25G'); // prettier-ignore
    c.switchFaces = withItem(c.switchFaces, face(c, from), 3).next;
    c = withAbility(c, from, { vlan: false, lacp: false });
    c.network.naming.devices = { [switchKey(from)]: 'core' };
    c.power.watts = { [switchKey(from)]: 77 };
    const next = withSwitchCopy(c, face(c, from));
    const to = allSwitches(next).find((i) => !allSwitches(c).includes(i))!;
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    expect(allSwitches(next)).toHaveLength(5);
    expect(samePorts(face(next, from), face(next, to))).toBe(true);
    expect(face(next, to).ports.filter((p) => p.speed === '25G')).toHaveLength(8);
    expect([canVlan(next, to), canLacp(next, to)]).toEqual([false, false]);
    expect(next.power.watts).toMatchObject({ [switchKey(to)]: 77 });
    // Those are the other one's alone.
    expect(next.network.naming.devices).toEqual({ [switchKey(from)]: 'core' });
    expect(face(next, to).cables).toEqual([]);
    // It stands right below, and every cable stays where it was; only its own management port is new.
    const order = switchesInOrder(next).map((x) => x.index);
    expect(order.indexOf(to)).toBe(order.indexOf(from) + 1);
    const where = (x: ProjectConfig, i: number) =>
      face(x, i).ports.flatMap((p) => (p.cable ? [`${p.cable.key} ${p.number}`] : []));
    const own = `oob/${switchKey(to)}`;
    for (const i of allSwitches(c))
      expect(
        where(next, i).filter((x) => !x.startsWith(own)),
        String(i),
      ).toEqual(where(c, i));
  });

  it('can be any of them, also one whose ports are only assumed, up to as many as there can be', () => {
    for (const count of [1, 2, 3, 5]) {
      const c = withSwitchCount(base(), count);
      for (const i of allSwitches(c)) {
        const next = withSwitchCopy(c, face(c, i));
        const to = allSwitches(next).find((x) => !allSwitches(c).includes(x))!;
        expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
        expect(allSwitches(next)).toHaveLength(count + 1);
        expect(face(next, to).guessed).toBe(false);
        expect(face(next, to).groups).toEqual(face(c, i).groups);
        expect(face(next, i).groups).toEqual(face(c, i).groups);
      }
    }
    const full = withSwitchCount(base(), MAX_SWITCHES);
    expect(withSwitchCopy(full, face(full, 0))).toBe(full);
  });
});
