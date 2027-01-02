// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Branding, pngIn } from '../service/branding.ts';
import { deedOf } from '../service/deeds.ts';
import { LICENCE_KEYS } from '../service/licenceKeys.ts';
import { checkedLicence } from '../service/licences.ts';
import { mayAsk } from '../service/roles.ts';
import { issue, lastDay, newKey, publicOf, withKey } from '../service/tools/licence.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { APP_AUTHOR } from '../src/lib/appInfo.ts';
import { orderDocument, orderDocx } from '../src/engine/orderDocument.ts';
import { creditOf, inkOf, lookOf, MARK, type Brand } from '../src/engine/report/brand.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { reportHtml } from '../src/engine/report/html.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { fits, licenceState, readLicence, type Licence } from '../src/lib/licence.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ReportLevel } from '../src/model/schema.ts';
import { asked } from './asked.ts';

const key = newKey();
const KEYS = [key.publicKey];
const LICENCE: Licence = { id: '2026-abc123', holder: 'Beispiel & Söhne AG', from: '2026-12-01', until: '2027-11-30' }; // prettier-ignore
const FILE = issue(key.pem, LICENCE);
const at = (day: string) => () => new Date(`${day}T12:00:00`).getTime();
const NOW = at('2026-12-25');

describe('a licence', () => {
  it('counts when it is exactly what was signed', () => {
    expect(checkedLicence(FILE, KEYS)).toEqual(LICENCE);
    expect(publicOf(key.pem)).toBe(key.publicKey);
    // An older key goes on counting beside a new one.
    expect(checkedLicence(FILE, [newKey().publicKey, ...KEYS])).toEqual(LICENCE);
  });

  it('is worth nothing once anything in it is another', () => {
    const file = JSON.parse(FILE) as Record<string, string>;
    const changed = (over: object) => checkedLicence(JSON.stringify({ ...file, ...over }), KEYS);
    expect(changed({})).not.toBeNull();
    for (const over of [
      { until: '2037-11-30' },
      { from: '2026-01-01' },
      { holder: 'Other Ltd' },
      { id: '2026-abc124' },
      { signature: file.signature!.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')) },
      { signature: '' },
      { until: 5 },
      { holder: 'Beispiel & Söhne AG\n2026-12-01' },
    ])
      // prettier-ignore
      expect(changed(over), JSON.stringify(over)).toBeNull();
    expect(checkedLicence(FILE, [newKey().publicKey])).toBeNull();
    // Before the first key is made, none counts; a broken key lets none through.
    expect(checkedLicence(FILE, [])).toBeNull();
    expect(checkedLicence(FILE, ['bm8ga2V5'])).toBeNull();
    for (const text of ['', 'no', 'null', '[]', '{}', ' '.repeat(6000)]) expect(readLicence(text)).toBeNull(); // prettier-ignore
  });

  it('holds from its first to its last day', () => {
    const on = (day: string) => licenceState(LICENCE, day);
    expect([on('2026-11-30'), on('2026-12-01'), on('2027-10-30'), on('2027-10-31'), on('2027-11-30'), on('2027-12-01')]).toEqual(['early', 'valid', 'valid', 'soon', 'soon', 'ended']); // prettier-ignore
    expect([lastDay('2026-12-25', 12), lastDay('2027-01-01', 12), lastDay('2027-01-31', 1), lastDay('2028-02-29', 12)]).toEqual(['2027-12-24', '2027-12-31', '2027-02-28', '2029-02-28']); // prettier-ignore
    expect(fits({ ...LICENCE, until: '2026-02-30' })).toBe(false);
    expect(fits({ ...LICENCE, until: '2026-11-01' })).toBe(false);
    expect(() => issue(key.pem, { ...LICENCE, holder: ' ' })).toThrow();
  });

  it('is issued by the tool, whose key never comes into the project', () => {
    const source = readFileSync('service/licenceKeys.ts', 'utf8');
    const once = withKey(source, 'AAAA');
    expect(once).toContain("LICENCE_KEYS: readonly string[] = [\n  'AAAA',");
    expect(withKey(once, 'AAAA')).toBe(once);
    expect(withKey(once, 'BBBB')).toMatch(/\[\n {2}'BBBB',\n {2}'AAAA',/);
    expect(source).not.toMatch(/PRIVATE/);
    for (const k of LICENCE_KEYS) expect(Buffer.from(k, 'base64')).toHaveLength(44);

    const home = mkdtempSync(join(tmpdir(), 'strataprox-licence-'));
    writeFileSync(join(home, 'private-key.pem'), key.pem);
    const run = (...args: string[]) => spawnSync(process.execPath, ['service/tools/licence.ts', ...args], { encoding: 'utf8', env: { ...process.env, STRATAPROX_LICENCE_DIR: home } }); // prettier-ignore
    const r = run('issue', '=Beispiel "AG"', '--from', '2027-01-01');
    expect(r.stderr).toBe('');
    const made = readFileSync(join(home, 'issued/strataprox-licence-beispiel-ag-2027-12-31.json'), 'utf8'); // prettier-ignore
    expect(checkedLicence(made, KEYS)).toMatchObject({ holder: '=Beispiel "AG"', from: '2027-01-01', until: '2027-12-31' }); // prettier-ignore
    expect(readFileSync(join(home, 'issued.csv'), 'utf8')).toContain(`"'=Beispiel ""AG"""`);
    expect(run('issue', 'X', '--months', '0').status).toBe(1);
    expect(run().status).toBe(1);
  });
});

describe('the own logo in the service', () => {
  let dir: string;
  const open = (now = NOW, keys = KEYS) => new Branding(dir, () => {}, { keys, now });
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-branding-'));
  });

  it('needs a licence, and is kept when that ends', () => {
    const b = open();
    expect([b.brand(), b.all().licence]).toEqual([null, null]);
    expect(() => b.change({ color: '#1d4f91' })).toThrow('licence');
    expect(() => b.setLicence('{}')).toThrow('licence');
    b.setLicence(FILE);
    b.change({ logo: MARK.png, color: '#1d4f91' });
    b.change({ credit: false });
    const brand = { logo: MARK, color: '#1d4f91', credit: false };
    expect(b.brand()).toEqual(brand);
    expect(statSync(join(dir, 'branding.json')).mode & 0o777).toBe(0o600);
    // After a restart as well.
    expect(open().brand()).toEqual(brand);
    const later = open(at('2027-12-01'));
    expect(later.brand()).toBeNull();
    expect(later.all()).toMatchObject({ licence: { state: 'ended' }, brand });
    expect(() => later.change({ credit: true })).toThrow('licence');
    expect(() => later.setLicence(FILE)).toThrow('licenceEnded');
    later.setLicence(issue(key.pem, { ...LICENCE, id: '2027-new1', from: '2027-12-01', until: '2028-11-30' })); // prettier-ignore
    expect(later.brand()).toEqual(brand);
    later.removeLicence();
    expect([later.brand(), later.all().brand]).toEqual([null, brand]);
  });

  it('counts no longer when its key was taken out', () => {
    open().setLicence(FILE);
    expect(open(NOW, []).all().licence).toBeNull();
  });

  it('is a PNG of a sensible size and nothing else', () => {
    expect(pngIn(MARK.png)).toEqual(MARK);
    const png = Buffer.from(MARK.png, 'base64');
    const sized = (w: number, h: number) => {
      const b = Buffer.from(png);
      b.writeUInt32BE(w, 16);
      b.writeUInt32BE(h, 20);
      return b.toString('base64');
    };
    const svg = Buffer.from('<svg onload="alert(1)"/>'.repeat(5)).toString('base64');
    const large = Buffer.concat([png, Buffer.alloc(400_000)]).toString('base64');
    for (const bad of [
      svg,
      '',
      'x"><script>',
      7,
      null,
      sized(0, 5),
      sized(5000, 5),
      large,
      'iVBORw0KGgo=',
    ])
      // prettier-ignore
      expect(pngIn(bad)).toBeNull();
    const b = open();
    b.setLicence(FILE);
    expect(() => b.change({ logo: svg })).toThrow('logo');
    for (const bad of [{ color: 'red' }, { color: '#1d4f91;x' }, { credit: 'no' }])
      expect(() => b.change(bad)).toThrow('input');
    expect(b.brand()).toEqual({ logo: null, color: '', credit: true });
  });

  it('is on the documents of everybody, but set by administrators', async () => {
    const branding = open();
    const ask = async (path: string, body?: object, who?: object) => {
      const r = await api(asked({ branding }, who as never), path, new URLSearchParams(), body ? JSON.stringify(body) : null); // prettier-ignore
      return { status: r?.status, body: JSON.parse(String(r?.body ?? 'null')) as Record<string, unknown> }; // prettier-ignore
    };
    expect(await ask('/api/branding/licence', { text: 'x' })).toEqual({ status: 400, body: { error: 'licence' } }); // prettier-ignore
    expect((await ask('/api/branding/licence', { text: FILE })).status).toBe(200);
    expect((await ask('/api/branding', { color: '#1d4f91' })).status).toBe(200);
    expect((await ask('/api/branding')).body).toMatchObject({ all: { licence: { holder: LICENCE.holder } } }); // prettier-ignore
    // Who has it is nobody else's business.
    expect((await ask('/api/branding', undefined, {})).body).toEqual({ brand: { logo: null, color: '#1d4f91', credit: true } }); // prettier-ignore
    expect((await ask('/api/branding/remove', {})).status).toBe(200);
    for (const role of ['member'] as const) {
      expect(mayAsk(role, true, '/api/branding')).toBe(true);
      for (const p of ['', '/licence', '/remove'])
        expect(mayAsk(role, false, `/api/branding${p}`)).toBe(false);
    }
    expect(deedOf(asked({}), '/api/branding/licence', { text: FILE })).toEqual({ event: 'licenceAdded', about: LICENCE.holder }); // prettier-ignore
  });
});

describe('whose document it is', () => {
  const own: Brand = { logo: { ...MARK, width: 400, height: 100 }, color: '#1d4f91', credit: false }; // prettier-ignore
  const project = (level: ReportLevel) => {
    const p = createDefaultProject();
    p.config.report = { ...p.config.report, level, company: 'Beispiel AG' };
    return p;
  };
  const report = (level: ReportLevel, brand: Brand | null) => buildReport(project(level), { brand }).report; // prettier-ignore
  const word = (level: ReportLevel, brand: Brand | null) => Buffer.from(reportDocx(report(level, brand))).toString('latin1'); // prettier-ignore

  it('names nobody in a document, in no format', () => {
    for (const level of ['overview', 'full', 'emergency'] as const) {
      const r = report(level, null);
      const all = [word(level, null), reportHtml(r), reportMarkdown(r), JSON.stringify(r)].join();
      expect(all, level).not.toContain(APP_AUTHOR);
    }
    expect(exportMarkdown(project('full'))).not.toContain(APP_AUTHOR);
  });

  it('is StrataProx’s without a licence: a small mark at the end', () => {
    const r = report('overview', null);
    expect([r.logo, r.color, r.mark]).toEqual([undefined, undefined, MARK]);
    expect(creditOf(r.footer)).toBe('Created with StrataProx by OPUM-Labs. ');
    expect(word('overview', null)).toContain('word/media/picture1.png');
  });

  it('is the company’s with one, and names nobody unless they want it', () => {
    const r = report('overview', own);
    expect([r.logo, r.color, r.mark]).toEqual([own.logo, own.color, undefined]);
    for (const text of [reportHtml(r), reportMarkdown(r)]) {
      expect(text).not.toContain('Created with');
      // What was promised to nobody stays: there is no warranty.
      expect(text).toContain(r.footer.disclaimer);
    }
    expect(report('overview', { ...own, credit: true }).mark).toEqual(MARK);
    expect(exportMarkdown(project('full'), { brand: own })).not.toContain('Created with');
    expect(exportMarkdown(project('full'))).toContain('[OPUM-Labs](https://github.com/OPUM-LABS)');
  });

  it('never puts a logo on the emergency sheet', () => {
    for (const brand of [null, own]) {
      const r = report('emergency', brand);
      expect([r.logo, r.mark, r.color]).toEqual([undefined, undefined, undefined]);
      expect(word('emergency', brand)).not.toContain('word/media/');
    }
  });

  it('is the same on the order list', () => {
    const { config } = project('overview');
    const doc = orderDocument(config, [], 'en');
    const size = (brand: Brand | null) => Buffer.from(orderDocx(doc, new Date(0), brand)).toString('latin1'); // prettier-ignore
    expect(size(own)).toContain('word/media/picture1.png');
    expect(size({ logo: null, color: '', credit: false })).not.toContain('word/media/');
    expect(lookOf(null)).toEqual({ mark: MARK });
  });

  it('writes in the colour only when it can be read', () => {
    expect(inkOf('#1d4f91')).toBe('#1d4f91');
    expect([inkOf('#ffcc00'), inkOf(''), inkOf('red')]).toEqual(['', '', '']);
  });
});
