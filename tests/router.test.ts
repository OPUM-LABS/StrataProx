// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { routedNetworks, routingFact } from '../src/engine/router.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { findingSigns } from '../src/engine/topologySigns.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { deviceNames } from '../src/model/naming.ts';
import { ProjectConfigSchema, RouterSchema, type ProjectConfig, type RouterConfig } from '../src/model/schema.ts'; // prettier-ignore
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig, splitRooms } from './helpers.ts';

const withRouter = (
  router: Partial<RouterConfig> & Pick<RouterConfig, 'kind'>,
  c = cleanConfig(),
): ProjectConfig => {
  // prettier-ignore
  c.network.router = RouterSchema.parse(router);
  return c;
};
const FIREWALL = { kind: 'firewall' } as const;
const draw = (c: ProjectConfig, failure?: Parameters<typeof simulateFailure>[2], width = 1200) =>
  buildTopology(c, planNetwork(c), 'en', { width, ...(failure ? { failure } : {}) });
const box = (c: ProjectConfig, ...more: [] | [Parameters<typeof simulateFailure>[2]]) =>
  draw(c, ...more).boxes.find((b) => b.id === 'router');
const fail = (c: ProjectConfig, s: Parameters<typeof simulateFailure>[2] = { kind: 'router' }) =>
  simulateFailure(c, planNetwork(c), s);
const say = (c: ProjectConfig, s?: Parameters<typeof simulateFailure>[2]) =>
  fail(c, s).effects.map((e) => `${e.severity}: ${e.text}`).join('\n'); // prettier-ignore
const rules = (c: ProjectConfig) =>
  Object.fromEntries(evaluate(c).findings.filter((f) => /firewall|single-router/.test(f.ruleId)).map((f) => [f.ruleId, f.severity])); // prettier-ignore

describe('what connects the networks', () => {
  it('is nothing as long as nobody has said', () => {
    const c = cleanConfig();
    expect(ProjectConfigSchema.parse(c).network.router).toBeUndefined();
    expect(routedNetworks(c, planNetwork(c))).toEqual([]);
    expect(box(c)).toBeUndefined();
    expect(failureOptions(c, planNetwork(c)).some((o) => o.scenario.kind === 'router')).toBe(false);
    expect(rules(c)).toEqual({});
    // Nor is anything said to be well.
    expect(evaluate(c).passed.some((p) => /firewall|single-router/.test(p.id))).toBe(false);
  });

  it('takes the networks that need a way out, and lets each go another one', () => {
    const c = withRouter({ ...FIREWALL, routes: { oob: 'none', 'vnet:vnet100': 'switch' } });
    const ways = Object.fromEntries(routedNetworks(c, planNetwork(c)).map((n) => [n.key, n.by]));
    expect(ways).toEqual({ management: 'router', 'vnet:vnet100': 'switch', oob: 'none' });
    expect(routingFact(c, planNetwork(c), 'en')).toBe('Firewall, one device (except VMs: switch, Remote maintenance: nowhere)'); // prettier-ignore
    const facts = summaryFacts(c, planNetwork(c)).flatMap((g) => g.facts);
    expect(facts.map(([k]) => k)).toContain('Connects the networks');
    // The servers of an EVPN zone route by themselves, whatever stands beside them.
    c.network.sdn.zoneType = 'evpn';
    expect(routedNetworks(c, planNetwork(c))[1]!.by).toBe('servers');
    c.network.router = RouterSchema.parse({ kind: 'switch' });
    expect(routedNetworks(c, planNetwork(c)).at(-1)!.by).toBe('switch');
  });

  it('does not count as a change of a running cluster', () => {
    const store = createProjectStore();
    const { config } = store.getState();
    store.setState({ config: { ...config, meta: { ...config.meta, running: true } } });
    store.getState().setRouter(RouterSchema.parse(FIREWALL));
    expect(store.getState().config.network.router?.kind).toBe('firewall');
    expect(store.getState().asRuns).toBeUndefined();
    store.getState().setRouter(undefined);
    expect('router' in store.getState().config.network).toBe(false);
  });
});

describe('in the diagram', () => {
  it('a device hangs on its switch in the colours of its networks', () => {
    const c = withRouter(FIREWALL);
    const topo = draw(c);
    // It has no cable to the switch for remote maintenance, which stands alone.
    expect(box(c)).toMatchObject({ title: 'Firewall', sub: 'connects 2 networks', dashed: false });
    const cables = topo.edges.filter((e) => e.id.startsWith('router-link'));
    expect(cables.map((e) => e.traffic)).toEqual([['vm', 'management']]);
    expect(topo.boxes.find((b) => b.id === 'switch0')!.sub).not.toContain('routes');
    c.network.naming.devices = { router: 'fw-1' };
    expect(box(c)).toMatchObject({ title: 'fw-1', sub: 'Firewall · connects 2 networks' });
  });

  it('a pair has a cable to each switch, a VM has none, and a switch has no box', () => {
    const cables = (c: ProjectConfig) => draw(c).edges.filter((e) => e.id.startsWith('router-link')).length; // prettier-ignore
    expect(cables(withRouter({ ...FIREWALL, pair: true }))).toBe(2);
    const vm = withRouter({ ...FIREWALL, place: 'vm' });
    expect([cables(vm), box(vm)!.title, box(vm)!.dashed]).toEqual([0, 'Firewall as VM', true]);
    const sw = withRouter({ kind: 'switch' });
    expect(box(sw)).toBeUndefined();
    expect(draw(sw).boxes.find((b) => b.id === 'switch0')!.sub).toContain('routes');
  });

  it('stays inside the drawing and off the other boxes, wide and narrow, with one room or two', () => {
    for (const rooms of [undefined, splitRooms(2, 1)])
      for (const router of [
        FIREWALL,
        { ...FIREWALL, pair: true },
        { ...FIREWALL, place: 'vm' as const },
      ])
        for (const width of [380, 760, 1200]) {
          const c = withRouter(router, cleanConfig(rooms ? { rooms } : {}));
          c.cluster.qdevice = 'available';
          const topo = draw(c, undefined, width);
          const solid = topo.boxes.filter((b) => b.h > 0);
          const r = solid.find((b) => b.id === 'router')!;
          const at = `${JSON.stringify(router)} ${width} ${rooms ? 'two rooms' : ''}`;
          expect(r.x, at).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w, at).toBeLessThanOrEqual(topo.width);
          for (const b of solid)
            if (b !== r) expect(b.x + b.w <= r.x || r.x + r.w <= b.x || b.y + b.h <= r.y || r.y + r.h <= b.y, `${at} ${b.id}`).toBe(true); // prettier-ignore
        }
  });
});

describe('when it fails', () => {
  it('the guests are cut off, and the cluster goes on', () => {
    const c = withRouter(FIREWALL);
    c.network.addressing.dnsServer = c.network.addressing.gateway;
    expect(fail(c).verdict).toBe('outage');
    expect(say(c)).toMatch(
      /critical: The firewall is down: no internet, and nothing passes between Management, VMs/,
    );
    expect(say(c)).toMatch(/warning: The servers ask it for names too/);
    expect(say(c)).toMatch(/info: The cluster itself goes on/);
    expect(fail(c).lost.servers).toEqual([]);
    expect(box(c, { kind: 'router' })).toMatchObject({ failed: true, sub: 'failed' });
  });

  it('one of two hands over to the other', () => {
    const c = withRouter({ ...FIREWALL, pair: true });
    expect(fail(c).verdict).toBe('degraded');
    expect(box(c, { kind: 'router' })!.failed).toBeUndefined();
    expect(failoverTests(c, planNetwork(c)).map((s) => s.id)).toContain('validate.fail-firewall');
    // Alone there is nothing to try but the outage.
    const one = withRouter(FIREWALL);
    expect(failoverTests(one, planNetwork(one)).map((s) => s.id)).not.toContain('validate.fail-firewall'); // prettier-ignore
  });

  it('with its switch, its room or its server', () => {
    const sw = (c: ProjectConfig, index = 0) => say(c, { kind: 'switch', index });
    const one = withRouter(FIREWALL);
    expect(sw(one)).toContain('critical: The firewall is connected to Switch A');
    expect(sw(one, 1)).not.toContain('irewall');
    expect(box(one, { kind: 'switch', index: 0 })!.failed).toBe(true);
    const pair = withRouter({ ...FIREWALL, pair: true });
    expect(sw(pair, 1)).toContain('warning: The firewall on Switch B is out of reach');
    expect(box(pair, { kind: 'switch', index: 0 })!.failed).toBeUndefined();
    expect(sw(withRouter({ kind: 'switch' }))).toContain('info: The other switch goes on');

    const rooms = cleanConfig({ rooms: { ...splitRooms(2, 1), router: 'b' } });
    const site = (c: ProjectConfig, s: 0 | 1) => say(c, { kind: 'site', site: s });
    expect(site(withRouter(FIREWALL, rooms), 1)).toContain(
      'critical: The firewall stands in room B',
    );
    expect(site(withRouter(FIREWALL, rooms), 0)).not.toContain('irewall stands');
    expect(box(withRouter(FIREWALL, rooms), { kind: 'site', site: 1 })!.failed).toBe(true);
    expect(site(withRouter({ ...FIREWALL, pair: true }, rooms), 1)).toContain('other firewall takes over'); // prettier-ignore

    const vm = withRouter({ ...FIREWALL, place: 'vm' });
    expect(say(vm, { kind: 'server', node: 1 })).toContain('until HA has started it');
  });
});

describe('the checks', () => {
  it('weigh what is there', () => {
    expect(rules(withRouter(FIREWALL))).toEqual({ 'spof.single-router': 'warning' });
    expect(rules(withRouter({ kind: 'router' }))).toEqual({ 'spof.single-router': 'info' });
    expect(rules(withRouter({ ...FIREWALL, pair: true }))).toEqual({});
    expect(rules(withRouter({ ...FIREWALL, place: 'vm' }))).toEqual({ 'network.firewall-vm': 'warning' }); // prettier-ignore
    expect(rules(withRouter({ ...FIREWALL, place: 'vm', pair: true }))).toEqual({ 'network.firewall-vm': 'info' }); // prettier-ignore
    expect(rules(withRouter({ kind: 'switch' }))).toEqual({});
    const alone = cleanConfig({ cluster: { deployment: 'standalone', nodeCount: 1 } });
    expect(rules(withRouter({ ...FIREWALL, place: 'vm', pair: true }, alone))).toHaveProperty(['live.firewall-together']); // prettier-ignore
  });

  it('mark the box they are about', () => {
    const c = withRouter(FIREWALL);
    const { findings } = evaluate(c);
    const { signs } = findingSigns(findings, c, draw(c));
    expect(signs.map((x) => x.place)).toContainEqual({ on: 'box', id: 'router' });
  });

  it('look at the chosen VMs on the servers', () => {
    const look = (nodeB: string, onboot: boolean) => {
      const r = importCluster(fakeCluster() as never, createDefaultProject());
      if (!r.ok) throw new Error(r.error);
      const { config, servers } = r.project;
      const all = Object.values(servers).flatMap((f) => f.guests?.list ?? []);
      const ids = [...new Set(all.filter((g) => g.type === 'vm' && g.check).map((g) => g.id))].slice(0, 2); // prettier-ignore
      for (const g of all)
        if (ids.includes(g.id)) {
          const first = g.id === ids[0];
          Object.assign(g, { node: first ? 'pve1' : nodeB, running: true, check: { ...g.check!, onboot: first || onboot, ha: false } }); // prettier-ignore
        }
      for (const f of Object.values(servers)) if (f.setup) f.setup = { ...f.setup };
      const c = withRouter({ ...FIREWALL, place: 'vm', pair: true, guests: ids }, config);
      return evaluate(c, {}, undefined, 'en', servers).findings.filter((f) => f.ruleId.startsWith('live.firewall')); // prettier-ignore
    };
    expect(look('pve1', true).map((f) => f.title)).toEqual(['Both firewalls run on pve1']);
    const off = look('pve2', false);
    expect(off.map((f) => f.ruleId)).toEqual(['live.firewall-start']);
    expect(off[0]!.items).toHaveLength(1);
    expect(look('pve2', true)).toEqual([]);
  });

  it('names its devices', () => {
    const c = withRouter({ ...FIREWALL, pair: true });
    c.network.naming.devicePattern = 'x-{type}-##';
    expect(deviceNames(c).filter((d) => d.type === 'fw').map((d) => d.name)).toEqual(['x-fw-01', 'x-fw-02']); // prettier-ignore
  });
});
