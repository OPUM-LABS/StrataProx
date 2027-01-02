// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { fold, search, searchEntries } from '../src/engine/search.ts';
import { NOT_SEARCHED, SEARCH_FIELDS } from '../src/engine/searchFields.ts';
import { SEARCH_PAGES } from '../src/engine/searchPages.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { Locale } from '../src/i18n/types.ts';
import { newProject } from '../src/store/newProject.ts';

const { config } = newProject();
const guest = { ...newGuest('linux', []), name: 'paperless', purpose: 'Scanned letters' };
const entries = (locale: Locale, c = config) =>
  searchEntries(c, [guest], buildDeploymentPlan(c, planNetwork(c), locale), locale);
const en = entries('en');
const de = entries('de');
const first = (list: typeof en, query: string) => search(list, query)[0]?.id;

describe('the search', () => {
  it('finds settings by label, by the other language and by related words', () => {
    expect(first(en, 'jumbo')).toBe('field-network.jumboFramesStorage');
    expect(first(en, 'mtu')).toBe('field-network.jumboFramesStorage');
    expect(first(de, 'boot disks')).toBe('section-storage');
    expect(search(en, 'arbeitsspeicher').map((e) => e.id)).toContain(
      'field-cluster.compute.ramPerNodeGb',
    );
    expect(search(de, 'usv').map((e) => e.id)).toContain('field-power.ups');
    expect(search(en, 'let’s encrypt').map((e) => e.id)).toContain('field-security.certificate');
  });

  it('finds guests by name, ID and purpose, and plan steps by command', () => {
    expect(first(en, 'paperless')).toBe(`guest-${guest.id}`);
    expect(first(en, String(guest.id))).toBe(`guest-${guest.id}`);
    expect(first(de, 'scanned')).toBe(`guest-${guest.id}`);
    expect(search(en, 'pvecm').some((e) => e.group === 'step')).toBe(true);
  });

  it('finds the scripts by name and by what they are for', () => {
    for (const q of ['collector', 'strataprox-collect.sh', 'collect script', 'read servers'])
      expect(first(en, q), q).toBe('read-servers');
    expect(first(de, 'server einlesen')).toBe('read-servers');
    const c = structuredClone(config);
    c.meta.mode = 'existing';
    c.install.done = true;
    const found = search(entries('en', c), 'collector')[0];
    expect(found?.id).toBe('read-servers');
    expect(found?.target).toMatchObject({ hash: '#/design/servers' });
    expect(first(en, 'strataprox-cluster.sh')).toBe('tab-cluster');
    expect(first(en, 'setup script')).toBe('tab-node');
  });

  it('needs every word, ignores accents, and forgives one typing error', () => {
    expect(search(en, 'jumbo paperless')).toEqual([]);
    expect(fold('Größe Überwachung')).toBe('grosse uberwachung');
    expect(search(de, 'uberwachung').length).toBeGreaterThan(0);
    expect(first(en, 'papreless')).toBe(`guest-${guest.id}`);
    expect(search(en, 'zzzzzz')).toEqual([]);
    expect(search(en, '   ')).toEqual([]);
  });

  it('marks what the plan does not use, after what it does', () => {
    const c = structuredClone(config);
    c.storage.primary = 'local';
    const list = entries('en', c);
    const ceph = list.find((e) => e.id === 'field-storage.ceph.replicas')!;
    expect(ceph.off).toBe(true);
    expect(ceph.target).toMatchObject({ via: ['storage.primary'] });
    expect(list.find((e) => e.id === 'field-storage.local.place')!.off).toBeUndefined();
  });

  describe('the pages of the app', () => {
    const all = { service: true, deploy: true, admin: true, built: true };
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en');
    const of = (has: Partial<typeof all> = {}, locale: Locale = 'en') =>
      searchEntries(config, [guest], plan, locale, { ...all, ...has });

    it('are found by what people call them', () => {
      const words: Record<string, string> = {
        email: 'op-mail', 'nightly email': 'op-mail', connect: 'connections', dhcp: 'deploy-dhcp',
        updates: 'updates', cve: 'security', permissions: 'op-access', history: 'history',
        certificate: 'access-certificate', invite: 'access-users', rebuild: 'rebuild', firewall: 'op-access',
        nas: 'connected-devices', calendar: 'tasks', versions: 'projects', session: 'access-sessions',
      }; // prettier-ignore
      const list = of();
      for (const [q, id] of Object.entries(words)) expect(first(list, q), q).toBe(id);
      const german = { berechtigungen: 'op-access', verlauf: 'history', verbinden: 'connections', einladen: 'access-users' }; // prettier-ignore
      for (const [q, id] of Object.entries(german)) expect(first(of({}, 'de'), q), q).toBe(id);
      expect(search(list, 'iso').map((e) => e.id)).toContain('deploy-auto');
    });

    it('answer everyday words, those of VMware and whole questions', () => {
      const running = structuredClone(config);
      running.meta.running = true;
      const hosts = [{ node: 3, host: 'pve3', words: '192.0.2.13 PowerEdge R660 SER123' }];
      const its = buildDeploymentPlan(running, planNetwork(running));
      const list = (l: Locale) => searchEntries(running, [guest], its, l, all, hosts);
      const words: Record<string, string> = {
        'free space': 'guests-usage', 'back up now': 'guest-backups', 'backup media': 'guest-backups', 'single point of failure': 'health', 'second admin': 'access-users', 'virtio-win': 'moves-help', 'virtio win': 'moves-help', dongle: 'moves', 'new vm': 'guest-new',  'storage full': 'guests-usage', 'failed disk': 'repair-disk', 'replace server': 'swap-server', 'dead server': 'repair-server',
        'maintenance mode': 'maintenance', 'migrate vm': 'maintenance', vmotion: 'maintenance', 'delete file': 'bring-back', 'restore vm': 'bring-back',
        'power failure': 'trouble-off-on', 'shut down': 'trouble-off-on', offline: 'trouble', emergency: 'trouble', slow: 'trouble-slow', latency: 'trouble-slow',
        'last backup': 'guest-backups', 'more memory': 'more-hardware', 'port group': 'field-network.add', vcenter: 'trouble-addresses',
        'how do I replace a disk': 'repair-disk', 'mail does not work': 'trouble', pve3: 'server-3', '192.0.2.13': 'server-3', ser123: 'server-3',
      }; // prettier-ignore
      const e = list('en');
      for (const [q, id] of Object.entries(words)) expect(first(e, q), q).toBe(id);
      // Both ways are there: the one that still runs, and the one that is dead.
      expect(search(e, 'replace server').map((x) => x.id)).toContain('repair-server');
      const german = { stromausfall: 'trouble-off-on', 'gelöschte datei': 'bring-back', wartungsmodus: 'maintenance', 'kaputte disk': 'repair-disk', notfall: 'trouble', langsam: 'trouble-slow', 'freier platz': 'guests-usage' }; // prettier-ignore
      const d = list('de');
      for (const [q, id] of Object.entries(german)) expect(first(d, q), q).toBe(id);
    });

    it('leave out the steps that nobody may run on a running cluster', () => {
      const running = structuredClone(config);
      running.meta.running = true;
      const steps = (c: typeof config) =>
        searchEntries(c, [], buildDeploymentPlan(c, planNetwork(c)), 'en', all).filter((e) => e.group === 'step' && !e.id.startsWith('plan-operate.')); // prettier-ignore
      expect(steps(config).length).toBeGreaterThan(20);
      expect(steps(running)).toEqual([]);
    });

    it('are left out where they are not there, and named as later before there is a cluster', () => {
      const ids = (has: Partial<typeof all>) => of(has).map((e) => e.id);
      const demo = ids({ service: false, deploy: false, admin: false });
      for (const id of ['connections', 'op-mail', 'access', 'deploy-dhcp']) expect(demo).not.toContain(id); // prettier-ignore
      expect(demo).toContain('updates');
      expect(ids({ admin: false })).not.toContain('access-users');
      const planned = of({ built: false });
      expect(planned.find((e) => e.id === 'updates')!.later).toBe(true);
      expect(planned.find((e) => e.id === 'connections')!.later).toBeUndefined();
      // What can be set now comes first.
      expect(first(planned, 'vulnerabilities')).toBeDefined();
      expect(new Set(of().map((e) => e.id)).size).toBe(of().length);
    });

    it('lead to sections that exist', () => {
      const sources = readdirSync('src/components', { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.tsx'))
        .map((f) => readFileSync(`src/components/${f}`, 'utf8'))
        .join('\n');
      for (const p of SEARCH_PAGES)
        for (const id of p.at ?? []) expect(sources, id).toContain(`id="${id}"`);
    });
  });

  it('has one entry per ID, and a title for each', () => {
    for (const list of [en, de]) {
      expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
      expect(list.filter((e) => !e.title.trim())).toEqual([]);
    }
  });
});

describe('the index of settings', () => {
  const read = (dir: string) =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => readFileSync(`${dir}/${f}`, 'utf8'))
      .join('\n');
  const marked = new Set(
    [
      ...`${read('src/components/wizard')}${read('src/components/moves')}`.matchAll(
        /(?:data-)?field=(?:"|\{\w+ \? ')([\w.]+)["'](?: : '([\w.]+)')?/g,
      ),
    ].flatMap((m) => [m[1]!, ...(m[2] ? [m[2]] : [])]),
  );

  it('knows every field the wizard marks', () => {
    const known = new Set([...SEARCH_FIELDS.map((f) => f.field), ...Object.keys(NOT_SEARCHED)]);
    expect([...marked].filter((f) => !known.has(f))).toEqual([]);
  });

  it('points only at fields that exist', () => {
    // Built from a key instead of written out.
    const built = /^(cluster\.compute|windows)\./;
    expect(
      SEARCH_FIELDS.map((f) => f.field).filter((f) => !marked.has(f) && !built.test(f)),
    ).toEqual([]);
    const fields = new Set(SEARCH_FIELDS.map((f) => f.field));
    expect(SEARCH_FIELDS.filter((f) => f.via && !fields.has(f.via))).toEqual([]);
  });

  it('has a label in both languages', () => {
    for (const f of SEARCH_FIELDS)
      for (const l of ['en', 'de'] as const) expect(f.label(MESSAGES[l]).trim()).not.toBe('');
  });
});
