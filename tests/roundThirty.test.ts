// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describedProject } from '../src/engine/asBuilt.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import { takeLiveValues } from '../src/engine/guestStatus.ts';
import { moveCommands, movedUnread } from '../src/engine/moves.ts';
import { buildReport, contextOf } from '../src/engine/report/build.ts';
import { openPoints } from '../src/engine/report/openPoints.ts';
import { MoveSchema } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';
import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan, changeOrder } from '../src/engine/changePlan.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { csvLine } from '../src/lib/csv.ts';
import { nameOfEdits } from '../src/lib/editFacts.ts';
import { paidAsSent, sentNow } from '../src/lib/ordered.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withSlowerPorts } from '../src/engine/slowerPorts.ts';
import { switchFaces, withItem } from '../src/engine/switchFaces.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

/** What the thirtieth round of testers found in networks, orders and changes. */

const START = '2027-01-01T10:00:00.000Z';
const store = (edit: (c: ProjectConfig) => void = () => undefined, runs = false) => {
  const p = createDefaultProject();
  edit(p.config);
  if (runs) p.config.meta.running = true;
  const s = createProjectStore(undefined, () => new Date(START));
  s.getState().loadProject(p);
  return s;
};

describe('networks', () => {
  const withNas = (fast: number, slow: number): ProjectConfig => {
    const c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
    c.storage.primary = 'shared-file';
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    const groups = [
      { count: slow, speed: '1G' as const, name: '' },
      { count: fast, speed: '10G' as const, name: '' },
    ];
    c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
    return c;
  };
  const homeless = (c: ProjectConfig) =>
    switchFaces(c, planNetwork(c)).flatMap((f) => f.homeless.map((k) => k.of));

  it('a NAS that finds no fast port takes a slower one that is free', () => {
    // Just as many fast ports as leave none for the NAS.
    const full = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => withNas(n, 24)).find((c) => homeless(c).length > 0 && homeless(c).every((x) => x === 'device')); // prettier-ignore
    expect(full).toBeDefined();
    const next = withSlowerPorts(full!)!;
    expect(next).not.toBeNull();
    expect(homeless(next)).toEqual([]);
    expect(evaluate(next).findings.some((f) => f.ruleId === 'network.switch-ports')).toBe(false);
  });

  it('a network that came with the open change follows its VLAN, one in use does not', () => {
    const s = store((c) => {
      c.network.stack = 'sdn';
      c.network.sdn.vnets = [{ id: 'vnet100', alias: 'VMs', tag: 100, subnet: '10.10.100.0/24', gateway: '' }] as never; // prettier-ignore
    }, true);
    s.getState().startChange('A network');
    s.getState().addVnet();
    const added = () => s.getState().config.network.sdn.vnets.at(-1)!;
    s.getState().updateVnet(1, { tag: 120 });
    expect(added()).toMatchObject({ id: 'vnet120', tag: 120, subnet: '10.10.120.0/24' });
    s.getState().updateVnet(0, { tag: 130 });
    expect(s.getState().config.network.sdn.vnets[0]!.id).toBe('vnet100');
  });

  it('never takes a subnet another network has', () => {
    const s = store((c) => {
      c.network.guestVlans = [{ vlan: 50, name: 'Cameras', subnet: '10.10.50.0/24' }];
      c.network.serverNets = [{ id: 'net1', name: 'Second NAS', vlan: 33, subnet: '10.10.60.0/24' }]; // prettier-ignore
    });
    s.getState().changeGuestVlan(50, { vlan: 60 });
    expect(s.getState().config.network.guestVlans![0]).toMatchObject({ vlan: 60, subnet: '10.10.50.0/24' }); // prettier-ignore
  });

  it('a device plugged in by hand and in no network is said', () => {
    const c = withNas(8, 24);
    const face = switchFaces(c, planNetwork(c))[0]!;
    const free = face.ports.find((p) => !p.cable)!;
    c.switchFaces = withItem(c.switchFaces, face, free.number).next;
    const hit = (x: ProjectConfig) => evaluate(x).findings.find((f) => f.ruleId === 'network.plugged-nowhere'); // prettier-ignore
    expect(hit(c)?.items).toHaveLength(1);
    const key = c.switchFaces.own![0]!.id;
    c.network.portVlans = { [key]: { untagged: 50, tagged: [] } };
    expect(hit(c)).toBeUndefined();
  });

  it('the step for the switches has the port plan of the target', () => {
    const before = withNas(8, 24);
    before.meta.running = true;
    before.network.stack = 'linux';
    const target = structuredClone(before);
    target.network.guestVlans = [{ vlan: 110, name: 'Office', subnet: '10.10.110.0/24' }];
    const plan = buildChangePlan(target, { name: 'x', startedAt: START, before });
    const step = plan.change.find((x) => x.id === 'change.vlans.switch-add')!;
    expect(step.files[0]!.code).toContain('110');
  });
});

describe('orders, names and undo', () => {
  const t = MESSAGES.en;
  const three = () => {
    const c = createDefaultConfig(new Date(0));
    c.cluster.nodeCount = 3;
    c.meta.running = true;
    return c;
  };
  it('a change is called after the server that goes or comes, and after nothing once all is taken back', () => {
    const before = three();
    const less = structuredClone(before);
    less.cluster.nodeCount = 2;
    const [, , third] = allNodes(before).map((n) => n.hostname);
    expect(nameOfEdits(before, less, t)).toBe(`Remove ${third}`);
    expect(nameOfEdits(less, before, t)).toBe(`Add ${third}`);
    less.cluster.compute.ramPerNodeGb = 512;
    expect(nameOfEdits(before, less, t)).toMatch(new RegExp(`^Remove ${third}, RAM per server`));
    expect(nameOfEdits(before, structuredClone(before), t)).toBe(t.projects.change.editsName);
    // Another document on the screen is no edit.
    const paper = structuredClone(before);
    paper.report.level = 'overview';
    expect(nameOfEdits(before, paper, t)).toBe(t.projects.change.editsName);
  });

  const history = (s: ReturnType<typeof store>, clock: { at: number }) =>
    createDesignHistory(s, () => 'storage', () => new Date(clock.at)); // prettier-ignore

  it('naming a change takes no edit out of the way back', () => {
    const s = store(undefined, true);
    const clock = { at: 1000 };
    s.getState().startChange('From edits', { fromEdits: true, named: 'edits' });
    const h = history(s, clock);
    s.getState().updateCeph({ replicas: 2 });
    clock.at += 5000;
    s.getState().updateCompute({ ramPerNodeGb: 512 });
    expect(h.view().count).toBe(2);
    clock.at += 5000;
    s.getState().nameChange('My name');
    s.getState().setWait('2027-02-01', 'The disks');
    expect(h.view().count).toBe(2);
  });

  it('emptying a field and typing into it later is one edit', () => {
    const s = store();
    const clock = { at: 1000 };
    s.getState().updateCompute({ ramPerNodeGb: 256 });
    const h = history(s, clock);
    clock.at += 5000;
    s.getState().updateCompute({ ramPerNodeGb: null as never });
    clock.at += 9000;
    s.getState().updateCompute({ ramPerNodeGb: 512 });
    expect(h.view().count).toBe(1);
    h.undo();
    expect(s.getState().config.cluster.compute.ramPerNodeGb).toBe(256);
  });

  it('what is ordered keeps its price, and larger disks are not ordered as the model of today', () => {
    const line = { id: 'servers', group: 'servers', count: 1, item: 'Server', reason: '', there: false } as const; // prettier-ignore
    const sent = sentNow([{ ...line, paid: 'servers#1' }]);
    const now = { ...line, paid: 'servers#2' };
    expect(paidAsSent([now], sent, { 'servers#1': 4850 })[0]!.paid).toBe('servers#1');
    expect(paidAsSent([now], sent, { 'servers#1': 4850, 'servers#2': 5000 })[0]!.paid).toBe('servers#2'); // prettier-ignore
    const before = three();
    before.storage.primary = 'ceph';
    const target = structuredClone(before);
    target.storage.ceph.osdSizeTb *= 2;
    const was = changeOrder(before, { ...structuredClone(before), cluster: { ...before.cluster, nodeCount: 4 } }).find((l) => l.id.startsWith('osd-'))!; // prettier-ignore
    const named = (c: ProjectConfig) => ({ ...c, order: { ...c.order, models: { [was.id]: 'MODEL-OF-TODAY' } } }); // prettier-ignore
    const order = changeOrder(named(before), named(target)).filter((l) => l.id.startsWith('osd-'));
    expect(order.length).toBeGreaterThan(0);
    expect(order.some((l) => l.model === 'MODEL-OF-TODAY')).toBe(false);
  });

  it('a Windows licence nobody has bought is to be ordered', () => {
    const c = three();
    c.windows = { ...c.windows, vms: 4 };
    c.cluster.compute.coresPerSocket = 16;
    const of = (x: ProjectConfig) => billOfMaterials(x, planNetwork(x)).find((l) => l.id === 'windows-cores')!; // prettier-ignore
    expect(of(c).there).toBe(false);
    expect(changeOrder(c, c).some((l) => l.id === 'windows-cores')).toBe(true);
    const owned = { ...c, order: { ...c.order, there: { 'windows-cores': true } } };
    expect(changeOrder(owned, owned).some((l) => l.id === 'windows-cores')).toBe(false);
  });

  it('a telephone number in a table is no formula', () => {
    expect(csvLine(['+41 31 000 00 00', '=1+1', '+1+cmd'])).toBe("+41 31 000 00 00,'=1+1,'+1+cmd");
  });

  it('the plan on paper names the dangers of its target', () => {
    const s = store((c) => {
      c.storage.primary = 'ceph';
      c.cluster.nodeCount = 3;
    }, true);
    s.getState().startChange('Fewer');
    s.getState().updateCluster({ nodeCount: 2 });
    const files = exportFiles(pickProjectData(s.getState()));
    const plan = files.find((f) => f.path.endsWith('/change/change-plan.md'))!;
    expect(String(plan.data)).toContain(MESSAGES.en.projects.change.riskier);
  });
});

describe('guests and papers', () => {
  const grown = () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const p = structuredClone(r.project);
    p.config.meta.running = true;
    return p;
  };
  const NOW = Date.parse('2027-01-02T10:00:00Z');

  it('“Take over its values” takes the network and high availability too', () => {
    const p = grown();
    const live = structuredClone(Object.values(p.servers)[0]!.guests.list![0]!);
    const networks = guestNetworks(p.config, planNetwork(p.config));
    const mine = p.guests.find((g) => g.id === live.id)!;
    live.check = { ...live.check!, ha: !mine.ha, nets: [{ bridge: 'vmbr9', tag: 77 }] };
    const taken = takeLiveValues(mine, live, networks);
    expect(taken).toMatchObject({ ha: !mine.ha, network: 'vmbr9 VLAN 77' });
    // One that is in the design gets its name there, and one that says the same stays as it is.
    const known = networks.find((n) => n.tag !== null) ?? networks[0]!;
    live.check.nets = [{ bridge: known.bridge, tag: known.tag }];
    expect(takeLiveValues({ ...mine, network: '' }, live, networks).network).toBe(known.id);
    expect(takeLiveValues({ ...mine, network: known.id }, live, networks).network).toBe(known.id);
  });

  it('a VM that moved here since the read is named where it is missing', () => {
    const p = grown();
    const vm = (x: object) => MoveSchema.parse({ id: 'm1', name: 'erp', disks: [40], ...x });
    const moves = [vm({ state: 'moved', vmid: 900 }), vm({ id: 'm2', name: 'dc', dc: true, state: 'moved' }), vm({ id: 'm3', name: 'later' })]; // prettier-ignore
    expect(movedUnread(moves, new Set([101]))).toEqual(['erp']);
    expect(movedUnread(moves, new Set([900]))).toEqual([]);
    const sheet = (x: typeof p) => JSON.stringify(buildReport({ ...x, config: { ...x.config, report: { ...x.config.report, level: 'emergency' } } }, { now: new Date(NOW) }).report.chapters); // prettier-ignore
    expect(sheet({ ...p, moves })).toContain(MESSAGES.en.engine.report.emergency.cases.movedSince('erp')); // prettier-ignore
    expect(sheet(p)).not.toContain('since the servers were read');
  });

  it('a VM that hangs is switched off hard on its way back', () => {
    const c = createDefaultConfig(new Date(0));
    const m = MoveSchema.parse({ id: 'm1', name: 'old', disks: [40], vmid: 113, mac: '00:11:22:33:44:55', keepMac: true }); // prettier-ignore
    const made = moveCommands(m, c, planNetwork(c));
    expect(made.back).toContain('qm shutdown 113 --timeout 120 || qm stop 113');
    expect(made.make.map((x) => x.text).join()).toContain('virtio=00:11:22:33:44:55');
  });

  it('whoever takes a cluster over is told that high availability is off', () => {
    const p = grown();
    const open = (ha: boolean) => {
      const config = { ...p.config, cluster: { ...p.config.cluster, haRequired: ha } };
      return openPoints(contextOf(describedProject({ ...p, config }), 'en', NOW), NOW).some((x) => x.key === 'missing:ha-off' || x.key === 'warning:cluster.ha-off'); // prettier-ignore
    };
    expect([open(true), open(false)]).toEqual([false, true]);
  });

  it('what was done at a maintenance stands among the changes, without a name', () => {
    const p = grown();
    p.taskLog = [{ task: 'maintenance', title: 'The maintenance of pve3 is finished', day: '2027-01-01', at: '2027-01-01T20:00:00.000Z', who: 'Somebody Secret', result: 'ok', note: 'RAM from 256 to 384 GB' }] as never; // prettier-ignore
    const full = buildReport({ ...p, config: { ...p.config, report: { ...p.config.report, level: 'full' } } }, { now: new Date(NOW) }).report.chapters; // prettier-ignore
    const changes = JSON.stringify(full.find((c) => c.id === 'history'));
    expect(changes).toContain('RAM from 256 to 384 GB');
    expect(changes).not.toContain('Somebody Secret');
  });
});
