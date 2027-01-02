// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials, priceKey, toOrder, type BomLine } from '../src/engine/billOfMaterials.ts';
import { budget } from '../src/engine/budget.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { orderDocument } from '../src/engine/orderDocument.ts';
import { leftToOrder, orderOfChange } from '../src/lib/orderOfChange.ts';
import { orderState, sentNow } from '../src/lib/ordered.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What Olivier needed in round 28: one more server, to be bought like any other. */

function adding() {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  for (const f of Object.values(p.servers))
    f.diskUse = [{ kind: 'system', name: 'rpool', storages: [], disks: ['sda'] }];
  const s = createProjectStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }); // prettier-ignore
  s.getState().loadProject(p);
  s.getState().startChange('Add pve4');
  s.getState().updateCluster({ nodeCount: 4 });
  const project = () => pickProjectData(s.getState());
  const lines = (forSales = false) => orderOfChange(project().change!, project(), 'en', forSales);
  return { s, project, lines };
}
const price = (s: ReturnType<typeof adding>['s'], l: BomLine, n: number) =>
  s.getState().setOrderPrice(priceKey(l), n);

describe('the order of a change', () => {
  it('has a price for every line, and a sum of exactly this change', () => {
    const { s, project, lines } = adding();
    const server = lines().find((l) => l.id === 'servers')!;
    expect(server.count).toBe(1);
    expect(budget(project().config, lines(), true).missing.map((l) => l.id)).toContain('servers');
    price(s, server, 24680.35);
    const b = budget(project().config, lines(), true);
    expect(b.onceTotal).toBe(24680.35);
    // With one price for the whole server its parts need none.
    expect(b.missing.filter((l) => l.perServer)).toEqual([]);
    s.getState().cancelChange();
    // What a part costs stays true without the change: nobody types it in twice (round 29).
    expect(Object.values(s.getState().config.order?.prices ?? {})).toEqual([24680.35]);
  });

  it('tells the dealer all that a server has to be, with what goes into it', () => {
    const { lines, project } = adding();
    const d = orderDocument(project().config, lines(true), 'en', undefined, [], false, 'Add pve4');
    const [block] = d.blocks;
    expect(block!.title).toBe('1 server with');
    const text = JSON.stringify(d);
    expect(text).toContain('two power supplies');
    expect(text).toContain('not through a RAID controller');
    expect(d.facts).toContainEqual(['For', 'Add pve4']);
    expect(block!.rows.slice(1).every((r) => r.each !== undefined)).toBe(true);
    // Nobody has chosen a currency, and a list price is nothing for a dealer.
    expect(d.money).not.toContain('EUR');
    expect(text).not.toContain('€');
  });

  it('can be ordered, and says what the order lacks since', () => {
    const { s, project, lines } = adding();
    s.getState().setOrdered(sentNow(toOrder(lines())));
    expect(orderState(toOrder(lines()), project().change!).ordered).toBe(true);
    s.getState().updateCluster({ nodeCount: 5 });
    const { ordered, more } = orderState(toOrder(lines()), project().change!);
    expect(ordered).toBe(false);
    expect(more.find((l) => l.id === 'servers')?.count).toBe(1);
  });
});

describe('a price and an order', () => {
  const lines = (c: ProjectConfig) => toOrder(billOfMaterials(c, planNetwork(c)));
  const withNas = () =>
    SAMPLES.map((x) => x.build()).find((x) => x.config.storage.primary === 'shared-file') as ProjectData; // prettier-ignore
  const find = (c: ProjectConfig, id: string) => lines(c).find((l) => l.id === id)!;

  it('are for this size and tier, not for another one', () => {
    const c = withNas().config;
    c.storage.sharedCapacityTb = 8;
    const at8 = find(c, 'nas');
    c.order = { ...c.order, prices: { [priceKey(at8)]: 1490 }, sent: sentNow(lines(c)) };
    expect(budget(c, lines(c)).onceTotal).toBe(1490);
    const bigger = structuredClone(c);
    bigger.storage.sharedCapacityTb = 48;
    expect(budget(bigger, lines(bigger)).onceTotal).toBe(0);
    const state = orderState(lines(bigger), bigger.order!);
    expect(state.ordered).toBe(false);
    expect(state.more.map((l) => l.id)).toEqual(['nas']);
    expect(state.less.map((l) => l.item).join()).toContain('NAS');
  });

  it('of a complete server hold for what was in it', () => {
    const c = withNas().config;
    c.cluster.compute.ramPerNodeGb = 64;
    c.order = { ...c.order, prices: { [priceKey(find(c, 'servers'))]: 6480.55 } };
    const sum = budget(c, lines(c)).onceTotal;
    expect(sum).toBeGreaterThan(0);
    c.cluster.compute.ramPerNodeGb = 128;
    expect(budget(c, lines(c)).onceTotal).toBe(0);
    c.cluster.compute.ramPerNodeGb = 64;
    expect(budget(c, lines(c)).onceTotal).toBe(sum);
  });

  it('name what is no longer needed', () => {
    const c = withNas().config;
    c.order = { ...c.order, sent: sentNow(lines(c)) };
    c.cluster.nodeCount--;
    expect(orderState(lines(c), c.order).less.some((l) => l.item.includes('server'))).toBe(true);
  });
});

describe('an order that has gone out', () => {
  const begin = () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const p = structuredClone(r.project);
    p.config.meta.running = true;
    const store = createProjectStore();
    store.getState().loadProject(p);
    const s = () => store.getState();
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    const all = () => toOrder(orderOfChange(s().change!, s(), 'en'));
    return { s, all, left: () => toOrder(leftToOrder(s().change!, s(), 'en')) };
  };
  it('is not asked for a second time, wherever a list is given out', () => {
    const t = begin();
    expect(t.left()).toEqual(t.all());
    t.s().setOrdered(sentNow(t.all()));
    expect(t.left()).toEqual([]);
    t.s().updateCluster({ nodeCount: 5 });
    // One server more, and not the one that is on its way.
    const [server] = t.left().filter((l) => l.group === 'servers' && /^server/.test(l.id));
    expect(server!.count).toBe(1);
    expect(t.all().find((l) => l.id === server!.id)!.count).toBe(2);
  });
  it('outlives a cancelled change, with the prices', () => {
    const t = begin();
    t.s().setCurrency('CHF');
    t.s().setOrderPrice('server', 2890.5);
    t.s().setOrdered(sentNow(t.all()));
    t.s().cancelChange([]);
    expect(t.s().history!.at(-1)!.sent).toBeDefined();
    expect(t.s().config.order).toMatchObject({ currency: 'CHF', prices: { server: 2890.5 } });
    t.s().startChange('Add pve4');
    t.s().updateCluster({ nodeCount: 4 });
    expect(t.left()).toEqual([]);
  });
  it('asks a dealer nothing only the own people can know', () => {
    const t = begin();
    const ask = (forSales: boolean) => orderOfChange(t.s().change!, t.s(), 'en', forSales).map((l) => l.ask ?? '').join(); // prettier-ignore
    expect(ask(true)).not.toMatch(/to have the same/);
  });
});
