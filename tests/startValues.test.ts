// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { customerApi, type CustomerContext } from '../service/customerApi.ts';
import { Customers } from '../service/customers.ts';
import { deedOf } from '../service/deeds.ts';
import { Projects } from '../service/projects.ts';
import { mayAsk } from '../service/roles.ts';
import { freeStart } from '../src/engine/clusterFit.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { isEmptyProject } from '../src/lib/emptyProject.ts';
import { OWN_CUSTOMER, type Rights } from '../src/lib/rights.ts';
import { untouched } from '../src/lib/untouched.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { withFreeStart } from '../src/model/freeStart.ts';
import { deviceNames } from '../src/model/naming.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { startFor, StartValuesSchema, withStartValues, type StartValues } from '../src/model/startValues.ts'; // prettier-ignore
import { isUnanswered, namedProject, newProject } from '../src/store/newProject.ts';
import { asked } from './asked.ts';

const COMPANY: StartValues = {
  ...{ pattern: 'abc-pve-###', start: 5, domain: 'example.com' },
  ...{ devicePattern: 'abc-{type}-##', types: { sw: 'switch' }, timeServers: ['192.0.2.53'] },
};
const hosts = (c: ProjectConfig) => allNodes(c).map((n) => n.hostname);

describe('what a new project begins with', () => {
  const answers = { name: 'New', purpose: 'production', servers: 'planned' } as const;

  it('has the names, the domain and the time servers', () => {
    const { config } = namedProject(answers, new Date(), null, COMPANY);
    expect(hosts(config)).toEqual(['abc-pve-005', 'abc-pve-006', 'abc-pve-007']);
    expect(allNodes(config)[0]!.fqdn).toBe('abc-pve-005.example.com');
    expect(config.network.addressing.timeServers).toEqual(['192.0.2.53']);
    expect(deviceNames(config).map((d) => d.name)).toContain('abc-switch-01');
    expect(ProjectConfigSchema.safeParse(config).success).toBe(true);
    // A plain prefix stands where it always did.
    const plain = withStartValues(createDefaultConfig(), { pattern: 'srv#' });
    expect(plain.network.naming.pattern).toBe('');
    expect(hosts(plain)[0]).toBe('srv1');
  });

  it('is still a project nobody has touched, until somebody does', () => {
    const p = namedProject(answers, new Date(), null, COMPANY);
    expect(untouched(p.config)).toBe(true);
    expect(isUnanswered(p)).toBe(true);
    expect(isEmptyProject(newProject(new Date(), COMPANY))).toBe(true);
    const other = structuredClone(p);
    other.config.cluster.nodeCount = 5;
    expect(untouched(other.config)).toBe(false);
  });

  it('leaves servers and devices their own names in a project that takes it later', () => {
    const c = createDefaultConfig();
    c.network.naming.own = { 2: 'old-server' };
    c.network.naming.devices = { 'switch-0': 'CORE-1', pbs: 'backup1' };
    const now = withStartValues(c, COMPANY);
    expect(hosts(now)).toEqual(['abc-pve-005', 'old-server', 'abc-pve-007']);
    const names = Object.fromEntries(deviceNames(now).map((d) => [d.key, d.name]));
    expect(names).toMatchObject({ 'switch-0': 'CORE-1', 'switch-1': 'abc-switch-02', pbs: 'backup1' }); // prettier-ignore
  });

  it('is that of the customer first, then that of the company', () => {
    const own: StartValues = { domain: 'customer.example', types: { fw: 'wall' }, devicePattern: '' }; // prettier-ignore
    expect(startFor(COMPANY, own)).toEqual({
      ...COMPANY,
      ...{ domain: 'customer.example', devicePattern: '', types: { sw: 'switch', fw: 'wall' } },
    });
    expect(startFor(undefined, undefined)).toEqual({});
    const c = createDefaultConfig();
    expect(withStartValues(c, {})).toEqual(c);
    // Once more changes nothing.
    const once = withStartValues(c, COMPANY);
    expect(JSON.stringify(withStartValues(once, COMPANY))).toBe(JSON.stringify(once));
  });

  it('counts on in a further cluster, instead of another prefix', () => {
    const fresh = withStartValues(createDefaultConfig(), COMPANY);
    const one = { id: 'a', name: 'A', config: fresh, guestIds: [] };
    const free = freeStart([one], fresh);
    expect(free.start).toBe(8);
    const next = withFreeStart(fresh, free);
    expect(hosts(next)).toEqual(['abc-pve-008', 'abc-pve-009', 'abc-pve-010']);
    expect(next.cluster.clusterName).not.toBe(fresh.cluster.clusterName);
    // Without a pattern of one's own it stays as it was.
    const usual = createDefaultConfig();
    const second = freeStart([{ ...one, config: usual }], usual);
    expect(second.start).toBeUndefined();
    expect(hosts(withFreeStart(usual, second))[0]).toBe('pve2-1');
  });
});

describe('the defaults in StrataProx', () => {
  let dir = '';
  let customers: Customers;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-start-'));
    customers = new Customers(dir);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const set = (id: string, values: unknown) =>
    customerApi({ customers } as CustomerContext, 'start', { id, values });

  it('are kept, for all and for one customer, and go again', () => {
    const nord = customers.add('Nord');
    set('', COMPANY);
    set(nord, { domain: 'nord.example' });
    const again = new Customers(dir);
    expect(again.start).toEqual(COMPANY);
    expect(again.list().find((c) => c.id === nord)!.start).toEqual({ domain: 'nord.example' });
    set('', {});
    set(nord, { types: {} });
    expect(customers.start).toEqual({});
    expect(customers.list().find((c) => c.id === nord)!.start).toBeUndefined();
  });

  it('take nothing that would not fit into a project', () => {
    for (const bad of [
      ...[null, 'x', { pattern: 'no number' }, { pattern: '' }, { start: -1 }, { start: 1.5 }],
      ...[
        { domain: 'a b' },
        { timeServers: ['x;y'] },
        { timeServers: [] },
        { types: { sw: 'A B' } },
      ],
      ...[{ types: { other: 'x' } }, { more: 1 }],
    ])
      expect(() => set('', bad), JSON.stringify(bad)).toThrow();
    expect(() => set('000000000000', COMPANY)).toThrow();
    expect(customers.start).toEqual({});
    expect(StartValuesSchema.safeParse(COMPANY).success).toBe(true);
  });

  it('are changed by administrators, and told to whoever makes projects', async () => {
    expect(mayAsk('member', false, '/api/customers/start')).toBe(false);
    const nord = customers.add('Nord');
    const sued = customers.add('Sued');
    set('', COMPANY);
    set(nord, { domain: 'nord.example' });
    set(sued, { domain: 'sued.example' });
    const projects = new Projects(dir);
    const seen = async (rights: Rights | 'admin') => {
      const a = asked(
        { customers, projects, me: { name: 'x', role: 'member' }, build: '' },
        rights,
      );
      const r = await api(a, '/api/projects', new URLSearchParams(), null);
      return JSON.parse(String(r!.body)) as { start?: StartValues; customers: { id: string; start?: StartValues }[] }; // prettier-ignore
    };
    expect((await seen('admin')).start).toEqual(COMPANY);
    const editor = await seen({ customers: { [nord]: 'edit', [sued]: 'view' } });
    expect(editor.start).toEqual(COMPANY);
    expect(editor.customers.find((c) => c.id === nord)!.start).toEqual({ domain: 'nord.example' });
    expect(JSON.stringify(editor)).not.toContain('sued.example');
    // A customer who only looks hears nothing of the company.
    const looks = JSON.stringify(await seen({ customers: { [nord]: 'view' } }));
    expect(looks).not.toContain('192.0.2.53');
    expect(looks).not.toContain('nord.example');
  });

  it('are in the log, without what they say', () => {
    const a = asked({ customers });
    expect(deedOf(a, '/api/customers/start', { id: '', values: COMPANY })).toMatchObject({ event: 'startChanged', detail: expect.stringMatching(/^[a-zA-Z,]+$/) }); // prettier-ignore
    expect(deedOf(a, '/api/customers/start', { id: OWN_CUSTOMER, values: {} })).toEqual({
      ...{ event: 'customerStart', customer: OWN_CUSTOMER, detail: '' },
    });
  });

  it('come back with a customer from a backup', () => {
    const nord = customers.add('Nord');
    set(nord, { domain: 'nord.example' });
    const theirs = Customers.in(dir)!.customers.find((c) => c.id === nord)!;
    const other = mkdtempSync(join(tmpdir(), 'strataprox-start-'));
    try {
      const fresh = new Customers(other);
      fresh.takeBack(dir, theirs);
      expect(fresh.list().find((c) => c.id === nord)!.start).toEqual({ domain: 'nord.example' });
      expect(fresh.same(theirs)).toBe(true);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });
});
