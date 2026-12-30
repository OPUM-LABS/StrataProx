import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { withSwitchesDrawn } from '../src/engine/placesKept.ts';
import { switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { withNewStorage } from '../src/model/storageEdit.ts';
import { withMaintenance, withoutSwitch, withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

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

describe('switches nobody has entered', () => {
  it('are alike where two act as one, whatever hangs on only one of them', () => {
    const c = withNewStorage(sample('ceph-3-node').config, 'shared-file');
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 4, speed: '10G' },
    ];
    for (let n = 3; n <= 9; n++) {
      c.cluster.nodeCount = n;
      const [a, b] = facesOf(c);
      expect(a!.groups, `${n} servers`).toEqual(b!.groups);
      expect(a!.homeless).toEqual([]);
    }
  });
  it('stay as they are when somebody enters the ports of the other one', () => {
    const c = sample('ceph-3-node').config;
    const [a, b] = facesOf(c);
    c.switchFaces = withDrawn(c.switchFaces, b!);
    c.switchFaces.faces['1']!.groups[0]!.count += 24;
    expect(facesOf(c)[0]!.groups).toEqual(a!.groups);
  });
  it('get another port for a cable that is faster than its assumed one, and the list has it', () => {
    const before = withNewStorage(sample('ceph-3-node').config, 'shared-file');
    before.meta.running = true;
    const nas = `nas-${before.storage.extra.at(-1)!.id}`;
    before.order = { ...before.order, cables: { ...before.order?.cables, [nas]: { speed: '1G' } } };
    const after = structuredClone(before);
    after.order!.cables![nas] = { speed: '10G' };
    const c = withSwitchesDrawn(before, after);
    const ports = facesOf(c).flatMap((f) => f.ports.filter((p) => p.cable?.key.startsWith(`${nas}/`))); // prettier-ignore
    expect(ports.length).toBeGreaterThan(0);
    for (const p of ports) expect([p.speed, p.slow, p.plug]).toEqual(['10G', false, 'sfp']);
    // Everything else stays where it was.
    const at = (x: ProjectConfig) => facesOf(x).flatMap((f) => f.ports.flatMap((p) => (p.cable && !p.cable.key.startsWith(nas) ? [`${f.id} ${p.number} ${p.cable.key}`] : []))); // prettier-ignore
    expect(at(c)).toEqual(at(before));
    const list = billOfMaterials(c, planNetwork(c)).filter((l) => /^cable-dac-10G|^cable-10G/.test(l.id)); // prettier-ignore
    expect(list.length).toBeGreaterThan(0);
  });
});

describe('an RJ45 cable when its switch has only slots free', () => {
  /** Switch A and B full of slots, C with jacks; the maintenance shares the switches. */
  const start = () => {
    const p = sample('ceph-3-node');
    p.config = withMaintenance(withSwitchCount(p.config, 3), 'shared');
    for (const f of facesOf(p.config)) p.config.switchFaces = withDrawn(p.config.switchFaces, f);
    const faces = p.config.switchFaces!.faces;
    const jacks = facesOf(p.config).map((f) => f.ports.filter((x) => x.plug === 'rj45' && x.cable).length); // prettier-ignore
    faces['0']!.groups = [
      { count: jacks[0]!, speed: '1G', name: '' },
      { count: 24, speed: '10G', name: '' },
    ];
    delete faces['0']!.plugs;
    faces.oob!.groups = [{ count: 24, speed: '1G', name: '' }];
    const store = createProjectStore(memory());
    store.getState().loadProject(p);
    return store;
  };
  const withUps = (c: ProjectConfig): ProjectConfig => ({
    ...c,
    power: { ...c.power, connection: 'network', ups: 'one' },
  });
  it('goes to another one in the room that has a jack', () => {
    const s = start();
    s.getState().changeRooms(withUps);
    const { config } = s.getState();
    expect(ProjectConfigSchema.safeParse(config).success).toBe(true);
    const bad = facesOf(config).flatMap((f) => f.ports.filter((p) => p.misfit && p.cable?.plug === 'rj45')); // prettier-ignore
    expect(bad.map((p) => p.cable!.key)).toEqual([]);
    const moved = Object.values(config.network.jackOn ?? {});
    expect(moved.length).toBeGreaterThan(0);
    // The one that came goes there, not one that had its port already.
    expect(Object.keys(config.network.jackOn!)).toEqual([expect.stringMatching(/^ups/)]);
    // The switch it went to goes: it is on its usual one again.
    const less = withoutSwitch(config, 2);
    expect(Object.values(less.network.jackOn ?? {})).not.toContain('oob');
    expect(oobPlan(less).ports.every((p) => p.switch !== 2)).toBe(true);
  });
});
