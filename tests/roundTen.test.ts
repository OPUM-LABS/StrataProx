// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { meshEnds, NO_PORT, planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { withOwnPorts, withOwnRow } from '../src/engine/ownPorts.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { renderPbsScript } from '../src/engine/pbsScript.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import {
  withMaintenance,
  withOneMore,
  withoutSwitch,
  withSwitchCount,
} from '../src/model/switchEdit.ts';
import { allSwitches, letterOf, switchKey } from '../src/model/switches.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { addressList, planDevices } from '../src/engine/addressPlan.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { withAutoPorts } from '../src/engine/portPlan.ts';
import { planVlans } from '../src/engine/portVlans.ts';
import { storageSwitches, switchCabling } from '../src/engine/switchFailure.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import type { Guest } from '../src/model/guests.ts';
import { withDeviceName } from '../src/model/naming.ts';
import { roomsUsed } from '../src/model/rooms.ts';
import { cephCapacity, describeHosts } from '../src/engine/cephCapacity.ts';
import { guestMoves } from '../src/engine/changeNames.ts';
import { interruptionOf } from '../src/engine/changePlan.ts';
import { isWork } from '../src/lib/inUse.ts';
import type { LiveGuest } from '../src/model/serverFacts.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { networkRows } from '../src/engine/networks.ts';
import { simulateFailure, type FailureScenario } from '../src/engine/failures.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { boughtCables } from '../src/engine/orderCables.ts';
import { rackPlan } from '../src/engine/rackPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectConfig, type ProjectData } from '../src/model/schema.ts';
import { withNewStorage, withoutStorage } from '../src/model/storageEdit.ts';
import { withNewUps, withoutUps } from '../src/model/ups.ts';

/** What five testers and a stress run found in the whole Design (2026-12-29). */

const project = (edit: (c: ProjectConfig) => void = () => {}): ProjectData => {
  const p = createDefaultProject();
  p.config.cluster.nodeCount = 3;
  p.config.storage.primary = 'ceph';
  p.config.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 4, speed: '25G' },
  ];
  p.config.backup.solution = 'pbs';
  edit(p.config);
  return p;
};
const config = (edit?: (c: ProjectConfig) => void) => project(edit).config;
const rules = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);
const document = (c: ProjectConfig) => exportMarkdown({ ...createDefaultProject(), config: c });

describe('no page goes empty', () => {
  it('draws the copy of a storage at another place, and says of which', () => {
    for (const offsite of ['external', 'building'] as const) {
      const c = withNewStorage(
        config((x) => {
          x.backup.solution = 'none';
          x.backup.offsiteCopy = true;
          x.rooms.offsite = offsite;
        }),
        'shared-file',
      );
      const nas = c.storage.extra[0]!;
      c.backup.jobs = [
        { schedule: '21:00', storage: nas.id, all: true, guests: [], pool: '', node: '', retention: null }, // prettier-ignore
      ];
      const box = buildTopology(c).boxes.find((b) => b.id === 'offsite')!;
      expect(box.sub).toContain(nas.id);
      expect(
        buildTopology(c, planNetwork(c), 'en', { width: 1400 }).edges.some(
          (e) => e.id === 'offsite-sync',
        ),
      ).toBe(false);
      expect(document(c).length).toBeGreaterThan(1000);
    }
  });

  it('writes the document with a UPS in a room where nothing stands any more', () => {
    const two = config((c) => {
      c.rooms.names[1] = 'Room B';
      c.rooms.servers = ['a', 'a', 'b'];
    });
    const c = structuredClone(withNewUps(two, 'b'));
    c.rooms.servers = ['a', 'a', 'a'];
    expect(document(c).length).toBeGreaterThan(1000);
  });

  it('reads a field at once: an edit may first wait for an answer', () => {
    const files = readdirSync('src/components', { recursive: true, encoding: 'utf8' });
    const late = files
      .filter((f) => f.endsWith('.tsx'))
      .filter((f) =>
        /\(c\) =>[^;]{0,200}?e\.(?:currentT|t)arget\./.test(
          readFileSync(join('src/components', f), 'utf8'),
        ),
      );
    expect(late).toEqual([]);
  });
});

describe('a mesh with servers that have other ports', () => {
  const mesh = (count: number, speed: '1G' | '25G' = '25G') => {
    const c = config((x) => {
      x.storage.storageTopology = 'full-mesh';
    });
    return withOwnRow(withOwnPorts(c, 3), [3], 1, { count, speed });
  };

  it('names the ports the server has', () => {
    const c = mesh(2);
    const plan = planNetwork(c);
    const mine = planForNode(c, 3, plan).mesh!.ports;
    const at = plan.mesh!.cabling.filter((x) => x.b.node === 3).map((x) => x.b.port);
    expect(at).toEqual(mine);
    expect(at).toEqual(['nic2', 'nic3']);
    expect(rules(c)).not.toContain('mesh.unlike-ports');
  });

  it('says so when none is left, and still writes everything', () => {
    const c = withOwnRow(mesh(2), [3], 0, { count: 1 });
    c.network.nodePorts!['3']!.nicGroups = [{ count: 2, speed: '25G' }];
    const plan = planNetwork(c);
    expect(plan.mesh!.cabling.filter((x) => x.b.node === 3).map((x) => x.b.port)).toEqual([
      NO_PORT,
      NO_PORT,
    ]);
    expect(meshEnds(c, plan).filter((x) => !x.b)).toHaveLength(2);
    const hit = evaluate(c).findings.find((f) => f.ruleId === 'mesh.port-count')!;
    expect(hit.detail).toContain('pve3');
    expect(document(c).length).toBeGreaterThan(1000);
    expect(cableRuns(c, plan).filter((r) => r.use === 'mesh')).toMatchObject([{ count: 1 }]);
  });

  it('notices a cable that does not go in at both ends', () => {
    const c = mesh(2, '1G');
    expect(rules(c)).toContain('mesh.unlike-ports');
  });
});

const running = (): ProjectData =>
  project((c) => {
    c.meta.running = true;
    c.meta.unread = [];
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    c.backup.pbsStorage = 'pbs-main';
    c.backup.pbsAddress = '10.10.10.50';
  });

const pbsCode = (c: ProjectConfig) => renderPbsScript(c, planNetwork(c))!.code;

describe('on real servers', () => {
  it('never gives a server the same address on two ports', () => {
    const c = running().config;
    c.storage.primary = 'shared-file';
    const { vlans } = c.network.addressing;
    vlans.storage = { ...vlans.management };
    const plan = planNetwork(c);
    const file = renderInterfaces(c, plan, allNodes(c)[0]!);
    const found = [...file.matchAll(/address (\S+)/g)].map((m) => m[1]);
    expect(new Set(found).size).toBe(found.length);
    const at = (role: string) => plan.assignments.find((a) => a.role === role)!.link;
    expect(at('storage')).toBe(at('management'));
    expect(networkRows(c, plan).find((r) => r.role === 'storage')).toMatchObject({ kind: 'shared', with: 'management', because: 'chosen' }); // prettier-ignore
  });

  it('takes the gateway, the devices and the firewall along to a new management subnet', () => {
    const store = createProjectStore(undefined);
    const c = config((x) => {
      x.cluster.qdevice = 'available';
      x.cluster.qdeviceAddress = '10.10.10.6';
      x.backup.pbsAddress = '10.10.10.50';
      x.security.adminSources = ['10.10.10.0/24', '10.20.30.0/24'];
      x.security.sourceNames = { '10.10.10.0/24': 'Management' };
    });
    store.getState().loadProject({ ...createDefaultProject(), config: c });
    store.getState().updateVlan('management', { subnet: '10.20.40.0/24' });
    const now = store.getState().config;
    expect(now.network.addressing.gateway).toBe('10.20.40.1');
    expect(now.cluster.qdeviceAddress).toBe('10.20.40.6');
    expect(now.backup.pbsAddress).toBe('10.20.40.50');
    expect(now.security.adminSources).toEqual(['10.20.40.0/24', '10.20.30.0/24']);
    expect(now.security.sourceNames).toEqual({ '10.20.40.0/24': 'Management' });
    expect(rules(now)).not.toContain('network.subnets');
  });

  it('leaves the addresses for remote maintenance with their devices', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(project((c) => { c.backup.solution = 'pbs'; })); // prettier-ignore
    const at = () =>
      Object.fromEntries(oobPlan(store.getState().config).ports.map((p) => [p.id, p.address]));
    const before = at();
    const plain = store.getState().config;
    store.getState().changeStorages((c) => withNewStorage(c, 'shared-file'));
    expect(at()).toMatchObject(before);
    store.getState().changeStorages((c) => ({ ...c, storage: { ...c.storage, extra: [] } }));
    // Nothing is left behind.
    expect(store.getState().config.network.oob).toEqual(plain.network.oob);
  });

  it('lets a switch keep its letter and its address when another one goes', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(project());
    store.getState().changeSwitches((c) => withSwitchCount(c, 3));
    const names = () => allSwitches(store.getState().config).map((i) => letterOf(store.getState().config, i)); // prettier-ignore
    const address = (letter: string) => {
      const c = store.getState().config;
      const i = allSwitches(c).find((x) => letterOf(c, x) === letter)!;
      return oobPlan(c).ports.find((p) => p.id === switchKey(i))?.address;
    };
    expect(names()).toEqual(['A', 'B', 'C']);
    const was = address('B');
    store.getState().changeSwitches((c) => withoutSwitch(c, 0));
    expect(names()).toEqual(['B', 'C']);
    expect(address('B')).toBe(was);
    store.getState().changeSwitches(withOneMore);
    expect(names().toSorted()).toEqual(['B', 'C', 'D']);
  });

  it('gives the backup server the package source of its own licence', () => {
    const script = (pbs: 'none' | 'basic', repository: 'enterprise' | 'no-subscription') =>
      pbsCode(config((c) => Object.assign(c.backup, { pbsSubscription: pbs, repository })));
    expect(script('none', 'enterprise')).toContain('pbs-no-subscription');
    expect(script('basic', 'no-subscription')).not.toContain('pbs-no-subscription');
  });

  it('calls the storage of the backup server what the cluster calls it', () => {
    const c = running().config;
    const all = generateChecklist(c, planNetwork(c)).map((s) => s.commands ?? '').join('\n'); // prettier-ignore
    expect(all).toContain('pvesm add pbs pbs-main ');
    expect(all).not.toMatch(/\bpbs1\b/);
  });

  it('does not draw the switches of a running cluster anew', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(running());
    const places = () => {
      const c = store.getState().config;
      return switchFaces(c, planNetwork(c), {}, 'en', true).map((f) => ({
        count: f.ports.length,
        at: Object.fromEntries(f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : []))),
      }));
    };
    const was = places();
    store.getState().startChange('One server more');
    store.getState().updateCluster({ nodeCount: 4 });
    const more = places();
    was.forEach((f, i) => expect(more[i]!.at).toMatchObject(f.at));
    expect(store.getState().config.cluster.nodeCount).toBe(4);
  });
});

const linkOf = (c: ProjectConfig, role: string) => {
  const plan = planNetwork(c);
  const at = plan.assignments.find((a) => a.role === role)?.link;
  return plan.links.find((l) => l.name === at);
};

describe('the plan', () => {
  it('gives the fastest ports to the storage, and leaves older plans as they are', () => {
    const c = config((x) => {
      x.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
        { count: 2, speed: '25G' },
      ];
    });
    expect([linkOf(c, 'cephPublic')!.gbps, linkOf(c, 'vm')!.gbps]).toEqual([25, 10]);
    const old = structuredClone(c);
    delete old.network.storageFirst;
    expect([linkOf(old, 'cephPublic')!.gbps, linkOf(old, 'vm')!.gbps]).toEqual([10, 25]);
    expect(linkOf(withAutoPorts(old), 'cephPublic')!.gbps).toBe(25);
  });

  it('keeps moving guests off their ports with Fibre Channel', () => {
    const c = config((x) => {
      x.storage.primary = 'shared-block';
      x.storage.sharedBlockProtocol = 'fc';
    });
    expect(linkOf(c, 'migration')!.name).not.toBe(linkOf(c, 'vm')!.name);
    // The switches of the SAN are looked after as well.
    expect(oobPlan(c).ports.filter((p) => p.id.startsWith('fc-'))).toHaveLength(2);
  });

  it('takes the networks of the VMs to bridges and back with what was changed there', () => {
    const net = (tag: number, alias: string) => ({ id: `vnet${tag}`, alias, tag, subnet: `10.20.${tag - 300}.0/24`, gateway: '', snat: false }); // prettier-ignore
    const c = config((x) => {
      x.network.stack = 'sdn';
      x.network.sdn.vnets = [net(301, 'Server'), net(315, 'Office'), net(325, 'DMZ'), net(335, 'Voice')]; // prettier-ignore
    });
    const linux = withStack(c, 'linux');
    const names = (x: ProjectConfig) => planVlans(x, planNetwork(x)).filter((v) => Number(v.key) > 99).map((v) => `${v.key} ${v.names.join()}`); // prettier-ignore
    expect(names(linux)).toEqual(['301 Server', '315 Office', '325 DMZ', '335 Voice']);
    expect(withStack(linux, 'sdn').network.sdn.vnets).toEqual(c.network.sdn.vnets);
    linux.network.guestVlans = linux.network.guestVlans!.flatMap((v) => {
      if (v.name === 'Office') return [{ ...v, vlan: 316 }];
      if (v.name === 'DMZ') return [{ ...v, name: 'Perimeter' }];
      return v.name === 'Voice' ? [] : [v];
    });
    const back = withStack(linux, 'sdn').network.sdn.vnets;
    expect(back.map((v) => `${v.tag} ${v.alias}`)).toEqual(['301 Server', '316 Office', '325 Perimeter']); // prettier-ignore
  });

  it('puts both cables of a SAN into the switch that was chosen', () => {
    const c = withNewStorage(config(), 'shared-block');
    c.storage.extra[0]!.uplink = { dual: false, pick: 'a' };
    const at = switchFaces(c, planNetwork(c), {}, 'en', true).flatMap((f) =>
      f.cables.filter((x) => x.key.startsWith('san-')).map(() => f.title),
    );
    expect(at).toEqual(['Switch A', 'Switch A']);
  });

  it('leaves a NAS on its switches when remote maintenance goes elsewhere', () => {
    const c = withNewStorage(withSwitchCount(config(), 4), 'shared-file');
    c.storage.extra[0]!.uplink = { dual: true, pick: '3' };
    const at = (x: ProjectConfig) =>
      storageSwitches(
        x,
        planStorages(x).find((p) => !p.main),
      );
    const moved = withMaintenance(c, 'shared');
    expect(at(moved)).toEqual(at(c));
    expect(at(withMaintenance(moved, 'none'))).toEqual(at(c));
  });

  it('has a network and an address for a Veeam server, and a port for the card of a UPS', () => {
    const c = withNewUps(
      config((x) => void (x.backup.solution = 'veeam')),
      'a',
    );
    const plan = planNetwork(c);
    const list = addressList(c, plan);
    expect(list.filter((r) => /Veeam|UPS/.test(r.device) && r.network === 'management')).toHaveLength(2); // prettier-ignore
    const keys = switchFaces(c, plan, {}, 'en', true).flatMap((f) => f.cables.map((x) => x.key));
    expect(keys).toContain('ups1/1');
    expect(cableRuns(c, plan).find((r) => r.device === 'ups')).toMatchObject({ count: 1, speed: '1G' }); // prettier-ignore
  });

  it('takes fibre only for the cables that leave the room', () => {
    const c = config((x) => {
      x.rooms.names[1] = 'Room B';
      x.rooms.servers = ['a', 'a', 'b'];
      x.network.router = { kind: 'firewall', pair: true } as never;
    });
    const plan = planNetwork(c);
    const count = (kind: string) =>
      cableRuns(c, plan).filter((r) => r.use === 'server' && r.cable.kind === kind).reduce((n, r) => n + r.count, 0); // prettier-ignore
    expect([count('dac'), count('multimode')]).toEqual([8, 4]);
    expect(cableRuns(c, plan).filter((r) => r.use === 'peer').map((r) => r.cable.kind)).toEqual(['dac']); // prettier-ignore
  });

  it('puts the QDevice of a plan with one room into that room', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(project());
    store.getState().updateCluster({ qdevice: 'available' });
    expect(roomsUsed(store.getState().config)).toBe(1);
  });
});

describe('the design check', () => {
  const guest = (patch: Partial<Guest>): Guest => ({
    ...newGuest('linux', []),
    ...patch,
  });
  const found = (c: ProjectConfig, guests: Guest[] = []) =>
    evaluate(c, {}, undefined, 'en', {}, guests).findings.map((f) => f.ruleId);

  it('does not mind a NAS beside a mesh for Ceph', () => {
    const c = withNewStorage(
      config((x) => {
        x.storage.storageTopology = 'full-mesh';
        x.network.nicGroups = [
          { count: 2, speed: '1G' },
          { count: 2, speed: '10G' },
          { count: 2, speed: '25G' },
        ];
      }),
      'shared-file',
    );
    expect(found(c)).not.toContain('ceph.dedicated-network');
  });

  it('does not call in order what a homelab only does without', () => {
    const c = config((x) => void (x.meta.purpose = 'homelab'));
    const { passed, findings } = evaluate(c);
    const all = [...passed.map((p) => p.id), ...findings.map((f) => f.ruleId)];
    expect(all).not.toContain('network.management-one-switch');
  });

  it('asks for large frames only where a port has them', () => {
    expect(found(config((x) => void (x.storage.primary = 'local')))).not.toContain('network.jumbo-frames'); // prettier-ignore
    expect(found(config())).toContain('network.jumbo-frames');
  });

  it('notices a switch that is called like another one', () => {
    const named = (name: string) => found(withDeviceName(config(), switchKey(1), name));
    expect(named('Switch A')).toContain('network.host-names');
    expect(named('core-1')).not.toContain('network.host-names');
  });

  it('notices planned VMs without a backup job or outside their network', () => {
    const c = config();
    const all = { schedule: '21:00', storage: 'pbs1', pool: '', node: '', retention: null };
    c.backup.jobs = [{ ...all, all: false, guests: [101] }];
    expect(found(c, [guest({ id: 100 })])).toContain('backup.guest-left-out');
    expect(found(c, [guest({ id: 101 })])).not.toContain('backup.guest-left-out');
    const at = (address: string) => found(c, [guest({ id: 101, address })]);
    expect(at('192.0.2.7/24')).toContain('network.guest-outside');
    expect(at('10.10.100.7/24')).not.toContain('network.guest-outside');
  });

  it('notices a backup server as a VM that nobody reaches, and that has no room', () => {
    const c = config((x) => {
      x.backup.pbsPlacement = 'vm';
      x.backup.pbsDiskTb = 90_000;
    });
    expect(found(c)).toEqual(expect.arrayContaining(['network.vm-cut-off', 'backup.vm-space']));
  });

  it('says about a second SAN what it says about the first', () => {
    const c = withNewStorage(config(), 'shared-block');
    expect(found(c)).toEqual(expect.arrayContaining(['storage.shared-lvm', 'spof.nas']));
  });
});

describe('a cable on an arranged switch', () => {
  const arranged = () => {
    const c = config();
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    const groups = [{ count: 16, speed: '1G' as const, name: '' }, { count: 16, speed: '10G' as const, name: '' }, { count: 16, speed: '25G' as const, name: '' }]; // prettier-ignore
    const plain = { ...c, switchFaces: { faces: { '0': { groups }, '1': { groups } } } } as ProjectConfig; // prettier-ignore
    for (const f of switchFaces(plain, planNetwork(plain)))
      if (f.ports.length > 0)
        plain.switchFaces!.faces[f.id]!.place = Object.fromEntries(f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : []))); // prettier-ignore
    const store = createProjectStore(undefined);
    store.getState().loadProject({ ...createDefaultProject(), config: plain });
    const port = (key: string) => {
      const now = store.getState().config;
      return switchFaces(now, planNetwork(now)).flatMap((f) => f.ports).find((p) => p.cable?.key === key); // prettier-ignore
    };
    return { store, port };
  };

  it('goes to a fast port when the server gets faster ones', () => {
    const { store, port } = arranged();
    expect(port('server-1/1.0')!.speed).toBe('10G');
    store.getState().updateNicGroup(1, { speed: '25G' });
    expect(port('server-1/1.0')).toMatchObject({ speed: '25G', slow: false });
  });

  it('stays where it is when its port gets slower: that is said', () => {
    const { store, port } = arranged();
    const at = port('server-1/1.0')!.number;
    const next = structuredClone(store.getState().config.switchFaces!);
    next.faces['0']!.speeds = { [at]: '1G' };
    store.getState().setSwitchFaces(next);
    expect(port('server-1/1.0')).toMatchObject({ number: at, slow: true });
  });
});

describe('the smaller things', () => {
  it('asks again on a running cluster after an edit that was no work', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(running());
    store.getState().updateCompute({ plannedVcpu: 12 });
    store.getState().changeSwitches((c) => withSwitchCount(c, 4));
    expect(store.getState().held).toBeDefined();
    store.getState().answerHeld('leave');
    expect(store.getState().change).toBeUndefined();
    store.getState().changeSwitches((c) => withSwitchCount(c, 4));
    store.getState().answerHeld('change', 'One switch more');
    expect(store.getState().change?.name).toBe('One switch more');
  });

  it('does not count as work that a server gets the ports it has already', () => {
    const c = running().config;
    const own = withOwnPorts(c, 3);
    expect(isWork(c, own)).toBe(false);
    expect(isWork(own, withOwnRow(own, [3], 1, { speed: '25G' }))).toBe(true);
  });

  it('counts another address of a NAS as work', () => {
    const c = withNewStorage(running().config, 'shared-file');
    c.storage.extra[0]!.addresses = ['10.10.32.30'];
    const next = structuredClone(c);
    next.storage.extra[0]!.addresses = ['10.10.32.31'];
    expect(isWork(c, next)).toBe(true);
  });

  it('moves no guest whose disks only this server has, and says that it waits', () => {
    const live = (id: number, name: string) =>
      ({ id, name, type: 'vm', node: 'pve1', running: true, cores: 2, memoryGb: 4, diskGb: 10, tags: [], pool: '' }) as LiveGuest; // prettier-ignore
    const lines = guestMoves([live(101, 'web'), live(105, 'files')], [{ host: 'pve2', ramGb: 64, usedGb: 0 }], { localDisks: false, locale: 'en', onlyHere: (g) => (g.id === 105 ? ['archive'] : []) })!; // prettier-ignore
    expect(lines[0]).toContain('qm migrate 101 pve2 --online');
    expect(lines[1]).toMatch(/^# files \(105\) cannot move.*archive/);
  });

  it('says that servers are away when one leaves or moves to another room', () => {
    const of = (id: string) => interruptionOf({ change: [{ id }] } as never);
    // Only the one that goes is away, and for good (round 22).
    expect(of('change.remove.pve3')).toBe('leaves');
    expect(of('change.sites.move.pve3')).toBe('servers');
    expect(of('change.cables.add')).toBe('none');
  });

  it('names no server that is gone', () => {
    const cap = cephCapacity(config());
    const hosts = ['pve1', 'pve3', 'pve4'].map((hostname, i) => ({ ...cap.hosts[i]!, hostname }));
    expect(describeHosts({ ...cap, hosts })).toMatch(/^pve1, pve3, pve4: /);
    expect(describeHosts(cap)).toMatch(/^pve1–pve3: /);
  });

  it('leaves nothing of a storage behind, and plans a new one where the others are', () => {
    const c = config((x) => {
      x.network.addressing.vlans.management.subnet = '172.20.10.0/24';
    });
    const nas = withNewStorage(c, 'shared-file');
    expect(nas.network.addressing.vlans.storage.subnet).toBe('172.20.32.0/24');
    const { id } = nas.storage.extra[0]!;
    nas.racks = { use: 'new', place: { [`nas-${id}`]: { rack: 0, at: 5 }, 'server-1': { rack: 0, at: 1 } } }; // prettier-ignore
    const gone = withoutStorage(
      nas,
      planStorages(nas).find((p) => p.id === id)!,
    );
    expect(Object.keys(gone.racks!.place!)).toEqual(['server-1']);
  });

  it('tells which servers a battery does not reach', () => {
    const c = withNewUps(
      config((x) => {
        x.rooms.names[1] = 'Room B';
        x.rooms.servers = ['a', 'a', 'b'];
      }),
      'a',
    );
    const one = withoutUps(c, 'b', 0);
    const report = JSON.stringify(buildReport({ ...createDefaultProject(), config: one }, { locale: 'en' })); // prettier-ignore
    expect(report).toMatch(/hang on no battery and stop hard at once: pve3/);
  });
});

describe('two paths to a SAN', () => {
  const san = (two: boolean, paths = 2) =>
    config((c) => {
      c.storage.primary = 'shared-block';
      c.storage.sharedBlockProtocol = 'iscsi';
      c.storage.multipathPaths = paths;
      if (two) c.storage.twoNetworks = true;
    });

  it('have a port, a network, a switch and a portal each', () => {
    const c = san(true);
    const plan = planNetwork(c);
    const at = (role: string) => plan.assignments.find((a) => a.role === role)!;
    expect(linkOf(c, 'storage')).toMatchObject({ kind: 'nic' });
    expect(linkOf(c, 'storage2')).toMatchObject({ kind: 'nic' });
    expect(at('storage').link).not.toBe(at('storage2').link);
    expect(at('storage').subnet).not.toBe(at('storage2').subnet);
    const cabling = switchCabling(c, plan);
    expect([cabling[at('storage').link], cabling[at('storage2').link]]).toEqual([[0], [1]]);
    const portals = planDevices(c, plan).filter((d) => d.ref.kind === 'portal');
    expect(portals.map((d) => d.network!.role)).toEqual(['storage', 'storage2']);
    const untagged = (id: string) =>
      switchFaces(c, plan, {}, 'en', true).find((f) => f.id === id)!.cables.find((x) => x.key.startsWith('san-'))!.row!.untagged; // prettier-ignore
    expect([untagged('0'), untagged('1')]).toEqual([32, 33]);
    // Four paths go by turns.
    const four = planNetwork(san(true, 4));
    expect(four.assignments.filter((a) => a.role === 'storage2')).toHaveLength(1);
  });

  it('are set up on every server, and go on when a switch fails', () => {
    const c = san(true);
    const plan = planNetwork(c);
    const file = renderInterfaces(c, plan, allNodes(c)[0]!);
    expect(file).toContain('10.10.32.11/24');
    expect(file).toContain('10.10.33.11/24');
    for (const index of [0, 1]) {
      const sim = simulateFailure(c, plan, { kind: 'switch', index });
      expect(sim.effects.map((e) => e.text).join(' ')).toMatch(/keeps serving over its other path/);
      expect(sim.effects.filter((e) => e.severity === 'critical')).toEqual([]);
    }
    expect(document(c)).toContain('10.10.33.0/24');
  });

  it('are advised, and taken over from the check', () => {
    const c = san(false);
    const p = { ...createDefaultProject(), config: c };
    const hit = evaluate(c).findings.find((f) => f.ruleId === 'storage.san-one-network')!;
    expect(hit.severity).toBe('info');
    const [fix] = fixesFor(p, hit);
    expect(rules(fix!.config)).not.toContain('storage.san-one-network');
    expect(rules(san(true))).not.toContain('spof.single-uplink');
  });

  it('leave the bond to a NAS or Ceph beside the SAN', () => {
    const c = withNewStorage(san(true), 'shared-file');
    expect(linkOf(c, 'storage')).toMatchObject({ kind: 'bond' });
    expect(linkOf(c, 'storage2')!.name).toBe(linkOf(c, 'storage')!.name);
  });

  it('opens a project from before', () => {
    const old = JSON.parse(JSON.stringify(san(false))) as ProjectConfig;
    delete (old.network.addressing.vlans as Partial<ProjectConfig['network']['addressing']['vlans']>).storage2; // prettier-ignore
    const read = ProjectDataSchema.parse({ ...createDefaultProject(), config: old });
    expect(read.config.network.addressing.vlans.storage2.id).toBe(33);
  });
});

describe('racks and cables that stay', () => {
  const store = (edit: (c: ProjectConfig) => void = () => {}) => {
    const s = createProjectStore(undefined);
    s.getState().loadProject(project(edit));
    return s;
  };
  const places = (c: ProjectConfig) =>
    Object.fromEntries(rackPlan(c)!.racks.flatMap((r) => r.devices.map((d) => [d.name, `${r.id}/${d.at}`]))); // prettier-ignore

  it('leaves every device in its unit when a NAS comes, and arranges anew when asked', () => {
    const s = store((c) => void (c.racks = { use: 'new' }));
    const was = places(s.getState().config);
    const plain = s.getState().config.racks;
    s.getState().changeStorages((c) => withNewStorage(c, 'shared-file'));
    expect(places(s.getState().config)).toMatchObject(was);
    s.getState().updateRacks({ place: undefined, kept: undefined });
    expect(places(s.getState().config)).not.toMatchObject(was);
    s.getState().changeStorages((c) => ({ ...c, storage: { ...c.storage, extra: [] } }));
    expect(s.getState().config.racks!.use).toBe(plain!.use);
  });

  it('leaves the others where they are when a server goes', () => {
    const s = store((c) => {
      c.cluster.nodeCount = 5;
      c.racks = { use: 'new' };
    });
    const was = places(s.getState().config);
    s.getState().removeServers([2]);
    const now = places(s.getState().config);
    for (const name of ['pve1', 'pve3', 'pve4', 'pve5']) expect([name, now[name]]).toEqual([name, was[name]]); // prettier-ignore
  });

  it('gives a backup server in a slot the cable for a slot', () => {
    const c = config((x) => void (x.network.nicGroups = [{ count: 2, speed: '1G' }]));
    const groups = [{ count: 4, speed: '1G' as const, name: '' }, { count: 8, speed: '10G' as const, name: '' }]; // prettier-ignore
    c.switchFaces = { faces: { '0': { groups, place: { 'pbs/1': 9 } }, '1': { groups, place: { 'pbs/2': 9 } } } }; // prettier-ignore
    const plan = planNetwork(c);
    const port = switchFaces(c, plan).find((f) => f.id === '0')!.ports[8]!;
    expect(port.cable).toMatchObject({ key: 'pbs/1', kind: 'dac', speed: '10G' });
    expect(port.misfit).toBeNull();
    expect(boughtCables(c, plan).filter((r) => r.device === 'pbs')).toMatchObject([{ count: 2, speed: '10G', cable: { kind: 'dac' } }]); // prettier-ignore
  });

  it('shows the maintenance ports of a room without power as down, not those of a dead server', () => {
    const c = config((x) => {
      x.cluster.nodeCount = 4;
      Object.assign(x.rooms, { servers: ['a', 'a', 'b', 'b'] });
      x.network.oob.placement = 'separate';
    });
    const failed = (scenario: FailureScenario) => {
      const topo = buildTopology(c, undefined, 'en', { width: 1200, failure: scenario });
      const parts = topo.boxes.flatMap((b) => b.front?.parts ?? []).filter((x) => x.owner?.behind);
      return parts.filter((x) => x.failed).map((x) => x.owner!.behind!).sort(); // prettier-ignore
    };
    expect(failed({ kind: 'site', site: 1 })).toEqual([3, 4]);
    expect(failed({ kind: 'server', node: 1 })).toEqual([]);
  });
});
