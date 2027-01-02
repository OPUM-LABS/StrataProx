// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { customerApi } from '../service/customerApi.ts';
import { Customers, pictureType } from '../service/customers.ts';
import { Presence } from '../service/presence.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { Scope } from '../service/scope.ts';
import { Servers } from '../service/servers.ts';
import { CUSTOMER_LOGO_MAX, groundOf, initials, logoAddress } from '../src/lib/customerLogo.ts';
import { customerEvents, customerNeeds, standingOf } from '../src/lib/customerOverview.ts';
import type { ProjectCard } from '../src/lib/projectCard.ts';
import { OWN_CUSTOMER, type Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';

const card = (c: Partial<ProjectCard>) =>
  ({ inUse: true, problems: 0, due: 0, unknown: 0, rounds: [], left: [], readAt: '2026-12-26T02:00:00Z', stale: false, ...c }) as ProjectCard; // prettier-ignore
const plan = card({ inUse: false, readAt: '' });

describe('how a customer stands', () => {
  it('needs somebody as soon as one of the clusters does', () => {
    expect(standingOf([])).toBe('empty');
    expect(standingOf([plan])).toBe('planned');
    expect(standingOf([card({}), plan])).toBe('well');
    for (const c of [{ problems: 1 }, { due: 2 }, { rounds: [{}] as never }])
      expect(standingOf([card({}), card(c)])).toBe('needs');
    expect(customerNeeds([card({ due: 1 }), card({ problems: 3 }), card({}), plan])).toBe(2);
  });

  it('is only well when everything was read lately, and completely', () => {
    for (const c of [{ readAt: '' }, { stale: true }, { unknown: 2 }])
      expect(standingOf([card({}), card(c)])).toBe('unknown');
  });

  it('is told with what happened last in all projects, the newest first', () => {
    const a = createDefaultProject(new Date(2026, 10, 1));
    const b = createDefaultProject(new Date(2026, 11, 1));
    a.taskLog = [{ task: 'x', title: 'Updates', day: '2026-12-20', who: '', result: 'ok', note: '' }]; // prettier-ignore
    const list = customerEvents([
      { id: 'a', name: 'North', data: a },
      { id: 'b', name: 'South', data: b },
    ]);
    expect(list.map((e) => `${e.project.name} ${e.event.kind}`)).toEqual(['North task', 'South created', 'North created']); // prettier-ignore
  });
});

describe('the logo of a customer', () => {
  it('has letters in its place, and an address that changes with the picture', () => {
    expect(initials('Nordlicht Logistik AG')).toBe('NL');
    expect(initials('  müller & söhne')).toBe('MS');
    expect(initials('ACME')).toBe('A');
    expect(initials('🙂')).toBe('');
    expect(logoAddress({ id: 'own', name: '' })).toBeNull();
    expect(logoAddress({ id: 'own', name: '', logo: 'abc' })).toBe('/api/customer-logo/own?v=abc');
  });

  it('gets a dark ground only when it could not be seen on white', () => {
    const px = (...list: number[][]) => list.flat();
    const [white, none, blue] = [
      [255, 255, 255, 255],
      [0, 0, 0, 0],
      [20, 60, 160, 255],
    ];
    expect(groundOf(px(white, none, none))).toBe('dark');
    expect(groundOf(px(blue, white, none))).toBe('light');
    // A picture with a white ground of its own, and one with nothing on it.
    expect(groundOf(px(white, white, white))).toBe('own');
    expect(groundOf(px(none, none))).toBe('light');
  });
});

describe('the service', () => {
  const PROJECT = '11111111-1111-4111-8111-111111111111';
  const webp = (fill: number, size = 60) =>
    Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'), Buffer.alloc(size, fill)]);
  let dir = '';
  let customers: Customers;
  let projects: Projects;
  let nord = '';
  let sued = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-logos-'));
    customers = new Customers(dir);
    projects = new Projects(dir);
    nord = customers.add('Nordlicht');
    sued = customers.add('Sonnental');
    projects.save(PROJECT, null, serializeProject(createDefaultProject()));
    customers.giveProject(PROJECT, nord);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const give = (id: string, picture: unknown) =>
    customerApi({ customers } as never, 'logo', { id, picture });
  const ask = (rights: Rights | 'admin', path: string, body: string | null = null) => {
    const user = rights === 'admin' ? { role: 'admin' as const, rights: {} } : { role: 'member' as const, rights }; // prettier-ignore
    const scope = new Scope(user, customers, projects);
    return api(
      { servers: new Servers(dir, () => {}), deployments: null, projects, customers, presence: new Presence(), scope }, // prettier-ignore
      path,
      new URLSearchParams(),
      body,
    );
  };
  const logoIn = (id: string) => customers.list().find((c) => c.id === id)?.logo;

  it('keeps a picture and takes it away again', async () => {
    give(nord, webp(1).toString('base64'));
    const first = logoIn(nord);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    const r = await ask('admin', `/api/customer-logo/${nord}`);
    expect(r).toMatchObject({ status: 200, type: 'image/webp' });
    expect(r!.body).toEqual(webp(1));
    // It is there after a start, and another picture has another address.
    expect(new Customers(dir).logoOf(nord)?.type).toBe('image/webp');
    give(nord, webp(2).toString('base64'));
    expect(logoIn(nord)).not.toBe(first);
    // Neither the report nor the name takes it away.
    customers.setMail(nord, { to: ['a@example.com'], when: 'new', locale: 'en' });
    customers.setMail(nord, null);
    customers.rename(nord, 'Nordlicht AG');
    expect(logoIn(nord)).toBeDefined();
    give(nord, null);
    expect(logoIn(nord)).toBeUndefined();
    expect((await ask('admin', `/api/customer-logo/${nord}`))!.status).toBe(404);
    expect(readdirSync(join(dir, 'customer-logos'))).toEqual([]);
  });

  it('takes no other files, and none for somebody who is not there', () => {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${' '.repeat(50)}</svg>`);
    for (const bad of [svg, webp(1, CUSTOMER_LOGO_MAX), Buffer.from('RIFF')])
      expect(() => give(nord, bad.toString('base64'))).toThrow('logo');
    for (const bad of ['', '<b>', undefined, 5]) expect(() => give(nord, bad)).toThrow('logo');
    const good = webp(1).toString('base64');
    for (const id of ['../x', '0a1b2c3d4e5f', '']) expect(() => give(id, good)).toThrow('notFound');
    expect(existsSync(join(dir, 'customer-logos'))).toBe(false);
    expect(pictureType(webp(1))).toBe('image/webp');
  });

  it('shows it only to whoever sees the customer', async () => {
    for (const id of [nord, sued, OWN_CUSTOMER]) give(id, webp(3).toString('base64'));
    const only: Rights = { customers: { [nord]: 'view' } };
    const status = async (r: Rights, id: string) =>
      (await ask(r, `/api/customer-logo/${id}`))!.status;
    expect(await status(only, nord)).toBe(200);
    expect(await status({ projects: { [PROJECT]: 'view' } }, nord)).toBe(200);
    for (const id of [sued, OWN_CUSTOMER, '0a1b2c3d4e5f']) expect(await status(only, id)).toBe(404);
    expect(String((await ask(only, '/api/projects'))!.body)).not.toContain(sued);
    expect(mayAsk('member', true, `/api/customer-logo/${nord}`)).toBe(true);
    expect(mayAsk('member', false, `/api/customer-logo/${nord}`)).toBe(false);
    expect(mayAsk('member', false, '/api/customers/logo')).toBe(false);
  });

  it('forgets it with the customer', () => {
    give(sued, webp(4).toString('base64'));
    customers.remove(sued);
    expect(readdirSync(join(dir, 'customer-logos'))).toEqual([]);
  });
});
