// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { changePicture, isBuilt } from '../src/engine/changePicture.ts';
import { buildChangePlan, removable } from '../src/engine/changePlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces, roleIp } from '../src/engine/networkRenderer.ts';
import { documentProject } from '../src/engine/report/documentProject.ts';
import { changeNext, FINISH_STEP } from '../src/lib/changeNext.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig, type Repair } from '../src/model/schema.ts';
import {
  inverse,
  movedLast,
  renumberKeys,
  renumberServers,
  withFreeServers,
} from '../src/model/serverOrder.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { cleanConfig, nodes, splitRooms, type DeepPartial } from './helpers.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}
const open = (patch: DeepPartial<ProjectConfig> = {}) => {
  const store = createProjectStore(memory(), () => NOW);
  store.getState().loadProject({
    ...pickProjectData(store.getState()),
    config: cleanConfig(patch),
  });
  return store;
};
/** Ceph disks no other server has. */
const NINE = { osdsPerNode: 9, osdSizeTb: 1.92, media: 'ssd' } as const;
const names = (c: ProjectConfig) => allNodes(c).map((n) => n.hostname);

/** What each server is, by name: the same in every order. */
const described = (c: ProjectConfig) => {
  const plan = planNetwork(c);
  return Object.fromEntries(
    allNodes(c)
      .map((n) => [n.hostname, [renderInterfaces(c, plan, n), roleIp(plan, 'management', n)]])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  );
};

describe('the order of the servers', () => {
  it('moves one to the end without changing any of them', () => {
    const c = cleanConfig({
      ...nodes(5),
      rooms: splitRooms(2, 3),
    });
    c.storage.ceph.nodes = { '2': NINE };
    for (const node of [1, 2, 3, 5]) {
      const order = movedLast(5, node);
      const moved = renumberServers(c, order);
      expect(names(moved).at(-1)).toBe(`pve${node}`);
      expect(described(moved)).toEqual(described(c));
      const at = names(moved).indexOf('pve2') + 1;
      expect(moved.storage.ceph.nodes![String(at)]!.osdsPerNode).toBe(9);
      // And back, as if nothing had been.
      expect(renumberServers(moved, inverse(order))).toEqual(c);
    }
  });

  it('takes the ticks of a server along', () => {
    const ticks = { 'node.setup@1': true, 'node.setup@3': false, 'cluster.create': true };
    expect(renumberKeys(ticks, movedLast(3, 1))).toEqual({
      'node.setup@3': true,
      'node.setup@2': false,
      'cluster.create': true,
    });
  });

  it('gives a new server a name and an address that are free', () => {
    const c = renumberServers(cleanConfig(nodes(3)), movedLast(3, 1));
    c.cluster.nodeCount = 2; // pve2 and pve3 are left
    delete c.network.naming.own['3'];
    delete c.network.addressing.hostIds!['3'];
    const more = withFreeServers({ ...c, cluster: { ...c.cluster, nodeCount: 4 } }, 2);
    expect(names(more)).toEqual(['pve2', 'pve3', 'pve4', 'pve5']);
    const plan = planNetwork(more);
    const ips = allNodes(more).map((n) => roleIp(plan, 'management', n));
    expect(new Set(ips).size).toBe(4);
    // Without a gap nothing is written down.
    const plain = cleanConfig(nodes(4));
    expect(withFreeServers(plain, 3)).toBe(plain);
  });
});

describe('any server can leave', () => {
  it('plans it for the first one, and keeps the others as they are', () => {
    const store = open(nodes(4));
    const s = () => store.getState();
    const before = described(s().config);
    s().setChecklistStep('node.setup@1', true);
    s().startRemoval('Remove pve1', 1);
    expect(s().change).toMatchObject({ name: 'Remove pve1', moved: 1 });
    expect(names(s().config)).toEqual(['pve2', 'pve3', 'pve4']);
    expect(s().checklistState).toEqual({ 'node.setup@4': true });
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(s()))).success).toBe(true);

    const plan = buildChangePlan(s().config, s().change!);
    expect(plan.items.map((i) => ('host' in i ? `${i.kind}:${i.host}` : i.kind))).toEqual([
      'remove-server:pve1',
      'update',
    ]);
    const commands = plan.change.map((x) => x.commands).join('\n');
    expect(commands).toContain('pvecm delnode pve1');
    expect(commands).toMatch(/shut pve1 down, then on pve2/);
    // The others keep their names and addresses, so nothing is done to them.
    expect(commands).not.toMatch(/maintenance enable pve[234]/);
    const now = described(s().config);
    for (const h of ['pve2', 'pve3', 'pve4']) expect(now[h]).toEqual(before[h]);
    // The picture and the documents show it where it was.
    const pic = changePicture(s().change!.before, s().config, plan.items, s().change!, 'en');
    expect(pic.before).toEqual([
      { host: 'pve1', fate: 'gone' },
      ...['pve2', 'pve3', 'pve4'].map((host) => ({ host, fate: 'stays' })),
    ]);
    expect(names(documentProject(pickProjectData(s())).config)).toEqual([
      'pve1',
      'pve2',
      'pve3',
      'pve4',
    ]);
    // The plan put a monitor on it, whatever its number is now.
    expect(commands).toContain('pveceph mon destroy pve1');
  });

  it('puts it back in its place when the change is cancelled', () => {
    const store = open(nodes(4));
    const s = () => store.getState();
    const { config } = s();
    s().setChecklistStep('node.setup@2', true);
    s().startRemoval('Remove pve2', 2);
    s().setChecklistStep('change.before.backup', true);
    s().cancelChange();
    expect(names(s().config)).toEqual(['pve1', 'pve2', 'pve3', 'pve4']);
    expect(described(s().config)).toEqual(described(config));
    expect(s().config.network).toEqual(config.network);
    expect(s().checklistState).toEqual({ 'node.setup@2': true });
  });

  it('forgets it when the change is finished, so a new server does not inherit anything', () => {
    const store = open(nodes(4));
    const s = () => store.getState();
    s().setCephNode(1, NINE);
    s().setChecklistStep('node.setup@1', true);
    s().startRemoval('Remove pve1', 1);
    const before = s().finishChange('before')!;
    expect(names(before.config)).toEqual(['pve1', 'pve2', 'pve3', 'pve4']);
    expect(before.checklistState).toEqual({ 'node.setup@1': true });
    expect(before.change).toBeUndefined();
    expect(s().checklistState).toEqual({});
    s().updateCluster({ nodeCount: 4 });
    expect(names(s().config)).toEqual(['pve2', 'pve3', 'pve4', 'pve5']);
    expect(s().config.storage.ceph.nodes?.['4']).toBeUndefined();
  });

  it('only offers the last one in a full mesh, where the cables follow the numbers', () => {
    expect(removable(cleanConfig(nodes(3)))).toEqual([1, 2, 3]);
    const mesh = SAMPLES.find((x) => x.id === 'mesh-3-node')!.build(NOW).config;
    expect(removable(mesh)).toEqual([3]);
  });
});

describe('edits of a running cluster without a change', () => {
  /** Imported, with questions that are still open: there the design is being corrected. */
  const running = () => open({ meta: { running: true, unread: ['power.no-ups'] } });

  it('keeps the design before the first one, and plans the way from there', () => {
    const store = running();
    const s = () => store.getState();
    s().updateReport({ customer: 'ACME' });
    s().answerQuestion('switches', 'no');
    s().updateMeta({ name: 'other' });
    expect(s().asRuns).toBeUndefined();
    s().updateCluster({ nodeCount: 4 });
    s().updateCluster({ nodeCount: 5 });
    expect(s().asRuns!.cluster.nodeCount).toBe(3);
    // What is said of the cluster as it runs is no edit: it holds for both.
    s().answerQuestion('switches', 'unknown');
    expect(s().asRuns!.meta.answers).toEqual({});
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(s()))).success).toBe(true);
    s().startChange('Edited', { fromEdits: true });
    expect(s().change!.before.cluster.nodeCount).toBe(3);
    expect(s().config.cluster.nodeCount).toBe(5);
    expect(s().asRuns).toBeUndefined();
  });

  it('puts the design back, but not what was said of the documents', () => {
    const store = running();
    const s = () => store.getState();
    s().updateCluster({ nodeCount: 4 });
    s().updateReport({ customer: 'ACME' });
    s().undoEdits();
    expect(s().config.cluster.nodeCount).toBe(3);
    expect(s().config.report.customer).toBe('ACME');
    expect(s().asRuns).toBeUndefined();
  });

  it('takes them as how it runs when told so', () => {
    const store = running();
    const s = () => store.getState();
    s().updateCluster({ nodeCount: 4 });
    s().acceptEdits();
    expect(s().asRuns).toBeUndefined();
    s().updateCluster({ nodeCount: 5 });
    expect(s().asRuns!.cluster.nodeCount).toBe(4);
  });

  it('does not ask while a change is open, nor for a plan nobody has built', () => {
    const changing = running();
    changing.getState().startChange('Add');
    changing.getState().updateCluster({ nodeCount: 4 });
    expect(changing.getState().asRuns).toBeUndefined();
    const planned = open();
    planned.getState().updateCluster({ nodeCount: 4 });
    expect(planned.getState().asRuns).toBeUndefined();
  });
});

describe('the guide of an open change', () => {
  const before = cleanConfig(nodes(4));
  const plan = (target: ProjectConfig) =>
    buildChangePlan(target, { name: 'x', startedAt: NOW.toISOString(), before });
  const more = { ...before, cluster: { ...before.cluster, nodeCount: 5 } };

  it('begins with the target, and has one step at a time until it can be finished', () => {
    expect(changeNext(plan(before), {}).at).toBe('target');
    const p = plan(more);
    const ticks: Record<string, boolean> = {};
    const seen: string[] = [];
    for (let i = 0; i < 50; i++) {
      const next = changeNext(p, ticks);
      if (next.at === 'finish') break;
      expect(next.stages.filter((s) => s.state === 'now')).toHaveLength(1);
      seen.push(next.step!.id);
      ticks[next.step!.key] = true;
    }
    const last = changeNext(p, ticks);
    expect(last).toMatchObject({ at: 'finish', step: null, open: 0 });
    expect(seen).toEqual(
      [...p.before, ...p.change, ...p.after].map((s) => s.id).filter((id) => id !== FINISH_STEP),
    );
    // Taken back, it is its turn again.
    ticks['change.before.health'] = false;
    expect(changeNext(p, ticks)).toMatchObject({ at: 'before', open: 1 });
  });

  it('shows the servers and the facts that differ', () => {
    const pic = (target: ProjectConfig, repair?: Repair) =>
      changePicture(before, target, plan(target).items, repair ? { repair } : {}, 'en');
    const grown = pic(more);
    expect(grown.before.every((s) => s.fate === 'stays')).toBe(true);
    expect(grown.after.at(-1)).toEqual({ host: 'pve5', fate: 'new' });
    expect(grown.facts.length).toBeGreaterThan(0);
    expect(grown.facts.every((f) => f.from !== f.to)).toBe(true);
    const fewer = { ...before, cluster: { ...before.cluster, nodeCount: 3 } };
    expect(pic(fewer).before.at(-1)).toEqual({ host: 'pve4', fate: 'gone' });
    const dead = pic(before, { kind: 'server', node: 2 });
    expect(dead.before.map((x) => x.fate)).toEqual(['stays', 'failed', 'stays', 'stays']);
    expect(dead.after[1]!.fate).toBe('replaced');
    expect(pic(before, { kind: 'osd', node: 2 }).after[1]!.fate).toBe('changed');
    expect(pic(before)).toMatchObject({ facts: [] });
  });

  it('knows a cluster that is there from a plan', () => {
    const c = cleanConfig();
    expect(isBuilt(c, {}, {})).toBe(false);
    // The others still join: it is only being built.
    expect(isBuilt(c, {}, { 'cluster.create': true })).toBe(false);
    expect(isBuilt(c, {}, { 'cluster.create': true, 'cluster.join': true })).toBe(true);
    expect(isBuilt(cleanConfig({ meta: { running: true } }), {}, {})).toBe(true);
  });
});
