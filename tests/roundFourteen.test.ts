// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { powerFiles } from '../src/engine/power.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { withSecondRoom } from '../src/model/roomEdit.ts';
import { withNewJob } from '../src/model/backupEdit.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { withCablesOn, withLinkAt, withPairCables } from '../src/engine/plugIn.ts';
import { asDrawn, switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { withAbility, withMaintenance, withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { noteOwnAddress, planDevices } from '../src/engine/addressPlan.ts';
import { guestNotices, newGuest, placeGuest } from '../src/engine/guestList.ts';
import { backupDataTb } from '../src/engine/backupSize.ts';
import { leaveFindings, suggestLeaving } from '../src/engine/clusterMove.ts';
import { guestsWithoutRoom } from '../src/engine/guestRoom.ts';
import { mergeMoves, parseMoves } from '../src/engine/moves.ts';
import type { Guest } from '../src/model/guests.ts';
import { mergeProjects, withMine } from '../src/lib/mergeProjects.ts';
import { peopleOf, withoutPerson, withPeople, withPersonAs } from '../src/model/people.ts';
import { socketOf } from '../src/model/sockets.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { bareFacts } from '../src/engine/bareServers.ts';
import { factsOf } from '../src/engine/collector.ts';
import { collected, machine } from './bareMachines.ts';
import { socketTable } from '../src/engine/socketTable.ts';
import { withSwitchesHeard } from '../src/engine/switchesHeard.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};
const sample = (id: string) =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(new Date(0)));
const rules = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);

describe('the vote of a QDevice', () => {
  /** Two rooms, two servers and a switch in each; the management of all hangs on Switch B alone. */
  const twoRooms = (managementOn: 'b' | 'both') => {
    const c = withSecondRoom(sample('ceph-3-node').config);
    c.cluster.nodeCount = 4;
    c.rooms.servers = ['a', 'a', 'b', 'b'];
    Object.assign(c.rooms, { switches: ['a', 'b'] });
    Object.assign(c.cluster, { qdevice: 'available', qdeviceDualUplink: true, qdeviceAddress: '' });
    c.rooms.qdevice = 'c';
    const link = planNetwork(c).links.find((l) => l.name === planNetwork(c).assignments.find((a) => a.role === 'management')!.link)!; // prettier-ignore
    if (managementOn === 'b')
      c.network.portSwitch = Object.fromEntries(link.members.map((m) => [m.ref, '1' as const]));
    return c;
  };
  const roomB = (c: ProjectConfig) => simulateFailure(c, planNetwork(c), { kind: 'site', site: 1 });

  it('is missing when the servers that are left have no way to it', () => {
    const c = twoRooms('b');
    expect(roomB(c).verdict).toBe('outage');
    expect(rules(c)).toContain('quorum.site-loss');
    const alone = simulateFailure(c, planNetwork(c), { kind: 'switch', index: 1 });
    expect(alone.effects.map((e) => e.text).join(' ')).toContain('No server reaches the QDevice');
    // No test that would end in an outage.
    expect(failoverTests(c, planNetwork(c)).map((t) => t.id)).not.toContain('validate.fail-room-b');
  });
});

describe('a power failure in one of two rooms', () => {
  const power = (c: ProjectConfig) => {
    Object.assign(c.power, { ups: 'one', connection: 'network' });
    return c;
  };
  const step = (c: ProjectConfig) =>
    generateChecklist(c, planNetwork(c), 'en').find((x) => x.id === 'validate.power')!;
  const scripts = (c: ProjectConfig) =>
    powerFiles(c, planNetwork(c)).filter((f) => /OL/.test(f.code));
  it('is only tried where the other room goes on', () => {
    const metro = power(sample('metro-4-node').config);
    metro.cluster.haRequired = true;
    const survives = ([0, 1] as const).filter((site) => simulateFailure(metro, planNetwork(metro), { kind: 'site', site }).verdict !== 'outage').length; // prettier-ignore
    expect(scripts(metro)).toHaveLength(survives);
    const c = power(withSecondRoom(sample('ceph-3-node').config));
    c.rooms.servers = ['a', 'a', 'b'];
    c.cluster.haRequired = true;
    const loses = simulateFailure(c, planNetwork(c), { kind: 'site', site: 0 }).verdict;
    expect(loses).toBe('outage');
    expect(step(c).detail).not.toContain('its guests must start in the other room. At last');
    for (const f of scripts(c)) expect(f.name).toContain('B');
  });
});

describe('cables between switches that act as one', () => {
  const pair = () => {
    const c = sample('ceph-3-node').config;
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 4, speed: '10G' },
    ];
    return withSwitchCount(c, 3);
  };
  const peers = (c: ProjectConfig) =>
    cableRuns(c, planNetwork(c)).filter((r) => r.use === 'peer').map((r) => `${r.count} ${r.speed} ${r.cable.kind}`); // prettier-ignore
  const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);

  it('are as fast as their own two switches, whatever a third one has', () => {
    const c = pair();
    for (const f of facesOf(c)) c.switchFaces = withDrawn(c.switchFaces, f);
    c.switchFaces!.faces.oob!.groups = [{ count: 24, speed: '1G', name: '' }];
    delete c.switchFaces!.faces.oob!.plugs;
    expect(peers(c)).toEqual(['2 10G dac']);
    const three = withAbility(c, 2, { with: 1 });
    expect(peers(three).toSorted()).toEqual(['2 10G dac', '2 1G copper']);
    const drawn = facesOf(three).flatMap((f) => f.cables.filter((x) => x.of === 'peer').map((x) => `${f.id} ${x.speed}`)); // prettier-ignore
    expect(drawn.toSorted()).toEqual(['0 10G', '0 10G', '1 10G', '1 10G', '1 1G', '1 1G', 'oob 1G', 'oob 1G']); // prettier-ignore
  });

  it('a second one plugged in by hand counts', () => {
    const c = pair();
    const [a] = facesOf(c);
    const one = withPairCables(c, a!, 'peer/2');
    expect(rules(one)).toContain('network.pair-one-cable');
    const [x, y] = facesOf(one);
    const port = x!.ports.filter((p) => !p.cable).at(-1)!;
    const two = { ...one, switchFaces: withLinkAt(withDrawn(one.switchFaces, x!), x!, port, y!) };
    expect(rules(two)).not.toContain('network.pair-one-cable');
  });

  it('stay in their ports when a running cluster gets faster network cards, and the new cables have a step', () => {
    const p = sample('ceph-3-node');
    p.config = withSwitchCount(p.config, 2);
    p.config.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 4, speed: '10G' },
    ];
    Object.assign(p.config.meta, { running: true, unread: [] });
    const store = createProjectStore(memory());
    store.getState().loadProject(p);
    const at = (c: ProjectConfig) => facesOf(c).flatMap((f) => f.ports.flatMap((x) => (x.cable?.of === 'peer' ? [`${f.id} ${x.number} ${x.cable.speed}`] : []))); // prettier-ignore
    const before = at(store.getState().config);
    store.getState().startChange('Faster cards');
    const groups = store.getState().config.network.nicGroups.map((g, i) => (i === 1 ? { ...g, speed: '25G' as const } : g)); // prettier-ignore
    store
      .getState()
      .changeSwitches((c) => ({ ...c, network: { ...c.network, nicGroups: groups } }));
    const { config, change } = store.getState();
    expect(at(config)).toEqual(before);
    const add = buildChangePlan(config, change!, 'en').change.find((s) => s.id === 'change.cables.add')!; // prettier-ignore
    expect(add.commands!.split('\n')).toHaveLength(12);
    expect(add.commands).toMatch(/pve1 nic2.*LACP/);
  });
});

describe('a cable for remote maintenance', () => {
  it('can be put on another switch in the room, and stays there', () => {
    const p = sample('ceph-3-node');
    p.config = withMaintenance(withSwitchCount(p.config, 2), 'shared');
    const on = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true).find((f) => f.cables.some((x) => x.key === 'oob/bmc-1'))!.id; // prettier-ignore
    const from = on(p.config);
    const to = from === '0' ? '1' : '0';
    const moved = withCablesOn(p.config, { from, keys: ['oob/bmc-1'], to });
    expect(on(moved)).toBe(to);
    const store = createProjectStore(memory());
    store.getState().loadProject({ ...p, config: moved });
    store.getState().updateCluster({ nodeCount: 4 });
    expect(on(store.getState().config)).toBe(to);
    const back = withCablesOn(store.getState().config, { from: to, keys: ['oob/bmc-1'], to: from });
    expect(on(back)).toBe(from);
    expect(back.network.jackOn).toBeUndefined();
  });
});

describe('two people at the same time', () => {
  const two = (mine: (p: ProjectData) => void, theirs: (p: ProjectData) => void) => {
    const base = sample('ceph-3-node');
    base.config = withPeople(base.config, [
      { name: 'zoe', realm: 'pve', role: 'all' },
      { name: 'yan', realm: 'pve', role: 'all' },
    ]);
    const [a, b] = [structuredClone(base), structuredClone(base)];
    mine(a);
    theirs(b);
    return mergeProjects(base, a, b)!;
  };
  const guest = (name: string) => ({ ...newGuest('linux', [], []), name });

  it('get two VMs when both plan one with the same number', () => {
    const r = two(
      (p) => void (p.guests = [guest('web-kim')]),
      (p) => void (p.guests = [guest('db-nora')]),
    );
    expect(r.project.guests.map((g) => [g.id, g.name])).toEqual([[100, 'db-nora'], [101, 'web-kim']]); // prettier-ignore
    expect(r.renumbered).toEqual([{ name: 'web-kim', from: 100, to: 101 }]);
    expect(r.clashes).toEqual([]);
    // Also while both are still as they come.
    const fresh = two(
      (p) => void (p.guests = [{ ...guest('linux-vm'), made: 'k' }]),
      (p) => void (p.guests = [{ ...guest('linux-vm'), made: 'n' }]),
    );
    expect(fresh.project.guests.map((g) => g.id)).toEqual([100, 101]);
  });
  it('are told when what one changed was removed by the other', () => {
    const r = two(
      (p) => void (p.config = withPersonAs(p.config, 'zoe', { role: 'look' })),
      (p) => void (p.config = withoutPerson(p.config, 'zoe')),
    );
    expect(peopleOf(r.project.config).map((p) => p.name)).toEqual(['yan']);
    expect(r.lost).toEqual(['zoe']);
    expect(r.project.config.security.about).toBeUndefined();
  });
  it('can bring back what the other one removed', () => {
    const base = sample('ceph-3-node');
    base.guests = [guest('files')];
    const [mine, theirs] = [structuredClone(base), structuredClone(base)];
    mine.guests[0]!.purpose = 'Files of the team';
    theirs.guests = [];
    const r = mergeProjects(base, mine, theirs)!;
    expect(r.project.guests).toEqual([]);
    expect(withMine(r.project, r.clashes[0]!)!.guests[0]).toMatchObject({ name: 'files', purpose: 'Files of the team' }); // prettier-ignore
  });
});

describe('the way back in the design', () => {
  const history = () => {
    const store = createProjectStore(memory());
    store.getState().loadProject(sample('ceph-3-node'));
    let at = Date.parse('2026-12-30T10:00:00Z');
    const h = createDesignHistory(store, () => 'network', () => new Date((at += 5000))); // prettier-ignore
    return { store, h };
  };
  it('goes on after a reload, whatever order the fields come back in', () => {
    const { store, h } = history();
    store.getState().setSocket(1, 'nic1', 'B');
    store.getState().setSocket(1, 'nic0', 'A');
    const turned = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(turned) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v; // prettier-ignore
    // As the stored project is read again.
    const shelf = { text: null as string | null };
    const next = createDesignHistory(store, () => 'network', () => new Date(), { read: () => shelf.text, write: (t) => void (shelf.text = t) }); // prettier-ignore
    next.stop();
    h.stop();
    const again = createProjectStore(memory());
    again.getState().loadProject(turned(structuredClone(pickProjectData(store.getState()))) as ProjectData); // prettier-ignore
    let kept = '';
    const saving = createDesignHistory(store, () => 'network', undefined, { read: () => null, write: (t) => void (kept = t ?? '') }); // prettier-ignore
    store.getState().setSocket(2, 'nic1', 'C');
    store.getState().setSocket(2, 'nic0', 'D');
    saving.keep();
    again.getState().loadProject(turned(structuredClone(pickProjectData(store.getState()))) as ProjectData); // prettier-ignore
    const back = createDesignHistory(again, () => 'network', undefined, { read: () => kept, write: () => undefined }); // prettier-ignore
    expect(back.view().count).toBeGreaterThan(0);
    expect(back.undo()).toBe('network');
    expect(back.view().count + 1).toBeGreaterThan(0);
    expect(socketOf(again.getState().config, 2, 'nic0')).toBe('');
  });
  it('keeps edits of other parts when somebody else saves', () => {
    const { store, h } = history();
    store.getState().updateStorage({ plannedDataTb: 3 });
    store.getState().setSocket(1, 'nic0', 'A');
    expect(h.view().count).toBe(2);
    // As saved by somebody else: the reads come anew with it.
    const theirs = structuredClone(pickProjectData(store.getState()));
    theirs.config.network.addressing.domain = 'other.example';
    store.getState().loadProject(theirs);
    expect(h.view().count).toBe(1);
    h.undo();
    expect(store.getState().config.storage.plannedDataTb).not.toBe(3);
  });
  it('takes back what the switches said, and leaves the name of the project', () => {
    const { store, h } = history();
    store.setState({
      servers: { '1': { live: { ifaces: [], neighbours: null }, guests: { list: null } } },
    } as never);
    store.getState().hearSwitches(1, [{ nic: 'nic0', name: 'sw-office', port: '12' }]);
    store.getState().updateMeta({ name: 'New name' });
    expect(h.view().count).toBe(1);
    h.undo();
    expect(store.getState().servers['1']!.live.neighbours).toBeNull();
    expect(store.getState().config.meta.name).toBe('New name');
  });
});

describe('what the switches say at a server', () => {
  /** One server as the ISO read it: nic0 and nic1 with 1 GbE, nic2 and nic3 with 10 GbE. */
  const facts = () => {
    const read = bareFacts(factsOf(JSON.parse(collected(machine(1))) as never));
    const [card] = read.nics;
    return { ...read, nics: [0, 1, 2, 3].map((i) => ({ ...card!, name: `nic${i}`, mac: `52:54:00:00:01:0${i}` })) }; // prettier-ignore
  };
  const start = () => {
    const p = sample('ceph-3-node');
    p.config = withSwitchCount(p.config, 2);
    p.config.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    delete p.config.network.naming.devices;
    p.servers = { '1': facts() };
    const store = createProjectStore(memory());
    store.getState().loadProject(p);
    return store;
  };
  const at = (c: ProjectConfig, servers: Record<string, ServerFacts>) =>
    Object.fromEntries(
      switchFaces(c, planNetwork(c), servers, 'en', true).flatMap(
        (f) =>
        f.ports.flatMap((p) => (p.cable?.key.startsWith('server-1/') ? [[p.cable.port, `${f.id}:${p.label}:${p.speed}`]] : [])), // prettier-ignore
      ),
    );
  const said = [
    { nic: 'nic0', name: 'sw-core', port: '12' },
    { nic: 'nic1', name: 'sw-core', port: '16' },
    { nic: 'nic2', name: 'sw-core', port: '4' },
    { nic: 'nic3', name: 'sw-office', port: '6' },
  ];

  it('puts each cable at its switch, into its port, also over one placed by hand', () => {
    const s = start();
    // Somebody had arranged both switches.
    const { config } = s.getState();
    let faces = config.switchFaces;
    for (const f of switchFaces(config, planNetwork(config), {}, 'en', true)) {
      faces = asDrawn(withDrawn(faces, f), f);
      faces.faces[f.id]!.groups = [{ count: 48, speed: '10G', name: '' }];
    }
    s.getState().setSwitchFaces(faces!);
    s.getState().hearSwitches(1, said);
    const { config: c, servers } = s.getState();
    const got = at(c, servers);
    const names = c.network.naming.devices!;
    const core = names['switch-0'] === 'sw-core' ? '0' : '1';
    expect(Object.values(names).toSorted()).toEqual(['sw-core', 'sw-office']);
    expect(got).toMatchObject({ nic0: `${core}:12:10G`, nic1: `${core}:16:10G`, nic2: `${core}:4:10G`, nic3: `${1 - Number(core)}:6:10G` }); // prettier-ignore
    expect(withSwitchesHeard(c, servers, 1, said).open).toEqual([]);
  });
  it('says what the design cannot show', () => {
    const s = start();
    const { config, servers } = s.getState();
    const heard = withSwitchesHeard(config, servers, 1, [...said, { nic: 'lan9', name: 'sw-core', port: '3' }]); // prettier-ignore
    expect(heard.open.map((x) => x.nic)).toEqual(['lan9']);
  });
  it('goes with the machine when it becomes another server, and so do its sockets', () => {
    const s = start();
    s.getState().setSocket(1, 'nic0', 'left 1');
    s.getState().hearSwitches(1, said);
    const machine = s.getState().servers['1']!;
    s.getState().takeBareServers([{ node: 3, facts: { ...machine, live: { ...machine.live, neighbours: null } } }]); // prettier-ignore
    const { config, servers } = s.getState();
    expect(socketOf(config, 3, 'nic0')).toBe('left 1');
    expect(socketOf(config, 1, 'nic0')).toBe('');
    expect(servers['3']!.live.neighbours).toHaveLength(4);
  });
  it('stands beside the socket in the table for whoever plugs in the cables', () => {
    const s = start();
    s.getState().setSocket(1, 'nic0', 'PCIe 3 / port B');
    const { config } = s.getState();
    const rows = socketTable(config, planNetwork(config));
    expect(rows.find((r) => r[1] === 'PCIe 3 / port B')).toHaveLength(7);
    expect(rows.find((r) => r[1] === 'PCIe 3 / port B')![5]).toMatch(/^Switch/);
    // The others need their cables as well.
    expect(rows.filter((r) => r[1] === '?').length).toBeGreaterThan(5);
  });
});

describe('a list of VMs from the old platform', () => {
  const c = () => sample('ceph-3-node').config;
  const parse = (text: string) => {
    const r = parseMoves(text, c(), planNetwork(c()));
    if (!r.ok) throw new Error('not read');
    return r;
  };
  it('of RVTools has the sizes, not the number of the disks', () => {
    const r = parse(
      [
        'VM,Powerstate,Template,CPUs,Memory,Disks,Total disk capacity MiB',
        'sql01,poweredOn,False,8,"65536",4,"1126400"',
        'tpl,poweredOff,True,2,4096,1,40960',
        'old01,poweredOff,False,2,4096,1,40960',
      ].join('\n'),
    );
    expect(r.moves.map((m) => [m.name, m.memoryGb, m.disks])).toEqual([['sql01', 64, [1100]], ['old01', 4, [40]]]); // prettier-ignore
    expect(r.notes).toMatchObject({ templates: ['tpl'], off: ['old01'], memory: 0, disks: 0 });
  });
  it('is read with German headings and units in the cells, and says what is missing', () => {
    const r = parse('Name;vCPU;Arbeitsspeicher;Disks (GB)\nlog01;2;16384 MB;1.5 TB\nweb;2;8,5;40\nWeb;2;;'); // prettier-ignore
    expect(r.moves.map((m) => [m.memoryGb, m.disks])).toEqual([
      [16, [1536]],
      [8.5, [40]],
      [0, []],
    ]);
    expect(r.notes).toMatchObject({ memory: 1, disks: 1, twice: ['web', 'Web'] });
  });
  it('keeps two VMs of one name apart when a newer list comes', () => {
    const text = 'Name,MAC,Network\ntest,00:50:56:00:00:01,Server\ntest,00:50:56:00:00:02,DMZ';
    const had = parse(text).moves.map((m, i) => ({ ...m, vmid: 114 + i, state: i === 0 ? ('confirmed' as const) : m.state })); // prettier-ignore
    const next = mergeMoves(had, parse(text).moves.toReversed());
    expect(next).toHaveLength(2);
    expect(next.map((m) => [m.mac.at(-1), m.vmid, m.state]).toSorted()).toEqual([['1', 114, 'confirmed'], ['2', 115, 'planned']]); // prettier-ignore
  });
});

describe('room for the VMs', () => {
  const vm = (id: number, patch: object) => ({ ...newGuest('linux', [], []), id, name: `vm${id}`, ...patch }); // prettier-ignore
  it('is what one storage can hold, not only the sum', () => {
    const { config } = sample('ceph-3-node');
    const big = vm(100, { diskGb: 900_000 });
    expect(guestsWithoutRoom([big, vm(101, { diskGb: 40 })], config, null).map((x) => x.guest.id)).toEqual([100]); // prettier-ignore
    expect(guestNotices(big, [big], config, planNetwork(config)).warnings.join(' ')).toContain('GB of space'); // prettier-ignore
  });
  it('is asked of the other cluster before a VM moves there', () => {
    const from = sample('ceph-3-node').config;
    const other = sample('homelab-2-node').config;
    const to = { id: 'x', name: 'Bern', config: other, guestIds: [], may: true } as unknown as Parameters<typeof suggestLeaving>[2]; // prettier-ignore
    const film = vm(120, { diskGb: 900_000 });
    const v = { ...suggestLeaving(film, from, to, null), nets: ['x'] };
    expect(leaveFindings(film, null, from, to, v, null).find((f) => f.id === 'tooSmall')?.level).toBe('stop'); // prettier-ignore
  });
  it('is asked for when the data entered no longer follows the VMs', () => {
    const { config } = sample('ceph-3-node');
    config.storage.ceph.plannedDataTb = 2;
    const found = (guests: Guest[]) => evaluate(config, {}, undefined, 'en', {}, guests).findings.find((f) => f.ruleId === 'storage.guest-data'); // prettier-ignore
    expect(found([vm(100, { diskGb: 1000 })])).toBeUndefined();
    expect(found([vm(100, { diskGb: 5000 })])?.title).toContain('counts with 2 TB');
    // One small VM does not make the backups small.
    config.cluster.compute.counted = { mainTb: 0.04, allTb: 0.04, backupTb: 0.04 };
    expect(backupDataTb(config)).toBe(2);
  });
});

it('a VM that leaves is no longer in a backup job', () => {
  const p = sample('ceph-3-node');
  p.guests = [100, 101].map((id) => ({ ...newGuest('linux', [], []), id, name: `vm${id}` }));
  const base = createProjectStore(memory());
  base.getState().loadProject(p);
  base.getState().changeBackup(withNewJob);
  const job = { ...base.getState().config.backup.jobs![0]!, all: false, guests: [100, 101] };
  p.config.backup.jobs = [job, { ...job, guests: [100] }];
  const store = createProjectStore(memory());
  store.getState().loadProject(p);
  store.getState().removeGuest(100);
  expect(store.getState().config.backup.jobs!.map((j) => j.guests)).toEqual([[101]]);
});

it('the address of StrataProx itself is not suggested to a device', () => {
  const { config } = sample('ceph-3-node');
  config.backup.pbsAddress = '';
  const suggested = () => planDevices(config, planNetwork(config)).find((d) => d.key === 'pbs')?.suggestion; // prettier-ignore
  const before = suggested();
  expect(before).toBeTruthy();
  noteOwnAddress(`https://${before}:8443`);
  expect(suggested()).not.toBe(before);
});
it('a new VM is under HA where the design says so', () => {
  const { config } = sample('ceph-3-node');
  const place = () => placeGuest(newGuest('linux', [], []), config, planNetwork(config)).ha;
  config.cluster.haRequired = true;
  expect(place()).toBe(true);
  config.cluster.haRequired = false;
  expect(place()).toBe(false);
});
