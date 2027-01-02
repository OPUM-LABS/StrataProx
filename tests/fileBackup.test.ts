// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Backups } from '../service/backups.ts';
import { targetFrom, targetKey, allowedLine, scanTarget } from '../service/backupTarget.ts';
import { Customers } from '../service/customers.ts';
import { FileStore } from '../service/fileStore.ts';
import { Projects } from '../service/projects.ts';
import { Restore } from '../service/restore.ts';
import { Servers } from '../service/servers.ts';
import { Login } from '../service/login.ts';
import type { BackupResult, RestoreChoice } from '../src/lib/backupTypes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { SSHD, SshServer } from './sshServer.ts';

/** The files of customers in the backup of StrataProx: once each, and all of them after a loss. */

const PHRASE = 'correct horse battery staple';
const OTHER = 'another long passphrase';
const NORD = '11111111-1111-4111-8111-111111111111';
const DAY = 86_400_000;
const SECRET = 'signed by Nordlicht';
const NOTHING: RestoreChoice = { customers: [], projects: {}, connections: [], people: {}, settings: [], log: false, files: false, snippets: false, deployments: [] }; // prettier-ignore

let root = '';
let now = 0;
class One {
  readonly dir: string;
  readonly backupsAt: string;
  readonly login: Login;
  readonly projects: Projects;
  readonly customers: Customers;
  readonly servers: Servers;
  readonly files: FileStore;
  readonly backups: Backups;
  readonly restore: Restore;
  problems: BackupResult[] = [];
  constructor(name: string, backupsAt = join(root, `${name}-backups`), files?: string) {
    this.dir = join(root, name);
    this.backupsAt = backupsAt;
    mkdirSync(this.dir, { recursive: true });
    this.login = new Login(this.dir);
    this.projects = new Projects(this.dir);
    this.customers = new Customers(this.dir);
    this.servers = new Servers(this.dir, () => {});
    this.files = new FileStore(this.dir, () => {}, { dir: files, now: () => now });
    this.backups = new Backups(this.dir, () => {}, { now: () => now, folder: backupsAt });
    this.backups.withFiles(this.files);
    this.backups.onProblem = (p) => this.problems.push(p);
    this.restore = new Restore(this.backups, this);
  }
  add = (customer: string, name: string, text = SECRET, project?: string) =>
    this.files.add(Readable.from([Buffer.from(text)]), Buffer.byteLength(text), {
      ...{ customer, name, kind: 'handover' },
      ...(project && { project }),
    });
  async night() {
    now += DAY;
    await this.backups.tick();
    return (await this.backups.list())[0]!.name;
  }
  beside = () =>
    existsSync(join(this.backupsAt, 'files')) ? readdirSync(join(this.backupsAt, 'files')).sort() : []; // prettier-ignore
}

let one: One;
let nord = '';
let n = 0;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'strataprox-filebackup-'));
  now = new Date(2026, 11, 1, 12).getTime();
  one = new One(`live-${++n}`);
  nord = one.customers.add('Nordlicht');
  one.projects.save(NORD, null, serializeProject(createDefaultProject()));
  one.customers.giveProject(NORD, nord);
  await one.backups.setPassphrase(PHRASE);
  one.backups.setPlan({ on: true, at: '03:30', keep: { last: 3, weeks: 0, months: 0 } });
});
afterEach(() => {
  one.restore.close();
  rmSync(root, { recursive: true, force: true });
});
const take = async (x: One, choice: Partial<RestoreChoice>) => {
  const r = await x.restore.take({ ...NOTHING, ...choice }, { who: { address: '', browser: '' }, session: '', by: '', suffix: 'x' }); // prettier-ignore
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('files in the backup', { timeout: 60_000 }, () => {
  it('go once beside the nightly ones, encrypted, and are not written again', async () => {
    const f = await one.add(nord, 'Record.pdf');
    const first = await one.night();
    expect(one.beside()).toHaveLength(1);
    const path = join(one.backupsAt, 'files', one.beside()[0]!);
    expect(readFileSync(path).includes(SECRET)).toBe(false);
    expect(readFileSync(join(one.backupsAt, first)).includes('Record.pdf')).toBe(false);
    const { mtimeMs } = statSync(path);
    await one.add(nord, 'Second.pdf', 'other');
    await one.night();
    expect(one.beside()).toHaveLength(2);
    expect(statSync(path).mtimeMs).toBe(mtimeMs);
    expect((await one.backups.state(null, 0)).kept).toEqual({
      count: 2,
      size: f.size + 5,
      kept: 2,
    });
    expect(one.problems).toEqual([]);
  });

  it('come back after everything was lost, from the folder of the backups', async () => {
    await one.add(nord, 'Record.pdf', SECRET, NORD);
    const gone = await one.add(nord, 'Removed.pdf');
    one.files.remove(gone.id);
    const name = await one.night();
    const fresh = new One(`fresh-${n}`, one.backupsAt);
    await fresh.restore.look(name, PHRASE);
    const v = fresh.restore.view()!;
    expect(v.files).toEqual({ count: 1, size: SECRET.length, lost: 0 });
    const done = await take(fresh, { projects: { [NORD]: 'backup' }, files: true });
    expect([done.counts.files, done.failed]).toEqual([1, []]);
    const [back] = fresh.files.list();
    expect(back).toMatchObject({ name: 'Record.pdf', customer: nord, project: NORD });
    expect(readFileSync(fresh.files.path(back!.id), 'utf8')).toBe(SECRET);
  });

  it('are inside a backup made by hand, which goes to another place', async () => {
    await one.add(nord, 'Record.pdf');
    const name = await one.backups.make('manual');
    expect(one.beside()).toEqual([]);
    const fresh = new One(`fresh-${n}`);
    mkdirSync(fresh.backupsAt, { recursive: true });
    writeFileSync(join(fresh.backupsAt, name), readFileSync(join(one.backupsAt, name)));
    await fresh.restore.look(name, PHRASE);
    await take(fresh, { customers: [nord], files: true });
    expect(fresh.files.list().map((f) => f.name)).toEqual(['Record.pdf']);
  });

  it('says which are nowhere to be found, and brings back the others', async () => {
    await one.add(nord, 'Kept.pdf');
    await one.add(nord, 'Lost.pdf', 'lost');
    const name = await one.night();
    const lost = one.files.list((f) => f.name === 'Lost.pdf')[0]!.id;
    for (const f of one.beside().filter((x) => x.startsWith(lost)))
      rmSync(join(one.backupsAt, 'files', f));
    const fresh = new One(`fresh-${n}`, one.backupsAt);
    await fresh.restore.look(name, PHRASE);
    expect(fresh.restore.view()!.files).toMatchObject({ count: 2, lost: 1 });
    const done = await take(fresh, { customers: [nord], files: true });
    expect([done.counts.files, done.failed]).toEqual([1, [{ what: 'file', name: 'Lost.pdf' }]]);
  });

  it('are made again for a new passphrase, and the older ones open what is older', async () => {
    await one.add(nord, 'Record.pdf');
    const before = await one.night();
    await one.backups.setPassphrase(OTHER);
    const after = await one.night();
    expect(one.beside()).toHaveLength(2);
    for (const [name, phrase] of [
      [before, PHRASE],
      [after, OTHER],
    ] as const) {
      const fresh = new One(`fresh-${name}`, one.backupsAt);
      await fresh.restore.look(name, phrase);
      const done = await take(fresh, { customers: [nord], files: true });
      expect([done.counts.files, done.failed], phrase).toEqual([1, []]);
    }
  });

  it('stay as long as a nightly backup may still name them', async () => {
    const f = await one.add(nord, 'Record.pdf');
    await one.night();
    one.files.purge(f.id);
    for (let i = 0; i < 4; i++) await one.night();
    expect(one.beside()).toHaveLength(1);
    for (let i = 0; i < 3; i++) await one.night();
    expect(one.beside()).toHaveLength(0);
  });

  it('a share that is not there is said, and costs neither the backup nor the older files', async () => {
    const share = join(root, 'share');
    mkdirSync(share);
    one = new One(`share-${n}`, undefined, share);
    nord = one.customers.add('Nordlicht');
    await one.backups.setPassphrase(PHRASE);
    one.backups.setPlan({ on: true, at: '03:30', keep: { last: 3, weeks: 0, months: 0 } });
    await one.add(nord, 'Record.pdf');
    await one.night();
    expect(one.beside()).toHaveLength(1);
    renameSync(share, `${share}-away`);
    mkdirSync(share);
    const count = (await one.backups.list()).length;
    await one.night();
    expect((await one.backups.list()).length).toBe(count + 1);
    expect(one.problems.map((p) => p.problem)).toEqual(['files']);
    expect(one.backups.trouble()?.problem).toBe('files');
    expect(one.beside()).toHaveLength(1);
    await expect(one.backups.make('manual')).rejects.toMatchObject({ code: 'filesFolder' });
  });
});

describe.skipIf(!SSHD)('the copy on another computer', { timeout: 60_000 }, () => {
  let ssh: SshServer;
  let at = '';
  beforeAll(async () => {
    at = mkdtempSync(join(tmpdir(), 'strataprox-filessh-'));
    ssh = new SshServer(join(at, 'ssh'), 27_000 + Math.floor(Math.random() * 5000));
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    await ssh.start({ X: '1' }, ['Subsystem sftp internal-sftp']);
  });
  afterAll(async () => {
    await ssh.stop();
    rmSync(at, { recursive: true, force: true });
  });

  it('has the files too, and gives them back when nothing else is left', async () => {
    await one.add(nord, 'Record.pdf');
    const setUp = async (x: One) => {
      const address = `127.0.0.1:${ssh.port}`;
      writeFileSync(
        join(ssh.root, 'root/.ssh/authorized_keys'),
        `${allowedLine(targetKey(x.dir))}\n`,
      );
      const { hostKey } = await scanTarget(address);
      x.backups.setTarget(targetFrom({ address, user: userInfo().username, folder: join(at, 'copy'), hostKey })); // prettier-ignore
    };
    await setUp(one);
    const name = await one.night();
    expect(one.backups.target!.last?.problem).toBeNull();
    expect(readdirSync(join(at, 'copy', 'files'))).toHaveLength(1);
    const fresh = new One(`fresh-${n}`);
    await setUp(fresh);
    await fresh.backups.fetch(name);
    await fresh.restore.look(name, PHRASE);
    expect(fresh.restore.view()!.files).toMatchObject({ count: 1, lost: 0 });
    const done = await take(fresh, { customers: [nord], files: true });
    expect([done.counts.files, done.failed]).toEqual([1, []]);
  });
});
