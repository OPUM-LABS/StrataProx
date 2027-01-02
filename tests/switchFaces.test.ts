// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { readCollectorFile } from '../src/engine/collector.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { picturesIn } from '../src/engine/report/model.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  arranged,
  cableName,
  frontOf,
  inTwoLines,
  portList,
  portRows,
  portsInUse,
  sharedItemName,
  rowsOf,
  speedsOf,
  suggestedGroups,
  switchFaces,
  switchSvg,
  withCableAt,
  withCablesMoved,
  withGroups,
  withItem,
  withItemNames,
  withItems,
  withPortCount,
  asDrawn,
  withPortKinds,
  withPortSpeed,
  withPortsLike,
  withoutFace,
  withoutItems,
  withReadPlaces,
  withRows,
  type SwitchFace,
} from '../src/engine/switchFaces.ts';
import { SPEED_COLOR } from '../src/engine/speedColors.ts';
import { allRows, switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { NIC_SPEED_GBPS } from '../src/model/derive.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { renumberServers, withoutGoneServers } from '../src/model/serverOrder.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** Whether two switches have the same ports, whatever is plugged in. */
const samePorts = (a: SwitchFace, b: SwitchFace): boolean => {
  const of = (f: SwitchFace) => JSON.stringify(f.ports.map((p) => [p.label, p.group, p.speed]));
  return of(a) === of(b);
};

const NOW = new Date('2026-12-24T12:00:00Z');
const sample = (id = 'ceph-3-node'): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const facesOf = (c: ProjectConfig, servers: Record<string, ServerFacts> = {}) =>
  switchFaces(c, planNetwork(c), servers);
/** With every switch drawn as suggested. */
const drawn = (c: ProjectConfig, servers: Record<string, ServerFacts> = {}): ProjectConfig => {
  let next = c.switchFaces;
  for (const f of facesOf(c, servers)) next = withGroups(next, f, suggestedGroups(f.cables));
  return { ...c, switchFaces: next! };
};
const where = (f: SwitchFace) =>
  Object.fromEntries(f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : [])));

describe('the switches from the front', () => {
  it('have every cable of every sample, each once and in a port that is fast enough', () => {
    for (const { id } of SAMPLES) {
      const c = drawn(sample(id));
      expect(ProjectConfigSchema.safeParse(c).success, id).toBe(true);
      const plan = switchPortPlan(c, planNetwork(c));
      for (const f of facesOf(c)) {
        expect(f.homeless, id).toEqual([]);
        const keys = f.ports.flatMap((p) => (p.cable ? [p.cable.key] : []));
        expect(keys.sort(), id).toEqual(f.cables.map((x) => x.key).sort());
        expect(new Set(keys).size, id).toBe(keys.length);
        for (const p of f.ports)
          if (p.cable?.speed)
            expect(NIC_SPEED_GBPS[p.speed]).toBeGreaterThanOrEqual(NIC_SPEED_GBPS[p.cable.speed]);
        if (f.id === 'oob') continue;
        // Nothing of the port plan is missing.
        const rows = allRows(plan.switches[Number(f.id)]!).map((r) => r.key);
        expect(keys, id).toEqual(expect.arrayContaining(rows));
      }
    }
  });

  it('are not there until somebody says how many ports they have', () => {
    const [a] = facesOf(sample());
    expect(a!.ports).toEqual([]);
    expect(a!.cables.length).toBeGreaterThan(0);
  });

  it('keep everything else in its place when a cable moves, and swap two', () => {
    const c = drawn(sample());
    const [f] = facesOf(c);
    const [one, two] = f!.ports.filter((p) => p.cable && p.speed === f!.ports[0]!.speed);
    const before = where(f!);
    c.switchFaces = withCableAt(c.switchFaces, f!, one!.cable!.key, two!.number);
    const next = facesOf(c)[0]!;
    expect(next.byUser).toBe(true);
    expect(where(next)).toEqual({
      ...before,
      [one!.cable!.key]: two!.number,
      [two!.cable!.key]: one!.number,
    });
    c.switchFaces = arranged(c.switchFaces!, '0');
    expect(where(facesOf(c)[0]!)).toEqual(before);
  });

  it('take devices of the user, which are part of nothing else', () => {
    const c = drawn(sample());
    const before = switchPortPlan(c, planNetwork(c));
    const [f] = facesOf(c);
    const free = f!.ports.findLast((p) => !p.cable)!;
    const { next, id } = withItem(c.switchFaces, f!, free.number);
    c.switchFaces = next;
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    const port = facesOf(c)[0]!.ports[free.number - 1]!;
    expect(port.cable).toMatchObject({ key: id, of: 'own', device: 'Other device' });
    expect(switchFaces(c, planNetwork(c), {}, 'de')[0]!.ports[free.number - 1]!.cable!.device).toBe('Anderes Gerät'); // prettier-ignore
    expect(switchPortPlan(c, planNetwork(c))).toEqual(before);
    c.switchFaces = withoutItems(c.switchFaces, [id]);
    expect(facesOf(c)[0]!.ports[free.number - 1]!.cable).toBeNull();
    let left: ProjectConfig['switchFaces'] = c.switchFaces;
    for (const x of facesOf(c)) left = withoutFace(left!, x.id);
    expect(left).toBeUndefined();
  });

  it('keep the cables in their ports when the number or the name of the ports changes', () => {
    const c = drawn(sample());
    let f = facesOf(c)[0]!;
    c.switchFaces = withCableAt(c.switchFaces, f, f.ports.find((p) => p.cable)!.cable!.key, 2);
    f = facesOf(c)[0]!;
    const at = (x: SwitchFace) =>
      Object.fromEntries(x.ports.flatMap((p) => (p.cable ? [[p.cable.key, `${p.group}.${x.ports.filter((y) => y.group === p.group).indexOf(p)}`]] : []))); // prettier-ignore
    const before = at(f);
    c.switchFaces = withGroups(c.switchFaces, f, f.groups.map((g) => ({ ...g, count: g.count + 8, name: 'x' }))); // prettier-ignore
    expect(at(facesOf(c)[0]!)).toEqual(before);
    // Another kind in front of them moves nothing either.
    f = facesOf(c)[0]!;
    c.switchFaces = withGroups(c.switchFaces, f, [{ count: 4, speed: '100G', name: '' }, ...f.groups], [null, ...f.groups.map((_, i) => i)]); // prettier-ignore
    expect(at(facesOf(c)[0]!)).toEqual(
      Object.fromEntries(Object.entries(before).map(([k, v]) => [k, `${Number(v[0]) + 1}${v.slice(1)}`])), // prettier-ignore
    );
  });

  it('stand in one line, every port once: the first one above or below, or in one row', () => {
    const c = drawn(sample());
    const seven = [{ count: 7, speed: '10G' as const, name: '' }];
    c.switchFaces = withGroups(c.switchFaces, facesOf(c)[0]!, seven);
    const columns = {
      fromTop: [[1, 2], [3, 4], [5, 6], [7]],
      fromBelow: [[2, 1], [4, 3], [6, 5], [7]],
      one: [[1], [2], [3], [4], [5], [6], [7]],
    };
    /** Row by row, as the picture of the documents has them. */
    const drawnRows = (f: SwitchFace) => {
      const at = [...switchSvg(f).matchAll(/<text x="([\d.]+)" y="(\d+)" font-size="8"[^>]*>(\d+)</g)]; // prettier-ignore
      const rows = new Map<number, number[]>();
      for (const m of at) rows.set(Number(m[2]), [...(rows.get(Number(m[2])) ?? []), Number(m[3])]);
      return [...rows].sort(([a], [b]) => a - b).map(([, n]) => n);
    };
    const rows = {
      fromTop: [
        [1, 3, 5, 7],
        [2, 4, 6],
      ],
      fromBelow: [
        [2, 4, 6],
        [1, 3, 5, 7],
      ],
      one: [[1, 2, 3, 4, 5, 6, 7]],
    };
    const before = where(facesOf(c)[0]!);
    for (const way of ['fromBelow', 'one', 'fromTop'] as const) {
      c.switchFaces = withRows(c.switchFaces, '0', way);
      expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
      const f = facesOf(c)[0]!;
      expect(rowsOf(f)).toBe(way);
      expect(frontOf(f).flatMap((b) => b.columns.map((x) => x.map((p) => p.number)))).toEqual(columns[way]); // prettier-ignore
      expect(drawnRows(f), way).toEqual(rows[way]);
      // Only the picture is another one: every cable stays in its port.
      expect(where(f)).toEqual(before);
    }
    // Each switch by itself.
    c.switchFaces = withRows(c.switchFaces, '0', 'fromBelow');
    expect(facesOf(c).map(rowsOf).slice(0, 2)).toEqual(['fromBelow', 'fromTop']);
  });

  it('have a speed each: one port changes alone, and keeps it when others are added', () => {
    const c = drawn(sample());
    c.switchFaces = asDrawn(c.switchFaces!, facesOf(c)[0]!);
    let f = facesOf(c)[0]!;
    const port = f.ports[2]!;
    const before = where(f);
    c.switchFaces = withPortSpeed(c.switchFaces, f, [port], '100G');
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    f = facesOf(c)[0]!;
    expect(f.ports.filter((p) => p.speed === '100G').map((p) => p.number)).toEqual([port.number]);
    expect(where(f)).toEqual(before);
    expect(speedsOf(f).reduce((n, x) => n + x.count, 0)).toBe(f.ports.length);
    expect(switchSvg(f)).toContain(SPEED_COLOR['100G'].light);
    // Four more ports in front of them.
    c.switchFaces = withGroups(c.switchFaces, f, [{ count: 4, speed: '1G', name: 'x' }, ...f.groups], [null, ...f.groups.map((_, i) => i)]); // prettier-ignore
    f = facesOf(c)[0]!;
    expect(f.ports.filter((p) => p.speed === '100G').map((p) => p.number)).toEqual([port.number + 4]); // prettier-ignore
    // Back to that of the others: nothing is left of it.
    c.switchFaces = withPortSpeed(c.switchFaces, f, [f.ports[port.number + 3]!], port.speed);
    expect(c.switchFaces.faces['0']).not.toHaveProperty('speeds');
  });

  it('are counted: more come at the end, and fewer go from there', () => {
    const c = drawn(sample());
    const face = () => facesOf(c)[0]!;
    c.switchFaces = withGroups(c.switchFaces, face(), [{ count: 48, speed: '1G', name: '' }, { count: 4, speed: '10G', name: 'sfp' }]); // prettier-ignore
    c.switchFaces = withPortSpeed(c.switchFaces, face(), face().ports.slice(24, 32), '25G');
    // What stands above the picture is counted from it, so no speed is missing there.
    const speeds = () => Object.fromEntries(speedsOf(face()).map((x) => [x.speed, x.count]));
    expect(speeds()).toEqual({ '1G': 40, '25G': 8, '10G': 4 });
    const count = (n: number) => (c.switchFaces = withPortCount(c.switchFaces, face(), n));
    count(56);
    expect(face().groups.map((g) => g.count)).toEqual([48, 8]);
    expect(speeds()).toEqual({ '1G': 40, '25G': 8, '10G': 8 });
    // Past the last block: that one is gone, and the speeds of the others stay.
    count(40);
    expect(face().groups.map((g) => g.count)).toEqual([40]);
    expect(speeds()).toEqual({ '1G': 32, '25G': 8 });
    count(0);
    expect(face().ports).toHaveLength(1);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    // Every cable is still somewhere: in the port that is left, or without one.
    expect(portsInUse(face()) + face().homeless.length).toBe(face().cables.length);
  });

  it('are taken over from another switch, with the speeds that were set in the picture', () => {
    const c = drawn(sample());
    const face = (i: number) => facesOf(c)[i]!;
    c.switchFaces = withGroups(c.switchFaces, face(0), [{ count: 24, speed: '1G', name: '' }, { count: 4, speed: '25G', name: 'sfp' }]); // prettier-ignore
    c.switchFaces = withPortSpeed(c.switchFaces, face(0), face(0).ports.slice(0, 8), '10G');
    c.switchFaces = withRows(c.switchFaces, '0', 'one');
    expect(samePorts(face(0), face(1))).toBe(false);
    const own = facesOf(c)[1]!.cables.length;
    c.switchFaces = withPortsLike(c.switchFaces, face(1), face(0));
    expect(samePorts(face(0), face(1))).toBe(true);
    expect(face(1).ports.slice(0, 9).map((p) => p.speed)).toEqual([...Array<string>(8).fill('10G'), '1G']); // prettier-ignore
    expect(rowsOf(face(1))).toBe('one');
    expect(face(1).cables).toHaveLength(own);
    // Only a speed set in the picture is a difference, too.
    c.switchFaces = withPortSpeed(c.switchFaces, face(0), [face(0).ports[0]!], '100G');
    expect(samePorts(face(0), face(1))).toBe(false);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
  });

  it('change several ports at once: speed, devices and place', () => {
    const c = drawn(sample());
    c.switchFaces = asDrawn(c.switchFaces!, facesOf(c)[0]!);
    let f = facesOf(c)[0]!;
    const before = where(f);
    c.switchFaces = withPortSpeed(c.switchFaces, f, f.ports.slice(0, 4), '100G');
    f = facesOf(c)[0]!;
    expect(f.ports.filter((p) => p.speed === '100G').map((p) => p.number)).toEqual([1, 2, 3, 4]);
    expect(where(f)).toEqual(before);

    // A device in each free port of them, and none where a cable is.
    const free = f.ports.filter((p) => !p.cable).slice(0, 3);
    c.switchFaces = withItems(c.switchFaces, f, [f.ports.find((p) => p.cable)!, ...free]);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    f = facesOf(c)[0]!;
    const own = f.ports.filter((p) => p.cable?.of === 'own');
    expect(own.map((p) => p.number)).toEqual(free.map((p) => p.number));
    expect(where(f)).toMatchObject(before);
    c.switchFaces = withoutItems(c.switchFaces, own.map((p) => p.cable!.key)); // prettier-ignore
    expect(c.switchFaces.own).toBeUndefined();
    expect(where(facesOf(c)[0]!)).toEqual(before);
  });

  it('number several devices that are named together, and go on after the ones there are', () => {
    const c = drawn(sample());
    const f = facesOf(c)[0]!;
    const free = f.ports.filter((p) => !p.cable).slice(0, 5);
    const all = withItems(c.switchFaces, f, free);
    const ids = all.own!.map((o) => o.id);
    const names = (x: typeof all) => x.own!.map((o) => o.name);
    const three = withItemNames(all, ids.slice(0, 3), 'Access point');
    expect(names(three)).toEqual(['Access point 1', 'Access point 2', 'Access point 3', '', '']);
    expect(sharedItemName(names(three).slice(0, 3))).toBe('Access point');
    const five = withItemNames(three, ids.slice(3), 'Access point');
    expect(names(five).slice(3)).toEqual(['Access point 4', 'Access point 5']);
    // Typing on, letter by letter, starts from the same numbers.
    expect(names(withItemNames(three, ids.slice(0, 3), 'AP')).slice(0, 3)).toEqual(['AP 1', 'AP 2', 'AP 3']); // prettier-ignore
    expect(names(withItemNames(three, ids.slice(0, 3), ''))).toEqual(['', '', '', '', '']);
    // One alone is called as it was typed.
    expect(names(withItemNames(all, [ids[0]!], 'Printer'))[0]).toBe('Printer');
    const long = withItemNames(all, ids, 'x'.repeat(40));
    expect(ProjectConfigSchema.safeParse({ ...c, switchFaces: long }).success).toBe(true);
    expect(new Set(names(long)).size).toBe(5);
    expect(sharedItemName(['Printer 1', 'Printer 3'])).toBeNull();
    expect(sharedItemName(['', ''])).toBe('');
  });

  it('keep the number of a device in sight, however long its name is', () => {
    const lines = (name: string) => Object.values(inTwoLines(name, 9)).filter(Boolean);
    expect(lines('Access point 12')).toEqual(['Access', 'point', '12']);
    expect(lines('AP 3')).toEqual(['AP', '3']);
    expect(lines('TV')).toEqual(['TV']);
    expect(lines('Living room TV')).toEqual(['Living', 'room TV']);
    const c = drawn(sample());
    const f = facesOf(c)[0]!;
    const all = withItems(c.switchFaces, f, f.ports.filter((p) => !p.cable).slice(0, 2)); // prettier-ignore
    c.switchFaces = withItemNames(all, all.own!.map((o) => o.id), 'Kitchen access point upstairs'); // prettier-ignore
    const texts = [...switchSvg(facesOf(c)[0]!).matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]!);
    expect(texts.filter((x) => /….* [12]$/.test(x))).toHaveLength(2);
  });

  it('move several cables together, and what is in their way takes the ports they leave', () => {
    const c = drawn(sample());
    const f = facesOf(c)[0]!;
    const all = Object.keys(where(f)).sort();
    for (const [from, by] of [
      [[1, 2, 3], 1],
      [[1, 3], 4],
      [[2, 3], -1],
    ] as const) {
      // prettier-ignore
      const next = facesOf({ ...c, switchFaces: withCablesMoved(c.switchFaces, f, from, by)! })[0]!;
      const now = where(next);
      expect(Object.keys(now).sort()).toEqual(all);
      expect(new Set(Object.values(now)).size).toBe(all.length);
      for (const n of from) {
        const cable = f.ports[n - 1]!.cable;
        if (cable) expect(now[cable.key]).toBe(n + by);
      }
      // Only ports that are left or taken have something else in them.
      const touched = new Set([...from, ...from.map((n) => n + by)]);
      for (const p of f.ports)
        if (!touched.has(p.number)) expect(next.ports[p.number - 1]!.cable?.key).toBe(p.cable?.key);
    }
    expect(withCablesMoved(c.switchFaces, f, [1, 2], -1)).toBeNull();
    expect(withCablesMoved(c.switchFaces, f, [1, 2], f.ports.length - 1)).toBeNull();
  });

  it('name several ports in short', () => {
    const c = drawn(sample());
    const groups = [{ count: 8, speed: '1G' as const, name: '' }, { count: 4, speed: '10G' as const, name: 'sfp' }]; // prettier-ignore
    c.switchFaces = withGroups(c.switchFaces, facesOf(c)[0]!, groups);
    const { ports } = facesOf(c)[0]!;
    const list = (...n: number[]) => portList(n.map((x) => ports[x - 1]!));
    expect(list(3, 1, 2, 5)).toBe('1–3, 5');
    // Not across two kinds of ports, unless their numbers go on.
    expect(list(7, 8, 9, 10, 12)).toBe('7–8, sfp1–2, sfp4');
    const plain = drawn(sample());
    plain.switchFaces = withGroups(plain.switchFaces, facesOf(plain)[0]!, groups.map((g) => ({ ...g, name: '' }))); // prettier-ignore
    expect(portList(facesOf(plain)[0]!.ports)).toBe('1–12');
  });

  it('warn about a cable in a port that was made slower', () => {
    const c = drawn(sample());
    c.switchFaces = asDrawn(c.switchFaces!, facesOf(c)[0]!);
    const f = facesOf(c)[0]!;
    const fast = f.ports.find((p) => p.cable?.of === 'server' && NIC_SPEED_GBPS[p.cable.speed!] >= 10)!; // prettier-ignore
    c.switchFaces = withPortSpeed(c.switchFaces, f, [fast], '1G');
    const now = facesOf(c)[0]!.ports[fast.number - 1]!;
    expect(now).toMatchObject({ speed: '1G', slow: true, cable: { key: fast.cable!.key } });
  });

  it('are arranged anew while they are a proposal: nobody made a mistake', () => {
    const c = drawn(sample());
    const f = facesOf(c)[0]!;
    const fast = f.ports.find((p) => p.cable?.of === 'server' && p.cable.speed !== '1G')!;
    c.switchFaces = withPortSpeed(c.switchFaces, f, [fast], '1G');
    const now = facesOf(c)[0]!;
    expect(now.byUser).toBe(false);
    expect(now.ports.filter((p) => p.slow)).toEqual([]);
    // Its cable is in another port that is fast enough.
    const at = now.ports.find((p) => p.cable?.key === fast.cable!.key)!;
    expect(at.number).not.toBe(fast.number);
    expect(NIC_SPEED_GBPS[at.speed]).toBeGreaterThanOrEqual(NIC_SPEED_GBPS[fast.speed]);
  });

  it('are entered by how many there are of each speed; what somebody plugged in keeps its port', () => {
    const c = drawn(sample());
    const face = () => facesOf(c)[0]!;
    c.switchFaces = withPortKinds(c.switchFaces, face(), [{ speed: '25G', count: 16 }, { speed: '1G', count: 24 }]); // prettier-ignore
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(face().groups.map((g) => [g.count, g.speed])).toEqual([[24, '1G'], [16, '25G']]); // prettier-ignore
    expect(face().byUser).toBe(false);
    expect(face().homeless).toEqual([]);
    c.switchFaces = asDrawn(c.switchFaces, face());
    const slow = face().ports.find((p) => p.cable && p.speed === '1G')!;
    const quick = face().ports.find((p) => p.cable && p.speed === '25G')!;
    c.switchFaces = withPortKinds(c.switchFaces, face(), [{ speed: '1G', count: 48 }, { speed: '25G', count: 16 }]); // prettier-ignore
    const at = (key: string) => face().ports.find((p) => p.cable?.key === key)!.number;
    expect(at(slow.cable!.key)).toBe(slow.number);
    expect(at(quick.cable!.key)).toBe(quick.number + 24);
  });

  it('say when the ports are too few, as a finding', () => {
    const c = drawn(sample());
    const hit = (x: ProjectConfig) =>
      evaluate(x, {}).findings.find((f) => f.ruleId === 'network.switch-ports');
    expect(hit(c)).toBeUndefined();
    const [f] = facesOf(c);
    c.switchFaces = withGroups(c.switchFaces, f!, [{ count: 2, speed: '10G', name: '' }]);
    const less = facesOf(c)[0]!;
    expect(less.homeless).toHaveLength(less.cables.length - portsInUse(less));
    expect(hit(c)!.detail).toContain(cableName(less.homeless[0]!));
    expect(hit(c)!.severity).toBe('critical');
  });

  it('follow the servers when they get another number, or leave', () => {
    const c = drawn(sample());
    const f = facesOf(c)[0]!;
    c.switchFaces = withCableAt(c.switchFaces, f, f.ports.find((p) => p.cable)!.cable!.key, 3);
    const name = (x: ProjectConfig) =>
      Object.fromEntries(facesOf(x)[0]!.ports.flatMap((p) => (p.cable?.of === 'server' ? [[cableName(p.cable), p.number]] : []))); // prettier-ignore
    expect(name(renumberServers(c, [3, 1, 2]))).toEqual(name(c));
    const less = withoutGoneServers({ ...c, cluster: { ...c.cluster, nodeCount: 2 } });
    expect(Object.keys(less.switchFaces!.faces['0']!.place!).join()).not.toContain('server-3');
  });

  it('are no change to a running cluster', () => {
    const store = createProjectStore();
    store.setState({ config: { ...sample(), meta: { ...sample().meta, running: true } } });
    const c = store.getState().config;
    store.getState().setSwitchFaces(drawn(c).switchFaces);
    expect(store.getState().asRuns).toBeUndefined();
    expect(store.getState().config.switchFaces).toBeDefined();
    store.getState().setSwitchFaces(undefined);
    expect('switchFaces' in store.getState().config).toBe(false);
  });
});

describe('the ports the switches tell (LLDP)', () => {
  const told = (id: object, descr = '') => {
    const raw = fakeCluster()[0]!;
    raw.network.lldp = { lldp: { interface: [{ eno1: { chassis: { core: { capability: { type: 'Bridge', enabled: true } } }, port: { id, descr } } }] } }; // prettier-ignore
    const [f] = readCollectorFile(JSON.stringify(raw));
    if (!f!.parse.ok) throw new Error(f!.parse.error);
    return f!.parse.value.live.neighbours![0]!.port;
  };

  it('are read, by name or by their description', () => {
    expect(told({ type: 'ifname', value: 'bridge1/sfp-sfpplus7' })).toBe('bridge1/sfp-sfpplus7');
    expect(told({ type: 'mac', value: '02:00:00:00:00:01' }, 'Port 24')).toBe('Port 24');
    expect(told({ type: 'mac', value: '02:00:00:00:00:01' })).toBeUndefined();
  });

  /** The first server says its cables to switch A are in these ports. */
  const read = (c: ProjectConfig, port: (i: number) => string): Record<string, ServerFacts> => {
    const [f] = readCollectorFile(JSON.stringify(fakeCluster()[0]!));
    const facts = structuredClone(f!.parse.ok ? f!.parse.value : (null as never));
    const mine = facesOf(c)[0]!.cables.filter((x) => x.key.startsWith('server-1/'));
    facts.live.neighbours = mine.map((x, i) => ({ nic: x.port, name: 'core-1', port: port(i) }));
    return { '1': facts };
  };

  it('give the ports their names, their number and the cables their place', () => {
    const c = sample();
    const servers = read(c, (i) => `bridge1/sfp-sfpplus${7 + i}`);
    const next = drawn(c, servers);
    const [f] = facesOf(next, servers);
    const at = f!.ports.filter((p) => p.cable?.key.startsWith('server-1/')).map((p) => p.label);
    expect(at).toEqual(at.map((_, i) => `sfp-sfpplus${7 + i}`));
    expect(at.length).toBeGreaterThan(0);
    expect(f!.differs).toEqual([]);
  });

  it('count as numbers where the name is only a word', () => {
    const c = sample();
    const servers = read(c, (i) => `Gi1/0/${5 + i}`);
    const next = drawn(c, servers);
    next.switchFaces = withGroups(next.switchFaces, facesOf(next, servers)[0]!, [{ count: 48, speed: '25G', name: '' }]); // prettier-ignore
    const mine = facesOf(next, servers)[0]!.ports.filter((p) => p.cable?.key.startsWith('server-1/')); // prettier-ignore
    expect(mine[0]!.label).toBe('5');
  });

  it('are shown where the user says otherwise, and can be taken over', () => {
    const c = sample();
    const servers = read(c, (i) => `sfp-sfpplus${7 + i}`);
    const next = drawn(c, servers);
    let f = facesOf(next, servers)[0]!;
    const port = f.ports.find((p) => p.cable?.key.startsWith('server-1/'))!;
    const free = f.ports.find((p) => !p.cable && p.group === port.group)!;
    next.switchFaces = withCableAt(next.switchFaces, f, port.cable!.key, free.number);
    f = facesOf(next, servers)[0]!;
    expect(f.differs).toMatchObject([{ here: free.label, there: port.label }]);
    next.switchFaces = withReadPlaces(next.switchFaces, f);
    f = facesOf(next, servers)[0]!;
    expect(f.differs).toEqual([]);
    expect(where(f)[port.cable!.key]).toBe(port.number);
  });
});

describe('in the documents', () => {
  const c = drawn(sample());
  c.report = { ...c.report, level: 'full' };
  const face = facesOf(c)[0]!;
  const { report } = buildReport({ ...createDefaultProject(), config: c }, { locale: 'en' });

  it('are a picture and a list of the ports, with the free ones together', () => {
    const pictures = picturesIn(report);
    expect(pictures.map((p) => p.file)).toEqual(expect.arrayContaining(['switch-a.svg']));
    expect(new Set(pictures.map((p) => p.file)).size).toBe(pictures.length);
    const text = reportMarkdown(report);
    expect(text).toContain('](switch-a.svg)');
    expect(text).toContain(`${portsInUse(face)} of ${face.ports.length} ports in use`);
    const rows = portRows(face);
    expect(rows.at(-1)!.to).toBe(face.ports.at(-1));
    for (const r of rows) if (r.from !== r.to) expect(r.from.cable).toBeNull();
    // Without a drawn switch, everything is as before.
    const plain = { ...c, switchFaces: undefined };
    delete plain.switchFaces;
    const before = buildReport({ ...createDefaultProject(), config: plain as ProjectConfig }, { locale: 'en' }); // prettier-ignore
    expect(picturesIn(before.report)).toEqual([]);
    expect(reportMarkdown(before.report)).toContain('MTU');
  });

  it('are in Word when their pictures are given, each file once', () => {
    const png = new Uint8Array([1, 2, 3]);
    const names = (drawnPictures: boolean) => {
      const map = new Map(picturesIn(report).map((p) => [p.svg, { png: new Uint8Array(png), width: 760, height: 200 }])); // prettier-ignore
      const zip = reportDocx(report, { now: NOW, ...(drawnPictures ? { drawn: map } : {}) });
      return new TextDecoder('latin1').decode(zip).match(/word\/media\/picture\d+\.png/g) ?? [];
    };
    // And the mark of StrataProx at the end.
    expect(report.mark).toBeDefined();
    expect(new Set(names(true)).size).toBe(picturesIn(report).length + 1);
    expect(new Set(names(false)).size).toBe(1);
  });

  it('show names as text, whatever is in them', () => {
    const own = { ...c };
    const { next, id } = withItem(own.switchFaces, face, face.ports.findLast((p) => !p.cable)!.number); // prettier-ignore
    own.switchFaces = { ...next, own: next.own!.map((o) => (o.id === id ? { ...o, name: 'A <b> & "c"' } : o)) }; // prettier-ignore
    const svg = switchSvg(facesOf(own)[0]!);
    expect(svg).toContain('A &lt;b&gt;');
    expect(svg).not.toContain('<b>');
  });
});
