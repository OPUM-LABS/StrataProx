// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { buildReport, chaptersOf } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { reportHtml } from '../src/engine/report/html.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import type { Block } from '../src/engine/report/model.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  REPORT_LEVELS,
  type ProjectConfig,
  type ReportConfig,
  type ReportLevel,
} from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const NOW = new Date('2026-12-19T12:00:00Z');
const build = (
  config: ProjectConfig,
  level: ReportLevel,
  report: Partial<ReportConfig> = {},
  locale: 'en' | 'de' = 'en',
  riskAcceptances = {},
) =>
  buildReport(
    {
      config: { ...config, report: { ...config.report, level, ...report } },
      riskAcceptances,
      checklistState: {},
      servers: {},
    },
    { locale, now: NOW },
  );
const kinds = (blocks: Block[]): string[] =>
  blocks.flatMap((b) => [b.kind, ...(b.kind === 'step' ? kinds(b.blocks) : [])]);
const SAMPLE_CONFIGS = SAMPLES.map((s) => [s.id, s.build(NOW).config] as const);
const paid = cleanConfig({
  backup: { repository: 'enterprise', subscription: 'basic', pbsSubscription: 'basic' },
});

/** The emergency sheet and the one page have chapters of their own (emergency, planning). */
const DOCUMENTS = REPORT_LEVELS.filter((l) => l !== 'emergency' && l !== 'page');

describe('documents', () => {
  it.each(SAMPLE_CONFIGS)('%s: every level and format in both languages', (_, config) => {
    for (const locale of ['en', 'de'] as const)
      for (const level of REPORT_LEVELS) {
        const { report, available } = build(config, level, {}, locale);
        expect(report.chapters.length).toBeGreaterThan(level === 'page' ? 3 : 5);
        expect(chaptersOf(level)).toEqual(expect.arrayContaining(available));
        for (const text of [reportMarkdown(report), reportHtml(report)])
          expect(text).not.toMatch(/undefined|NaN|\[object/);
      }
  });

  it('goes from the hardware up, like the design', () => {
    const order = [
      ...['facts', 'inventory', 'racks', 'capacity', 'switchPorts', 'network', 'addresses'],
      ...['guests', 'migration', 'windows', 'backup', 'security', 'risks', 'parts'],
    ];
    for (const level of DOCUMENTS) {
      const own = chaptersOf(level).filter((c) => order.includes(c));
      expect(own, level).toEqual(order.filter((c) => own.some((x) => x === c)));
    }
    const { chapters } = build(paid, 'design').report;
    const heads = (id: string) =>
      chapters
        .find((c) => c.id === id)!
        .blocks.flatMap((b) => (b.kind === 'heading' ? [JSON.stringify(b)] : []));
    const at = (id: string, word: string) => heads(id).findIndex((h) => h.includes(word));
    expect(at('facts', 'Storage')).toBeLessThan(at('facts', 'Network'));
    expect(at('network', 'Traffic')).toBeGreaterThan(at('network', 'Physical ports'));
    expect(at('network', 'Physical ports')).toBeGreaterThanOrEqual(0);
  });

  it.each(SAMPLE_CONFIGS)('%s: commands only in the complete plan', (_, config) => {
    const has = (level: ReportLevel) =>
      build(config, level).report.chapters.flatMap((c) => kinds(c.blocks));
    expect(has('overview')).not.toContain('code');
    expect(has('design')).not.toContain('code');
    expect(has('full')).toContain('code');
  });

  it('shows prices only with the costs chapter, which is off for customers', () => {
    for (const level of DOCUMENTS) {
      const off = build(paid, level, { chapters: { [level]: { costs: false } } });
      expect(reportMarkdown(off.report)).not.toContain('€');
      const on = build(paid, level, { chapters: { [level]: { costs: true } } });
      expect(reportMarkdown(on.report)).toContain('€');
    }
    expect(reportMarkdown(build(paid, 'overview').report)).not.toContain('€');
    expect(build(paid, 'overview').available).toContain('costs');
  });

  it('leaves out the files’ contents when switched off', () => {
    const md = (files: boolean) =>
      reportMarkdown(build(paid, 'full', { chapters: { full: { files } } }).report);
    expect(md(true)).toContain('iface lo inet loopback');
    expect(md(false)).not.toContain('iface lo inet loopback');
  });

  it('promises a restart only when the failure simulation agrees', () => {
    const ha = 'restart on the other servers';
    const text = (c: ProjectConfig) => reportMarkdown(build(c, 'overview').report);
    expect(text(cleanConfig())).toContain(ha);
    // Two servers without a QDevice lose quorum.
    const two = cleanConfig(nodes(2, { haRequired: true, qdevice: 'none' }));
    expect(simulateFailure(two, planNetwork(two), { kind: 'server', node: 1 }).verdict).toBe(
      'outage',
    );
    expect(text(two)).not.toContain(ha);
    const single = cleanConfig(nodes(1, { haRequired: false }));
    expect(text(single)).toContain('All systems stop until the server is repaired');
    expect(text(single)).not.toContain(ha);
  });

  it('says plainly that there is no backup', () => {
    const md = reportMarkdown(
      build(cleanConfig({ backup: { solution: 'none' } }), 'overview').report,
    );
    expect(md).toContain('cannot be restored');
    expect(md).toContain('The data is lost');
  });

  it('loads older projects with the default settings', () => {
    const old = JSON.parse(JSON.stringify(cleanConfig())) as Record<string, unknown>;
    delete old.report;
    expect(ProjectConfigSchema.parse(old).report.level).toBe('overview');
  });
});

describe('what the user typed', () => {
  const nasty = { customer: 'A & B <img src=x onerror=alert(1)>', intro: '# 1\n*x* \u0001"q"' };

  it('is text in HTML and Markdown', () => {
    const { report } = build(paid, 'overview', nasty);
    expect(reportHtml(report)).toContain('A &amp; B &lt;img src=x onerror=alert(1)&gt;');
    expect(reportHtml(report)).not.toContain('<img');
    expect(reportMarkdown(report)).toContain('A & B \\<img');
    expect(reportMarkdown(report)).toContain('\n\\# 1\n');
    expect(reportMarkdown(report)).toContain('\\*x\\*');
  });

  it('keeps the Word file well-formed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-docx-'));
    try {
      const file = join(dir, 'a.docx');
      const picture = { png: new Uint8Array([1, 2, 3]), width: 760, height: 900 };
      for (const level of REPORT_LEVELS) {
        const { report } = build(paid, level, nasty);
        writeFileSync(file, reportDocx(report, { picture, now: NOW }));
        execFileSync('unzip', ['-qo', file, '-d', dir]);
        const xml = readFileSync(join(dir, 'word/document.xml'), 'utf8');
        expect(xml).toContain('A &amp; B &lt;img');
        // eslint-disable-next-line no-control-regex
        expect(xml).not.toMatch(/[\u0000-\u0008]/);
        // Every tag closes, in order.
        const open: string[] = [];
        for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
          if (m[1]) expect(open.pop()).toBe(m[2]);
          else if (!m[3]) open.push(m[2]!);
        }
        expect(open).toEqual([]);
        // Every relationship used exists.
        const rels = readFileSync(join(dir, 'word/_rels/document.xml.rels'), 'utf8');
        for (const m of xml.matchAll(/r:(?:id|embed)="([^"]+)"/g))
          expect(rels).toContain(`Id="${m[1]}"`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
