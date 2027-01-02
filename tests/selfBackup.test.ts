// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { entriesOf, headerOf, keyFrom, newBackupKey, sealBackup, type BackupHeader, type Entry } from '../service/backupFile.ts'; // prettier-ignore
import { wantedFiles } from '../service/backupParts.ts';
import { Backups, namedBackup, outdatedBackups } from '../service/backups.ts';
import { listed, targetFrom } from '../service/backupTarget.ts';
import { BACKUP_PARTS, type BackupPart, type BackupResult } from '../src/lib/backupTypes.ts';
import { mostKept, suggestPassphrase } from '../src/lib/restoreChoice.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';

/** The backup of StrataProx itself: the file, what goes in, when it is made and how many stay. */

const PHRASE = 'correct horse battery staple';
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-backup-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});
const put = (path: string, data: string | Buffer) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), data);
};

describe('the file of a backup', { timeout: 30_000 }, () => {
  const at = new Date('2026-12-27T02:30:00Z');
  const big = Buffer.alloc(2_500_000);
  for (let i = 0, x = 1; i < big.length; i++) big[i] = (x = (x * 48271) % 2147483647) & 255;
  const make = async (entries: Entry[]) => {
    const key = await newBackupKey(PHRASE, at);
    const about: Omit<BackupHeader, 'once'> = { id: '1', at: at.toISOString(), kind: 'manual', build: 'x', format: 1, parts: ['projects'], key }; // prettier-ignore
    const { bytes, sums } = sealBackup(about, entries);
    const chunks: Buffer[] = [];
    for await (const c of bytes) chunks.push(c);
    const path = join(dir, 'one');
    writeFileSync(path, Buffer.concat(chunks));
    return { path, sums };
  };
  const read = async (path: string, phrase = PHRASE) => {
    const head = await headerOf(path);
    const key = head && (await keyFrom(head.header, phrase));
    if (!key) return null;
    const out: Entry[] = [];
    for await (const e of entriesOf(path, head.line, key)) out.push(e);
    return out;
  };

  it('gives back what went in, and says nothing without the passphrase', async () => {
    const entries = [
      { path: 'projects/a.json', data: Buffer.from('secret of the project') },
      { path: 'empty', data: Buffer.alloc(0) },
      { path: 'reads/night.json.gz', data: big },
    ];
    const { path, sums } = await make(entries);
    expect(sums.size).toBe(3);
    const raw = readFileSync(path).toString('latin1');
    for (const word of ['secret', 'night', PHRASE]) expect(raw).not.toContain(word);
    const out = await read(path);
    expect(out!.map((e) => e.path)).toEqual(entries.map((e) => e.path));
    expect(out!.every((e, i) => e.data.equals(entries[i]!.data))).toBe(true);
    expect(await read(path, `${PHRASE}.`)).toBeNull();
  });

  it('notices whatever was cut off, added, swapped or changed', async () => {
    const { path } = await make([{ path: 'reads/night.json.gz', data: big }]);
    const whole = readFileSync(path);
    const line = (await headerOf(path))!.line.length;
    const first = 4 + whole.readUInt32BE(line);
    const flipped = Buffer.from(whole);
    flipped[whole.length - 40]! ^= 1;
    const header = Buffer.from(whole.toString('latin1').replace('"kind":"manual"', '"kind":"upload"'), 'latin1'); // prettier-ignore
    const broken = {
      end: whole.subarray(0, whole.length - 100),
      // Between two pieces: each of those left is right in itself.
      piece: whole.subarray(0, line + first),
      nothing: whole.subarray(0, line),
      more: Buffer.concat([whole, Buffer.from('x')]),
      twice: Buffer.concat([whole, whole.subarray(line)]),
      swapped: Buffer.concat([whole.subarray(0, line), whole.subarray(line + first, line + 2 * first), whole.subarray(line, line + first), whole.subarray(line + 2 * first)]), // prettier-ignore
      flipped,
      header,
    };
    for (const [what, data] of Object.entries(broken)) {
      writeFileSync(path, data);
      await expect(read(path), what).rejects.toMatchObject({ code: 'backupDamaged' });
    }
    writeFileSync(path, 'some other file');
    expect(await headerOf(path)).toBeNull();
  });

  it('writes nothing outside of its folder', async () => {
    for (const path of ['../x', '/etc/passwd', 'a/../../x', 'a//b', '.ssh/x', 'a/..']) {
      const made = await make([{ path, data: Buffer.from('x') }]);
      await expect(read(made.path), path).rejects.toMatchObject({ code: 'backupDamaged' });
    }
  });
});

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PVE = 'a'.repeat(16);
const ELSE = 'b'.repeat(16);

describe('what goes into a backup', () => {
  const fill = () => {
    const p = createDefaultProject(new Date('2026-12-25T00:00:00Z'));
    p.follows = PVE;
    const saved = JSON.stringify({ version: 1, revision: 1, savedAt: '2026-12-25T00:00:00Z', text: serializeProject(p) }); // prettier-ignore
    put(`projects/${ID}.json`, saved);
    put(`projects/history/${ID}/1.json`, saved);
    put(`projects/${OTHER}.json`, saved.replaceAll(PVE, ELSE));
    put('customers.json', JSON.stringify({ version: 1, customers: [{ id: 'c1', name: 'Nord' }, { id: 'c2', name: 'Sued' }], projects: { [ID]: 'c1', [OTHER]: 'c2' }, servers: { [PVE]: 'c1', [ELSE]: 'c2' } })); // prettier-ignore
    put('servers.json', JSON.stringify([{ id: PVE }, { id: ELSE }]));
    for (const id of [PVE, ELSE]) put(`reads/${id}/2026-12-25.json.gz`, 'x');
    for (const f of ['read_key', 'read_key.pub', 'login.json', 'users.json', 'settings.json', 'mail.json', 'tls.key', 'backup.json', 'journal/2026-12.jsonl', `deploy/${ID}/deployment.json`, `deploy/${ID}/askpass`]) put(f, '{}'); // prettier-ignore
    for (const f of ['isos/pve.iso', 'security/list.json', 'self-signed.key', 'setup-code', 'sign-ins.json', 'projects/x.json.new', 'restore/users.json', 'backups/old', 'backup_key']) put(f, '{}'); // prettier-ignore
  };
  const names = (parts: readonly BackupPart[], only: string[] | null = null) =>
    wantedFiles(dir, parts, only && new Set(only)).map((f) => f.path);

  it('is everything that cannot be fetched again', () => {
    fill();
    const all = names(BACKUP_PARTS);
    for (const f of [`projects/${ID}.json`, `projects/history/${ID}/1.json`, 'customers.json', `reads/${ELSE}/2026-12-25.json.gz`, 'read_key', 'login.json', 'users.json', 'mail.json', 'tls.key', 'journal/2026-12.jsonl', `deploy/${ID}/deployment.json`]) expect(all).toContain(f); // prettier-ignore
    expect(all.filter((f) => /iso|security\/|self-signed|setup-code|sign-ins|\.new|restore|backups|backup_key|askpass/.test(f))).toEqual([]); // prettier-ignore
    expect(new Set(all).size).toBe(all.length);
    expect(names(['people'])).toEqual(['login.json', 'users.json']);
  });

  it('is of chosen projects only what belongs to them, without the key to every server', () => {
    fill();
    const files = wantedFiles(dir, ['projects', 'connections'], new Set([ID]));
    const text = files.map((f) => `${f.path}\n${f.data ?? readFileSync(join(dir, f.path))}`).join('\n'); // prettier-ignore
    expect(text).toContain('Nord');
    expect(text).toContain(`reads/${PVE}/`);
    for (const x of [OTHER, ELSE, 'Sued', 'read_key']) expect(text).not.toContain(x);
  });
});

describe('how many backups stay', () => {
  const name = (at: Date, kind = 'auto') =>
    `strataprox-${at.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${kind}.spxbackup`;
  const nights = (n: number) =>
    Array.from({ length: n }, (_, i) => name(new Date(Date.UTC(2026, 11, 27 - i, 12))));

  it('goes by the time on the wall in the name, and still knows the old names in UTC', () => {
    const local = new Date(2026, 11, 29, 0, 14, 17).getTime();
    expect(namedBackup('strataprox-2026-12-29_00-14-17-manual.spxbackup')).toEqual({ at: local, kind: 'manual' }); // prettier-ignore
    expect(namedBackup('strataprox-2026-12-29_00-14-17-auto-0a1b.spxbackup')?.kind).toBe('auto');
    expect(namedBackup('strataprox-20261228-231417-manual.spxbackup')?.at).toBe(Date.UTC(2026, 11, 28, 23, 14, 17)); // prettier-ignore
    expect(namedBackup('strataprox-2026-12-29-00-14-17-manual.spxbackup')).toBeNull();
    // Both kinds beside each other: the newest stays.
    const mixed = ['strataprox-20261220-023000-auto.spxbackup', 'strataprox-2026-12-29_02-30-00-auto.spxbackup']; // prettier-ignore
    expect(outdatedBackups(mixed, { last: 1, weeks: 0, months: 0 })).toEqual([mixed[0]]);
  });

  it('is the newest ones, one of each week and one of each month', () => {
    const all = nights(400);
    const gone = new Set(outdatedBackups(all, { last: 7, weeks: 4, months: 6 }));
    const left = all.filter((n) => !gone.has(n)).map((n) => namedBackup(n)!.at);
    const days = left.map((at) => new Date(at).toISOString().slice(0, 10));
    expect(days.slice(0, 7)).toEqual(['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24', '2026-12-23', '2026-12-22', '2026-12-21']); // prettier-ignore
    // 27 December is a Sunday: the newest of a week is its Sunday; of a month its last day.
    expect(days.slice(7)).toEqual(['2026-12-20', '2026-12-13', '2026-12-06', '2026-11-30', '2026-10-31', '2026-09-30', '2026-08-31', '2026-07-31']); // prettier-ignore
    expect(left.length).toBeLessThanOrEqual(mostKept({ last: 7, weeks: 4, months: 6 }));
  });

  it('is the same when it is done every night', () => {
    // Thinned out night by night, there still has to be one for each week and month.
    let there: string[] = [];
    for (const n of nights(400).reverse()) {
      there.push(n);
      const gone = new Set(outdatedBackups(there, { last: 3, weeks: 4, months: 6 }));
      there = there.filter((x) => !gone.has(x));
    }
    const at = there.map((n) => new Date(namedBackup(n)!.at).toISOString().slice(0, 7));
    expect(new Set(at).size).toBe(6);
    expect(there.length).toBeGreaterThanOrEqual(3 + 3 + 5);
  });

  it('is only the newest ones when nothing else is wanted', () => {
    expect(outdatedBackups(nights(10), { last: 2, weeks: 0, months: 0 })).toHaveLength(8);
  });

  it('never touches what somebody made or brought, and nothing that is no backup', () => {
    const old = new Date('2020-01-01T00:00:00Z');
    const kept = [name(old, 'manual'), name(old, 'upload'), 'notes.txt', 'strataprox-old.tar.gz'];
    expect(outdatedBackups([...nights(3), ...kept], { last: 1, weeks: 0, months: 0 })).toHaveLength(2); // prettier-ignore
    const before = [1, 2, 3, 4, 5].map((d) => name(new Date(Date.UTC(2026, 0, d)), 'restore'));
    expect(outdatedBackups(before, { last: 1, weeks: 0, months: 0 }).sort()).toEqual(before.slice(0, 2)); // prettier-ignore
  });
});

describe('the scheduled backup', { timeout: 30_000 }, () => {
  let now = 0;
  const at = (day: number, h: number, m = 0) => (now = new Date(2026, 11, day, h, m).getTime());
  const data = () => join(dir, 'data');
  const open = (more = {}) => new Backups(data(), () => undefined, { now: () => now, ...more });
  const KEEP = { last: 2, weeks: 0, months: 0 };
  const plan = { on: true, at: '03:30', keep: KEEP, folder: '' };
  const made = (kind = 'auto', where = join(data(), 'backups')) =>
    (existsSync(where) ? readdirSync(where) : []).filter((n) => n.includes(`-${kind}`));
  beforeEach(() => {
    put('data/settings.json', '{"zone":"Europe/Zurich"}');
    at(20, 10);
  });

  it('needs a passphrase, which is written nowhere', async () => {
    const b = open();
    expect(() => b.setPlan(plan)).toThrow('backupKey');
    await expect(b.make('manual')).rejects.toMatchObject({ code: 'backupKey' });
    await expect(b.setPassphrase('short')).rejects.toMatchObject({ code: 'short' });
    await b.setPassphrase(PHRASE);
    b.setPlan(plan);
    const file = join(data(), 'backup.json');
    expect(readFileSync(file, 'utf8')).not.toContain(PHRASE);
    expect(statSync(file).mode & 0o077).toBe(0);
    const name = await b.make('manual');
    expect(statSync(join(data(), 'backups', name)).mode & 0o077).toBe(0);
    await expect(b.unlock(name, 'something else')).rejects.toMatchObject({ code: 'passphrase' });
    expect((await b.unlock(name, PHRASE)).header.parts).toEqual([...BACKUP_PARTS]);
  });

  it('is made once a day, from its time on, and keeps as many as were chosen', async () => {
    const b = open();
    await b.setPassphrase(PHRASE);
    b.setPlan(plan);
    await b.tick();
    // Switched on at ten: the first one follows in the night.
    expect(made()).toHaveLength(0);
    expect(b.standing()).toBe('later');
    at(21, 3, 29);
    await b.tick();
    expect(made()).toHaveLength(0);
    at(21, 3, 30);
    await b.tick();
    await b.tick();
    at(21, 23);
    await b.tick();
    expect(made()).toHaveLength(1);
    // Only on the disk of StrataProx.
    expect(b.standing()).toBe('here');
    for (const d of [22, 23]) {
      at(d, 4);
      await b.tick();
    }
    expect(made()).toHaveLength(2);
    // Off for two nights, and another process: made up for as soon as it runs.
    at(26, 15);
    await open().tick();
    expect(made().sort().at(-1)).toContain(new Date(now).toISOString().slice(0, 10));
  });

  it('tries again twice, an hour apart, and only then calls somebody', async () => {
    const said: BackupResult[] = [];
    const b = open();
    b.onProblem = (r) => void said.push(r);
    const other = join(dir, 'nas');
    await b.setPassphrase(PHRASE);
    b.setPlan({ ...plan, folder: other });
    // The NAS is gone: a file where its folder was.
    rmSync(other, { recursive: true });
    writeFileSync(other, '');
    at(21, 4);
    await b.tick();
    await b.tick();
    expect([b.trouble()?.problem, b.standing(), said.length]).toEqual(['folder', 'old', 0]);
    at(21, 5);
    await b.tick();
    expect(said).toHaveLength(0);
    at(21, 6);
    await b.tick();
    expect(said).toHaveLength(1);
    at(21, 9);
    await b.tick();
    expect(said).toHaveLength(1);
    rmSync(other);
    at(22, 4);
    await b.tick();
    expect(b.trouble()).toBeNull();
    expect(made('auto', other)).toHaveLength(1);
  });

  it('refuses a folder among the data, one that is not there, and senseless numbers', async () => {
    const b = open();
    await b.setPassphrase(PHRASE);
    for (const folder of [data(), join(data(), 'projects'), 'here', join(dir, 'no', 'such')])
      expect(() => b.setPlan({ ...plan, folder }), folder).toThrow('backupFolder');
    for (const keep of [
      { last: 0, weeks: 0, months: 0 },
      { last: 1.5, weeks: 0, months: 0 },
      { last: 3 },
      { ...KEEP, months: 99 },
    ])
      // prettier-ignore
      expect(() => b.setPlan({ ...plan, keep })).toThrow('input');
    expect(() => b.setPlan({ ...plan, at: '24:00' })).toThrow('input');
  });

  it('makes one before another version starts, and none for the same one', async () => {
    const first = open({ build: 'one' });
    await first.beforeUpdate();
    await first.setPassphrase(PHRASE);
    await open({ build: 'one' }).beforeUpdate();
    expect(made('update')).toHaveLength(0);
    await open({ build: 'two' }).beforeUpdate();
    await open({ build: 'two' }).beforeUpdate();
    expect(made('update')).toHaveLength(1);
    // A folder that is gone does not keep it from starting.
    const b = open({ build: 'two', folder: join(dir, 'file', 'x') });
    writeFileSync(join(dir, 'file'), '');
    await expect(b.beforeUpdate()).resolves.toBeUndefined();
    await expect(open({ build: 'three', folder: join(dir, 'file', 'x') }).beforeUpdate()).resolves.toBeUndefined(); // prettier-ignore
  });

  it('takes in a file from elsewhere once, and says which cannot be read', async () => {
    const b = open();
    await b.setPassphrase(PHRASE);
    const name = await b.make('manual');
    const bytes = readFileSync(join(data(), 'backups', name));
    const again = await b.upload(Readable.from([bytes]), bytes.length);
    expect(again).toBe(name);
    b.remove(name);
    const back = await b.upload(Readable.from([bytes]), bytes.length);
    expect(back).toMatch(/-upload\.spxbackup$/);
    await expect(b.upload(Readable.from([Buffer.from('a picture')]), 9)).rejects.toMatchObject({ code: 'backupFile' }); // prettier-ignore
    writeFileSync(join(data(), 'backups', name), 'half');
    now += 60_000;
    await b.setPassphrase(`${PHRASE} new`);
    const list = await b.list();
    expect(list.map((f) => [f.kind, f.damaged ?? false, f.otherPassphrase ?? false]).sort()).toEqual([['manual', true, false], ['upload', false, true]]); // prettier-ignore
    expect(readdirSync(join(data(), 'backups')).filter((n) => n.endsWith('.part'))).toEqual([]);
    expect(() => b.path('../settings.json')).toThrow('input');
  });
});

describe('the other computer', () => {
  const key = `ssh-ed25519 ${Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from('ssh-ed25519'), Buffer.from([0, 0, 0, 32]), Buffer.alloc(32, 7)]).toString('base64')}`; // prettier-ignore
  const given = { address: '192.0.2.9:2222', user: 'backup', folder: 'strata prox/', hostKey: key };
  it('takes only what is safe in a command', () => {
    expect(targetFrom(given)).toMatchObject({ address: '192.0.2.9:2222', folder: 'strata prox' });
    for (const bad of [
      { address: '-oProxyCommand=x' },
      { user: '-x' },
      { user: 'a b' },
      { folder: '../x' },
      { folder: 'a"; rm' },
      { folder: 'a\nrm x' },
      { folder: '' },
      { hostKey: 'x' },
    ])
      // prettier-ignore
      expect(() => targetFrom({ ...given, ...bad }), JSON.stringify(bad)).toThrow();
  });
  it('is asked how big the files there are', () => {
    const out = 'sftp> ls -ln "x"\n-rw-------    1 1000     1000      1234567 Dec 27 03:30 x/strataprox-20261227-023000-auto.spxbackup\ndrwx------    1 1000 1000 0 Dec 27 03:30 x/other\n'; // prettier-ignore
    expect([...listed(out)]).toEqual([['strataprox-20261227-023000-auto.spxbackup', 1234567]]);
  });
});

it('suggests a passphrase that is long enough, and never the same twice', () => {
  const all = new Set(Array.from({ length: 50 }, () => suggestPassphrase()));
  expect(all.size).toBe(50);
  for (const p of all) expect(p).toMatch(/^[a-hjkmnp-z2-9]{5}(-[a-hjkmnp-z2-9]{5}){3}$/);
});
