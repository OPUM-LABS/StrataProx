// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { backupApi, choiceFrom } from '../service/backupApi.ts';
import { Backups } from '../service/backups.ts';
import { allowedLine, copyBackups, fetchBackup, scanTarget, targetFrom, targetKey, testTarget } from '../service/backupTarget.ts'; // prettier-ignore
import { Customers } from '../service/customers.ts';
import { Journal } from '../service/journal.ts';
import { Login, setupCode, type Proof } from '../service/login.ts';
import { Projects } from '../service/projects.ts';
import { Restore } from '../service/restore.ts';
import { createListener } from '../service/server.ts';
import { Servers } from '../service/servers.ts';
import { ServiceSettings } from '../service/settings.ts';
import type { Who } from '../service/signIns.ts';
import { codeAt, stepOf } from '../service/totp.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { RestoreChoice, RestoreDone } from '../src/lib/backupTypes.ts';
import { countChoice, hasConflicts, restoreDefaults } from '../src/lib/restoreChoice.ts';
import type { Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { SSHD, SshServer } from './sshServer.ts';

/** What comes back from a backup of StrataProx, and what never does. */

const HERE: Who = { address: '192.0.2.7', browser: 'Firefox, macOS' };
const PHRASE = 'correct horse battery staple';
const THEN = 'the password of then';
const NOW = 'the password of today';
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const PVE = 'a'.repeat(16);
const HOST_KEY = `ssh-ed25519 ${Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from('ssh-ed25519'), Buffer.from([0, 0, 0, 32]), Buffer.alloc(32, 7)]).toString('base64')}`; // prettier-ignore

let now = 0;
const clock = () => now;
const NOTHING: RestoreChoice = { customers: [], projects: {}, connections: [], people: {}, settings: [], log: false, files: false, snippets: false, deployments: [] }; // prettier-ignore

/** One StrataProx with everything a restore touches. */
class One {
  readonly dir: string;
  readonly secrets: Record<string, string> = {};
  passwords: Record<string, string> = {};
  readonly login: Login;
  projects: Projects;
  customers: Customers;
  servers: Servers;
  settings: ServiceSettings;
  journal: Journal;
  backups: Backups;
  restore: Restore;
  session = '';
  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.login = new Login(dir, clock);
    this.projects = new Projects(dir);
    this.customers = new Customers(dir);
    this.servers = new Servers(dir, () => {});
    this.settings = new ServiceSettings(dir);
    this.journal = new Journal(dir, clock);
    this.backups = new Backups(dir, () => {}, { now: clock });
    this.restore = new Restore(this.backups, this);
  }
  code(name: string) {
    now += 30_000;
    return codeAt(this.secrets[name]!, stepOf(now));
  }
  proof = (name: string): Proof => ({ password: this.passwords[name]!, code: this.code(name) });
  async begin(name: string, password: string) {
    const begun = await this.login.begin(HERE, setupCode(this.dir));
    const pending = 'pending' in begun ? begun.pending : '';
    const chosen = await this.login.choose(HERE, pending, password, password);
    this.secrets[name] = 'secret' in chosen ? chosen.secret : '';
    this.passwords[name] = password;
    const r = await this.login.finish(HERE, pending, this.code(name));
    if (!('session' in r)) throw new Error('setup');
    this.session = r.session;
  }
  unlock = async () =>
    expect(await this.login.unlock(HERE, this.session, this.proof('admin'))).toEqual({ ok: true });
  async add(name: string, password: string, rights: Rights) {
    const r = this.login.addUser(HERE, this.session, name, 'member', rights);
    if (!('code' in r)) throw new Error(r.error);
    return this.join(name, r.code, password);
  }
  async join(name: string, invitation: string, password: string) {
    const j = await this.login.join(HERE, name, invitation);
    if (!('pending' in j)) return j;
    const c = await this.login.choose(HERE, j.pending, password, password);
    if (!('secret' in c)) return c;
    this.secrets[name] = c.secret;
    this.passwords[name] = password;
    return this.login.finish(HERE, j.pending, this.code(name));
  }
  signIn = async (name: string, password: string, secret = this.secrets[name]!) => {
    now += 30_000;
    const r = await this.login.signIn(HERE, { password, code: codeAt(secret, stepOf(now)) }, name);
    return 'session' in r;
  };
  save(id: string, name: string, change: (p: ProjectData) => void = () => {}) {
    now += 60_000;
    const p = createDefaultProject(new Date(now));
    p.config.meta.name = name;
    change(p);
    const base = this.projects.ids().includes(id) ? this.projects.get(id).revision : null;
    this.projects.save(id, base, serializeProject(p));
  }
  name = (id: string) => this.projects.nameOf(id);
  zone = (): unknown =>
    (JSON.parse(readFileSync(join(this.dir, 'settings.json'), 'utf8')) as { zone?: string }).zone;
  take = async (choice: Partial<RestoreChoice>) => {
    const r = await this.restore.take(
      { ...NOTHING, ...choice },
      { who: HERE, session: this.session, by: 'admin', suffix: '(backup 1 Dec 2026)' },
    );
    if ('error' in r) throw new Error(r.error);
    return r;
  };
  view = () => this.restore.view()!;
}

const connection = (id: string, address = '192.0.2.10', hostKey = HOST_KEY) => ({ id, address, hostKey, collector: '', last: { at: '2026-12-01T00:00:00Z', name: 'pve1', servers: 1, failed: 0 }, error: null }); // prettier-ignore

describe('restoring StrataProx', { timeout: 60_000 }, () => {
  let root = '';
  let file = '';
  let old: One;
  let nord = '';
  let live = '';
  const put = (dir: string, path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };

  /** A StrataProx on 1 December with two customers' projects, a server and two more people. */
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'strataprox-restore-'));
    now = Date.UTC(2026, 11, 1);
    live = join(root, 'live');
    mkdirSync(live);
    put(live, 'servers.json', JSON.stringify([connection(PVE)]));
    for (const d of ['2026-11-29', '2026-11-30']) put(live, `reads/${PVE}/${d}.json.gz`, d);
    old = new One(live);
    await old.begin('admin', THEN);
    await old.unlock();
    // Makes the key that is let in on the servers.
    old.servers.state();
    nord = old.customers.add('Nord AG');
    old.save(P1, 'Cluster', (p) => (p.follows = PVE));
    old.save(P2, 'Lab');
    old.customers.giveProject(P1, nord);
    old.customers.giveServer(PVE, nord);
    await old.add('Eva', THEN, { customers: { [nord]: 'edit' } });
    await old.add('Max', THEN, { all: 'view' });
    old.settings.setZone('Europe/Zurich');
    old.journal.add('admin', HERE, { event: 'customerAdded', about: 'Nord AG' });
    await old.backups.setPassphrase(PHRASE);
    file = join(live, 'backups', await old.backups.make('manual'));
  }, 60_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  let one: One;
  let extra = 0;
  /** Another StrataProx with only a login of its own, and the backup in its list. */
  const anew = async () => {
    one = new One(join(root, `new-${++extra}`));
    await one.begin('admin', NOW);
    await one.unlock();
    return bring();
  };
  const bring = async () => {
    const { Readable } = await import('node:stream');
    const bytes = readFileSync(file);
    const name = await one.backups.upload(Readable.from([bytes]), bytes.length);
    await one.restore.look(name, PHRASE);
    return one;
  };
  /** The same StrataProx, some weeks later. */
  const later = async () => {
    const { cpSync } = await import('node:fs');
    const dir = join(root, `later-${++extra}`);
    cpSync(live, dir, { recursive: true });
    one = new One(dir);
    Object.assign(one.secrets, old.secrets);
    one.passwords = { ...old.passwords };
    now = Math.max(now, Date.UTC(2026, 11, 20)) + 3600_000;
    const r = await one.login.signIn(HERE, one.proof('admin'), 'admin');
    if (!('session' in r)) throw new Error(r.error);
    one.session = r.session;
    await one.unlock();
    return one;
  };
  afterEach(() => one?.restore.close());

  it('brings everything back into an empty StrataProx, with its logins', async () => {
    await anew();
    const v = one.view();
    expect([v.fresh, v.logins, v.key, hasConflicts(v)]).toEqual([true, true, 'take', false]);
    expect(v.projects.map((p) => [p.name, p.state])).toEqual([['Cluster', 'new'], ['Lab', 'new']]); // prettier-ignore
    expect(v.people.map((p) => p.name)).toEqual(['Eva', 'Max']);
    const choice = restoreDefaults(v, 'merge');
    expect(choice.people).toEqual({ Eva: 'login', Max: 'login' });
    const done = await one.take({ ...choice, people: { Eva: 'login', Max: 'invite' } });
    expect(done.failed).toEqual([]);
    expect(done.counts).toMatchObject({ projects: 2, connections: 1, people: 2 });
    // This one was set up anew: the authenticator entry of the backup is another one.
    expect(done.own).toBe('other');
    // Whoever signs in as at the time of the backup is told nothing.
    expect(old.login.ownIn(old.session, old.dir)).toBe('same');
    expect([one.name(P1), one.customers.nameOf(one.customers.ofProject(P1))]).toEqual(['Cluster', 'Nord AG']); // prettier-ignore
    expect(one.customers.ofServer(PVE)).toBe(nord);
    expect(readdirSync(join(one.dir, 'reads', PVE)).sort()).toEqual(['2026-11-29.json.gz', '2026-11-30.json.gz', 'days.json']); // prettier-ignore
    expect(readFileSync(join(one.dir, 'read_key'), 'utf8')).toBe(readFileSync(join(live, 'read_key'), 'utf8')); // prettier-ignore
    expect(one.zone()).toBe('Europe/Zurich');
    // The own login is the new one; that of then does not work any more.
    expect(await one.signIn('admin', NOW)).toBe(true);
    expect(await one.signIn('admin', THEN, old.secrets.admin)).toBe(false);
    expect(await one.signIn('Eva', THEN, old.secrets.Eva)).toBe(true);
    // Somebody who was invited again gets in with the code only.
    expect(await one.signIn('Max', THEN, old.secrets.Max)).toBe(false);
    expect(done.invited.map((i) => i.name)).toEqual(['Max']);
    expect(await one.join('Max', done.invited[0]!.code, NOW)).toHaveProperty('session');
    // Everything is still there after a restart, and nothing readable lies around.
    expect(new Projects(one.dir).nameOf(P1)).toBe('Cluster');
    expect(existsSync(join(one.dir, 'restore'))).toBe(false);
    expect(one.restore.view()).toBeNull();
    expect(new Backups(one.dir).plan.key?.id).toBe(old.backups.plan.key?.id);
  });

  it('gives a project its number back, also when an empty one took it meanwhile', async () => {
    const then = old.customers.numberOf('projects', P1);
    old.customers.numberAll('projects', [P1]);
    const number = old.customers.numberOf('projects', P1);
    expect(number).not.toBe('');
    file = join(live, 'backups', await old.backups.make('manual'));
    await anew();
    // The first page begins with an empty project, which gets the first number.
    const empty = '99999999-aaaa-4bbb-8ccc-000000000009';
    one.projects.save(empty, null, serializeProject(createDefaultProject(new Date(now))));
    one.customers.setNumber('projects', empty, number, () => false);
    await one.take(restoreDefaults(one.view(), 'merge'));
    expect(one.customers.numberOf('projects', P1)).toBe(number);
    expect(one.customers.numberOf('projects', empty)).not.toBe(number);
    expect(then === '' || then === number).toBe(true);
  });

  it('never brings an old password back beside logins that are in use', async () => {
    await later();
    // Since then: Eva has another password and only looks, Max has left, Ida has come.
    const eva = await one.login.signIn(HERE, one.proof('Eva'), 'Eva');
    if (!('session' in eva)) throw new Error('Eva');
    expect(await one.login.changePassword(HERE, eva.session, one.proof('Eva'), NOW, NOW)).toHaveProperty('ok'); // prettier-ignore
    one.login.removeUser(HERE, one.session, 'Max');
    await one.add('Ida', NOW, { all: 'edit' });
    await bring();
    const v = one.view();
    expect(v.logins).toBe(false);
    expect(v.people.map((p) => [p.name, p.state])).toEqual([
      ['Eva', 'here'],
      ['Max', 'new'],
    ]);
    // Whoever left does not come back by itself, whichever way is chosen.
    for (const way of ['merge', 'overwrite'] as const)
      expect(restoreDefaults(v, way).people).toEqual({});
    // Even if a request asks for it.
    const done = await one.take({ people: { Eva: 'login', Max: 'login', admin: 'login', Ida: 'login' } }); // prettier-ignore
    expect(done.invited.map((i) => i.name)).toEqual(['Max']);
    expect(await one.signIn('Eva', THEN)).toBe(false);
    expect(await one.signIn('Eva', NOW)).toBe(true);
    expect(await one.signIn('Max', THEN, old.secrets.Max)).toBe(false);
    expect(await one.signIn('Ida', NOW)).toBe(true);
  });

  it('changes nothing that is here unless somebody chose it', async () => {
    await later();
    one.save(P1, 'Cluster of today');
    one.projects.remove(P2, one.projects.get(P2).revision);
    one.customers.rename(nord, 'Nord Holding');
    one.settings.setZone('Europe/Vienna');
    await bring();
    const v = one.view();
    expect(v.projects.map((p) => [p.name, p.state, p.hereName])).toEqual([['Cluster', 'older', 'Cluster of today'], ['Lab', 'gone', undefined]]); // prettier-ignore
    const merge = restoreDefaults(v, 'merge');
    expect(countChoice(merge)).toEqual([]);
    const over = restoreDefaults(v, 'overwrite');
    // What was deleted here stays deleted even then.
    expect(over).toMatchObject({ projects: { [P1]: 'backup' }, customers: [nord], settings: ['zone'] }); // prettier-ignore
    const before = readFileSync(join(one.dir, 'projects', `${P1}.json`), 'utf8');
    await one.take({ projects: { [P2]: 'backup' } });
    expect(readFileSync(join(one.dir, 'projects', `${P1}.json`), 'utf8')).toBe(before);
    expect([one.name(P2), one.zone(), one.customers.nameOf(nord)]).toEqual(['Lab', 'Europe/Vienna', 'Nord Holding']); // prettier-ignore
  });

  it('keeps the project of today as an older version, or both side by side', async () => {
    await later();
    one.save(P1, 'Cluster of today', (p) => (p.follows = PVE));
    await bring();
    const twice = await one.take({ projects: { [P1]: 'both' } });
    expect(twice.failed).toEqual([]);
    const copy = one.projects.ids().find((id) => id !== P1 && id !== P2)!;
    expect([one.name(P1), one.name(copy)]).toEqual(['Cluster of today', 'Cluster (backup 1 Dec 2026)']); // prettier-ignore
    expect(one.customers.ofProject(copy)).toBe(nord);
    // The copy does not take the nights of the other one.
    const parsed = parseProjectFile(one.projects.get(copy).text);
    expect(parsed.ok && parsed.project.follows).toBeFalsy();

    await bring();
    await one.take({ projects: { [P1]: 'backup' } });
    expect(one.name(P1)).toBe('Cluster');
    expect(one.projects.revisions(P1).map((r) => r.name)).toContain('Cluster of today');
    // And back again, with the backup that was made before.
    const safety = readdirSync(join(one.dir, 'backups')).filter((n) => n.includes('-restore')).sort().at(-1)!; // prettier-ignore
    await one.restore.look(safety, PHRASE);
    await one.take({ projects: { [P1]: 'backup' } });
    expect(one.name(P1)).toBe('Cluster of today');
  });

  it('adds the missing nights, and keeps the host key that was confirmed last', async () => {
    await later();
    const other = HOST_KEY.replace(/B/, 'C');
    rmSync(join(one.dir, 'reads', PVE, '2026-11-29.json.gz'));
    put(one.dir, `reads/${PVE}/2026-11-30.json.gz`, 'of today');
    put(one.dir, 'servers.json', JSON.stringify([connection(PVE, '192.0.2.10', HOST_KEY)]));
    one.servers = new Servers(one.dir, () => {});
    one.restore = new Restore(one.backups, one);
    await bring();
    expect(one.view().connections).toMatchObject([{ state: 'here', nights: 1 }]);
    expect(one.view().key).toBe('same');
    await one.take({ connections: [PVE] });
    const night = (d: string) => readFileSync(join(one.dir, 'reads', PVE, `${d}.json.gz`), 'utf8');
    expect([night('2026-11-29'), night('2026-11-30')]).toEqual(['2026-11-29', 'of today']);
    expect(other).not.toBe(HOST_KEY);
    expect(readFileSync(join(one.dir, 'servers.json'), 'utf8')).toContain(HOST_KEY);
  });

  it('ties a project to the connection of the same address that is here', async () => {
    const mine = 'c'.repeat(16);
    const dir = join(root, `new-${++extra}`);
    put(dir, 'servers.json', JSON.stringify([connection(mine)]));
    one = new One(dir);
    await one.begin('admin', NOW);
    await one.unlock();
    await bring();
    expect(one.view().connections[0]!.state).toBe('here');
    expect(one.view().key).toBe('other');
    await one.take({ projects: { [P1]: 'backup' }, connections: [PVE] });
    const parsed = parseProjectFile(one.projects.get(P1).text);
    expect(parsed.ok && parsed.project.follows).toBe(mine);
    expect(one.servers.state().servers.map((s) => s.id)).toEqual([mine]);
  });

  it('changes nothing when the backup before it does not work', async () => {
    await anew();
    rmSync(join(one.dir, 'backups'), { recursive: true });
    writeFileSync(join(one.dir, 'backups'), '');
    await expect(one.take({ projects: { [P1]: 'backup' } })).rejects.toMatchObject({ code: 'backupBefore' }); // prettier-ignore
    expect(one.projects.ids()).not.toContain(P1);
  });

  it('asks for password and code before it opens, restores or changes who can open one', async () => {
    await later();
    await bring();
    const name = one.view().name;
    now += 3600_000;
    const context = { ...one, backups: one.backups, restore: one.restore, login: one.login, session: one.session, who: HERE, by: '' }; // prettier-ignore
    const ask = (path: string, given: object) => backupApi(context, path, given as Record<string, unknown>); // prettier-ignore
    for (const [path, given] of Object.entries({
      plan: {},
      passphrase: { passphrase: PHRASE },
      remove: { name },
      open: { name, passphrase: PHRASE },
      restore: { suffix: 'x' },
      target: {},
      'target/off': {},
    }))
      // prettier-ignore
      await expect(ask(path, given), path).rejects.toMatchObject({ code: 'unlock' });
    // Making one does not: whoever has it still needs the passphrase.
    expect(await ask('make', { parts: ['projects'], projects: [P1] })).toHaveProperty('name');
    await expect(ask('make', { parts: ['nonsense'] })).rejects.toMatchObject({ code: 'input' });
    expect(await ask('nonsense', {})).toBeNull();
    const state = JSON.stringify(await backupApi(context, '', null));
    for (const secret of ['sealed', PHRASE, 'private']) expect(state).not.toContain(secret);
    await one.unlock();
    await expect(ask('open', { name, passphrase: 'wrong wrong wrong' })).rejects.toMatchObject({ code: 'passphrase' }); // prettier-ignore
    await expect(ask('restore', { suffix: '' })).rejects.toMatchObject({ code: 'input' });
  });

  it('is only for administrators, also the files', async () => {
    await later();
    const server = createServer(createListener({ ...one, app: { files: new Map(), index: '' } as never, deployments: null, secure: false, log: () => {} } as never)); // prettier-ignore
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const eva = await one.login.signIn(HERE, one.proof('Eva'), 'Eva');
      const sessions = { admin: one.session, eva: 'session' in eva ? eva.session : '', nobody: 'x' }; // prettier-ignore
      const name = (await one.backups.list())[0]!.name;
      const status = async (who: keyof typeof sessions, path: string) => {
        const r = await fetch(`${at}${path}`, { redirect: 'manual', headers: { Cookie: `__Host-strataprox=${sessions[who]}; strataprox=${sessions[who]}` } }); // prettier-ignore
        const size = (await r.arrayBuffer()).byteLength;
        return [r.status, size > 1000];
      };
      expect((await status('admin', `/api/backup/file/${name}`))[0]).toBe(200);
      expect((await status('admin', '/api/backup'))[0]).toBe(200);
      for (const who of ['eva', 'nobody'] as const)
        for (const path of [`/api/backup/file/${name}`, '/api/backup']) {
          const [code, sent] = await status(who, path);
          expect(code, `${who} ${path}`).not.toBe(200);
          expect(sent).toBe(false);
        }
      expect((await status('admin', '/api/backup/file/settings.json'))[0]).not.toBe(200);
    } finally {
      server.close();
    }
  });

  it('takes from a request only what is a choice', () => {
    expect(choiceFrom({ projects: { a: 'backup', b: 'nonsense' }, people: { x: 'login', y: 1 }, settings: ['zone', 'x'], customers: [1, 'c'], log: 'yes' })).toEqual({ ...NOTHING, projects: { a: 'backup' }, people: { x: 'login' }, settings: ['zone'], customers: ['c'] }); // prettier-ignore
  });

  it('says what came back in both languages', () => {
    const done: RestoreDone = { before: 'x', own: 'same', invited: [], failed: [], counts: { projects: 1, customers: 1, connections: 2, people: 0, settings: 1, files: 2, snippets: 1 } }; // prettier-ignore
    for (const l of ['en', 'de'] as const)
      for (const k of [
        'projects',
        'connections',
        'people',
        'settings',
        'files',
        'snippets',
      ] as const)
        for (const n of [1, done.counts[k] + 2])
          expect(MESSAGES[l].selfBackup.restore.counts[k](n)).toContain(String(n));
  });
});

describe.skipIf(!SSHD)('the copy on another computer', { timeout: 30_000 }, () => {
  let root = '';
  let ssh: SshServer;
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'strataprox-copy-'));
    ssh = new SshServer(join(root, 'ssh'), 27_000 + Math.floor(Math.random() * 5000));
    mkdirSync(join(root, 'data'));
    mkdirSync(join(root, 'from'));
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    await ssh.start({ X: '1' }, ['Subsystem sftp internal-sftp']);
  });
  afterEach(async () => {
    await ssh.stop();
    rmSync(root, { recursive: true, force: true });
  });
  it('sends what is missing, thins out there too, brings one back, and says why it fails', async () => {
    const data = join(root, 'data');
    const from = join(root, 'from');
    const address = `127.0.0.1:${ssh.port}`;
    const { hostKey, fingerprint } = await scanTarget(address);
    expect(fingerprint).toBe(ssh.fingerprint);
    const { userInfo } = await import('node:os');
    const folder = join(root, 'the nas');
    const t = targetFrom({ address, user: userInfo().username, folder, hostKey });
    await expect(testTarget(data, t)).rejects.toMatchObject({ kind: 'denied' });
    writeFileSync(join(ssh.root, 'root/.ssh/authorized_keys'), `${allowedLine(targetKey(data))}\n`);
    expect(await testTarget(data, t)).toEqual([]);
    const [a, b, c] = ['20', '21', '22'].map((d) => `strataprox-202612${d}-023000-auto.spxbackup`) as [string, string, string]; // prettier-ignore
    writeFileSync(join(from, a), 'first');
    writeFileSync(join(from, b), 'second');
    await copyBackups(data, t, from, [a, b], () => []);
    expect(readdirSync(folder).sort()).toEqual([a, b]);
    // One that arrived only by half is sent again, and what is too old goes.
    writeFileSync(join(folder, b), 'sec');
    writeFileSync(join(from, c), 'third');
    await copyBackups(data, t, from, [a, b, c], () => [a]);
    expect(readdirSync(folder).sort()).toEqual([b, c]);
    expect(readFileSync(join(folder, b), 'utf8')).toBe('second');
    await fetchBackup(data, t, c, join(root, 'back'));
    expect(readFileSync(join(root, 'back'), 'utf8')).toBe('third');
    // The key opens no shell.
    const { spawnSync } = await import('node:child_process');
    const shell = spawnSync('ssh', ['-F', '/dev/null', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', '-o', 'IdentitiesOnly=yes', '-i', join(data, 'backup_key'), '-p', String(ssh.port), `${t.user}@127.0.0.1`, 'echo hello'], { timeout: 5000, input: '' }); // prettier-ignore
    expect(shell.stdout.toString()).not.toContain('hello');
    expect(readdirSync(data).filter((n) => n.startsWith('known-'))).toEqual([]);
    ssh.newHostKey();
    await ssh.stop();
    await ssh.start({ X: '1' }, ['Subsystem sftp internal-sftp']);
    await expect(testTarget(data, t)).rejects.toMatchObject({ kind: 'hostKey' });
    await ssh.stop();
    await expect(testTarget(data, t)).rejects.toMatchObject({ kind: 'unreachable' });
  });
});
