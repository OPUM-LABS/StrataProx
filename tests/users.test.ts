// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { Journal } from '../service/journal.ts';
import type { JournalState } from '../src/lib/journalEvents.ts';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accessApi } from '../service/access.ts';
import { indexFor, readApp } from '../service/app.ts';
import { customerApi } from '../service/customerApi.ts';
import { Customers } from '../service/customers.ts';
import { Login, setupCode, type Proof } from '../service/login.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { createListener } from '../service/server.ts';
import { Servers } from '../service/servers.ts';
import type { Who } from '../service/signIns.ts';
import { codeAt, stepOf } from '../service/totp.ts';
import { SERVICE_MARK, USER_MARK, VIEW_MARK } from '../src/lib/appInfo.ts';
import { OWN_CUSTOMER, type Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, type ProjectApi } from '../src/store/projectSync.ts';

const ADMIN = 'correct horse battery';
const OTHER = 'another long password';
const HERE: Who = { address: '192.0.2.7', browser: 'Firefox, macOS' };

let dir = '';
let now = 0;
let login: Login;
const secrets: Record<string, string> = {};
const code = (name: string) => {
  now += 30_000;
  return codeAt(secrets[name]!, stepOf(now));
};
const proof = (name = 'admin'): Proof => ({
  ...{ password: name === 'admin' ? ADMIN : OTHER, code: code(name) },
});
const enter = async (name = 'admin') => {
  const r = await login.signIn(HERE, proof(name), name);
  if (!('session' in r)) throw new Error(r.error);
  return r.session;
};
/** Signed in and unlocked for changes. */
const enterUnlocked = async () => {
  const session = await enter();
  expect(await login.unlock(HERE, session, proof())).toEqual({ ok: true });
  return session;
};
/** Accepts an invitation, as the pages do. */
const accept = async (name: string, invitation: string) => {
  const j = await login.join(HERE, name, invitation);
  if (!('pending' in j)) return j;
  const c = await login.choose(HERE, j.pending, OTHER, OTHER);
  if (!('secret' in c)) return c;
  secrets[name] = c.secret;
  return login.finish(HERE, j.pending, code(name));
};
/** The two of before, for every customer. */
type Old = 'editor' | 'viewer' | 'admin';
const RIGHTS: Record<Old, Rights> = {
  ...{ editor: { all: 'edit' }, viewer: { all: 'view' }, admin: {} },
};
const invite = async (admin: string, name: string, role: Old) => {
  const r = login.addUser(HERE, admin, name, role === 'admin' ? 'admin' : 'member', RIGHTS[role]);
  if (!('code' in r)) throw new Error(r.error);
  return r.code;
};
const add = async (admin: string, name: string, role: Old) => {
  const r = await accept(name, await invite(admin, name, role));
  if (!('session' in r)) throw new Error(r.error);
  return r.session;
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-users-'));
  now = Date.UTC(2026, 11, 23);
  login = new Login(dir, () => now);
  const begun = await login.begin(HERE, setupCode(dir));
  const pending = 'pending' in begun ? begun.pending : '';
  const chosen = await login.choose(HERE, pending, ADMIN, ADMIN);
  secrets.admin = 'secret' in chosen ? chosen.secret : '';
  await login.finish(HERE, pending, code('admin'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('several people', { timeout: 60_000 }, () => {
  it('choose a password of their own with a code that works once', async () => {
    const admin = await enterUnlocked();
    expect(login.several).toBe(false);
    const invitation = await invite(admin, 'Eva', 'editor');
    const file = () => readFileSync(join(dir, 'users.json'), 'utf8');
    expect(file()).not.toContain(invitation);
    expect(statSync(join(dir, 'users.json')).mode & 0o077).toBe(0);
    // Not before they accepted it.
    secrets.Eva = secrets.admin!;
    expect(await login.signIn(HERE, proof('Eva'), 'Eva')).toEqual({ error: 'login' });
    expect(await login.join(HERE, 'Eva', 'AAAA-AAAA-AAAA-AAAA')).toEqual({ error: 'invitation' });
    expect(await login.join(HERE, 'Max', invitation)).toEqual({ error: 'invitation' });
    // In any case, as names are typed.
    const j = await login.join(HERE, 'eva', invitation.toLowerCase());
    expect(j).toHaveProperty('pending');
    const r = await accept('Eva', invitation);
    expect(login.user('session' in r ? r.session : '')).toEqual({
      name: 'Eva',
      role: 'member',
      rights: { all: 'edit' },
    });
    expect(await accept('Eva', invitation)).toEqual({ error: 'invitation' });
    // The other setup that was under way with the same code ended too.
    expect(await login.choose(HERE, 'pending' in j ? j.pending : '', OTHER, OTHER)).toEqual({ error: 'expired' }); // prettier-ignore
    expect(login.user(await enter('Eva'))?.name).toBe('Eva');
    expect(file()).not.toContain(OTHER);
    // Nobody signs in with the password of someone else.
    expect(await login.signIn(HERE, proof('admin'), 'Eva')).toEqual({ error: 'login' });
    expect(await login.signIn(HERE, proof('Eva'), '')).toEqual({ error: 'login' });
  });

  it('are invited for a week', async () => {
    const invitation = await invite(await enterUnlocked(), 'Eva', 'viewer');
    now += 8 * 86_400_000;
    expect(await login.join(HERE, 'Eva', invitation)).toEqual({ error: 'invitation' });
    expect(login.users()[1]!.state).toBe('expired');
  });

  it('are only changed by an administrator, with password and code', async () => {
    const admin = await enterUnlocked();
    const eva = await add(admin, 'Eva', 'editor');
    // An editor cannot unlock anything, and is refused in any case.
    expect(await login.unlock(HERE, eva, proof('Eva'))).toEqual({ error: 'role' });
    expect(login.addUser(HERE, eva, 'Max', 'admin')).toEqual({ error: 'role' });
    expect(login.setRights(HERE, eva, 'Eva', 'admin', {})).toEqual({ error: 'role' });
    expect(login.users().map((u) => u.name)).toEqual(['admin', 'Eva']);
    for (const [name, error] of [
      ['', 'name'],
      ['<b>', 'name'],
      ['ADMIN', 'taken'],
      ['eva', 'taken'],
    ] as const)
      // prettier-ignore
      expect(login.addUser(HERE, admin, name, 'member')).toEqual({ error });
    expect(login.addUser(HERE, admin, 'Max', 'root')).toEqual({ error: 'name' });
    expect(login.removeUser(HERE, admin, 'Nobody')).toEqual({
      error: 'unknownUser',
    });
  });

  it('are changed only while unlocked, in this browser alone, until a while after the last change', async () => {
    const admin = await enter();
    const other = await enter();
    const make = (session: string, name: string) => login.addUser(HERE, session, name, 'member');
    const minutes = (n: number) => void (now += n * 60_000);
    expect(make(admin, 'A')).toEqual({ error: 'unlock' });
    for (const p of [
      { password: ADMIN, code: '000000' },
      { password: 'x', code: code('admin') },
    ])
      expect(await login.unlock(HERE, admin, p)).toEqual({ error: 'login' });
    expect(make(admin, 'A')).toEqual({ error: 'unlock' });

    expect(await login.unlock(HERE, admin, proof())).toEqual({ ok: true });
    expect(login.access(admin).unlocked).toBe(300);
    expect(make(admin, 'A')).toHaveProperty('code');
    expect(make(other, 'B')).toEqual({ error: 'unlock' });
    // Every change starts the time again; one that failed, or only looking, does not.
    minutes(4);
    expect(make(admin, 'B')).toHaveProperty('code');
    minutes(4);
    expect(make(admin, 'B')).toEqual({ error: 'taken' });
    expect(login.access(admin).unlocked).toBe(60);
    minutes(1);
    expect(login.access(admin).unlocked).toBe(0);
    expect(login.removeUser(HERE, admin, 'A')).toEqual({ error: 'unlock' });
    expect(login.valid(admin)).toBe(true);

    await login.unlock(HERE, admin, proof());
    // The own login asks every time all the same.
    const none = { password: '', code: '' };
    expect(await login.changePassword(HERE, admin, none, OTHER, OTHER)).toEqual({ error: 'login' });
    expect(await login.makeRecoveryCodes(HERE, admin, none)).toEqual({ error: 'login' });
    login.lock(admin);
    expect(login.removeUser(HERE, admin, 'A')).toEqual({ error: 'unlock' });
  });

  it('get other rights at once, and are signed out when invited again or removed', async () => {
    const admin = await enterUnlocked();
    let eva = await add(admin, 'Eva', 'editor');
    login.setRights(HERE, admin, 'Eva', 'member', { all: 'view' });
    expect(login.user(eva)!.rights).toEqual({ all: 'view' });

    const again = login.inviteAgain(HERE, admin, 'Eva');
    expect(login.valid(eva)).toBe(false);
    expect(await login.signIn(HERE, proof('Eva'), 'Eva')).toEqual({ error: 'login' });
    expect(await accept('Eva', 'code' in again ? again.code : '')).toHaveProperty('session');

    eva = await enter('Eva');
    expect(login.removeUser(HERE, admin, 'Eva')).toEqual({ ok: true });
    expect(login.valid(eva)).toBe(false);
    expect(await login.signIn(HERE, proof('Eva'), 'Eva')).toEqual({ error: 'login' });
    expect(login.valid(admin)).toBe(true);
    expect(
      login
        .access(admin)
        .records.map((r) => [r.event, r.about])
        .slice(0, 2),
    ).toEqual([
      ['failed', undefined],
      ['userRemoved', 'Eva'],
    ]);
  });

  it('see and end only their own sessions; an administrator all of them', async () => {
    const admin = await enterUnlocked();
    const eva = await add(admin, 'Eva', 'editor');
    const second = await enter('Eva');
    const seen = login.access(eva);
    expect(seen.sessions.map((s) => s.user)).toEqual(['Eva', 'Eva']);
    expect(seen.users).toEqual([]);
    expect(seen.records.every((r) => r.user === 'Eva')).toBe(true);
    const ofAdmin = login.access(admin).sessions.find((s) => s.user === 'admin' && s.current)!;
    login.endOthers(HERE, eva, ofAdmin.id);
    expect(login.valid(admin)).toBe(true);
    login.endOthers(HERE, eva, null);
    expect([login.valid(eva), login.valid(second), login.valid(admin)]).toEqual([
      true,
      false,
      true,
    ]);
    login.endOthers(HERE, admin, login.access(admin).sessions.find((s) => s.user === 'Eva')!.id);
    expect(login.valid(eva)).toBe(false);
  });

  it('change their own login without touching the others', async () => {
    const admin = await enterUnlocked();
    const eva = await add(admin, 'Eva', 'viewer');
    const before = readFileSync(join(dir, 'login.json'), 'utf8');
    expect(await login.changePassword(HERE, eva, proof('Eva'), 'a third long password', 'a third long password')).toEqual({ ok: true }); // prettier-ignore
    expect([login.valid(eva), login.valid(admin)]).toEqual([true, true]);
    expect(login.user(eva)).toEqual({ name: 'Eva', role: 'member', rights: { all: 'view' } });
    expect(readFileSync(join(dir, 'login.json'), 'utf8')).toBe(before);
  });
});

const ID = '11111111-1111-4111-8111-111111111111';
const SERVER = '0123456789abcdef';

describe('the certificate', { timeout: 60_000 }, () => {
  it('is only changed while unlocked, and keeps the session unlocked', async () => {
    const admin = await enter();
    let forgotten = 0;
    const certificates = { forget: () => forgotten++, state: () => null } as never;
    const ask = (path: string, body: object) =>
      accessApi({ login, certificates, settings: null, session: admin, who: HERE, host: 'x' }, path, JSON.stringify(body)); // prettier-ignore
    const locked = await ask('certificate/forget', {});
    expect([locked!.status, locked!.body, forgotten]).toEqual([400, '{"error":"unlock"}', 0]);
    expect((await ask('unlock', proof()))!.status).toBe(200);
    now += 4 * 60_000;
    expect((await ask('certificate/forget', {}))!.status).toBe(200);
    expect([forgotten, login.access(admin).unlocked]).toEqual([1, 300]);
    await ask('lock', {});
    expect((await ask('certificate/forget', {}))!.status).toBe(400);
  });
});

describe('what a role may ask for', () => {
  const all: [read: boolean, path: string, member: boolean][] = [
    [true, '/api/projects', true],
    [true, `/api/projects/${ID}`, true],
    [true, `/api/projects/${ID}/revisions/3`, true],
    [true, '/api/servers', true],
    [true, `/api/servers/${SERVER}/history/2026-12-20`, true],
    [false, `/api/projects/${ID}`, true],
    [false, `/api/projects/${ID}/remove`, true],
    [false, `/api/servers/${SERVER}/read`, true],
    [false, '/api/servers', false],
    [false, '/api/servers/scan', false],
    [false, '/api/servers/cluster', false],
    [false, '/api/servers/schedule', false],
    [false, `/api/servers/${SERVER}/remove`, false],
    [true, '/api/mail', false],
    [false, '/api/mail/test', false],
    [true, '/api/deploy', false],
    [true, `/api/deploy/${ID}/log/1`, false],
    [true, `/api/deploy/${ID}/iso/file`, false],
    [false, `/api/deploy/${ID}/iso/upload`, false],
    [true, `/api/reading/${ID}`, false],
    [false, `/api/reading/${ID}`, false],
    [true, `/api/reading/${ID}/iso/file`, false],
    [false, `/api/reading/${ID}/dhcp/start`, false],
    [false, `/api/deploy/${ID}/run`, false],
    [false, `/api/guests/${ID}/run`, false],
    [true, '/api/something-new', false],
    [false, `/api/projects/${ID}/../../mail`, false],
  ];
  it.each(all)('read %s %s', (read, path, member) => {
    expect(mayAsk('member', read, path)).toBe(member);
    expect(mayAsk('admin', read, path)).toBe(true);
  });
});

describe('the service itself', { timeout: 60_000 }, () => {
  let server: Server;
  let port = 0;
  let projects: Projects;
  let journal: Journal;
  const ask = (session: string, method: string, path: string, json?: unknown) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const host = `127.0.0.1:${port}`;
      const req = request(
        { port, host: '127.0.0.1', method, path, headers: { cookie: `__Host-strataprox=${session}`, accept: 'text/html', ...(method === 'POST' && { origin: `https://${host}` }) } }, // prettier-ignore
        (res) => {
          let body = '';
          res.on('data', (c: Buffer) => (body += c.toString()));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        },
      );
      req.on('error', reject);
      req.end(json ? JSON.stringify(json) : undefined);
    });
  beforeEach(async () => {
    const app = join(dir, 'app');
    mkdirSync(app);
    writeFileSync(join(app, 'index.html'), '<!doctype html><html><head></head><body>the app</body></html>'); // prettier-ignore
    projects = new Projects(dir);
    journal = new Journal(dir, () => now);
    server = createServer(
      createListener({
        ...{ login, projects, app: readApp(app, 'deploy'), servers: new Servers(dir, () => {}) },
        ...{ deployments: null, customers: new Customers(dir), journal, log: () => undefined },
      }),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(() => server.close());

  it('holds everyone to their role, whatever their page shows', async () => {
    const admin = await enterUnlocked();
    const eva = await add(admin, 'Eva', 'editor');
    const vic = await add(admin, 'Vic', 'viewer');
    const project = createDefaultProject(new Date(now));
    const save = (session: string, base: number | null, name: string) => {
      project.config.meta.name = name;
      return ask(session, 'POST', `/api/projects/${ID}`, { base, text: serializeProject(project), tag: '' }); // prettier-ignore
    };
    expect((await save(vic, null, 'from Vic')).status).toBe(403);
    expect((await save(eva, null, 'from Eva')).status).toBe(200);
    expect((await ask(vic, 'GET', `/api/projects/${ID}`)).body).toContain('from Eva');
    expect(projects.list().projects[0]).toMatchObject({ name: 'from Eva', by: 'Eva' });
    expect((await ask(vic, 'POST', `/api/projects/${ID}/remove`, { base: 1 })).status).toBe(403);
    expect(projects.list().projects).toHaveLength(1);

    for (const s of [eva, vic]) {
      const body = { ...proof('Eva'), name: 'Mallory', role: 'admin', zone: 'Europe/Zurich' };
      for (const path of [
        'users/add',
        'zone',
        'steps',
        'certificate',
        'users/role',
        'unlock',
        'lock',
      ])
        expect((await ask(s, 'POST', `/api/access/${path}`, body)).status, path).toBe(403);
      const state = JSON.parse((await ask(s, 'GET', '/api/access')).body) as { users: unknown[]; certificate: unknown }; // prettier-ignore
      expect([state.users, state.certificate]).toEqual([[], null]);
    }
    const own = { ...proof('Eva'), next: 'x', repeat: 'x' };
    expect((await ask(eva, 'POST', '/api/access/password', own)).body).toContain('short');
    expect(login.users().map((u) => u.name)).toEqual(['admin', 'Eva', 'Vic']);
  });

  it('writes down who did what, also what was not allowed', async () => {
    const admin = await enterUnlocked();
    const eva = await add(admin, 'Eva', 'editor');
    const vic = await add(admin, 'Vic', 'viewer');
    const project = createDefaultProject(new Date(now));
    project.config.meta.name = 'Lab';
    const save = { base: null, text: serializeProject(project), tag: '' };
    await ask(eva, 'POST', `/api/projects/${ID}`, save);
    await ask(vic, 'POST', '/api/mail/off', {});
    await ask(vic, 'POST', '/api/access/users/remove', { name: 'Eva' });
    await ask(eva, 'POST', '/api/logout', {});
    expect((await ask(vic, 'GET', '/api/journal')).status).toBe(403);
    expect((await ask('', 'GET', '/api/journal')).status).not.toBe(200);
    const { entries } = JSON.parse((await ask(admin, 'GET', '/api/journal')).body) as JournalState;
    const lines = entries.map((e) => [e.user, e.event, e.about ?? e.projectName, e.refused]);
    for (const line of [
      ['Eva', 'projectAdded', 'Lab', undefined],
      ['Vic', 'mailOff', undefined, true],
      ['Vic', 'userRemoved', 'Eva', true],
      ['Eva', 'out', undefined, undefined],
      ['admin', 'unlocked', undefined, undefined],
      ['Eva', 'setup', undefined, undefined],
    ])
      expect(lines).toContainEqual(line);
    const eve = entries.find((e) => e.event === 'userAdded' && e.about === 'Eva')!;
    expect(eve).toMatchObject({ user: 'admin', role: 'member', rights: [{ name: '', right: 'edit' }] }); // prettier-ignore
    expect(JSON.stringify(entries)).not.toContain(proof('Eva').password);
  });

  it('tells the page who looks at it, and offers a viewer no setup of servers', async () => {
    const admin = await enterUnlocked();
    const first = (await ask(admin, 'GET', '/')).body;
    expect(first).toContain(`name="${SERVICE_MARK}" content="deploy"`);
    expect(first).not.toContain(USER_MARK);
    const vic = await add(admin, 'Vic', 'viewer');
    const page = (await ask(vic, 'GET', '/')).body;
    expect(page).toContain(`name="${SERVICE_MARK}" content="read"`);
    expect(page).toContain(`name="${USER_MARK}" content="member Vic"`);
    const odd = indexFor(readApp(join(dir, 'app')), {
      name: '"><script>',
      role: 'admin',
      rights: {},
    });
    expect(odd.toString()).not.toContain('<script>');
  });

  it('keeps the expert view with the person, wherever they sign in', async () => {
    const admin = await enterUnlocked();
    const vic = await add(admin, 'Vic', 'viewer');
    const page = async (session: string) => (await ask(session, 'GET', '/')).body;
    const mark = `<meta name="${VIEW_MARK}" content="expert" />`;
    const want = (session: string, expert: unknown) =>
      ask(session, 'POST', '/api/access/view', { expert });
    // Everybody chooses for themselves, also who may only look.
    expect((await want(vic, true)).status).toBe(200);
    expect(await page(vic)).toContain(mark);
    expect(await page(admin)).not.toContain(VIEW_MARK);
    expect(await page(await enter('Vic'))).toContain(mark);
    expect((await want(admin, true)).status).toBe(200);
    expect(await page(admin)).toContain(`name="${SERVICE_MARK}" content="deploy"`);
    expect(await page(admin)).toContain(mark);
    expect(await page(admin)).not.toContain(USER_MARK);
    // It survives a new password, and nothing else of the account changes.
    const next = 'one more long password';
    await login.changePassword(HERE, vic, proof('Vic'), next, next);
    expect(await page(vic)).toContain(mark);
    expect(login.user(vic)).toMatchObject({ name: 'Vic', role: 'member', rights: { all: 'view' } });
    expect((await want(vic, 'yes')).status).toBe(400);
    expect((await want('', true)).status).toBe(401);
    await want(vic, false);
    expect(await page(vic)).not.toContain(VIEW_MARK);
  });

  it('asks for a name only once there are several, and shows the invitation page', async () => {
    const at = async (path: string) => (await ask('', 'GET', path)).body;
    expect(await at('/login')).toContain('type="hidden" name="username"');
    const admin = await enterUnlocked();
    const invitation = await invite(admin, 'Eva', 'editor');
    // Who has not accepted yet cannot sign in, so nobody has to say who they are.
    expect(await at('/login')).toContain('type="hidden" name="username"');
    await accept('Eva', invitation);
    const several = await at('/login');
    expect(several).not.toContain('type="hidden" name="username"');
    // The first account signs in without a name, as before.
    expect(several).toContain('Leave this empty, or enter admin');
    expect(several).not.toMatch(/<input name="username"[^>]* required/);
    for (const name of ['', 'admin'])
      expect(await login.signIn(HERE, proof(), name)).toHaveProperty('session');
    login.removeUser(HERE, admin, 'Eva');
    expect(await at('/login')).toContain('type="hidden" name="username"');
    expect(await at('/join')).toContain('Accept the invitation');
  });
});

describe('the page of someone who only looks', () => {
  it('sends nothing, and shows the project as it is again', async () => {
    const projects = new Projects(dir);
    const base = createDefaultProject(new Date(now));
    base.config.meta.name = 'prod';
    projects.save(ID, null, serializeProject(base));
    const sent: string[] = [];
    const never = (what: string) => async () => {
      sent.push(what);
      throw new Error(what);
    };
    const api: ProjectApi = {
      list: async () => {
        const all = projects.list();
        const looks = all.projects.map((p) => ({ ...p, right: 'view' as const }));
        return { ...all, projects: looks, customers: [], me: { name: 'Vic', role: 'member' } };
      },
      get: async (id) => projects.get(id),
      ...{ save: never('save'), remove: never('remove') },
      ...{ restore: never('restore'), undelete: never('undelete') },
    };
    const data: Record<string, string> = {};
    const storage = {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      removeItem: (k: string) => void delete data[k],
    };
    const store = createProjectStore(storage);
    const library = createProjectLibrary(store, storage);
    const sync = createProjectSync({
      library,
      storage,
      api,
      variantName: (n) => n,
    });
    await sync.pass();
    library.switchTo(ID);
    store.getState().updateMeta({ name: 'changed by a viewer' });
    await sync.pass();
    expect(store.getState().config.meta.name).toBe('prod');
    library.create();
    await sync.pass();
    // A project of their own stays in their browser.
    expect(library.list().length).toBeGreaterThan(1);
    expect(sync.view().status).toBe('synced');
    expect(sent).toEqual([]);
  });
});

describe('a customer who leaves', () => {
  const NORD = '11111111-1111-4111-8111-111111111111';
  const SUED = '22222222-2222-4222-8222-222222222222';
  it('takes everything of theirs along, once an administrator has unlocked it, and nothing of others', async () => {
    const customers = new Customers(dir);
    const projects = new Projects(dir);
    const servers = new Servers(dir, () => {});
    const [nord, sued] = [customers.add('Nord'), customers.add('Sued')];
    for (const [id, c] of [
      [NORD, nord],
      [SUED, sued],
    ] as const) {
      projects.save(id, null, serializeProject(createDefaultProject()));
      customers.giveProject(id, c);
    }
    // One that was deleted before belongs to them as well.
    projects.save('33333333-3333-4333-8333-333333333333', null, serializeProject(createDefaultProject())); // prettier-ignore
    customers.giveProject('33333333-3333-4333-8333-333333333333', nord);
    projects.remove('33333333-3333-4333-8333-333333333333', 1);
    const session = await enter();
    const leave = (id: string, people: string[]) =>
      customerApi(
        { customers, projects, servers, security: null, deployments: null, login, session, who: HERE }, // prettier-ignore
        'leave',
        { id, people },
      );
    // Still locked: nothing happens.
    expect(leave(nord, [])).toEqual({ error: 'unlock' });
    expect(projects.ids()).toHaveLength(2);
    await login.unlock(HERE, session, proof());
    login.addUser(HERE, session, 'Keller', 'member', { customers: { [nord]: 'edit' } });
    login.addUser(HERE, session, 'Vera', 'member', { customers: { [nord]: 'edit', [sued]: 'view' }, projects: { [NORD]: 'view' } }); // prettier-ignore
    expect(() => leave(OWN_CUSTOMER, [])).toThrow('input');
    expect(() => leave('nobody', [])).toThrow('notFound');
    // Whoever does it cannot remove themselves with it.
    expect(leave(nord, ['Keller', 'admin'])).toEqual({ keys: [] });
    expect(customers.list().map((c) => c.name)).toEqual(['', 'Sued']);
    expect(projects.ids()).toEqual([SUED]);
    expect(projects.deletedProjects()).toEqual([]);
    expect(projects.list().purged).toHaveLength(2);
    const people = login.users();
    expect(people.map((u) => u.name)).toEqual(['admin', 'Vera']);
    expect(people[1]!.rights).toEqual({ customers: { [sued]: 'view' } });
  });
});
