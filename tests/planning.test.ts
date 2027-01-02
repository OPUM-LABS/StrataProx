// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { backupSize } from '../src/engine/backupSize.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { budget, money } from '../src/engine/budget.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { openItems } from '../src/engine/openItems.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { roomLinkGap, roomLinks } from '../src/engine/roomLinks.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { simulateSwitchFailure, switchCabling } from '../src/engine/switchFailure.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { cableTables, cableTablesText } from '../src/engine/cableTable.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { searchEntries } from '../src/engine/search.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { withPrice } from '../src/model/order.ts';
import { ONE_ROOM, splitRooms } from '../src/model/rooms.ts';
import { isTwoSites } from '../src/model/derive.ts';
import { ProjectConfigSchema, RouterSchema, type ProjectConfig } from '../src/model/schema.ts';
import { SAMPLES } from '../src/model/samples.ts';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(new Date(0)).config;
const rules = (c: ProjectConfig) => new Map(evaluate(c).findings.map((f) => [f.ruleId, f]));
const oneGig = (c: ProjectConfig) => {
  const nic = planNetwork(c).links.find((l) => l.members.length === 1 && l.members[0]!.speed === '1G'); // prettier-ignore
  return { link: nic!.name, ref: nic!.members[0]!.ref };
};

describe('a switch per port', () => {
  const start = () => {
    const c = sample('ceph-3-node');
    c.network.oob.placement = 'separate';
    return c;
  };

  it('sends a slow port to the management switch, and only a slow one', () => {
    const c = start();
    const { link, ref } = oneGig(c);
    const before = switchPortPlan(c, planNetwork(c));
    c.network.portSwitch = { [ref]: 'oob' };
    const plan = planNetwork(c);
    expect(switchCabling(c, plan)[link]).toEqual([2]);
    const after = switchPortPlan(c, plan);
    expect(after.management.map((r) => r.node)).toEqual([1, 2, 3]);
    const total = (p: typeof after) => p.switches.reduce((n, s) => n + s.rows.length, 0);
    expect(total(after)).toBe(total(before) - 3);
    // With the BMCs and the management ports of the switches that are there anyway.
    expect(
      cableTablesText(cableTables(c, plan), MESSAGES.en.engine.checklist['prep.switches'].ports),
    ).toMatch(/# Switch C: \d+ ports \(\d+× 1 GbE\)/);
    // The cables are still ordered, and it is drawn there.
    const cables = (x: ProjectConfig) =>
      cableRuns(x, planNetwork(x)).reduce((n, r) => n + (r.use === 'server' ? r.count : 0), 0);
    expect(cables(c)).toBe(cables(start()));
    const oob = switchFaces(c, plan).find((f) => f.id === 'oob')!;
    expect(oob.cables.filter((x) => x.of === 'server')).toHaveLength(3);
    // Neither of the two switches takes it down.
    for (const failed of [0, 1])
      expect(simulateSwitchFailure(c, plan, failed).links[link]).toBe('up');

    // Without such a switch the choice counts for nothing.
    c.network.oob.placement = 'shared';
    expect(switchCabling(c, planNetwork(c))[link]![0]).toBeLessThan(2);
  });

  it('lets the user pick A or B, and warns when both Corosync links end on one', () => {
    const c = start();
    const plan = planNetwork(c);
    const singles = plan.links.filter((l) => l.members.length === 1 && !l.purposes.includes('unused')); // prettier-ignore
    expect(rules(c).has('spof.single-uplink')).toBe(false);
    c.network.portSwitch = Object.fromEntries(singles.map((l) => [l.members[0]!.ref, 'b' as const])); // prettier-ignore
    for (const l of singles) expect(switchCabling(c, plan)[l.name]).toEqual([1]);
    expect(ProjectConfigSchema.parse(c).network.portSwitch).toEqual(c.network.portSwitch);
  });

  it('says when an RJ45 cable is in a port for modules', () => {
    const c = start();
    c.switchFaces = {
      faces: {
        '0': { groups: [{ count: 48, speed: '25G', name: '' }] },
        '1': { groups: [{ count: 48, speed: '25G', name: '' }] },
      },
    };
    const found = rules(c).get('network.plug-fits')!;
    // The modules are on the order list: something to know, and no mistake.
    expect(found.severity).toBe('info');
    expect(found.items?.[0]?.name).toMatch(/^pve1 /);
    c.network.portSwitch = Object.fromEntries(
      planNetwork(c)
        .nics.filter((n) => n.speed === '1G')
        .map((n) => [n.ref, 'oob' as const]),
    );
    expect(rules(c).has('network.plug-fits')).toBe(false);
  });
});

describe('one firewall at two switches', () => {
  it('is an outage on one, says so in the design, and is solved with a second cable', () => {
    const c = sample('ceph-3-node');
    c.network.router = RouterSchema.parse({ kind: 'firewall' });
    const plan = planNetwork(c);
    expect(simulateSwitchFailure(c, plan, 0).verdict).toBe('outage');
    expect(rules(c).get('spof.router-one-switch')?.severity).toBe('warning');
    c.network.router.bothSwitches = true;
    expect(simulateSwitchFailure(c, plan, 0).verdict).not.toBe('outage');
    expect(simulateSwitchFailure(c, plan, 1).verdict).not.toBe('outage');
    expect(rules(c).has('spof.router-one-switch')).toBe(false);
    const at = switchPortPlan(c, plan).switches.map((s) => s.others.map((r) => r.port));
    expect(at).toEqual([['LAN 1'], ['LAN 2']]);
    expect(cableRuns(c, plan).find((r) => r.device === 'router')?.count).toBe(2);
  });

  it('names the reason in the document, not only the outage', () => {
    const c = sample('ceph-3-node');
    c.network.router = RouterSchema.parse({ kind: 'firewall' });
    c.report.level = 'overview';
    const text = reportMarkdown(
      buildReport({ config: c, riskAcceptances: [], checklistState: {} } as never).report,
    );
    expect(text).toContain('The firewall is connected to Switch A');
  });
});

describe('between two rooms', () => {
  const two = () => {
    const c = sample('ceph-3-node');
    c.rooms = { ...c.rooms, ...splitRooms(c) };
    return c;
  };

  it('counts what goes from one to the other', () => {
    expect(roomLinks(sample('ceph-3-node'), planNetwork(sample('ceph-3-node')))).toBeNull();
    const c = two();
    expect(c.rooms.servers).toEqual(['a', 'a', 'b']);
    const plan = planNetwork(c);
    const links = roomLinks(c, plan)!;
    // Each server reaches the switch of the other room with half of its cables.
    const ports = switchPortPlan(c, plan).switches;
    const crossing = ports[1]!.rows.filter((r) => r.node < 3).length + ports[0]!.rows.filter((r) => r.node === 3).length; // prettier-ignore
    const servers = links.lines.filter((l) => l.use === 'server');
    expect(servers.reduce((n, l) => n + l.count, 0)).toBe(crossing);
    expect(links.lines.some((l) => l.use === 'peer')).toBe(true);
    expect(links.fibres).toBeGreaterThan(0);
    c.rooms = { ...c.rooms, ...ONE_ROOM };
    expect(isTwoSites(c)).toBe(false);
  });

  it('asks what is there, before anything is ordered', () => {
    const c = two();
    const asked = () => openItems(c, [], 0).some((i) => i.kind === 'missing' && i.id === 'roomLink'); // prettier-ignore
    const line = () => billOfMaterials(c, planNetwork(c)).find((l) => l.id === 'room-link');
    const gap = () => roomLinkGap(c, roomLinks(c, planNetwork(c)));
    expect(asked()).toBe(true);
    expect(line()?.open).toEqual({ step: 'rooms', field: 'rooms.between' });
    c.rooms.between = { way: 'fibre', fibres: 2 };
    expect(asked()).toBe(false);
    expect(gap()).toBe('fibres');
    expect(rules(c).get('rooms.between')?.severity).toBe('critical');
    c.rooms.between = { way: 'fibre', fibres: 500 };
    expect(gap()).toBe('copper');
    c.rooms.between = { way: 'direct', fibres: 0 };
    expect(gap()).toBeNull();
    expect(line()).toBeUndefined();
  });

  it('names ZFS replication as a way out for Ceph', () => {
    expect(rules(two()).get('storage.sites-ceph')?.detail).toContain('ZFS replication');
  });
});

describe('sizes and prices', () => {
  it('says what is usual beside what is possible', () => {
    const c = sample('ceph-3-node');
    c.backup.dataTb = 16;
    const s = backupSize(c)!;
    expect(s.usualTb).toBeLessThan(s.diskTb);
    // Never less than the data itself, compressed.
    expect(s.usualTb).toBeGreaterThan(16 * 0.7);
  });

  it('adds up what was entered, and says what is missing', () => {
    let c = sample('ceph-3-node');
    Object.assign(c.backup, { repository: 'enterprise', subscription: 'basic' });
    const of = () => budget(c, billOfMaterials(c, planNetwork(c), 'en', { prices: false }));
    expect(of()).toMatchObject({ onceTotal: 0, currency: 'EUR', listEuro: 0 });
    expect(of().perYear).toBeGreaterThan(0);
    const all = of().missing.length;
    c = withPrice(c, 'servers', 9000);
    expect(of().onceTotal).toBe(27_000);
    // Bought with everything in them: their parts need no price.
    expect(of().missing.length).toBeLessThan(all - 3);
    c.order!.currency = 'CHF';
    expect(of()).toMatchObject({ perYear: 0 });
    expect(of().listEuro).toBeGreaterThan(0);
    c = withPrice(c, 'pve-subscription', 400);
    expect(of().perYear).toBeGreaterThan(0);
    expect(withPrice(c, 'servers', null).order?.prices).not.toHaveProperty('servers');
    expect(money(27_000, 'CHF', 'de')).toMatch(/27.000.CHF/);
  });

  it('puts what, why and how much on one page', () => {
    const c = withPrice(sample('ceph-3-node'), 'servers', 9000);
    c.report.level = 'page';
    for (const locale of ['en', 'de'] as const) {
      const { report } = buildReport(
        { config: c, riskAcceptances: [], checklistState: {} } as never,
        { locale },
      );
      expect(report.chapters.map((x) => x.id)).toEqual(['pageWhat', 'pageBrings', 'pageCost', 'pageNext']); // prettier-ignore
      const text = reportMarkdown(report);
      expect(text).toMatch(/27[.,]000/);
      expect(text.split('\n').length).toBeLessThan(60);
      expect(text).not.toMatch(/undefined|NaN|vmbr|Corosync/);
    }
  });
});

describe('the move from another platform', () => {
  it('is found and read on the page of the move as long as there is no cluster', () => {
    const c = sample('ceph-3-node');
    c.migration.source = 'vmware';
    const plan = buildDeploymentPlan(c, planNetwork(c));
    const has = (built: boolean) => ({ service: false, deploy: false, admin: false, built });
    const at = (built: boolean) =>
      searchEntries(c, [], plan, 'en', has(built)).find((e) => e.id.startsWith('plan-migrate.'))!
        .target;
    expect(at(false)).toMatchObject({ hash: '#/moves' });
    expect(at(true)).toMatchObject({ hash: '#/tasks' });
  });
});
