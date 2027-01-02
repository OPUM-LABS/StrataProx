// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, type Asked } from '../service/api.ts';
import { accessDeed, deedOf, refusedAccess, rightsNow } from '../service/deeds.ts';
import { Customers } from '../service/customers.ts';
import { Journal } from '../service/journal.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { Scope } from '../service/scope.ts';
import { Security } from '../service/security.ts';
import { Servers } from '../service/servers.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { fakeCluster } from './clusterFixture.ts';
import { changedKeys } from '../src/engine/whatChanged.ts';
import { chosen, entryMore, entryText, EVERYTHING, journalCsv, stamp, whoOf } from '../src/lib/journal.ts'; // prettier-ignore
import { JOURNAL, JOURNAL_KINDS, kindOf, type Deed, type JournalEntry, type JournalState } from '../src/lib/journalEvents.ts'; // prettier-ignore
import type { Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { asked } from './asked.ts';

const en = MESSAGES.en;
const WHO = { address: '192.0.2.7', browser: 'Firefox, Linux' };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NORD = '11111111-1111-4111-8111-111111111111';
const NEW = '44444444-4444-4444-8444-444444444444';
const PVE = 'aaaaaaaaaaaaaaaa';

let dir = '';
let now = 0;
const clock = () => now;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-journal-'));
  now = Date.parse('2026-12-25T12:00:00Z');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const files = () => readdirSync(join(dir, 'journal'));
const onDisk = () => files().map((f) => readFileSync(join(dir, 'journal', f), 'utf8')).join(''); // prettier-ignore

describe('the log on the disk', () => {
  const changed = (...keys: string[]): Deed => ({ event: 'projectChanged', project: NORD, projectName: 'Nord', keys }); // prettier-ignore

  it('is there again after a restart, the newest first, and only for its owner', () => {
    const j = new Journal(dir, clock);
    j.add('nina', WHO, { event: 'in' });
    now += MINUTE;
    j.add('admin', WHO, { event: 'mailOff' });
    const again = new Journal(dir, clock).list(30);
    expect(again.entries.map((e) => [e.user, e.event, e.address])).toEqual([
      ['admin', 'mailOff', '192.0.2.7'],
      ['nina', 'in', '192.0.2.7'],
    ]);
    expect(statSync(join(dir, 'journal', '2026-12.jsonl')).mode & 0o077).toBe(0);
  });

  it('puts what somebody does in a row into one entry, with everything that was changed', () => {
    const j = new Journal(dir, clock);
    j.add('nina', WHO, changed('config.network.mtu'));
    now += 10 * MINUTE;
    j.add('nina', WHO, changed('config.network.mtu', 'guests'));
    j.add('ben', WHO, changed('guests'));
    now += 20 * MINUTE;
    j.add('nina', WHO, changed('guests'));
    const [first, second] = j.list(30).entries;
    expect(first).toMatchObject({ user: 'nina', count: 3, keys: ['config.network.mtu', 'guests'] });
    expect([first!.at, first!.until]).toEqual(['2026-12-25T12:00:00.000Z', '2026-12-25T12:30:00.000Z']); // prettier-ignore
    expect(second).toMatchObject({ user: 'ben' });
    // Later it is another time.
    now += 31 * MINUTE;
    j.add('nina', WHO, changed('guests'));
    expect(j.list(30).entries).toHaveLength(3);
    j.close();
    expect(new Journal(dir, clock).list(30).entries).toEqual(j.list(30).entries);
  });

  it('keeps the last state of a row through a stop, and writes little while it goes on', () => {
    const j = new Journal(dir, clock);
    for (let i = 0; i < 200; i++) {
      j.add('nina', WHO, changed('guests'));
      now += 1000;
    }
    expect(onDisk().split('\n').filter(Boolean).length).toBeLessThan(5);
    j.close();
    expect(new Journal(dir, clock).list(1).entries).toMatchObject([{ count: 200 }]);
  });

  it('counts what is done twice as two', () => {
    const j = new Journal(dir, clock);
    for (let i = 0; i < 2; i++) j.add('admin', WHO, { event: 'script', about: 'pve1' });
    expect(j.list(30).entries).toHaveLength(2);
  });

  it('survives a line that was cut off', () => {
    const j = new Journal(dir, clock);
    j.add('nina', WHO, { event: 'in' });
    appendFileSync(join(dir, 'journal', '2026-12.jsonl'), '\n{"id":"x","at":"2026');
    const again = new Journal(dir, clock);
    again.add('nina', WHO, { event: 'out' });
    expect(
      again
        .list(30)
        .entries.map((e) => e.event)
        .sort(),
    ).toEqual(['in', 'out']);
  });

  it('is kept for a year', () => {
    const j = new Journal(dir, clock);
    j.add('nina', WHO, { event: 'in' });
    now += 360 * DAY;
    j.add('nina', WHO, { event: 'out' });
    expect([j.list(366).entries.length, j.list(30).entries.length]).toEqual([2, 1]);
    now += 40 * DAY;
    j.add('nina', WHO, { event: 'in' });
    expect(files().sort()).toEqual(['2027-12.jsonl', '2028-01.jsonl']);
  });

  it('keeps who and when of a customer who has left, and nothing about them', () => {
    const j = new Journal(dir, clock);
    j.add('nina', WHO, { ...changed('guests'), customer: 'c1', customerName: 'Nordlicht' });
    j.add('nina', WHO, { event: 'serverRead', about: 'pve-other', customer: 'c2' });
    j.add('admin', WHO, { event: 'userRole', about: 'nina', role: 'member', rights: [{ customer: 'c1', name: 'Nordlicht', right: 'edit' }, { customer: 'c2', name: 'Two', right: 'view' }] }); // prettier-ignore
    j.forget('c1');
    expect(onDisk()).not.toMatch(/Nord|"c1"|11111111-1111/);
    expect(j.list(30).entries).toHaveLength(3);
    const gone = j.list(30).entries.find((e) => e.event === 'projectChanged')!;
    expect(gone).toMatchObject({ user: 'nina', gone: true });
    expect(j.list(30).entries.find((e) => e.role)?.rights).toEqual([{ customer: 'c2', name: 'Two', right: 'view' }]); // prettier-ignore
  });
});

/** Every path a POST can go to, read from the source: a new one cannot be forgotten. */
describe('every action', () => {
  const source = (f: string) => readFileSync(`service/${f}`, 'utf8');
  const cases = (text: string) => [...text.matchAll(/^ {2,4}case '([^']+)'/gm)].map((m) => m[1]!);
  const parts = () => asked({ servers: new Servers(dir, () => {}) });

  it('has an entry, or is left out on purpose', () => {
    const of = (name: string) =>
      cases(new RegExp(`async function ${name}[\\s\\S]*?\\n}\\n`).exec(source('api.ts'))![0]);
    /** What a deployment and a reading both have. */
    const installer = [...of('installerApi'), 'iso/upload'];
    expect(installer.length).toBeGreaterThan(6);
    const paths = [
      ...['', '/end', ...[...installer, ...of('deployApi')].map((c) => `/${c}`)].map((p) => `/api/deploy/${NORD}${p}`), // prettier-ignore
      ...['', '/end', '/forget', ...installer.map((c) => `/${c}`)].map((p) => `/api/reading/${NORD}${p}`), // prettier-ignore
      ...cases(source('customerApi.ts')).map((c) => `/api/customers/${c}`),
      ...cases(source('fileApi.ts')).map((c) => `/api/files/${c}`),
      ...cases(source('snippets.ts')).map((c) => `/api/snippets/${c}`),
      ...cases(source('backupApi.ts')).map((c) => `/api/backup/${c}`),
      ...[...source('api.ts').matchAll(/path === '(\/api\/[a-z/]+)'/g)].map((m) => m[1]!),
      ...['read', 'stop', 'look', 'remove', 'connect', 'disconnect'].map((a) => `/api/servers/${PVE}/${a}`),
      ...['check', 'accept', 'take-back'].map((a) => `/api/security/${PVE}/${a}`),
      ...['guests', 'rounds'].flatMap((w) => ['run', 'forget'].map((a) => `/api/${w}/${NORD}/${a}`)), // prettier-ignore
      ...['', '/remove', '/restore', '/mark', '/number'].map((a) => `/api/projects/${NORD}${a}`),
      `/api/guests/${NORD}/scan`,
      '/api/security',
      '/api/customer-fit/own',
    ].filter((p) => !['/api/activity', '/api/journal', '/api/security/count', '/api/security/attacks'].includes(p)); // prettier-ignore
    expect(paths.length).toBeGreaterThan(45);
    const missing = paths.filter((p) => {
      try {
        return deedOf(parts(), p, {}) === undefined;
      } catch {
        return true;
      }
    });
    expect(missing).toEqual([]);
    const access = cases(source('access.ts'));
    expect(access.length).toBeGreaterThan(12);
    expect(access.filter((p) => accessDeed(p, {}) === undefined)).toEqual([]);
  });

  it('knows every form of address the service answers', () => {
    // When one of these changes, the list above and deeds.ts have to follow.
    const forms = [...source('api.ts').matchAll(/\/\^\\\/api\\\/([a-z]+)/g)].map((m) => m[1]);
    // `customer-logo` is only read; `customer-fit` stands in the list above.
    expect([...new Set(forms)].sort()).toEqual(['backup', 'customer', 'customers', 'deploy', 'files', 'guests', 'projects', 'reading', 'rounds', 'security', 'servers', 'snippets']); // prettier-ignore
    expect(source('api.ts')).toContain('(read|stop|look|remove|history|connect|disconnect)');
    expect(source('api.ts')).toContain('(check|accept|take-back)');
  });

  it('is a sentence in both languages', () => {
    const all = JOURNAL_KINDS.flatMap((k) => [...JOURNAL[k]]);
    expect(new Set(all).size).toBe(all.length);
    for (const t of [en, MESSAGES.de])
      for (const event of all) {
        const e: JournalEntry = {
          ...WHO,
          id: '1',
          at: '2026-12-25T12:00:00Z',
          user: 'nina',
          event,
        };
        for (const x of [
          { ...e, gone: true as const },
          { ...e, about: 'pve1', detail: 'setup' },
        ]) {
          expect(entryText(x, t), event).toMatch(/^\S.*\S$/);
          expect(entryText(x, t), event).not.toMatch(/undefined|null/);
        }
        expect(kindOf(event)).not.toBeNull();
      }
    // One that a newer version wrote.
    expect(entryText({ ...WHO, id: '1', at: '', user: '', event: 'newer' as 'in' }, en)).toBe('newer'); // prettier-ignore
  });
});

describe('what a request leaves in the log', () => {
  let parts: Pick<Asked, 'servers' | 'projects' | 'customers' | 'security'>;
  let journal: Journal;
  let nord = '';
  const project = (name: string, change: (p: ProjectData) => void = () => {}) => {
    const p = createDefaultProject(new Date('2026-12-25T00:00:00Z'));
    p.config.meta.name = name;
    change(p);
    return serializeProject(p);
  };
  beforeEach(() => {
    writeFileSync(join(dir, 'servers.json'), JSON.stringify([{ id: PVE, address: '192.0.2.10', hostKey: 'ssh-ed25519 AAAA', collector: '', last: { at: '2026-12-25T00:00:00Z', name: 'nord-pve1', servers: 3, failed: 0 }, error: null }])); // prettier-ignore
    const servers = new Servers(dir, () => {});
    const projects = new Projects(dir);
    const customers = new Customers(dir);
    nord = customers.add('Nordlicht');
    projects.save(NORD, null, project('Nord'));
    customers.giveProject(NORD, nord);
    customers.giveServer(PVE, nord);
    parts = { servers, projects, customers, security: new Security(dir, () => {}, servers) };
    journal = new Journal(dir, clock);
  });
  const ask = (path: string, body: object | null, rights: Rights | 'admin' = 'admin') => {
    const note = (d: Deed, refused?: boolean) => journal.add('nina', WHO, d, refused);
    const url = new URL(path, 'http://x');
    const all = asked({ ...parts, journal, note, first: 'Petra' }, rights);
    return api(all, url.pathname, url.searchParams, body && JSON.stringify(body));
  };
  const last = () => journal.list(30).entries[0];

  it('names the settings somebody changed in a project, not their values', async () => {
    const text = project('Nord', (p) => {
      p.config.cluster.nodeCount = 5;
      p.config.report.company = 'Hidden Ltd';
    });
    expect((await ask(`/api/projects/${NORD}`, { base: 1, text }))?.status).toBe(200);
    const e = last()!;
    expect(e).toMatchObject({ event: 'projectChanged', projectName: 'Nord', customerName: 'Nordlicht', user: 'nina' }); // prettier-ignore
    expect(e.keys).toContain('config.cluster.nodeCount');
    expect(entryMore(e, en)).toMatch(/server/i);
    expect(onDisk()).not.toContain('Hidden');
  });

  it('tells an import and the steps of a change apart from other edits', async () => {
    const save = async (revision: number, edit: Parameters<typeof project>[1]) => {
      now += 1000;
      const r = await ask(`/api/projects/${NORD}`, { base: revision, text: project('Nord', edit) }); // prettier-ignore
      expect(r?.status).toBe(200);
      return last()!;
    };
    const read = importCluster(fakeCluster() as never, createDefaultProject());
    const servers = read.ok ? read.project.servers : {};
    const running = (p: ProjectData) => {
      p.config.meta.running = true;
      p.servers = servers;
    };
    const taken = await save(1, running);
    expect([taken.event, taken.keys]).toEqual(['clusterTaken', []]);
    expect(entryText(taken, en)).toBe('Took the running cluster into Nord');
    const change = (p: ProjectData) => {
      running(p);
      p.change = { name: 'Replace pve2', startedAt: '2026-12-25T12:00:00.000Z', before: p.config } as never; // prettier-ignore
    };
    const begun = await save(2, change);
    expect(begun).toMatchObject({ event: 'changeBegun', detail: 'Replace pve2' });
    expect(begun.keys ?? []).not.toContain('change');
    const dropped = await save(3, running);
    expect(entryText(dropped, en)).toBe('Cancelled the change “Replace pve2” in Nord');
    expect(await save(4, (p) => { running(p); p.config.cluster.nodeCount = 5; })).toMatchObject({ event: 'projectChanged' }); // prettier-ignore
    // Something fails while one is open: it waits, and nobody begins it a second time.
    const other = (p: ProjectData) => ({ name: 'Add pve4', startedAt: '2026-12-25T13:00:00.000Z', before: p.config }); // prettier-ignore
    await save(5, (p) => {
      running(p);
      p.change = other(p) as never;
    });
    const repair = await save(6, (p) => {
      change(p);
      p.change!.paused = { change: other(p) as never, config: p.config, guests: [], ticks: {} };
    });
    expect(repair).toMatchObject({ event: 'changeBegun', detail: 'Replace pve2' });
    const back = await save(7, (p) => {
      running(p);
      p.change = other(p) as never;
    });
    expect(back).toMatchObject({ event: 'changeDropped', detail: 'Replace pve2' });
  });

  it('has nothing when nobody changed anything, or it did not go through', async () => {
    const text = project('Nord', (p) => void (p.servers = {}));
    await ask(`/api/projects/${NORD}`, { base: 1, text });
    await ask(`/api/projects/${NORD}`, { base: 7, text: project('Other') });
    await ask('/api/servers/schedule', { at: '99:99', keepDays: 90 });
    expect(journal.list(30).entries).toEqual([]);
  });

  it('says what was refused', async () => {
    const r = await ask(`/api/projects/${NORD}`, { base: 1, text: project('Mine') }, { customers: { [nord]: 'view' } }); // prettier-ignore
    expect(r?.status).toBe(403);
    expect(last()).toMatchObject({ event: 'projectChanged', refused: true, projectName: 'Mine' });
    now += 1000;
    // A project of somebody else: they hear that there is none, the log says what they tried.
    expect((await ask(`/api/projects/${NORD}/remove`, { base: 1 }, {}))?.status).toBe(404);
    expect(last()).toMatchObject({ event: 'projectDeleted', refused: true, projectName: 'Nord' });
    now += 1000;
    expect((await ask(`/api/projects/${NEW}/remove`, { base: 1 }, {}))?.status).toBe(404);
    expect(journal.list(30).entries).toHaveLength(2);
    expect(refusedAccess('users/role', { name: 'nina' })).toEqual({ event: 'userRole', about: 'nina' }); // prettier-ignore
    expect(refusedAccess('password', {})).toBeNull();
  });

  it('keeps the name of what is gone', async () => {
    await ask(`/api/projects/${NORD}/remove`, { base: 1 });
    expect(last()).toMatchObject({ event: 'projectDeleted', projectName: 'Nord' });
    now += 1000;
    await ask(`/api/servers/${PVE}/remove`, {});
    expect(last()).toMatchObject({ event: 'connectionRemoved', about: 'nord-pve1', customerName: 'Nordlicht' }); // prettier-ignore
    now += 1000;
    await ask(`/api/projects/${NEW}`, { base: null, text: project('Fresh'), customer: nord });
    expect(last()).toMatchObject({ event: 'projectAdded', projectName: 'Fresh', customer: nord });
  });

  it('never holds a password or what a script was answered', async () => {
    const secret = 'hunter2-hunter2';
    const given = { password: secret, passphrase: secret, answer: secret, key: secret, cert: secret, code: secret, next: secret, hostKey: 'x', address: '192.0.2.9', server: 1, step: 'setup' }; // prettier-ignore
    for (const p of ['open', 'install', 'auto/password', 'answer', 'witness/prepare', 'run', ''])
      expect(JSON.stringify(deedOf(asked(parts), `/api/deploy/${NORD}/${p}`, given))).not.toContain(secret); // prettier-ignore
    for (const p of [
      '/api/servers/connect',
      '/api/servers/cluster',
      '/api/servers/look',
      `/api/servers/${PVE}/connect`,
      '/api/mail',
      `/api/guests/${NORD}/run`,
      `/api/rounds/${NORD}/run`,
    ])
      // prettier-ignore
      expect(JSON.stringify(deedOf(asked(parts), p, given))).not.toContain(secret);
    for (const p of ['password', 'certificate', 'authenticator'])
      expect(JSON.stringify(accessDeed(p, given)) ?? '').not.toContain(secret);
  });

  it('is only for administrators', async () => {
    journal.add('nina', WHO, { event: 'in' });
    const r = await ask('/api/journal?days=30', null);
    expect((JSON.parse(String(r!.body)) as JournalState)).toMatchObject({ first: 'Petra', more: false, entries: [{ event: 'in' }] }); // prettier-ignore
    expect(await ask('/api/journal', null, { all: 'edit' })).toBeNull();
    expect(mayAsk('member', true, '/api/journal')).toBe(false);
  });

  it('forgets a customer who leaves, except that it happened', () => {
    const { customers, projects } = parts;
    const user = { name: 'nina', role: 'member' as const, state: 'ready' as const, since: '', rights: { customers: { [nord]: 'view' as const }, projects: { [NORD]: 'edit' as const } } }; // prettier-ignore
    const given = rightsNow(user, customers, projects);
    expect(entryMore({ ...WHO, id: '1', at: '', user: 'admin', event: 'userRole', ...given }, en)).toMatch(/^Nordlicht: .+ · Nord: .+$/); // prettier-ignore
    expect(given.rights!.every((r) => r.customer === nord)).toBe(true);
    expect(new Scope(user, customers, projects).project(NORD)).toBe('edit');
  });
});

describe('the names of what was changed', () => {
  it('leave out what was only read', () => {
    const a = createDefaultProject(new Date('2026-12-25T00:00:00Z'));
    const b = structuredClone(a);
    b.config.meta.updatedAt = '2026-12-25T10:00:00Z';
    b.servers = {};
    expect(changedKeys(a, b)).toEqual([]);
    b.config.cluster.nodeCount = 7;
    b.taskLog = [{ task: 'x', title: '', day: '2026-12-25', who: '', result: 'ok', note: '' }];
    const keys = changedKeys(a, b);
    expect(keys).toHaveLength(2);
    expect(entryMore({ ...WHO, id: '1', at: '', user: '', event: 'projectChanged', keys }, en)).toContain(en.projects.whatChanged.parts.taskLog); // prettier-ignore
  });
});

describe('the page of the log', () => {
  const entry = (more: Partial<JournalEntry>): JournalEntry => ({ ...WHO, id: String(Math.random()), at: '2026-12-25T12:00:00Z', user: 'nina', event: 'in', ...more }); // prettier-ignore
  const all = [
    entry({}),
    entry({ user: 'admin', event: 'connectionAdded', about: 'nord-pve1', customer: 'c1', customerName: 'Nordlicht' }), // prettier-ignore
    entry({ user: '', event: 'failed', count: 4 }),
    entry({ event: 'projectDeleted', projectName: 'Nord', customer: 'c1', customerName: 'Nordlicht', refused: true }), // prettier-ignore
  ];
  const find = (c: object) => chosen(all, { ...EVERYTHING, ...c }, 'Petra', en).map((e) => e.event);

  it('chooses by person, customer, kind, what was refused, and words', () => {
    expect(find({})).toHaveLength(4);
    expect(find({ user: 'nina' })).toEqual(['in', 'projectDeleted']);
    expect(find({ user: '' })).toEqual(['failed']);
    expect(find({ customer: 'c1' })).toEqual(['connectionAdded', 'projectDeleted']);
    expect(find({ kind: 'signIns' })).toEqual(['in', 'failed']);
    expect(find({ refused: true })).toEqual(['projectDeleted']);
    expect(find({ text: 'petra PVE1' })).toEqual(['connectionAdded']);
    expect(find({ text: 'nobody here' })).toEqual([]);
  });

  it('names people as they are called', () => {
    expect(['admin', 'nina', ''].map((u) => whoOf(u, 'Petra', en))).toEqual(['Petra', 'nina', en.journal.nobody]); // prettier-ignore
    expect(whoOf('admin', '', en)).toBe('admin');
  });

  it('is a table a spreadsheet can sort, and runs nothing in it', () => {
    const csv = journalCsv([...all, entry({ event: 'customerAdded', about: 'x', customerName: '=cmd()' })], 'Petra', en); // prettier-ignore
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(6);
    expect(lines[1]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,/);
    expect(lines[5]).toContain("'=cmd()");
    expect(stamp(new Date(2026, 0, 2, 3, 4, 5).toISOString())).toBe('2026-01-02 03:04:05');
  });
});
