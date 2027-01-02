// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'; // prettier-ignore
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { api } from '../service/api.ts';
import { createListener } from '../service/server.ts';
import { Customers } from '../service/customers.ts';
import { deedOf } from '../service/deeds.ts';
import { disposition, fetchFile, newFileFrom, takeFile } from '../service/fileApi.ts';
import { cleanName, FileStore, shownType } from '../service/fileStore.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { FILE_KINDS, FILE_MAX, guessKind, type FileList, type NewFile } from '../src/lib/fileTypes.ts'; // prettier-ignore
import type { Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { asked } from './asked.ts';

const NORD = '11111111-1111-4111-8111-111111111111';
const NORD2 = '22222222-2222-4222-8222-222222222222';
const SUED = '33333333-3333-4333-8333-333333333333';
const DAY = 86_400_000;
const PDF = Buffer.from('%PDF-1.7 signed');

let dir = '';
let now = 0;
let nord = '';
let sued = '';
let customers: Customers;
let projects: Projects;
let files: FileStore;
const store = (folder?: string) => new FileStore(dir, () => {}, { dir: folder, now: () => now });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-files-'));
  now = Date.parse('2026-12-28T12:00:00Z');
  projects = new Projects(dir);
  customers = new Customers(dir);
  nord = customers.add('Nordlicht');
  sued = customers.add('Sonnental');
  for (const [id, whose] of [
    [NORD, nord],
    [NORD2, nord],
    [SUED, sued],
  ] as const) {
    projects.save(id, null, serializeProject(createDefaultProject()));
    customers.giveProject(id, whose);
  }
  files = store();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const add = (about: Partial<NewFile> = {}, data = PDF, by = '') =>
  files.add(
    Readable.from([data]),
    data.length,
    { customer: nord, name: 'Record.pdf', kind: 'other', ...about },
    by,
  );
const who = (rights: Rights | 'admin' = 'admin', by = 'Petra') =>
  asked({ projects, customers, files, by }, rights);
const ask = (path: string, body: object | null = null, rights: Rights | 'admin' = 'admin') =>
  api(who(rights), `/api/files${path}`, new URLSearchParams(), body && JSON.stringify(body));
const seen = async (customer: string, rights: Rights | 'admin' = 'admin') =>
  JSON.parse(String((await ask(`/${customer}`, null, rights))!.body)) as FileList;
const names = async (customer: string, rights: Rights | 'admin') =>
  (await seen(customer, rights)).files.map((f) => f.name).sort();

describe('the store', () => {
  it('keeps what was sent, with what it is beside it, and has it after a restart', async () => {
    const f = await add({ project: NORD, record: true, kind: 'handover' }, PDF, 'Nina');
    expect(f).toMatchObject({ name: 'Record.pdf', size: PDF.length, type: 'pdf', record: true });
    const again = store().get(f.id);
    expect(again).toEqual(f);
    expect(readFileSync(join(dir, 'files', f.id))).toEqual(PDF);
    for (const n of readdirSync(join(dir, 'files')))
      expect(statSync(join(dir, 'files', n)).mode & 0o077).toBe(0);
    expect(readdirSync(join(dir, 'files')).some((n) => n.endsWith('.part'))).toBe(false);
  });

  it('keeps nothing that came only in part, was too large or says nothing', async () => {
    const about: NewFile = { customer: nord, name: 'a.pdf', kind: 'other' };
    await expect(files.add(Readable.from([PDF]), PDF.length + 5, about)).rejects.toMatchObject({ code: 'input' }); // prettier-ignore
    await expect(files.add(Readable.from([PDF]), 3, about)).rejects.toMatchObject({
      code: 'input',
    });
    await expect(files.add(Readable.from([PDF]), FILE_MAX + 1, about)).rejects.toMatchObject({ code: 'fileSize' }); // prettier-ignore
    await expect(files.add(Readable.from([PDF]), 0, about)).rejects.toMatchObject({
      code: 'input',
    });
    await expect(add({ name: ' / ' })).resolves.toMatchObject({ name: '-' });
    await expect(add({ name: '\u0000 ' })).rejects.toMatchObject({ code: 'input' });
    await expect(add({ kind: 'x' as 'other' })).rejects.toMatchObject({ code: 'input' });
    expect(files.list()).toHaveLength(1);
  });

  it('never makes a path or a trick of a name', () => {
    expect(cleanName('../../etc/passwd')).toBe('..-..-etc-passwd');
    // Turned around it would look like a picture.
    expect(cleanName('photo\u202egnp.exe')).toBe('photognp.exe');
    expect(() => cleanName('..')).toThrow();
    const long = cleanName(`${'a'.repeat(400)}.pdf`);
    expect([long.length, long.endsWith('.pdf')]).toEqual([180, true]);
  });

  it('knows by the bytes what a browser may show, not by the name', async () => {
    expect(shownType(Buffer.from('<html><script>'))).toBeUndefined();
    expect(shownType(Buffer.from('<svg xmlns="x">'))).toBeUndefined();
    expect(shownType(Buffer.from('89504e470d0a1a0a0000', 'hex'))).toBe('png');
    expect((await add({ name: 'x.pdf' }, Buffer.from('<html>'))).type).toBeUndefined();
  });

  it('keeps a removed one for 30 days, and then not any more', async () => {
    const f = await add();
    files.remove(f.id, 'Nina');
    expect(files.get(f.id).removed).toEqual({ at: '2026-12-28T12:00:00.000Z', by: 'Nina' });
    files.back(f.id);
    expect(files.get(f.id).removed).toBeUndefined();
    files.remove(f.id);
    now += 29 * DAY;
    expect(store().list()).toHaveLength(1);
    now += 2 * DAY;
    expect(store().list()).toHaveLength(0);
    expect(existsSync(join(dir, 'files', f.id))).toBe(false);
  });
});

describe('the folder', () => {
  it('is not taken for empty when a share is not there', async () => {
    const share = join(dir, 'share');
    mkdirSync(share);
    files = store(share);
    const f = await add();
    const away = join(dir, 'away');
    // The mount is gone: an empty folder is in its place.
    rmSync(away, { recursive: true, force: true });
    const { renameSync } = await import('node:fs');
    renameSync(share, away);
    mkdirSync(share);
    expect(files.folder()).toBe('missing');
    expect((await seen(nord)).state).toBe('missing');
    await expect(add()).rejects.toMatchObject({ code: 'filesFolder' });
    expect(() => files.forget(nord)).toThrow();
    expect(() => files.follow(NORD, sued)).toThrow();
    expect(readdirSync(share)).toEqual([]);
    // Back again, everything is as it was.
    rmSync(share, { recursive: true });
    renameSync(away, share);
    expect(files.get(f.id).name).toBe('Record.pdf');
  });

  it('is another one once an administrator says so', async () => {
    const share = join(dir, 'share');
    mkdirSync(share);
    files = store(share);
    await add();
    rmSync(share, { recursive: true });
    mkdirSync(share);
    expect((await ask('/begin', {}, { all: 'edit' }))!.status).toBe(403);
    expect((await ask('/begin', {}))!.status).toBe(200);
    expect(files.folder()).toBe('ok');
    await add();
    expect(store(share).list()).toHaveLength(1);
  });

  it('is known again by a StrataProx that was set up anew', async () => {
    const share = join(dir, 'share');
    mkdirSync(share);
    files = store(share);
    const f = await add();
    const fresh = mkdtempSync(join(tmpdir(), 'strataprox-fresh-'));
    expect(new FileStore(fresh, () => {}, { dir: share }).get(f.id).name).toBe('Record.pdf');
    rmSync(fresh, { recursive: true });
  });

  it('takes along what was in the data folder when it gets one of its own', async () => {
    const f = await add();
    const share = join(dir, 'share');
    mkdirSync(share);
    const moved = store(share);
    expect([moved.folder(), moved.get(f.id).name]).toEqual(['ok', 'Record.pdf']);
    expect(existsSync(join(dir, 'files'))).toBe(false);
  });
});

describe('who sees and changes what', () => {
  beforeEach(async () => {
    await add({ name: 'nord' });
    await add({ name: 'nord1', project: NORD });
    await add({ name: 'nord2', project: NORD2 });
    await add({ name: 'sued', customer: sued });
  });

  it('goes by the rights of the project or the customer', async () => {
    expect(await names(nord, 'admin')).toEqual(['nord', 'nord1', 'nord2']);
    expect(await names(nord, { customers: { [nord]: 'view' } })).toEqual(['nord', 'nord1', 'nord2']); // prettier-ignore
    // Only one project of theirs: nothing of the customer, and nothing of the other one.
    expect(await names(nord, { projects: { [NORD]: 'view' } })).toEqual(['nord1']);
    // An exception takes one away.
    expect(await names(nord, { customers: { [nord]: 'view' }, projects: { [NORD]: 'none' } })).toEqual(['nord', 'nord2']); // prettier-ignore
    expect((await ask(`/${sued}`, null, { customers: { [nord]: 'edit' } }))!.status).toBe(404);
    expect(await ask('', null, { all: 'edit' })).toBeNull();
  });

  it('gives and changes only what is theirs', async () => {
    const id = files.list((f) => f.name === 'nord1')[0]!.id;
    const other = files.list((f) => f.name === 'sued')[0]!.id;
    const look: Rights = { customers: { [nord]: 'view' } };
    const edit: Rights = { customers: { [nord]: 'edit' } };
    expect(fetchFile(who(look) as never, id).file.name).toBe('nord1');
    expect(() => fetchFile(who(look) as never, other)).toThrow('notFound');
    for (const path of ['/change', '/remove', '/back']) {
      expect((await ask(path, { id }, look))!.status, path).toBe(403);
      expect((await ask(path, { id: other }, edit))!.status, path).toBe(404);
    }
    expect((await ask('/remove', { id }, edit))!.status).toBe(200);
    // Whoever only looks no longer sees it.
    expect(await names(nord, look)).toEqual(['nord', 'nord2']);
    expect(() => fetchFile(who(look) as never, id)).toThrow('notFound');
    expect(await names(nord, edit)).toContain('nord1');
    expect((await ask('/purge', { id }, edit))!.status).toBe(403);
    expect((await ask('/purge', { id }))!.status).toBe(200);
  });

  it('puts nothing where they may not, also not by moving it', async () => {
    const take = (about: Partial<NewFile>, rights: Rights) =>
      takeFile(who(rights) as never, { customer: nord, name: 'x', kind: 'other', ...about }, Readable.from([PDF]), PDF.length); // prettier-ignore
    await expect(take({}, { projects: { [NORD]: 'edit' } })).rejects.toMatchObject({ code: 'denied' }); // prettier-ignore
    await expect(take({ project: NORD }, { projects: { [NORD]: 'edit' } })).resolves.toBeTruthy();
    // A project of somebody else, named under the own customer.
    await expect(take({ project: SUED }, { all: 'edit' })).rejects.toMatchObject({ code: 'notFound' }); // prettier-ignore
    const id = files.list((f) => f.name === 'nord1')[0]!.id;
    expect((await ask('/change', { id, project: SUED }))!.status).toBe(404);
    expect((await ask('/change', { id, project: NORD2 }, { projects: { [NORD]: 'edit' } }))!.status).toBe(404); // prettier-ignore
    expect((await ask('/change', { id, project: '', name: 'free', kind: 'contract', note: ' a ' }))!.status).toBe(200); // prettier-ignore
    expect(files.get(id)).toMatchObject({ name: 'free', kind: 'contract', note: 'a' });
    expect(files.get(id).project).toBeUndefined();
  });

  it('tells who it was only to colleagues', async () => {
    await add({ name: 'mine', project: NORD }, PDF, 'Petra');
    const by = async (r: Rights | 'admin') =>
      (await seen(nord, r)).files.find((f) => f.name === 'mine')!.by;
    expect(await by('admin')).toBe('Petra');
    expect(await by({ customers: { [nord]: 'view' } })).toBeUndefined();
    expect(await by({ customers: { [nord]: 'view' }, team: true })).toBe('Petra');
    expect(JSON.stringify(await seen(nord))).not.toContain('sha256');
  });

  it('shows offers and notes only to the own team, also by their number', async () => {
    await add({ name: 'offer', project: NORD, kind: 'contract' }, PDF, 'Petra');
    await add({ name: 'photo', project: NORD, kind: 'picture' }, PDF, 'Petra');
    for (const [name, note] of [
      ['offer', 'margin'],
      ['photo', 'for us'],
    ]) {
      const id = files.list((f) => f.name === name)[0]!.id;
      expect((await ask('/change', { id, note }))!.status).toBe(200);
    }
    const view = { customers: { [nord]: 'view' } } as Rights;
    const theirs = (await seen(nord, view)).files;
    expect(theirs.map((f) => f.name)).not.toContain('offer');
    expect(theirs.find((f) => f.name === 'photo')!.note).toBe('');
    const id = files.list((f) => f.name === 'offer')[0]!.id;
    expect(() => fetchFile(who(view) as never, id)).toThrow();
    const team = (await seen(nord, { ...view, team: true })).files;
    expect(team.find((f) => f.name === 'offer')!.note).toBe('margin');
  });

  it('goes with the project to another customer, and stays when that one is deleted', async () => {
    files.follow(NORD, sued);
    customers.giveProject(NORD, sued);
    expect(await names(nord, { customers: { [nord]: 'edit' } })).toEqual(['nord', 'nord2']);
    expect(await names(sued, { customers: { [sued]: 'view' } })).toEqual(['nord1', 'sued']);
    files.detach(NORD2);
    expect(files.list((f) => f.name === 'nord2')[0]!.project).toBeUndefined();
    files.forget(nord);
    expect(files.list().map((f) => f.name).sort()).toEqual(['nord1', 'sued']); // prettier-ignore
  });
});

describe('what a request says', () => {
  it('is refused unless it is named for them', () => {
    expect(mayAsk('member', true, `/api/files/${'a'.repeat(12)}`)).toBe(true);
    expect(mayAsk('member', true, `/api/files/file/${'a'.repeat(16)}`)).toBe(true);
    expect(mayAsk('member', false, '/api/files/upload')).toBe(true);
    for (const p of ['purge', 'begin']) expect(mayAsk('member', false, `/api/files/${p}`)).toBe(false); // prettier-ignore
    expect(mayAsk('member', true, '/api/files')).toBe(false);
  });

  it('leaves an entry in the log, with the name it had', async () => {
    const f = await add({ project: NORD });
    const deed = (path: string, given: object) => deedOf(who(), `/api/files/${path}`, { id: f.id, ...given }); // prettier-ignore
    expect(deed('change', { name: 'New.pdf' })).toMatchObject({ event: 'fileChanged', about: 'Record.pdf', detail: 'New.pdf', customer: nord, project: NORD }); // prettier-ignore
    for (const p of ['remove', 'back', 'purge', 'begin']) expect(deed(p, {})).toBeTruthy();
    expect(deed('other', {})).toBeUndefined();
  });

  it('comes in one header, and goes out with a name every browser understands', () => {
    const pack = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    expect(newFileFrom(pack({ customer: nord, name: 'Übergabe.pdf', kind: 'handover', record: true }))).toEqual({ customer: nord, name: 'Übergabe.pdf', kind: 'handover', record: true }); // prettier-ignore
    for (const bad of [undefined, '%%%', pack({ kind: 'x' })]) expect(() => newFileFrom(bad)).toThrow(); // prettier-ignore
    expect(disposition('attachment', 'Übergabe "1"\r\n.pdf')).toBe(
      `attachment; filename="Ubergabe _1_.pdf"; filename*=UTF-8''%C3%9Cbergabe%20%221%22%0D%0A.pdf`,
    );
  });

  it('guesses what a file is', () => {
    expect(['Übergabeprotokoll.pdf', 'Lieferschein 12.pdf', 'Vertrag.docx', 'rack.JPG', 'x.txt'].map(guessKind)).toEqual(['handover', 'delivery', 'contract', 'picture', 'other']); // prettier-ignore
    expect(FILE_KINDS).toContain('before');
  });
});

describe('over the network', () => {
  it('takes and gives files only within the rights, and keeps nothing in the browser', async () => {
    let rights: Rights = { customers: { [nord]: 'edit' } };
    const login = { user: (t?: string) => (t === 'ok' ? { name: 'nina', role: 'member', rights } : null), several: true, exists: true, signIns: {}, users: () => [], firstName: '' }; // prettier-ignore
    const server = createServer(createListener({ login, app: { files: new Map(), csp: '', build: '' }, servers: {}, projects, deployments: null, customers, files, log: () => {} } as never)); // prettier-ignore
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const pack = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const ask = (path: string, body?: Buffer, about?: object, more: Record<string, string> = {}) =>
      fetch(`http://${host}/api/files/${path}`, {
        ...(body && { method: 'POST', body: new Uint8Array(body) }),
        headers: { cookie: '__Host-strataprox=ok', origin: `https://${host}`, ...(about && { 'x-strataprox-file': pack(about) }), ...more }, // prettier-ignore
      });
    try {
      const mineToo = { customer: nord, project: NORD, name: 'Größe.pdf', kind: 'handover' };
      const r = await ask('upload', PDF, mineToo);
      expect(r.status).toBe(200);
      const { id } = (await r.json()) as { id: string };
      expect(files.get(id)).toMatchObject({ name: 'Größe.pdf', by: 'nina' });
      const status = async (...x: Parameters<typeof ask>) => (await ask(...x)).status;
      expect(await status('upload', PDF, { ...mineToo, customer: sued, project: SUED })).toBe(404);
      expect(await status('upload', PDF)).toBe(400);
      // Another site, or nobody who is signed in.
      expect(await status('upload', PDF, mineToo, { origin: 'https://evil.example' })).toBe(403);
      expect(await status('upload', PDF, mineToo, { cookie: '' })).toBe(401);
      expect(await status(`file/${id}`, undefined, undefined, { cookie: '' })).toBe(401);
      const shown = await ask(`file/${id}?show`);
      expect(shown.headers.get('content-type')).toBe('application/pdf');
      expect(shown.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(shown.headers.get('cache-control')).toBe('no-store');
      expect(Buffer.from(await shown.arrayBuffer())).toEqual(PDF);
      expect((await ask(`file/${id}`)).headers.get('content-disposition')).toMatch(/^attachment/);
      const page = await add({ name: 'x.pdf', project: NORD }, Buffer.from('<script>'));
      const never = await ask(`file/${page.id}?show`);
      expect([never.headers.get('content-type'), never.headers.get('content-disposition')?.slice(0, 10)]).toEqual(['application/octet-stream', 'attachment']); // prettier-ignore
      rights = { customers: { [nord]: 'view' } };
      expect(await status('upload', PDF, mineToo)).toBe(403);
      expect(await status(`file/${id}`)).toBe(200);
      rights = { customers: { [sued]: 'edit' } };
      expect(await status(`file/${id}`)).toBe(404);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
