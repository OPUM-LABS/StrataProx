// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { rackPlan } from '../src/engine/rackPlan.ts';
import { routerFound, tellsMore } from '../src/engine/routerFound.ts';
import { allRows, overfullSwitches, switchPortPlan } from '../src/engine/switchPortPlan.ts'; // prettier-ignore
import { cableTables, cableTablesCsv, cableTablesText } from '../src/engine/cableTable.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withDeviceCable } from '../src/model/order.ts';
import { RouterSchema, type Device, type HandDevice, type ProjectConfig, type RouterConfig } from '../src/model/schema.ts'; // prettier-ignore
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig, splitRooms } from './helpers.ts';

const withRouter = (router: Partial<RouterConfig>, c = cleanConfig()): ProjectConfig => {
  c.network.router = RouterSchema.parse({ kind: 'firewall', ...router });
  return c;
};
const portsOf = (c: ProjectConfig) => switchPortPlan(c, planNetwork(c));
const others = (c: ProjectConfig) => portsOf(c).switches.map((s) => s.others.map((r) => r.host));
const line = (c: ProjectConfig, id: string) => billOfMaterials(c, planNetwork(c)).find((l) => l.id === id); // prettier-ignore
const cable = (c: ProjectConfig) => cableRuns(c, planNetwork(c)).find((r) => r.device === 'router');
const inRacks = (c: ProjectConfig) => {
  c.racks = { use: 'new' };
  return rackPlan(c)!.racks.flatMap((r) => r.devices.filter((d) => d.key.startsWith('router')).map((d) => `${d.key} ${r.room}`)); // prettier-ignore
};
const texts = MESSAGES.en.engine.checklist['prep.switches'].ports;

describe('the ports of a firewall', () => {
  it('carry every network it connects, on its switch', () => {
    const c = withRouter({});
    const [a, b] = portsOf(c).switches;
    expect(a!.others).toEqual([expect.objectContaining({ host: 'Firewall', port: 'LAN', node: 0, speed: '10G', untagged: 'native', tagged: [100] })]); // prettier-ignore
    expect([a!.total - b!.total, b!.others]).toEqual([1, []]);
    // Those of the servers are as before.
    const plain = portsOf(cleanConfig()).switches[0]!;
    expect(a!.rows).toEqual(plain.rows);
    expect(cableTablesText(cableTables(c, planNetwork(c)), texts)).toMatch(
      /Firewall +LAN .*10 GbE.* +no number.* +100/,
    );
    expect(cableTablesCsv(cableTables(c, planNetwork(c)), texts.columns, texts.native)).toContain(
      'Firewall LAN',
    );
    // A network that goes another way is not on its port, nor is one inside a tunnel.
    expect(others(withRouter({ routes: { 'vnet:vnet100': 'switch' } })).flat()).toHaveLength(1);
    expect(portsOf(withRouter({ routes: { 'vnet:vnet100': 'switch' } })).switches[0]!.others[0]!.tagged).toEqual([]); // prettier-ignore
    const tunnel = withRouter({});
    tunnel.network.sdn.zoneType = 'vxlan';
    expect(portsOf(tunnel).switches[0]!.others[0]!.tagged).toEqual([]);
  });

  it('of a pair are on both switches; a VM and a switch have none', () => {
    expect(others(withRouter({ pair: true }))).toEqual([['Firewall 1'], ['Firewall 2']]);
    const one = withRouter({ pair: true }, cleanConfig({ network: { switch: { redundantSwitches: false } } })); // prettier-ignore
    expect(others(one)).toEqual([['Firewall 1', 'Firewall 2']]);
    for (const r of [{ place: 'vm' }, { kind: 'switch' }] as const)
      expect(others(withRouter(r)).flat()).toEqual([]);
  });

  it('count for whether the switch has enough', () => {
    const c = withRouter({});
    c.network.switch.portsPerSwitch = portsOf(cleanConfig()).switches[0]!.total;
    expect(overfullSwitches(portsOf(c)).map((s) => s.letter)).toEqual(['A']);
    expect(allRows(portsOf(c).switches[0]!)).toHaveLength(c.network.switch.portsPerSwitch + 1);
  });

  it('get a new network when one is added to the running cluster', () => {
    const before = withRouter({});
    const after = structuredClone(before);
    after.network.sdn.vnets.push({ ...after.network.sdn.vnets[0]!, id: 'vnet200', tag: 200 });
    const text = JSON.stringify(
      buildChangePlan(after, { name: 'x', startedAt: '2026-12-24T10:00:00Z', before }),
    );
    expect(text).toMatch(/Firewall[^"]*200|200[^"]*Firewall/);
  });
});

describe('cables, racks and the order', () => {
  it('have it as often as it is there', () => {
    expect(cable(withRouter({}))).toMatchObject({ count: 1, speed: '10G' });
    expect(cable(withRouter({ pair: true }))!.count).toBe(2);
    expect(cable(withRouter({ kind: 'router' }))).toMatchObject({ count: 1, speed: '1G' });
    expect(cable(withRouter({ place: 'vm' }))).toBeUndefined();
    const slow = withDeviceCable(withRouter({}), 'router', { speed: '2.5G' });
    expect(cable(slow)!.speed).toBe('2.5G');
    expect(portsOf(slow).switches[0]!.others[0]!.speed).toBe('2.5G');
  });

  it('do not order the router of the internet line, or a VM', () => {
    expect(line(withRouter({}), 'firewall')).toMatchObject({ count: 1, item: expect.stringContaining('10 GbE') }); // prettier-ignore
    expect(line(withRouter({ pair: true }), 'firewall')).toMatchObject({ count: 2, reason: expect.stringContaining('same model') }); // prettier-ignore
    for (const r of [{ kind: 'router' }, { place: 'vm' }, { kind: 'switch' }] as const)
      expect(line(withRouter(r), 'firewall'), JSON.stringify(r)).toBeUndefined();
  });

  it('put it into its room, a pair into both', () => {
    expect(inRacks(withRouter({}))).toEqual(['router a']);
    expect(inRacks(withRouter({ kind: 'router' }))).toEqual([]);
    const two = () => cleanConfig({ rooms: { ...splitRooms(2, 1), router: 'b' } });
    expect(inRacks(withRouter({}, two()))).toEqual(['router b']);
    expect(inRacks(withRouter({ pair: true }, two())).sort()).toEqual(['router b', 'router-2 a']);
    // Its power supplies count for the power strips.
    const feeds = (c: ProjectConfig) => ((c.racks = { use: 'new' }), line(c, 'power-cable')!.count);
    expect(feeds(withRouter({})) - feeds(cleanConfig())).toBe(2);
  });
});

describe('a firewall StrataProx knows', () => {
  const project = (names: Record<number, string>, gatewayOn?: number) => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { config, servers } = r.project;
    for (const f of Object.values(servers))
      for (const g of f.guests?.list ?? []) {
        if (names[g.id]) Object.assign(g, { name: names[g.id], type: 'vm' });
        if (g.id === gatewayOn) g.check = { ...g.check!, addresses: [`${config.network.addressing.gateway}/24`] }; // prettier-ignore
      }
    return { config, servers };
  };
  const find = (names: Record<number, string>, on?: number) => {
    const { config, servers } = project(names, on);
    return routerFound(config, servers);
  };

  it('is the VM with the address of the gateway, or one that is called so', () => {
    expect(find({})).toBeNull();
    expect(find({ 101: 'web2' }, 101)).toMatchObject({ by: 'address', router: { place: 'vm', guests: [101] } }); // prettier-ignore
    expect(find({ 101: 'OPNsense' })).toMatchObject({ by: 'name', names: ['OPNsense (101)'], router: { pair: false } }); // prettier-ignore
    expect(find({ 100: 'fw1', 101: 'fw2' })).toMatchObject({ router: { pair: true, guests: [100, 101] } }); // prettier-ignore
    for (const name of ['fwupd-test', 'software', 'newfwd']) expect(find({ 101: name }), name).toBeNull(); // prettier-ignore
  });

  it('is a connected device, or one somebody looks after', () => {
    const { config, servers } = project({});
    const id = '0123456789abcdef';
    const hand = { name: 'edge', maker: 'fortinet' } as HandDevice;
    const known = new Map([[id, 'opnsense.example']]);
    expect(routerFound(config, servers, [{ connection: id }], known)).toMatchObject({ by: 'device', connection: id, router: { place: 'device' } }); // prettier-ignore
    // A NAS is not.
    expect(routerFound(config, servers, [{ connection: id }])).toBeNull();
    expect(routerFound(config, servers, [{ hand }] as Device[])).toMatchObject({ names: ['edge'] });
    expect(routerFound(config, servers, [{ hand: { ...hand, maker: 'cisco' } }] as Device[])).toBeNull(); // prettier-ignore
  });

  it('is suggested only as long as it says something new', () => {
    const found = find({ 101: 'opnsense' })!;
    expect(tellsMore(undefined, found)).toBe(true);
    expect(tellsMore(RouterSchema.parse({ kind: 'firewall', place: 'vm' }), found)).toBe(true);
    expect(tellsMore(found.router, found)).toBe(false);
    expect(tellsMore(RouterSchema.parse({ kind: 'firewall' }), found)).toBe(false);
    expect(tellsMore(RouterSchema.parse({ kind: 'switch' }), found)).toBe(false);
  });
});
