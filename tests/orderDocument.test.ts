// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableKinds, cableRuns, reach, suggestedCable } from '../src/engine/cables.ts';
import { changeOrder } from '../src/engine/changePlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { orderDocument, orderDocx, orderXlsx } from '../src/engine/orderDocument.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import { withDelivery, withDeviceCable, withExact, withModel, withOwnPart, withoutOwnPart, withPortCables, withThere } from '../src/model/order.ts'; // prettier-ignore
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id = 'zfs-3-node'): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const document = (c: ProjectConfig, locale: 'en' | 'de' = 'en') =>
  orderDocument(
    c,
    billOfMaterials(c, planNetwork(c), locale, { prices: false, forSales: true }),
    locale,
    NOW,
  );
const rows = (c: ProjectConfig) => document(c).blocks.flatMap((b) => b.rows);

/** The parts of an Office file by path. */
function unpack(file: Uint8Array, parts: string[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-order-'));
  try {
    writeFileSync(join(dir, 'f.zip'), file);
    execFileSync('unzip', ['-qo', join(dir, 'f.zip'), '-d', dir]);
    return parts.map((p) => readFileSync(join(dir, p), 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function wellFormed(xml: string) {
  const open: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
    if (m[1]) expect(open.pop()).toBe(m[2]);
    else if (!m[3]) open.push(m[2]!);
  }
  expect(open).toEqual([]);
}

describe('1 GbE over DAC', () => {
  it('can be chosen for an SFP port; RJ45 stays the suggestion', () => {
    expect(cableKinds('1G')).toContain('dac');
    expect(cableKinds('2.5G')).not.toContain('dac');
    expect(reach('dac', '1G')).toBe(7);
    expect(suggestedCable(sample(), '1G').kind).toBe('copper');
    const c = withPortCables(sample(), ['0.0', '0.1'], { kind: 'dac', lengthM: 2 });
    const list = billOfMaterials(c, planNetwork(c));
    expect(list.map((l) => `${l.count} × ${l.item}`)).toEqual(
      expect.arrayContaining(['6 × 1 GbE network port, SFP', '6 × DAC cable SFP, 1 GbE, 2 m']),
    );
    expect(list.find((l) => l.id === 'switches')!.reason).toContain('1 GbE SFP');
  });

  it('is not for the BMCs, which only have RJ45', () => {
    const c = withDeviceCable(sample(), 'oob', { kind: 'dac', lengthM: 5 });
    expect(cableRuns(c, planNetwork(c)).find((r) => r.use === 'oob')!.cable).toEqual({
      ...{ kind: 'copper', lengthM: 5 },
    });
  });
});

describe('the order document', () => {
  it('has identical servers as one configuration', () => {
    const [servers] = document(sample()).blocks;
    expect(servers!.title).toBe('3 identical servers, together');
    expect(servers!.rows.map((r) => [r.pos, r.count, r.each, r.item])).toEqual([
      ['1.1', 3, undefined, 'Server'],
      ['1.2', 3, 1, 'CPU with 16 cores'],
      ['1.3', 3, 1, '256 GB RAM'],
      ['1.4', 6, 2, '1 GbE network port, RJ45'],
      ['1.5', 12, 4, '10 GbE network port, SFP+'],
      ['1.6', 6, 2, 'Boot SSD, 480 GB, enterprise class with power-loss protection'],
      ['1.7', 18, 6, 'SATA/SAS SSD, 3.84 TB, enterprise class with power-loss protection'],
    ]);
  });

  it('has a type for every other configuration, and loses nothing', () => {
    const c = sample();
    c.cluster.compute.nodes = { '3': { coresPerSocket: 32, socketsPerNode: 2, ramPerNodeGb: 512 } }; // prettier-ignore
    const { blocks } = document(c);
    expect(blocks.slice(0, 2).map((b) => b.title)).toEqual([
      'Server type A: 2 identical servers, together',
      'Server type B: 1 server with',
    ]);
    for (const s of [...SAMPLES.map((x) => x.build(NOW).config), c]) {
      const sum = (list: { item: string; count: number }[]) => {
        const out: Record<string, number> = {};
        for (const l of list) out[l.item] = (out[l.item] ?? 0) + l.count;
        return out;
      };
      const lines = billOfMaterials(s, planNetwork(s), 'en', { prices: false, forSales: true });
      expect(sum(rows(s)), s.meta.name).toEqual(sum(lines));
    }
  });

  it('names no server, storage or address, and no page of StrataProx', () => {
    for (const { build } of SAMPLES)
      for (const locale of ['en', 'de'] as const) {
        const { config } = build(NOW);
        const doc = document(config, locale);
        const text = JSON.stringify(doc.blocks);
        expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
        expect(text).not.toMatch(/€|port plan|Port-Plan|OSD|QDevice/);
        for (const n of allNodes(config)) expect(text).not.toMatch(new RegExp(`\\b${n.hostname}\\b`)); // prettier-ignore
        for (const p of planStorages(config).filter((x) => x.kind.startsWith('shared')))
          expect(text).not.toContain(p.id);
      }
  });

  it('says where something else may be delivered', () => {
    let c = withModel(sample(), 'servers', 'Vendor Model 1');
    const swap = (item: string) => rows(c).find((r) => r.item === item)!.swap;
    expect(swap('Server')).toBe('equivalent');
    expect(swap('256 GB RAM')).toBe('any');
    expect(swap('Proxmox VE Community subscription, 1 year')).toBe('exact');
    c = withExact(c, 'servers', true);
    expect(swap('Server')).toBe('exact');
    // Without its model it is open again.
    c = withModel(c, 'servers', '');
    expect(c.order).toBeUndefined();
    c = withExact(withOwnPart(c, { count: 1, item: 'Rack', reason: '' }), 'own.1', true);
    expect(swap('Rack')).toBe('exact');
    // A new line with the same ID starts afresh.
    c = withOwnPart(withoutOwnPart(c, 'own.1'), { count: 1, item: 'Table', reason: '' });
    expect(swap('Table')).toBe('equivalent');
  });

  it('leaves out what is there, and says what is still open', () => {
    const c = withThere(sample(), 'servers', true, false);
    c.backup.pbsDiskTb = 0;
    const doc = document(c);
    expect(doc.blocks[0]!.title).toBe('Parts for servers that are there already');
    expect(doc.blocks[0]!.rows.map((r) => r.item)).not.toContain('Server');
    expect(doc.open).toEqual([
      expect.stringContaining(
        '(Proxmox Backup Server), size open: 42 TB usable to be on the safe side, at least 18 TB',
      ),
      expect.stringContaining('Offsite backup target, size open: 42 TB usable'),
    ]);
  });

  it('has the customer and the delivery, as far as they are given', () => {
    let c = sample();
    expect(document(c).facts).toEqual([['Date', '22 December 2026']]);
    c.report.customer = 'Example Ltd';
    c = withDelivery(c, { contact: 'Jo', address: 'Gate 2\nStreet 1', date: '2027-02-01' });
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(document(c, 'de').facts).toEqual([
      ['Kunde', 'Example Ltd'],
      ['Datum', '22. Dezember 2026'],
      ['Kontakt', 'Jo'],
      ['Lieferadresse', 'Gate 2\nStreet 1'],
      ['Lieferung bis', '1. Februar 2027'],
    ]);
    expect(withDelivery(c, { contact: '', address: '', date: '' }).order).toBeUndefined();
  });

  it('has what a change needs, without counts that are about the whole cluster', () => {
    const before = sample();
    before.meta.running = true;
    const target = structuredClone(before);
    target.cluster.nodeCount = 4;
    const doc = orderDocument(target, changeOrder(before, target, 'en', true), 'en', NOW);
    expect(doc.blocks[0]!.title).toBe('1 server with');
    expect(doc.blocks[0]!.rows.map((r) => [r.count, r.item])).toEqual(
      expect.arrayContaining([[1, 'Server'], [2, 'Boot SSD, 480 GB, enterprise class with power-loss protection'], [6, 'SATA/SAS SSD, 3.84 TB, enterprise class with power-loss protection']]), // prettier-ignore
    );
    for (const r of doc.blocks.flatMap((b) => b.rows)) expect(r.purpose).not.toMatch(/\d+ ×/);
  });

  it('stays with the project: a link does not carry contact and address', async () => {
    const c = withDelivery(withModel(sample(), 'servers', 'M'), { contact: 'Jo', address: 'Street' }); // prettier-ignore
    const read = await decodeShare(await encodeShare({ ...createDefaultProject(NOW), config: c }));
    if (!read.ok) throw new Error('link');
    expect(read.project.config.order).toEqual({ models: { servers: 'M' } });
    expect(c.order!.delivery).toBeDefined();
  });
});

describe('the files', () => {
  const nasty = () => {
    let c = withModel(sample(), 'servers', '=HYPERLINK("x") & <b>\u0001');
    c = withOwnPart(c, { count: 2, item: '=1+1', reason: '"quoted"' });
    c.meta.name = "It's a [test]: 1/2 & more, with a long name";
    return withDelivery(c, { address: 'A & B\n<Street>' });
  };

  it('Excel: well-formed, texts stay texts, and the totals add up', () => {
    const doc = document(nasty());
    const [sheet, book, styles] = unpack(orderXlsx(doc, NOW), [
      ...['xl/worksheets/sheet1.xml', 'xl/workbook.xml', 'xl/styles.xml'],
    ]) as [string, string, string];
    for (const xml of [sheet, book, styles]) wellFormed(xml);
    expect(sheet).toContain('>=1+1</t>');
    expect(sheet).toContain('=HYPERLINK(&quot;x&quot;) &amp; &lt;b&gt;</t>');
    // The only formulas are the totals: one per line, what is paid once, and what is paid per year.
    const formulas = [...sheet.matchAll(/<c r="([A-Z]+)(\d+)"[^>]*><f>([^<]*)<\/f>/g)];
    expect(formulas).toHaveLength(doc.blocks.flatMap((b) => b.rows).length + 2);
    for (const [, col, row, f] of formulas.slice(0, -2)) {
      expect(col).toBe('J');
      expect(f).toBe(`IF(I${row}=&quot;&quot;,&quot;&quot;,B${row}*I${row})`);
    }
    // What is paid every year is taken out of the one and stands in the other.
    const yearly = formulas.at(-1)![3]!;
    expect(yearly).toMatch(/^SUM\(J\d+(,J\d+)*\)$/);
    expect(formulas.at(-2)![3]).toMatch(new RegExp(`-${yearly.replace(/[()]/g, '\\$&')}$`));
    const [from, to] = /SUM\(J(\d+):J(\d+)\)/.exec(formulas.at(-2)![3]!)!.slice(1).map(Number) as [number, number]; // prettier-ignore
    expect(from).toBeLessThan(Number(formulas[0]![2]));
    expect(to).toBe(Number(formulas.at(-3)![2]));
    // Every style used exists.
    const count = Number(/<cellXfs count="(\d+)"/.exec(styles)![1]);
    for (const m of sheet.matchAll(/ s="(\d+)"/g)) expect(Number(m[1])).toBeLessThan(count);
  });

  it('Word: a table for each block, with columns to fill in', () => {
    const doc = document(nasty(), 'de');
    const [xml] = unpack(orderDocx(doc, NOW), ['word/document.xml']) as [string];
    wellFormed(xml);
    expect(xml.match(/<w:tbl>/g)).toHaveLength(doc.blocks.length);
    expect(xml).toContain('Artikelnr.');
    expect(xml).toContain('A &amp; B');
    expect(xml).not.toContain('TOC');
  });
});
