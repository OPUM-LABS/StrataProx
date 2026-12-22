import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { fold, search, searchEntries } from '../src/engine/search.ts';
import { NOT_SEARCHED, SEARCH_FIELDS } from '../src/engine/searchFields.ts';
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
    expect(first(de, 'boot disks')).toMatch(/boot/i);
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
    expect(list.find((e) => e.id === 'field-storage.local.type')!.off).toBeUndefined();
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
    [...read('src/components/wizard').matchAll(/(?:data-)?field="([\w.]+)"/g)].map((m) => m[1]!),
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
