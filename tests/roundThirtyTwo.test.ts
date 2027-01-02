// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { stepOutcomes } from '../src/components/wizard/outcomes.ts';
import { lastRestore } from '../src/engine/asRead.ts';
import { backupGuests } from '../src/engine/backupGuests.ts';
import { tooLarge } from '../src/engine/backupRoom.ts';
import { COLLECTOR_VERSION } from '../src/engine/collectorScript.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { goHome } from '../src/engine/deadServer.ts';
import { handoverPackage } from '../src/engine/handoverPackage.ts';
import { countMoves, leftBehind, moveCommands } from '../src/engine/moves.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { awaySince } from '../src/engine/outages.ts';
import { withPortsAsRead } from '../src/engine/portsLikeOthers.ts';
import { applyRead } from '../src/engine/applyRead.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { restorePlace } from '../src/engine/restoreTest.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { nameOfEdits } from '../src/lib/editFacts.ts';
import { asAccepted } from '../src/lib/operation.ts';
import { arrivals } from '../src/lib/ordered.ts';
import { homeEvents, homeOfProject } from '../src/lib/projectHome.ts';
import { xlsx } from '../src/lib/xlsx.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { usesPbs } from '../src/model/backupTargets.ts';
import { withManagementNet } from '../src/model/maintenance.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { MoveSchema, type ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { isEdit } from '../src/store/projectLibrary.ts';
import { endSetup, sayInUse } from '../src/store/endSetup.ts';
import { createProjectStore, pickProjectData, projectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What the eight of round 32 met. */

const grown = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const words = (x: unknown): string =>
  typeof x === 'string' ? x : x && typeof x === 'object' ? Object.values(x).map(words).join(' ') : ''; // prettier-ignore

describe('a server that was away', () => {
  /** pve1 fails after a read, its guest runs on pve2, and it comes back. */
  const night = () => {
    const p = grown();
    const store = createProjectStore();
    store.getState().loadProject(p);
    const at = (minute: number) => new Date(Date.UTC(2027, 0, 2, 9, minute)).toISOString();
    const read = (minute: number, online: string[], where: string, hosts = online) => {
      for (const [n, f] of Object.entries(p.servers)) {
        if (!hosts.includes(f.host)) continue;
        const next: ServerFacts = structuredClone(f);
        next.collectedAt = at(minute);
        next.live.online = online;
        next.guests.list = next.guests.list!.map((g) => (g.node === 'pve1' ? { ...g, node: where, running: true } : g)); // prettier-ignore
        store.getState().storeServer(Number(n), next);
      }
    };
    const all = ['pve1', 'pve2', 'pve3'];
    read(0, all, 'pve1');
    read(4, ['pve2', 'pve3'], 'pve2');
    return { store, read, all, at };
  };
  it('is in what happened last, also once it is back, and its guests are named', () => {
    const { store, read, all, at } = night();
    read(10, all, 'pve2');
    const p = pickProjectData(store.getState());
    const kinds = homeEvents(p).map((e) => e.kind);
    expect(kinds).toContain('serverFailed');
    expect(kinds).toContain('serverBack');
    expect(kinds.at(-1)).toBe('created');
    const away = awaySince(p.servers, Date.parse(at(11)));
    expect(away).toHaveLength(1);
    expect(away[0]!.host).toBe('pve1');
    expect(away[0]!.guests.every((g) => g.on === 'pve2')).toBe(true);
    // One outage, however often it was read meanwhile.
    expect(p.servers['1']!.outages).toHaveLength(1);
  });
  it('is no outage while somebody works on it', () => {
    const { store, read, all } = night();
    expect(store.getState().servers['1']!.outages).toHaveLength(1);
    store.setState({ servers: Object.fromEntries(Object.entries(store.getState().servers).map(([k, f]) => [k, { ...f, outages: undefined }])) as never }); // prettier-ignore
    store.setState({ change: { name: 'x', startedAt: '2027-01-02T09:05:00.000Z', before: store.getState().config, repair: { kind: 'server', node: 1 } } as never }); // prettier-ignore
    read(6, ['pve2', 'pve3'], 'pve2');
    expect(store.getState().servers['1']!.outages).toBeUndefined();
    expect(all).toHaveLength(3);
  });
  it('is kept by the reads of the service as well, which write into the project themselves', () => {
    const text = (minute: number, online: string[], hosts = online) =>
      JSON.stringify({
        strataprox: 'collector-bundle',
        version: COLLECTOR_VERSION,
        name: 'pve2',
        servers: fakeCluster((s) => {
          s.collectedAt = new Date(Date.UTC(2027, 0, 2, 9, minute)).toISOString();
          for (const n of s.cluster.status) if (n.type === 'node') n.online = online.includes(n.name) ? 1 : 0; // prettier-ignore
        }).filter((s) => hosts.includes(s.system.hostname)),
        errors: [],
      });
    const all = ['pve1', 'pve2', 'pve3'];
    let p = grown();
    p = applyRead(p, text(0, all)) ?? p;
    p = applyRead(p, text(4, ['pve2', 'pve3'])) ?? p;
    expect(p.servers['1']!.outages).toHaveLength(1);
    p = applyRead(p, text(10, all)) ?? p;
    expect(p.servers['1']!.outages).toHaveLength(1);
    expect(p.servers['1']!.outages![0]!.back).toBe('2027-01-02T09:10:00.000Z');
    expect(homeEvents(p).map((e) => e.kind)).toContain('serverBack');
  });
  it('has its guests brought back on another one', () => {
    const { store } = night();
    const { config, servers, guests } = store.getState();
    const live = Object.values(servers)[1]!.guests.list![0]!;
    const place = restorePlace(config, servers, guests, { ...live, node: 'pve1' });
    expect(place?.host).not.toBe('pve1');
  });
});

describe('an order', () => {
  const sent = {
    ssd: { count: 8, item: 'SSD', paid: 'ssd', came: 4, cost: 455 },
    server: { count: 2, item: 'Server', paid: 'server' },
    cable: { count: 3, item: 'Cable' },
  };
  it('can come in parts, at another price', () => {
    expect(arrivals(sent, { ssd: 400, server: 1000 })).toEqual({ pieces: 13, came: 4, agreed: 5200, total: 5640, still: 3820, otherPrice: true, noPrice: 1 }); // prettier-ignore
  });
  it('keeps what has arrived when something more is ordered', () => {
    const store = createProjectStore();
    store.getState().setOrdered(sent);
    store.getState().setArrived('server', { came: 1 });
    const { came: _a, cost: _b, ...again } = sent.ssd;
    expect([_a, _b]).toEqual([4, 455]);
    store.getState().setOrdered({ ssd: again, server: { ...sent.server, count: 3 } });
    expect(store.getState().config.order!.sent).toMatchObject({ ssd: { came: 4, cost: 455 }, server: { count: 3, came: 1 } }); // prettier-ignore
  });
  it('is no name of a change, and nobody else reads what was paid', async () => {
    const p = grown();
    const after = structuredClone(p.config);
    after.cluster.clusterName = 'other';
    after.order = { prices: { 'servers#6a78': 1100 } };
    expect(nameOfEdits(p.config, after, MESSAGES.en)).not.toContain('servers#');
    p.config.order = { prices: { a: 4711.25 }, sent };
    p.change = { name: 'x', startedAt: p.config.meta.updatedAt, before: structuredClone(p.config), sent } as never; // prettier-ignore
    const files = await handoverPackage(p, { locale: 'en', picture: () => Promise.resolve({ png: new Uint8Array(), width: 1, height: 1 } as never) }); // prettier-ignore
    const text = files.map((f) => (typeof f.data === 'string' ? f.data : '')).join('\n');
    expect(text).not.toMatch(/4711\.25|"cost"|"paid"|"prices"/);
  });
  it('asks once for all new servers', () => {
    const p = grown();
    p.config.cluster.nodeCount = 5;
    const next = withPortsAsRead(p.config, 4, p.servers);
    expect(next.network.nodePorts?.['4']).toBeDefined();
    expect(next.network.nodePorts?.['5']).toEqual(next.network.nodePorts?.['4']);
  });
});

describe('what the papers and Today say', () => {
  it('a restore somebody wrote down is a restore', () => {
    const log = { task: 'operate.restore-test', title: 'x', day: '2027-01-02', who: '', result: 'ok' as const, note: 'nobody signed in' }; // prettier-ignore
    expect(lastRestore({ taskLog: [log] })).toEqual({ day: '2027-01-02', name: '', note: 'nobody signed in' }); // prettier-ignore
    const p = { ...grown(), taskLog: [log] };
    p.config.report.level = 'page';
    const text = words(buildReport(p, { locale: 'en' }).report.chapters);
    expect(text).not.toContain('no test is on record yet');
  });
  it('an accepted guest without a backup leaves Today, also beside the copy of a restore test', () => {
    const p = grown();
    for (const f of Object.values(p.servers)) {
      const [g] = f.guests.list!;
      f.guests.list = [{ ...g!, check: { ...g!.check!, backup: false } }, { ...g!, id: 9000, name: `restore-test-${g!.id}`, check: { ...g!.check!, backup: false } }]; // prettier-ignore
    }
    const id = Object.values(p.servers)[0]!.guests.list![0]!.id;
    const riskAcceptances = { 'live.guest-backup': { fingerprint: `severity=warning;guests=${id}` } } as never; // prettier-ignore
    const line = { state: 'fail', help: 'uncovered', text: 'x' } as const;
    expect(asAccepted({ riskAcceptances }, p.servers, 'en')(line).state).toBe('pass');
  });
  it('the console of a server is not on the port of the server', () => {
    const p = grown();
    p.config = withManagementNet(p.config);
    p.config.network.oob.addresses = { 1: '192.168.10.201' };
    p.config.report.level = 'full';
    const rows = buildReport(p, { locale: 'en' }).report.chapters.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'table' ? b.rows.map(words) : []))); // prettier-ignore
    const row = rows.find((r) => r.startsWith('192.168.10.201'));
    expect(row).toContain('BMC');
  });
  it('a guest that is only planned counts with all of its disks', () => {
    const p = grown();
    const g = {
      ...structuredClone(p.guests[0]!),
      id: 555,
      name: 'new',
      diskGb: 1000,
      disks: [],
      seen: false,
      draft: false,
    };
    for (const f of Object.values(p.servers)) f.live.storageStatus = f.live.storageStatus?.map((s) => ({ ...s, usedBytes: 1e9 })) ?? null; // prettier-ignore
    const only = backupGuests({ config: p.config, guests: [g], servers: p.servers });
    expect(only!.dataTb).toBeGreaterThan(1);
  });
  it('the largest stays out until the others fit', () => {
    const g = (id: number, diskGb: number) => ({ id, diskGb, disks: [], storage: '' }) as never;
    expect([...tooLarge([1, 2], [g(1, 12_000), g(2, 40)], 900 * 2 ** 30)]).toEqual([1]);
  });
});

describe('a move', () => {
  const m = (id: string, more: object) => MoveSchema.parse({ id, name: id, disks: [100], ...more });
  it('names what was left behind in an evening that is over', () => {
    const list = [m('m1', { evening: 1, state: 'moved' }), m('m2', { evening: 1 }), m('m3', { evening: 2 })]; // prettier-ignore
    expect(leftBehind(list, ['2027-01-01', '2027-01-08'], '2027-01-02')).toEqual([{ day: '2027-01-01', names: ['m2'] }]); // prettier-ignore
  });
  it('copies neither a domain controller nor what is here', () => {
    const { migration } = grown().config;
    const list = [m('m1', { state: 'confirmed' }), m('m2', { dc: true }), m('m3', {})];
    expect(countMoves(migration, 0, list, true).gb).toBe(100);
  });
  it('makes every disk of a Windows VM fast', () => {
    const { config } = grown();
    const win = m('m1', { os: 'Microsoft Windows Server 2022', disks: [100, 1500], vmid: 300 });
    const then = moveCommands(win, config, planNetwork(config)).virtio![1];
    expect(then).toMatch(/--scsi1 "\$V"[\s\S]*--scsi0 "\$V"[^\n]*qm start 300/);
  });
});

describe('remote maintenance into another network', () => {
  it('has a step that names each device, the switches last', () => {
    const p = grown();
    p.config = withManagementNet(p.config);
    p.config.network.oob.addresses = { 1: '192.168.10.201', 2: '192.168.10.202' };
    p.config.network.oob.given = { 'switch-0': '192.168.10.2' };
    const target = structuredClone(p.config);
    target.network.oob = { placement: 'shared', vlan: 99, subnet: '192.0.2.0/24', addresses: { 1: '192.0.2.11' }, given: { 'switch-0': '192.0.2.2' } }; // prettier-ignore
    const change = { name: 'x', startedAt: p.config.meta.updatedAt, before: p.config } as never;
    const plan = buildChangePlan(target, change, 'en', p.servers);
    const step = plan.change.find((s) => s.id.endsWith('maintenanceNet'))!;
    expect(step.commands).toContain('192.168.10.201 → 192.0.2.11');
    expect(step.commands).toContain('VLAN 99');
    const lines = step.commands!.split('\n');
    expect(lines.findIndex((l) => l.includes('192.0.2.2'))).toBeGreaterThan(lines.findIndex((l) => l.includes('192.0.2.11'))); // prettier-ignore
    expect(plan.unplanned).not.toContain('oob');
  });
});

describe('smaller ones', () => {
  it('guests that are still to come are in the sum, and the paper says so', () => {
    const p = grown();
    p.config.cluster.compute.loadFrom = 'guests';
    p.config.report.level = 'full';
    const facts = () => buildReport(p, { locale: 'en' }).report.chapters.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'table' ? b.rows.map(words) : []))).filter((r) => r.includes('still to come')); // prettier-ignore
    expect(facts()).toEqual([]);
    p.guests = [...p.guests, { ...structuredClone(p.guests[0]!), id: 556, name: 'soon', seen: false, draft: false }]; // prettier-ignore
    expect(facts()).toHaveLength(1);
    expect(facts()[0]).toContain('with 1 guest that is still to come');
  });
  it('no guest chosen for HA is no promise', () => {
    const c = createDefaultProject().config;
    c.cluster.haRequired = true;
    const ha = (n?: number) =>
      stepOutcomes(c, planNetwork(c), MESSAGES.en, n).ha.map((o) => o.tone);
    expect(ha(0)).toEqual(['warn']);
    expect(ha(3)).toEqual(ha());
  });
  it('pieces that have not come stand on Home, and are never the next step', () => {
    const base = { state: 'running', inUse: true, begun: true, problems: [], warnings: [], rounds: [], readAt: '2027-01-02T09:00:00.000Z', doubt: false, design: [], counts: { critical: 0, warning: 0, info: 0, accepted: 0 }, due: 0, planLeft: false, loss: { open: 0, total: 8 } }; // prettier-ignore
    const home = (came: number) =>
      homeOfProject({ ...base, parcels: { pieces: 13, came } } as never);
    expect(home(4).next).toBeNull();
    expect(home(4).open).toContainEqual({ kind: 'parcels', left: 9, of: 13 });
    expect(home(13).open.some((i) => i.kind === 'parcels')).toBe(false);
  });
  it('a read that came in on another tab is no edit there', () => {
    const p = grown();
    const more = structuredClone(p);
    for (const f of Object.values(more.servers)) f.collectedAt = '2027-01-02T10:00:00.000Z';
    const text = (x: ProjectData) => JSON.stringify(JSON.parse(serializeProject(x, new Date(0))));
    expect(isEdit(text(more), text(p))).toBe(false);
    more.config.cluster.clusterName = 'other';
    expect(isEdit(text(more), text(p))).toBe(true);
    expect(isEdit(null, text(p))).toBe(true);
  });
  it('what HA does not bring back has its command', () => {
    const g = { id: 7, name: 'mail', type: 'vm', node: 'pve2', running: true } as never;
    const { commands } = goHome('pve3', 'pve2', [], [], false, 'en', [g]);
    expect(commands.join('\n')).toContain('ha-manager migrate vm:7 pve3');
    expect(goHome('pve3', 'pve2', [], [], false, 'en').commands.join('\n')).not.toContain(
      'ha-manager',
    );
  });
  it('an Excel file carries its sums', () => {
    const cells = [{ formula: 'SUM(A1:A2)', result: 42.5 }, { formula: 'A1' }];
    const file = new TextDecoder('latin1').decode(xlsx({ name: 'x', columns: [9, 9], rows: [{ cells }], merges: [], repeat: 1, title: '', author: '', footer: '' } as never)); // prettier-ignore
    expect(file).toContain('<f>SUM(A1:A2)</f><v>42.5</v>');
    expect(file).toContain('<f>A1</f></c>');
  });
});

describe('a deployment begun once more', () => {
  it('and given up leaves the cluster that runs as it is', () => {
    projectStore.setState({ deployed: { at: '2027-01-01T00:00:00.000Z', complete: true } });
    endSetup(false, 'en');
    expect(projectStore.getState().deployed?.complete).toBe(true);
  });

  it('leaves the backup steps open while no server has the backup storage', () => {
    const p = grown();
    for (const f of Object.values(p.servers)) f.storages = (f.storages ?? []).filter((x) => x.type !== 'pbs'); // prettier-ignore
    projectStore.getState().loadProject(p);
    const { config } = projectStore.getState();
    expect(usesPbs(config)).toBe(true);
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en', {});
    const saves = [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster].filter((s) => s.phase === 'backup' && s.kind !== 'check'); // prettier-ignore
    expect(saves.length).toBeGreaterThan(0);
    sayInUse(plan, 'en');
    const ticked = projectStore.getState().checklistState;
    expect(saves.filter((s) => ticked[s.key])).toEqual([]);
  });
});
