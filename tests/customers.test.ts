// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Activity } from '../service/activity.ts';
import { Customers } from '../service/customers.ts';
import { checkDataFormat, noteLimits } from '../service/dataFormat.ts';
import { Presence } from '../service/presence.ts';
import { Projects } from '../service/projects.ts';
import { Scope } from '../service/scope.ts';
import { Security } from '../service/security.ts';
import { Servers } from '../service/servers.ts';
import { OWN_CUSTOMER, parseRights, projectRight, sameRights, tidy, type Rights } from '../src/lib/rights.ts'; // prettier-ignore
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';

/** Two customers with a project and a connection each, and one of our own. */
const NORD = '11111111-1111-4111-8111-111111111111';
const SUED = '22222222-2222-4222-8222-222222222222';
const OFFICE = '33333333-3333-4333-8333-333333333333';
const NEW = '44444444-4444-4444-8444-444444444444';
const NORD_PVE = 'aaaaaaaaaaaaaaaa';
const SUED_PVE = 'bbbbbbbbbbbbbbbb';

let dir = '';
let customers: Customers;
let projects: Projects;
let servers: Servers;
let activity: Activity;
let presence: Presence;
let security: Security;
let nord = '';
let sued = '';

const project = (name: string, follows?: string): ProjectData => {
  const p = createDefaultProject(new Date('2026-12-25T00:00:00Z'));
  p.config.meta.name = name;
  if (follows) p.follows = follows;
  return p;
};
const read = (host: string) => JSON.stringify({ strataprox: 'collector-bundle', secretOf: host });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-customers-'));
  const entry = (id: string, address: string) => ({ id, address, hostKey: 'ssh-ed25519 AAAA', collector: '', last: { at: '2026-12-25T00:00:00Z', name: address, servers: 3, failed: 0 }, error: null }); // prettier-ignore
  writeFileSync(join(dir, 'servers.json'), JSON.stringify([entry(NORD_PVE, 'nord-pve1'), entry(SUED_PVE, 'sued-pve1')])); // prettier-ignore
  servers = new Servers(dir, () => {});
  for (const [id, host] of [
    [NORD_PVE, 'nord'],
    [SUED_PVE, 'sued'],
  ] as const)
    // prettier-ignore
    writeFileSync(join(dir, 'reads', `${id}.json`), read(host));
  projects = new Projects(dir);
  customers = new Customers(dir);
  projects.belongs = (p, s) => customers.ofProject(p) === customers.ofServer(s);
  const south = project('Süd', SUED_PVE);
  south.taskLog = [{ task: 'operate.updates', title: 'Updates', day: '2026-12-20', who: 'Petra', result: 'ok', note: 'Dr. Süd: 079 555 00 11' }, { task: 'operate.disks', title: '', day: '2026-12-21', who: '', result: 'ok', note: '', by: 'read' }]; // prettier-ignore
  projects.save(NORD, null, serializeProject(project('Nord', NORD_PVE)));
  projects.save(SUED, null, serializeProject(south), { by: 'Petra' });
  projects.save(OFFICE, null, serializeProject(project('Office')));
  nord = customers.add('Nordlicht');
  sued = customers.add('Sonnental');
  customers.giveProject(NORD, nord);
  customers.giveProject(SUED, sued);
  customers.giveServer(NORD_PVE, nord);
  customers.giveServer(SUED_PVE, sued);
  activity = new Activity();
  presence = new Presence();
  security = new Security(dir, () => {}, servers);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ask = async (
  rights: Rights | 'admin',
  path: string,
  body: object | null = null,
  by = 'Someone',
) => {
  // prettier-ignore
  const user = rights === 'admin' ? { role: 'admin' as const, rights: {} } : { role: 'member' as const, rights }; // prettier-ignore
  const url = new URL(path, 'http://x');
  const r = await api(
    { servers, deployments: null, projects, customers, presence, activity, security, by, browser: by, scope: new Scope(user, customers, projects) }, // prettier-ignore
    url.pathname,
    url.searchParams,
    body && JSON.stringify(body),
  );
  const text = String(r?.body ?? '');
  return { status: r?.status ?? 404, text, json: text ? JSON.parse(text) : null };
};
const names = async (rights: Rights) =>
  ((await ask(rights, '/api/projects')).json.projects as { name: string }[]).map((p) => p.name).sort(); // prettier-ignore

describe('rights', () => {
  it('come from the customer, with exceptions for single projects in both directions', async () => {
    expect(await names({})).toEqual([]);
    expect(await names({ customers: { [nord]: 'view' } })).toEqual(['Nord']);
    expect(await names({ all: 'view' })).toEqual(['Nord', 'Office', 'Süd']);
    expect(await names({ all: 'view', customers: { [sued]: 'none' } })).toEqual(['Nord', 'Office']);
    expect(await names({ projects: { [SUED]: 'view' } })).toEqual(['Süd']);
    expect(await names({ customers: { [nord]: 'edit' }, projects: { [NORD]: 'none' } })).toEqual(
      [],
    );
    expect(projectRight({ all: 'edit', projects: { [NORD]: 'view' } }, NORD, nord)).toBe('view');
    // A customer of tomorrow: only “all” covers them.
    const later = customers.add('Later');
    customers.giveProject(OFFICE, later);
    expect(await names({ customers: { [nord]: 'view' } })).toEqual(['Nord']);
    expect(await names({ all: 'view' })).toContain('Office');
  });

  it('are kept as short as they are, and read only as what they are', () => {
    const of = (id: string) => (id === NORD ? 'n' : 's');
    expect(tidy({ all: 'view', customers: { n: 'view', s: 'none' }, projects: { [NORD]: 'view', [SUED]: 'view' } }, of)) // prettier-ignore
      .toEqual({ all: 'view', customers: { s: 'none' }, projects: { [SUED]: 'view' } });
    expect(tidy({ customers: { n: 'none' } }, of)).toEqual({});
    for (const bad of [
      null,
      [],
      { all: 'admin' },
      { customers: { n: 'root' } },
      { customers: { '../x': 'view' } },
      { team: 1 },
    ])
      // prettier-ignore
      expect(parseRights(bad), JSON.stringify(bad)).toBeNull();
    expect(parseRights({ all: 'edit', more: 1 })).toEqual({ all: 'edit' });
    expect(sameRights({ customers: { a: 'view', b: 'edit' } }, { customers: { b: 'edit', a: 'view' } })).toBe(true); // prettier-ignore
  });
});

describe('somebody of one customer', () => {
  const keller: Rights = { customers: {} };
  beforeEach(() => void (keller.customers = { [nord]: 'edit' }));

  it('hears nothing about another one, wherever they ask', async () => {
    const theirs = [
      `/api/projects/${SUED}`,
      `/api/projects/${SUED}/revisions`,
      `/api/projects/${SUED}/revisions/1`,
      `/api/servers/${SUED_PVE}/read`,
      `/api/servers/${SUED_PVE}/history`,
      `/api/servers/${SUED_PVE}/history/2026-12-24`,
      `/api/security/${SUED_PVE}`,
    ];
    for (const path of theirs) {
      const r = await ask(keller, path);
      expect([path, r.status, r.json]).toEqual([path, 404, { error: 'notFound' }]);
    }
    // The same as for one that does not exist.
    expect((await ask(keller, `/api/projects/${NEW}`)).json).toEqual({ error: 'notFound' });
    activity.begin({ kind: 'read', name: 'sued-pve1', server: SUED_PVE });
    activity.begin({ kind: 'read', name: 'nord-pve1', server: NORD_PVE });
    const seen = [];
    for (const path of [
      '/api/projects',
      '/api/projects/deleted',
      '/api/servers',
      '/api/activity',
      `/api/security/count?of=${SUED_PVE}`,
    ])
      // prettier-ignore
      seen.push((await ask(keller, path)).text);
    expect(seen.join()).toContain('nord-pve1');
    expect(seen.join()).not.toMatch(/sued|Süd|Sonnental|22222222|bbbbbbbb|Office/);
    // The key that opens the servers is for administrators.
    expect((await ask(keller, '/api/servers')).json.key).toBe('');
    expect((await ask(keller, '/api/customers')).status).toBe(404);
  });

  it('changes nothing of another one', async () => {
    const text = serializeProject(project('taken over'));
    for (const [path, body] of [
      [`/api/projects/${SUED}`, { base: 1, text }],
      [`/api/projects/${SUED}`, { base: null, text }],
      [`/api/projects/${SUED}/remove`, { base: 1 }],
      [`/api/projects/${SUED}/restore`, { base: 1, revision: 1 }],
      [`/api/projects/${SUED}/mark`, { name: 'x' }],
      [`/api/servers/${SUED_PVE}/read`, {}],
      [`/api/servers/${SUED_PVE}/stop`, {}],
      [`/api/security/${SUED_PVE}/check`, {}],
      [`/api/security/${SUED_PVE}/accept`, { hole: 'x' }],
    ] as const) {
      const r = await ask(keller, path, body);
      expect([path, r.status], r.text).toEqual([path, 404]);
      expect(r.text).not.toContain('Süd');
    }
    expect(projects.get(SUED).revision).toBe(1);
  });

  it('does not get at a connection by naming it in a project', async () => {
    const thief = serializeProject(project('Nord', SUED_PVE));
    expect((await ask(keller, `/api/projects/${NORD}`, { base: 1, text: thief })).status).toBe(403);
    expect((await ask(keller, `/api/projects/${NEW}`, { base: null, text: thief, customer: nord })).status).toBe(403); // prettier-ignore
    const device = project('Nord', NORD_PVE);
    device.devices = [{ connection: SUED_PVE }];
    expect((await ask(keller, `/api/projects/${NORD}`, { base: 1, text: serializeProject(device) })).status).toBe(403); // prettier-ignore
    // Even if it were in there: a read of one customer never reaches a project of another.
    projects.save(NORD, 1, thief);
    expect((await ask(keller, `/api/servers/${SUED_PVE}/read`)).status).toBe(404);
    projects.takeRead(SUED_PVE, read('sued'));
    expect(projects.get(NORD).revision).toBe(2);
  });

  it('makes new projects only for their own customer', async () => {
    const text = serializeProject(project('One more'));
    const make = (customer?: string) =>
      ask(keller, `/api/projects/${NEW}`, { base: null, text, ...(customer && { customer }) });
    for (const other of [undefined, sued, OWN_CUSTOMER, 'nobody'])
      expect((await make(other)).status, String(other)).toBe(403);
    expect(projects.ids()).not.toContain(NEW);
    expect((await make(nord)).status).toBe(200);
    expect(customers.ofProject(NEW)).toBe(nord);
    expect(await names(keller)).toEqual(['Nord', 'One more']);
  });

  it('brings back only what was theirs, and deletes nothing for good', async () => {
    projects.remove(NORD, 1);
    projects.remove(SUED, 1);
    const all = projects.deletedProjects();
    const key = (id: string) => all.find((d) => d.id === id)!.key;
    const seen = (await ask(keller, '/api/projects/deleted')).json.deleted as { name: string }[];
    expect(seen.map((d) => d.name)).toEqual(['Nord']);
    expect((await ask(keller, `/api/projects/deleted/${key(SUED)}/restore`, {})).status).toBe(404);
    expect((await ask(keller, `/api/projects/deleted/${key(NORD)}/purge`, {})).status).toBe(403);
    expect((await ask(keller, `/api/projects/deleted/${key(NORD)}/restore`, {})).status).toBe(200);
    // Nor does a new project under the ID of the deleted one take it over.
    const text = serializeProject(project('Mine'));
    const taken = await ask(keller, `/api/projects/${SUED}`, { base: null, text, customer: nord });
    expect(taken.status).toBe(404);
    expect(customers.ofProject(SUED)).toBe(sued);
  });
});

describe('a connection that several projects use', () => {
  const SHARED = '44444444-4444-4444-8444-444444444444';
  beforeEach(() => {
    // The second one uses it as its backup server only: that counts as well.
    const p = project('Nord backup');
    p.followsBackup = NORD_PVE;
    projects.save(SHARED, null, serializeProject(p));
    customers.giveProject(SHARED, nord);
  });
  const listed = async (rights: Rights | 'admin') =>
    ((await ask(rights, '/api/servers')).json.servers as { id: string; usedBy: { name: string }[]; usedElsewhere?: true }[]).find((x) => x.id === NORD_PVE); // prettier-ignore

  it('names only the projects one may see, and says that there are others', async () => {
    const all = await listed('admin');
    expect(all!.usedBy.map((p) => p.name).sort()).toEqual(['Nord', 'Nord backup']);
    expect(all!.usedElsewhere).toBeUndefined();
    const one = await listed({ projects: { [NORD]: 'edit' } });
    expect(one!.usedBy.map((p) => p.name)).toEqual(['Nord']);
    expect(one!.usedElsewhere).toBe(true);
    expect(JSON.stringify(one)).not.toContain('Nord backup');
    // Of neither: not even that it is there.
    expect(await listed({ projects: { [SUED]: 'edit' } })).toBeUndefined();
  });

  it('is not removed while another project needs it, unless that was said', async () => {
    const remove = (body: object) => ask('admin', `/api/servers/${NORD_PVE}/remove`, body);
    const r = await remove({ project: NORD });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('inUse');
    expect((await ask('admin', `/api/servers/${NORD_PVE}/disconnect`, { project: NORD, password: 'x' })).json.error).toBe('inUse'); // prettier-ignore
    // Somebody else took it into a project after the page was loaded.
    expect((await remove({ project: NORD, others: ['another'] })).status).toBe(409);
    expect(await listed('admin')).toBeDefined();
    expect((await remove({ project: NORD, others: [SHARED] })).status).toBe(200);
    expect(await listed('admin')).toBeUndefined();
  });

  it('is not held by a project of another customer that only names it', async () => {
    const thief = project('Süd');
    thief.devices = [{ connection: NORD_PVE }];
    projects.save(SUED, 1, serializeProject(thief));
    expect((await listed('admin'))!.usedBy).toHaveLength(2);
  });
});

describe('somebody who only looks', () => {
  it('changes nothing, not even with a request of their own', async () => {
    const look: Rights = { customers: { [nord]: 'view' } };
    const text = serializeProject(project('changed'));
    for (const [path, body] of [
      [`/api/projects/${NORD}`, { base: 1, text }],
      [`/api/projects/${NORD}/remove`, { base: 1 }],
      [`/api/servers/${NORD_PVE}/read`, {}],
      [`/api/servers/${NORD_PVE}/stop`, {}],
      [`/api/security/${NORD_PVE}/check`, {}],
      [`/api/projects/${NEW}`, { base: null, text, customer: nord }],
    ] as const)
      expect([path, (await ask(look, path, body)).status]).toEqual([path, 403]);
    expect((await ask(look, `/api/projects/${NORD}`)).status).toBe(200);
  });

  it('reads names and notes of colleagues only when they are one', async () => {
    projects.save(SUED, 1, serializeProject({ ...project('Süd 2', SUED_PVE) }), { by: 'Petra' });
    const outside: Rights = { customers: { [sued]: 'view' } };
    const inside: Rights = { ...outside, team: true };
    const everything = async (r: Rights) =>
      (await Promise.all([`/api/projects`, `/api/projects/${SUED}`, `/api/projects/${SUED}/revisions`, `/api/projects/${SUED}/revisions/1`].map((p) => ask(r, p)))).map((x) => x.text).join(); // prettier-ignore
    expect(await everything(outside)).not.toMatch(/Petra|079 555/);
    expect(await everything(outside)).toContain('Süd');
    expect(await everything(inside)).toMatch(/Petra/);
    expect(await everything(inside)).toMatch(/079 555/);
  });
});

describe('a connection', () => {
  it('is seen through the projects that use it', async () => {
    const server = (rights: Rights) =>
      new Scope({ role: 'member', rights }, customers, projects).server(NORD_PVE);
    expect(server({ projects: { [NORD]: 'view' } })).toBe('view');
    expect(server({ customers: { [nord]: 'edit' }, projects: { [NORD]: 'none' } })).toBeNull();
    expect(server({ customers: { [nord]: 'edit' } })).toBe('edit');
    expect(server({ customers: { [sued]: 'edit' } })).toBeNull();
  });

  it('goes to the customer of the project it was connected for', async () => {
    projects.save(NEW, null, serializeProject(project('Second')));
    customers.giveProject(NEW, sued);
    customers.giveServer(NORD_PVE, OWN_CUSTOMER);
    projects.save(NORD, 1, serializeProject(project('Nord')));
    const text = serializeProject(project('Second', NORD_PVE));
    expect((await ask('admin', `/api/projects/${NEW}`, { base: 1, text })).status).toBe(200);
    expect(customers.ofServer(NORD_PVE)).toBe(sued);
  });
});

describe('the customers', () => {
  it('are kept, and what nobody assigned belongs to the own one', () => {
    expect(customers.list().map((c) => c.name)).toEqual(['', 'Nordlicht', 'Sonnental']);
    expect(customers.ofProject(OFFICE)).toBe(OWN_CUSTOMER);
    for (const name of ['', ' ', 'x'.repeat(81)])
      expect(() => customers.add(name)).toThrow('input');
    expect(() => customers.add('nordlicht ')).toThrow('known');
    expect(() => customers.giveProject(OFFICE, 'nobody')).toThrow('notFound');
    expect(() => customers.remove(OWN_CUSTOMER)).toThrow('input');
    const again = new Customers(dir);
    expect(again.ofProject(NORD)).toBe(nord);
    expect(again.nameOf(nord)).toBe('Nordlicht');
  });

  it('leave nothing behind when a project is deleted for good', async () => {
    projects.save(SUED, 1, serializeProject(project('Süd 2')));
    projects.remove(SUED, 2);
    const key = projects.deletedProjects()[0]!.key;
    expect((await ask('admin', `/api/projects/deleted/${key}/purge`, {})).status).toBe(200);
    expect(projects.deletedProjects()).toEqual([]);
    const left = readdirSync(join(dir, 'projects'), { recursive: true }).join();
    expect(left).not.toContain(SUED);
  });

  it('tell who else has a project open, to those who may see it', async () => {
    await ask('admin', `/api/projects?open=${NORD}`, null, 'Anna');
    const open = async (rights: Rights, by: string) =>
      ((await ask(rights, '/api/projects', null, by)).json.projects as { id: string; open?: string[] }[]).find((p) => p.id === NORD)?.open; // prettier-ignore
    expect(await open({ all: 'edit' }, 'Ben')).toEqual(['Anna']);
    expect(await open({ all: 'edit' }, 'Anna')).toBeUndefined();
    expect(await open({ all: 'view' }, 'Keller')).toBeUndefined();
  });
});

describe('a StrataProx of before', () => {
  it('does not start on a folder with rights it would not know', () => {
    const format = () => readFileSync(join(dir, 'format'), 'utf8').trim();
    checkDataFormat(dir, () => {});
    expect(format()).toBe('1');
    noteLimits(dir, true);
    expect(format()).toBe('2');
    checkDataFormat(dir, () => {});
    expect(format()).toBe('2');
    noteLimits(dir, false);
    expect(format()).toBe('1');
    expect(existsSync(join(dir, 'format.new'))).toBe(false);
  });
});

describe('how the clusters of a customer fit together', () => {
  const path = () => `/api/customer-fit/${nord}`;
  const fitOf = async (rights: Rights | 'admin', id = nord) =>
    ((await ask(rights, '/api/projects')).json.customers as { id: string; fit?: object }[]).find(
      (c) => c.id === id,
    )?.fit;

  it('is kept with the customer, for everybody who may edit them', async () => {
    const edit: Rights = { customers: { [nord]: 'edit' } };
    expect((await ask(edit, path(), { link: 'line' })).status).toBe(200);
    expect((await ask(edit, path(), { projects: { [NORD]: false } })).status).toBe(200);
    await ask(edit, path(), { accept: { key: 'host', print: 'abc1' } }, 'Petra');
    expect(await fitOf(edit)).toMatchObject({
      link: 'line',
      projects: { [NORD]: false },
      accepted: { host: { print: 'abc1', by: 'Petra' } },
    });
    await ask(edit, path(), { accept: { key: 'host', print: null } });
    expect(await fitOf(edit)).toMatchObject({ link: 'line', accepted: {} });
    // Still there after a restart.
    expect(new Customers(dir).list().find((c) => c.id === nord)?.fit?.link).toBe('line');
  });

  it('is not changed by somebody who may only look, and not seen by others', async () => {
    expect((await ask({ customers: { [nord]: 'view' } }, path(), { link: 'lan' })).status).toBe(
      403,
    );
    expect((await ask({ customers: { [sued]: 'edit' } }, path(), { link: 'lan' })).status).toBe(
      404,
    );
    for (const bad of [{}, { link: 'wifi' }, { projects: { x: true } }, { accept: { key: 1 } }])
      expect((await ask('admin', path(), bad)).status, JSON.stringify(bad)).toBe(400);
    expect(await fitOf('admin')).toBeUndefined();
  });

  it('says that not everything was compared, without naming the project', async () => {
    customers.giveProject(OFFICE, nord);
    await ask('admin', path(), { projects: { [OFFICE]: true }, link: 'lan' });
    const some: Rights = { customers: { [nord]: 'edit' }, projects: { [OFFICE]: 'none' } };
    const fit = await fitOf(some);
    expect(fit).toMatchObject({ partial: true, link: 'lan' });
    expect(JSON.stringify(fit)).not.toContain(OFFICE);
    // One that is left out is not missing.
    await ask('admin', path(), { projects: { [OFFICE]: false } });
    expect(await fitOf(some)).not.toHaveProperty('partial');
  });

  it('forgets a project that goes to another customer', async () => {
    expect((await ask('admin', path(), { projects: { [SUED]: true } })).status).toBe(400);
    await ask('admin', path(), { projects: { [NORD]: true } });
    expect(await fitOf('admin')).toEqual({ projects: { [NORD]: true } });
    customers.giveProject(NORD, sued);
    expect(await fitOf('admin')).toEqual({ projects: {} });
  });
});

describe('the numbers', () => {
  const there = () => true;
  const list = async (rights: Rights | 'admin' = 'admin') =>
    (await ask(rights, '/api/projects')).json as {
      customers: { id: string; number: string }[];
      projects: { id: string; number: string }[];
    };

  it('are given to every customer and project, also those from before', async () => {
    const { customers: c, projects: p } = await list();
    expect(Object.fromEntries(c.map((x) => [x.id, x.number]))).toEqual({ [OWN_CUSTOMER]: '10001', [nord]: '10002', [sued]: '10003' }); // prettier-ignore
    // In the order of their names.
    expect(Object.fromEntries(p.map((x) => [x.id, x.number]))).toEqual({ [NORD]: '100001', [OFFICE]: '100002', [SUED]: '100003' }); // prettier-ignore
    // The same after a restart, and for a file without any.
    expect(new Customers(dir).numberOf('projects', SUED)).toBe('100003');
    const file = join(dir, 'customers.json');
    const { numbers, ...old } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    expect(numbers).toBeDefined();
    writeFileSync(file, JSON.stringify(old));
    expect(new Customers(dir).numberOf('customers', sued)).toBe('10003');
  });

  it('can be typed, once each', async () => {
    await list();
    customers.setNumber('customers', nord, ' 204511 ', customers.has);
    expect(customers.numberOf('customers', nord)).toBe('204511');
    expect(() => customers.setNumber('customers', sued, '204511', customers.has)).toThrow('numberKnown'); // prettier-ignore
    expect(() => customers.setNumber('customers', sued, 'a/b', customers.has)).toThrow('input');
    expect(() => customers.add('Third', '204511')).toThrow('numberKnown');
    expect(customers.list().map((c) => c.name)).not.toContain('Third');
    // The next one counts on.
    const third = customers.add('Third');
    expect(customers.numberOf('customers', third)).toBe('204512');
    // The number of a customer that has left is not given out, but can be typed.
    customers.remove(third);
    expect(customers.nextNumber('customers')).toBe('204513');
    customers.setNumber('customers', sued, '204512', customers.has);
    expect(customers.numberOf('customers', third)).toBe('');
  });

  it('of a project are changed by whoever may change it', async () => {
    await list();
    const change = (rights: Rights | 'admin', id: string, number: string) =>
      ask(rights, `/api/projects/${id}/number`, { number });
    expect((await change({ customers: { [nord]: 'edit' } }, NORD, 'P-7')).status).toBe(200);
    expect((await change({ customers: { [nord]: 'view' } }, NORD, 'P-8')).status).toBe(403);
    expect((await change({ customers: { [nord]: 'edit' } }, SUED, 'P-9')).status).toBe(404);
    expect((await change('admin', SUED, 'p-7')).json).toEqual({ error: 'numberKnown' });
    expect((await change('admin', NEW, 'P-1')).status).toBe(404);
    const [own] = (await list({ customers: { [nord]: 'view' } })).projects;
    expect(own).toMatchObject({ id: NORD, number: 'P-7' });
    expect(customers.labelOf(NORD, 'Nord')).toEqual({ code: '10002-P-7', name: 'Nord' });
  });

  it('come back with a backup, unless somebody else has them by now', async () => {
    await list();
    customers.setNumber('projects', NORD, '555', there);
    const other = mkdtempSync(join(tmpdir(), 'strataprox-numbers-'));
    const here = new Customers(other);
    here.numberBack(dir, 'projects', NORD, there);
    expect(here.numberOf('projects', NORD)).toBe('555');
    here.setNumber('projects', OFFICE, '100003', there);
    here.numberBack(dir, 'projects', SUED, there);
    expect(here.numberOf('projects', SUED)).toBe('100004');
    rmSync(other, { recursive: true, force: true });
  });
});
