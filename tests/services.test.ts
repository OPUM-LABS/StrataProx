// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { restoreOrder } from '../src/engine/restoreScript.ts';
import { roundScript } from '../src/engine/roundScript.ts';
import {
  affected,
  guestOrder,
  needing,
  serviceViews,
  startOrder,
  startupCommand,
  startupLines,
  suggest,
  withoutBackup,
} from '../src/engine/services.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { search, searchEntries } from '../src/engine/search.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { withoutNotes } from '../src/lib/withoutNotes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, ServiceSchema, type ProjectData, type Service } from '../src/model/schema.ts'; // prettier-ignore
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { roundSandbox } from './roundSandbox.ts';

const svc = (id: string, guests: number[], over: Partial<Service> = {}): Service => ({
  ...{ id, name: id.toUpperCase(), guests, needs: [], contact: '', note: '' },
  ...over,
});
const ids = (list: readonly Service[]) => list.map((s) => s.id);

function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
const liveOf = (p: ProjectData) =>
  Object.values(p.servers).find((f) => f.guests.list)!.guests.list!;
const readAt = (p: ProjectData) =>
  Math.max(...Object.values(p.servers).map((f) => Date.parse(f.collectedAt)));

describe('the order of services', () => {
  const all = [svc('sweb', [5], { needs: ['serp'] }), svc('serp', [3, 4], { needs: ['sad'] }), svc('smail', [6, 1], { needs: ['sad', 'sgone'] }), svc('sad', [1, 2])]; // prettier-ignore

  it('puts what others need first, and each guest once', () => {
    expect(ids(startOrder(all))).toEqual(['sad', 'serp', 'sweb', 'smail']);
    expect(guestOrder(all)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('comes to an end when two need each other', () => {
    const ring = [svc('sa', [1], { needs: ['sb'] }), svc('sb', [2], { needs: ['sa'] })];
    expect(ids(startOrder(ring))).toEqual(['sb', 'sa']);
    expect(ids(needing(ring, 'sa'))).toEqual(['sb']);
  });

  it('knows who needs one by way of another', () => {
    expect(ids(needing(all, 'sad'))).toEqual(['sweb', 'serp', 'smail']);
  });

  it('is the one of a restore too, the rest after it', () => {
    const p = createDefaultProject();
    const g = (id: number, ha = false) => ({ id, ha, onboot: false }) as ProjectData['guests'][number]; // prettier-ignore
    expect(restoreOrder([g(1), g(2), g(3, true), g(9)], [svc('sx', [9, 2])]).map((x) => x.id)).toEqual([9, 2, 3, 1]); // prettier-ignore
    expect(p.services).toBeUndefined();
  });
});

describe('what stands still', () => {
  const all = [svc('serp', [3, 4], { needs: ['sad'] }), svc('sad', [1, 2]), svc('sother', [8])];

  it('is every service with a guest that stops, then those that need it', () => {
    const hits = affected(all, [2]);
    expect(hits.map((h) => [h.service.id, h.guests, h.because])).toEqual([
      ['sad', [2], []],
      ['serp', [], ['SAD']],
    ]);
    // Hit itself: that says more than that it needs the other.
    expect(affected(all, [2, 4]).map((h) => [h.service.id, h.guests])).toEqual([['serp', [4]], ['sad', [2]]]); // prettier-ignore
    expect(affected(all, [99])).toEqual([]);
  });
});

describe('a service as last read', () => {
  it('runs, runs in part, is off, or nobody knows', () => {
    const p = cluster();
    const live = liveOf(p);
    const on = live.filter((g) => g.running).map((g) => g.id);
    expect(on.length).toBeGreaterThan(1);
    const [a, b] = on;
    const state = (guests: number[]) => {
      p.services = [svc('sx', guests)];
      return serviceViews(p, readAt(p))[0]!.state;
    };
    expect(state([a!, b!])).toBe('on');
    live.find((g) => g.id === b)!.running = false;
    for (const f of Object.values(p.servers))
      f.guests.list?.forEach((g) => g.id === b && (g.running = false));
    expect([state([a!, b!]), state([b!]), state([])]).toEqual(['part', 'off', 'empty']);
    // One that is not there any more does not hide that the others run.
    expect(state([a!, 7777])).toBe('on');
    expect(serviceViews(p, readAt(p))[0]!.parts[1]!.state).toBe('gone');
    p.servers = {};
    expect(state([a!])).toBe('unknown');
  });

  it('is among the problems of the day and of the night, unless it may be off', () => {
    const p = cluster();
    const id = liveOf(p).find((g) => g.running)!.id;
    const now = readAt(p);
    const told = () =>
      problemsOf(operationOf(p, now, 'en')).filter((l) => l.help === 'serviceOff').map((l) => l.text); // prettier-ignore
    p.services = [svc('serp', [id], { name: 'ERP' })];
    expect(told()).toEqual([]);
    for (const f of Object.values(p.servers))
      f.guests.list?.forEach((g) => g.id === id && (g.running = false));
    expect(told()).toEqual(['The service “ERP” is off.']);
    const night = nightReport(p, new Date(now), 'en', String);
    expect(night.problems.find((x) => x.key === 'service:serp')?.text).toContain('ERP');
    p.services[0]!.mayBeOff = true;
    expect(told()).toEqual([]);
    // Deleted is no matter of being switched off.
    p.services[0]!.guests.push(7777);
    p.services[0]!.mayBeOff = undefined;
    p.services[0]!.guests.shift();
    p.services[0]!.guests.unshift(liveOf(p).find((g) => g.running)!.id);
    expect(told()[0]).toContain('Not on the servers any more: 7777');
  });

  it('comes back whole only when every guest has a good backup', () => {
    const p = cluster();
    const [a, b] = liveOf(p);
    const now = readAt(p);
    const read = Object.values(p.servers)[0]!;
    const copy = (id: number, over = {}) => ({ id, count: 1, newest: now / 1000 - 3600, verified: true, lastGood: null, damaged: 0, ...over }); // prettier-ignore
    const bad = (guests: object[]) => {
      for (const f of Object.values(p.servers)) delete f.stored;
      read.stored = [{ storage: 'pbs1', type: 'pbs', guests }] as never;
      p.services = [svc('sx', [a!.id, b!.id])];
      return withoutBackup(serviceViews(p, now)[0]!.parts).map((x) => [x.id, x.backup]);
    };
    expect(bad([copy(a!.id), copy(b!.id)])).toEqual([]);
    expect(bad([copy(a!.id)])).toEqual([[b!.id, 'none']]);
    expect(bad([copy(a!.id, { verified: false }), copy(b!.id, { newest: 1 })])).toEqual([[a!.id, 'damaged'], [b!.id, 'old']]); // prettier-ignore
  });
});

describe('suggestions', () => {
  const g = (id: number, name: string, pool = '') => ({ id, name, pool });

  it('come from pools, moves and names, in a likely order', () => {
    const list = [g(101, 'erp-web'), g(102, 'erp-app'), g(103, 'erp-sql'), g(104, 'mail1', 'mail'), g(105, 'mailgw', 'mail'), g(106, 'shop'), g(107, 'shopdb'), g(108, 'test-a'), g(109, 'test-b')]; // prettier-ignore
    const moves = [{ name: 'shop', vmid: 106, dependsOn: 'shopdb, nowhere' }] as never;
    expect(suggest([], list, moves)).toEqual([
      { name: 'mail', guests: [104, 105], why: 'pool', links: [] },
      { name: 'shop', guests: [107, 106], why: 'moved', links: [] },
      { name: 'ERP', guests: [103, 102, 101], why: 'name', links: [] },
    ]);
  });

  it('leave out what is in a service, and names that are taken', () => {
    const list = [g(101, 'erp-web'), g(102, 'erp-app'), g(103, 'crm-a'), g(104, 'crm-b')];
    expect(suggest([svc('s1', [101])], list).map((x) => x.name)).toEqual(['CRM']);
    // One alone is none, and what a machine is says nothing about what it is for.
    expect(suggest([], [g(1, 'erp'), g(2, 'erp-web'), g(3, 'wiki'), g(4, 'web1'), g(5, 'web2')]).map((x) => x.guests)).toEqual([[1, 2]]); // prettier-ignore
    expect(suggest([svc('s1', [], { name: 'crm' })], list).map((x) => x.name)).toEqual(['ERP']);
  });
});

describe('services in the project', () => {
  const NOW = new Date('2026-12-25T10:00:00Z');
  const store = () => createProjectStore(undefined, () => NOW);

  it('hold each guest once, and are valid without all the rest', () => {
    expect(ServiceSchema.parse({ id: 's1', name: ' ERP ', guests: [101, 101, 102] })).toEqual({ id: 's1', name: 'ERP', guests: [101, 102], needs: [], contact: '', note: '' }); // prettier-ignore
    expect(ServiceSchema.safeParse({ id: 'S 1', name: 'x', guests: [] }).success).toBe(false);
  });

  it('follow a guest that gets another number, and let go of a deleted one', () => {
    const s = store();
    s.getState().loadProject(cluster());
    const own = s.getState().guests[0]!;
    const planned = { ...own, id: 9001, name: 'planned', adopted: false, seen: undefined };
    s.getState().saveGuest(planned);
    s.getState().setServices(() => [svc('s1', [own.id, 9001])]);
    s.getState().saveGuest({ ...planned, id: 9002 }, 9001);
    expect(s.getState().services![0]!.guests).toEqual([own.id, 9002]);
    s.getState().removeGuest(9002);
    expect(s.getState().services![0]!.guests).toEqual([own.id]);
    // It still runs there, whatever the design says.
    s.getState().removeGuest(own.id);
    expect(s.getState().services![0]!.guests).toEqual([own.id]);
    // The last one is gone: nothing of it stays in the file.
    s.getState().setServices(() => []);
    expect('services' in pickProjectData(s.getState())).toBe(false);
  });

  it('go into no link, and nobody outside reads whom to call', () => {
    const p = createDefaultProject();
    p.services = [svc('s1', [101], { contact: 'Sam, 044 000 00 00', note: 'ring twice' })];
    expect('services' in sharedProject(p, { guests: true, servers: true })).toBe(false);
    expect(withoutNotes(p).services).toEqual([svc('s1', [101])]);
    expect(ProjectDataSchema.parse(JSON.parse(JSON.stringify(p))).services).toEqual(p.services);
  });

  it('are found by their name', () => {
    const { config } = createDefaultProject();
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en');
    const list = searchEntries(config, [], plan, 'en', undefined, [], [svc('s1', [101], { name: 'Payroll' })]); // prettier-ignore
    expect(search(list, 'payroll')[0]).toMatchObject({ id: 'service-s1', target: { hash: '#/services' } }); // prettier-ignore
  });
});

describe('services in the documents', () => {
  const text = (p: ProjectData, level: 'emergency' | 'full', locale: 'en' | 'de' = 'en') => {
    const config = { ...p.config, report: { ...p.config.report, level } };
    return JSON.stringify(buildReport({ ...p, config }, { locale }).report.chapters);
  };

  it('are on the emergency sheet with whom to call, elsewhere without', () => {
    const p = cluster();
    const [a, b] = liveOf(p);
    p.services = [svc('serp', [b!.id, a!.id], { name: 'ERP', needs: ['sad'], contact: 'Sam 044' }), svc('sad', [], { name: 'Logins' })]; // prettier-ignore
    const sheet = text(p, 'emergency');
    expect(sheet).toContain('Sam 044');
    expect(sheet).toContain(`${b!.name} (${b!.id}) → ${a!.name} (${a!.id})`);
    expect(sheet).toContain('one after the other, each from its last VM to its first: ERP.');
    const full = text(p, 'full');
    expect(full).toContain('ERP');
    expect(full).not.toContain('Sam 044');
    expect(text(p, 'emergency', 'de')).toContain('Dienste und wen man anruft');
    delete p.services;
    expect(text(p, 'emergency')).not.toContain('Whom to call');
  });
});

describe('the order in Proxmox VE', SCRIPT_TEST, () => {
  const boxes: ReturnType<typeof roundSandbox>[] = [];
  afterEach(() => boxes.splice(0).forEach((b) => b.remove()));
  /** Server 1 with these guests, all of one service. */
  function on(ids: number[], ha: number[] = []): ProjectData {
    const p = cluster();
    const [one] = liveOf(p);
    const { host } = p.servers['1']!;
    const list = ids.map((id) => ({ ...one!, id, name: `g${id}`, node: host, type: 'vm' as const, check: { ...one!.check!, ha: ha.includes(id) } })); // prettier-ignore
    for (const f of Object.values(p.servers)) f.guests.list = structuredClone(list);
    p.services = [svc('sx', ids)];
    return p;
  }
  const run = (p: ProjectData, box: ReturnType<typeof roundSandbox>) => {
    const { script } = roundScript(p, { kind: 'services', step: 'order', server: 1 }, 'en')!;
    const r = spawnSync('bash', ['-s'], { input: script, encoding: 'utf8', env: { PATH: `${box.bin}:/usr/bin:/bin:/usr/sbin:/sbin`, ...box.env } }); // prettier-ignore
    return { status: r.status, out: r.stdout, err: r.stderr };
  };

  it('leaves out what high availability starts', () => {
    const p = on([102, 100, 101], [100]);
    expect(startupLines(p).map((l) => [l.id, l.order, l.ha])).toEqual([[102, 1, false], [100, 2, true], [101, 3, false]]); // prettier-ignore
    expect(startupCommand(startupLines(p)[0]!)).toBe('qm set 102 --startup order=1,up=30');
    expect(roundScript(on([100], [100]), { kind: 'services', step: 'order', server: 1 }, 'en')).toBeNull(); // prettier-ignore
    expect(roundScript(p, { kind: 'updates', step: 'order', server: 1 }, 'en')).toBeNull();
  });

  it('is set once, keeps the waiting times, and says what does not start by itself', () => {
    const p = on([102, 100, 101, 105]);
    const box = roundSandbox();
    boxes.push(box);
    [100, 101, 102].forEach((id) => box.put(id, 'pve1'));
    // Moved since the read.
    box.put(105, 'pve2');
    spawnSync('bash', ['-c', `printf 'onboot: 1\\nstartup: order=9,up=90,down=120\\n[old]\\nstartup: order=4\\n' > '${box.at('etc/pve/nodes/pve1/qemu-server/100.conf')}'`]); // prettier-ignore
    const r = run(p, box);
    // One of them is not here: the others are set, but it does not say that all went well.
    expect([r.status, r.err]).toEqual([1, '']);
    expect(box.log().filter((l) => l.startsWith('qm'))).toEqual([
      'qm set 102 --startup order=1,up=30',
      'qm set 100 --startup order=2,up=90,down=120',
      'qm set 101 --startup order=3,up=30',
    ]);
    expect(r.out).toContain('102 does not start by itself');
    expect(r.out).not.toContain('100 does not start by itself');
    expect(r.out).toContain('105 is not on this server any more.');
    box.clear();
    spawnSync('bash', ['-c', `printf 'onboot: 1\\nstartup: order=2,up=90,down=120\\n[old]\\nstartup: order=4\\n' > '${box.at('etc/pve/nodes/pve1/qemu-server/100.conf')}'`]); // prettier-ignore
    expect(run(p, box).out).toContain('starts as number 2 already');
    expect(box.log().filter((l) => l.startsWith('qm set 100'))).toEqual([]);
  });
});
