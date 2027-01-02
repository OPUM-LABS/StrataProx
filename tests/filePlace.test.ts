// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Customers } from '../service/customers.ts';
import { newFileFrom } from '../service/fileApi.ts';
import { ofNight, withFileEnds } from '../service/fileNights.ts';
import { FileStore } from '../service/fileStore.ts';
import { nightReport } from '../service/nightText.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { endsDue, endState, remindOn } from '../src/lib/fileEnds.ts';
import { filePlaces, placeOf, type PlaceChoice } from '../src/lib/filePlace.ts';
import { PLACE_KEY, type FileEnds, type NewFile } from '../src/lib/fileTypes.ts';
import type { Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withDeviceName } from '../src/model/naming.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { withoutServers } from '../src/model/serverEdit.ts';
import { asked } from './asked.ts';

const NORD = '11111111-1111-4111-8111-111111111111';
const SUED = '33333333-3333-4333-8333-333333333333';

const base = () => {
  const p = createDefaultProject();
  p.config.cluster = { ...p.config.cluster, deployment: 'cluster', nodeCount: 3 };
  p.config.racks = {
    use: 'existing',
    rooms: { a: [{ units: 42, name: 'North' }] },
    own: [{ id: 'rack.1', name: 'Patch 1', room: 'a', units: 1, feeds: 0 }],
  };
  return p;
};
const find = (list: PlaceChoice[], key: string) => list.find((p) => p.key === key)!;

describe('what a file belongs to', () => {
  it('names everything of the project once, with a key the service takes', () => {
    const p = base();
    const change = { startedAt: '2026-12-01T08:00:00.000Z', name: 'Fourth server' };
    const list = filePlaces({ config: p.config, history: [change as never] }, 'en');
    const keys = list.map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(['order', 'server-1', 'server-3', 'switch-0', 'rack-a0', 'rack.1', `change-${change.startedAt}`])); // prettier-ignore
    for (const k of keys) expect(k).toMatch(PLACE_KEY);
    for (const x of list) expect(placeOf(x, list)).toEqual({ place: x });
    expect(find(list, 'rack-a0').label).toContain('North');
  });

  it('follows a server that has another number, and never goes to the one in its place', () => {
    const { config } = base();
    config.network.naming.own = { '1': 'alpha', '2': 'beta', '3': 'gamma' };
    const before = filePlaces({ config }, 'en');
    const after = filePlaces({ config: withoutServers(config, [2]) }, 'en');
    expect(placeOf(find(before, 'server-3'), after)?.place).toMatchObject({ key: 'server-2', name: 'gamma' }); // prettier-ignore
    expect(placeOf(find(before, 'server-2'), after)).toBeNull();
  });

  it('stays with a device that gets a name, and says what it was kept for', () => {
    const { config } = base();
    const plain = filePlaces({ config }, 'en');
    const named = filePlaces({ config: withDeviceName(config, 'switch-0', 'core-1') }, 'en');
    const again = filePlaces({ config: withDeviceName(config, 'switch-0', 'core-9') }, 'en');
    expect(placeOf(find(plain, 'switch-0'), named)).toEqual({ place: find(named, 'switch-0') });
    expect(placeOf(find(named, 'switch-0'), again)).toEqual({ place: find(again, 'switch-0'), was: 'core-1' }); // prettier-ignore
    // The same name on something of another kind is something else.
    expect(placeOf({ key: 'nas-old', name: 'core-1' }, named)).toBeNull();
  });
});

describe('the end of a contract', () => {
  it('becomes a task in time, until somebody says that it is settled', () => {
    const f = { id: 'a', name: 'Contract.pdf', until: '2027-03-31' };
    expect(remindOn(f)).toBe('2027-03-01');
    expect(remindOn({ ...f, warn: 90 })).toBe('2026-12-31');
    expect(endState(f, '2027-02-28')).toBe('later');
    expect(endState(f, '2027-03-01')).toBe('soon');
    expect(endState({ ...f, warn: 0 }, '2027-03-30')).toBe('later');
    expect(endState(f, '2027-04-01')).toBe('ended');
    expect(endsDue([f], '2027-04-01')).toHaveLength(1);
    expect(endsDue([{ ...f, settled: true }, { ...f, removed: { at: '' } }], '2027-04-01')).toEqual([]); // prettier-ignore
  });
});

describe('the service', () => {
  let dir = '';
  let nord = '';
  let sued = '';
  let customers: Customers;
  let projects: Projects;
  let files: FileStore;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-places-'));
    projects = new Projects(dir);
    customers = new Customers(dir);
    files = new FileStore(dir);
    nord = customers.add('Nordlicht');
    sued = customers.add('Sonnental');
    for (const [id, whose] of [
      [NORD, nord],
      [SUED, sued],
    ] as const) {
      projects.save(id, null, serializeProject(createDefaultProject()));
      customers.giveProject(id, whose);
    }
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const add = (about: Partial<NewFile>) =>
    files.add(Readable.from([Buffer.from('x')]), 1, { customer: nord, name: 'Contract.txt', kind: 'contract', ...about }); // prettier-ignore
  const ask = (path: string, body: object | null, rights: Rights | 'admin' = 'admin') =>
    api(asked({ projects, customers, files }, rights), `/api/files/${path}`, new URLSearchParams(), body && JSON.stringify(body)); // prettier-ignore

  it('keeps it with the file, and lets go of it with the project', async () => {
    const of = { key: 'server-2', name: 'beta' };
    const { id } = await add({ project: NORD, of });
    expect(new FileStore(dir).get(id).of).toEqual(of);
    expect((await ask('change', { id, of: { key: '../x', name: '' } }))!.status).toBe(400);
    expect((await ask('change', { id, of: { key: 'rack-a0', name: 'North' } }))!.status).toBe(200);
    expect(files.get(id).of).toEqual({ key: 'rack-a0', name: 'North' });
    await ask('change', { id, name: 'Other.txt' });
    expect(files.get(id).of?.key).toBe('rack-a0');
    await ask('change', { id, project: '' });
    expect(files.get(id).of).toBeUndefined();
    // Of a customer, there is nothing it could stand in.
    expect((await add({ of })).of).toBeUndefined();
    const sent = Buffer.from(JSON.stringify({ customer: nord, name: 'a', kind: 'other', project: NORD, of })).toString('base64url'); // prettier-ignore
    expect(newFileFrom(sent).of).toEqual(of);
  });

  it('takes only days there are; another day is a new end', async () => {
    const { id } = await add({});
    for (const until of ['2027-02-30', 'soon', '2027-1-1'])
      expect((await ask('change', { id, until }))!.status).toBe(400);
    expect((await ask('change', { id, warn: 7 }))!.status).toBe(400);
    await ask('change', { id, settled: true });
    expect(files.get(id).settled).toBeUndefined();
    await ask('change', { id, until: '2027-03-31', warn: 90 });
    await ask('change', { id, settled: true });
    expect(files.get(id)).toMatchObject({ until: '2027-03-31', warn: 90, settled: true });
    await ask('change', { id, until: '2027-03-31', name: 'Same.txt' });
    expect(files.get(id).settled).toBe(true);
    await ask('change', { id, until: '2028-03-31' });
    expect(files.get(id).settled).toBeUndefined();
  });

  it('says what ends only to whoever may see it', async () => {
    const a = await add({ project: NORD, kind: 'other' });
    const b = await add({ customer: sued, kind: 'other' });
    for (const { id } of [a, b]) files.change({ id, until: '2027-03-31' });
    await add({});
    const seen = async (rights: Rights | 'admin') =>
      (JSON.parse(String((await ask('ends', null, rights))!.body)) as FileEnds).files.map((f) => f.id); // prettier-ignore
    expect((await seen('admin')).sort()).toEqual([a.id, b.id].sort());
    expect(await seen({ customers: { [sued]: 'view' } })).toEqual([b.id]);
    expect(await seen({ projects: { [NORD]: 'view' } })).toEqual([a.id]);
    expect(mayAsk('member', true, '/api/files/ends')).toBe(true);
  });

  it('adds it to the report of the night, under the project or the customer', async () => {
    const a = await add({ project: NORD, name: 'Warranty.pdf' });
    const b = await add({ customer: sued, name: 'Service.pdf' });
    for (const { id } of [a, b]) files.change({ id, until: '2027-03-31' });
    const at = (day: string) =>
      withFileEnds([], { files, customers, projects }, 'en', new Date(`${day}T12:00:00`));
    expect(at('2027-02-01')).toEqual([]);
    const nights = at('2027-03-10');
    expect(nights.map((n) => n.id).sort()).toEqual([NORD, sued].sort());
    const whose = ofNight(customers);
    const report = nightReport('en', [], nights, (p) => customers.nameOf(whose(p.id)));
    expect(report.body).toContain('Warranty.pdf · ends on 31 Mar 2027');
    expect(report.body).toContain('Sonnental · Files');
    expect(report.counts.due).toBe(2);
    // Once it is over it is news again.
    expect(at('2027-04-01').flatMap((n) => n.due.map((d) => d.key))).not.toEqual(
      nights.flatMap((n) => n.due.map((d) => d.key)),
    );
  });
});
