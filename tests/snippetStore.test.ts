// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { wantedFiles } from '../service/backupParts.ts';
import { Customers } from '../service/customers.ts';
import { deedOf } from '../service/deeds.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { Snippets } from '../service/snippets.ts';
import type { Rights } from '../src/lib/rights.ts';
import type { SnippetList } from '../src/lib/snippetTypes.ts';
import { asked } from './asked.ts';

let dir = '';
let nord = '';
let sued = '';
let customers: Customers;
let projects: Projects;
let snippets: Snippets;
const clock = () => Date.parse('2026-12-28T12:00:00Z');
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'strataprox-snippets-'));
  customers = new Customers(dir);
  projects = new Projects(dir);
  nord = customers.add('Nordlicht');
  sued = customers.add('Sonnental');
  snippets = new Snippets(dir, () => {}, clock);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const parts = (rights: Rights | 'admin' = 'admin') =>
  asked({ projects, customers, snippets, by: 'Nina' }, rights);
const ask = (path: string, body: object | null = null, rights: Rights | 'admin' = 'admin') =>
  api(parts(rights), `/api/snippets${path}`, new URLSearchParams(), body && JSON.stringify(body));
const seen = async (rights: Rights | 'admin' = 'admin') =>
  JSON.parse(String((await ask('', null, rights))!.body)) as SnippetList;
const draft = (more: object = {}) => ({ customer: '', title: 'Versions', text: 'pveversion -v\n', note: '', tags: ['updates'], ...more }); // prettier-ignore

describe('snippets', () => {
  it('are there again after a restart, only for their owner on the disk', async () => {
    expect((await ask('/save', draft()))!.status).toBe(200);
    expect(new Snippets(dir).list()).toMatchObject([{ title: 'Versions', text: 'pveversion -v', tags: ['updates'], by: 'Nina', customer: '' }]); // prettier-ignore
    expect(statSync(join(dir, 'snippets.json')).mode & 0o077).toBe(0);
  });

  it('for all customers are of the own team, not of a customer who signs in', async () => {
    await ask('/save', draft());
    await ask('/save', draft({ customer: nord, title: 'North' }));
    await ask('/save', draft({ customer: sued, title: 'South' }));
    const titles = async (r: Rights | 'admin') => (await seen(r)).snippets.map((s) => s.title);
    expect(await titles('admin')).toEqual(['North', 'South', 'Versions']);
    expect(await titles({ customers: { [nord]: 'view' } })).toEqual(['North']);
    expect(await titles({ customers: { [nord]: 'view' }, team: true })).toEqual(['North', 'Versions']); // prettier-ignore
    expect(await titles({ all: 'view', customers: { [sued]: 'none' } })).toEqual(['North', 'Versions']); // prettier-ignore
    expect((await seen({ customers: { [nord]: 'edit' } })).forAll).toBeNull();
    // Who wrote it, only colleagues hear.
    expect((await seen({ customers: { [nord]: 'view' } })).snippets[0]!.by).toBeUndefined();
  });

  it('are changed only by whoever may, on both sides when they move', async () => {
    const id = JSON.parse(String((await ask('/save', draft({ customer: nord })))!.body)).id as string; // prettier-ignore
    const base = snippets.find(id)!.at;
    const go = async (more: object, r: Rights) => (await ask('/save', draft({ id, base, ...more }), r))!.status; // prettier-ignore
    expect(await go({ customer: nord }, { customers: { [nord]: 'view' } })).toBe(403);
    expect(await go({ customer: sued }, { customers: { [sued]: 'edit' } })).toBe(404);
    expect(await go({ customer: sued }, { customers: { [nord]: 'edit' } })).toBe(404);
    // Out to all customers: not by somebody of one of them.
    expect(await go({ customer: '' }, { customers: { [nord]: 'edit' } })).toBe(404);
    expect(await go({ customer: '' }, { customers: { [nord]: 'edit' }, team: true })).toBe(403);
    expect((await ask('/remove', { id }, { customers: { [sued]: 'edit' } }))!.status).toBe(404);
    expect(await go({ customer: nord, title: 'New' }, { customers: { [nord]: 'edit' } })).toBe(200);
    expect(snippets.find(id)!.title).toBe('New');
    expect((await ask('/save', draft({ customer: 'cccccccccccc' })))!.status).toBe(404);
    expect((await ask('/remove', { id }))!.status).toBe(200);
    expect(snippets.list()).toEqual([]);
  });

  it('does not lose what a colleague changed meanwhile', async () => {
    const id = JSON.parse(String((await ask('/save', draft()))!.body)).id as string;
    const base = snippets.find(id)!.at;
    expect((await ask('/save', draft({ id, base, text: 'theirs' })))!.status).toBe(200);
    const r = await ask('/save', draft({ id, base, text: 'mine' }));
    expect([r!.status, r!.body]).toEqual([409, '{"error":"snippetNewer"}']);
    expect(snippets.find(id)!.text).toBe('theirs');
  });

  it('keeps nothing that hides in a command, and nothing empty', async () => {
    await ask('/save', draft({ title: 'a\nb', text: 'ls\r\n# \u202egnp\u0007\tx  \n\n' }));
    expect(snippets.list()[0]).toMatchObject({ title: 'a b', text: 'ls\n# gnp\tx' });
    for (const bad of [{ title: ' ' }, { text: '\n' }, { text: 'x'.repeat(20_001) }])
      expect((await ask('/save', draft(bad)))!.status).toBe(400);
  });

  it('go with a customer who leaves, and come back from a backup', async () => {
    await ask('/save', draft());
    await ask('/save', draft({ customer: nord, title: 'North' }));
    expect(wantedFiles(dir, ['projects']).map((f) => f.path)).toContain('snippets.json');
    const then = readFileSync(join(dir, 'snippets.json'), 'utf8');
    snippets.forget(nord);
    expect(snippets.list().map((s) => s.title)).toEqual(['Versions']);
    const old = mkdtempSync(join(tmpdir(), 'strataprox-old-'));
    (await import('node:fs')).writeFileSync(join(old, 'snippets.json'), then);
    expect(snippets.missing(old, () => false)).toEqual([]);
    const missing = snippets.missing(old, customers.has);
    expect(missing.map((s) => s.title)).toEqual(['North']);
    snippets.takeBack(missing);
    expect(new Snippets(dir).list()).toHaveLength(2);
    rmSync(old, { recursive: true });
  });

  it('leave their title in the log, never what is in them', async () => {
    expect(mayAsk('member', true, '/api/snippets')).toBe(true);
    const deed = deedOf(parts(), '/api/snippets/save', draft({ customer: nord, text: 'secret thing' })); // prettier-ignore
    expect(deed).toEqual({ event: 'snippetAdded', about: 'Versions', customer: nord });
    expect(JSON.stringify(deed)).not.toContain('secret');
    expect(deedOf(parts(), '/api/snippets/other', {})).toBeUndefined();
  });
});
