// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handoverPackage, handoverRecord, packageName } from '../src/engine/handoverPackage.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { createZip } from '../src/lib/zip.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const picture = () => Promise.resolve({ png: new Uint8Array(8), width: 100, height: 50 });
const project = (id = 'ceph-3-node', running = false): ProjectData => {
  const { config } = SAMPLES.find((s) => s.id === id)!.build(NOW);
  if (running) config.meta.running = true;
  return { config, riskAcceptances: {}, checklistState: {}, servers: {}, guests: [] };
};
const read = async (p: ProjectData, locale: 'en' | 'de' = 'en') => {
  const files = await handoverPackage(p, { locale, now: NOW, picture });
  const root = files[0]!.path.split('/')[0]!;
  expect(files.every((f) => f.path.startsWith(`${root}/`))).toBe(true);
  const text = (d: string | Uint8Array) =>
    typeof d === 'string' ? d : new TextDecoder().decode(d);
  return { root, by: new Map(files.map((f) => [f.path.slice(root.length + 1), text(f.data)])) };
};

describe('the package for the new team', () => {
  it('has every document as Word, the project and the network', async () => {
    const { root, by } = await read(project());
    expect(root).toBe('3-server-ceph-cluster-handover');
    expect([...by.keys()]).toEqual(
      expect.arrayContaining([
        ...['0-read-me-first.txt', '1-overview.docx', '2-technical-design.docx'],
        ...['3-complete-documentation.docx', '4-emergency-sheet.docx', '5-handover-record.docx'],
        ...['network/strataprox-ip-addresses.csv', 'configuration/pve1/interfaces.pve1'],
      ]),
    );
    const json = [...by].find(([path]) => path.endsWith('.json'))![1];
    expect(parseProjectFile(json).ok).toBe(true);
  });

  it('has no script and no place for a password, for every sample', async () => {
    for (const s of SAMPLES)
      for (const running of [false, true])
        for (const [path, text] of (await read(project(s.id, running))).by) {
          expect(path, s.id).not.toMatch(/\.sh$|priv|answer|\.toml$/);
          // Word files are stored, not compressed: their text can be read.
          expect(text, `${s.id} ${path}`).not.toMatch(/#!\/(usr\/)?bin/);
        }
  });

  it('has the record once, as a document of its own', async () => {
    const p = project();
    p.config.report.chapters = { overview: { handover: true }, full: { handover: true } };
    const { by } = await read(p);
    const signs = [...by].filter(([, text]) =>
      text.includes('Failover test: Switch B fails</w:t>'),
    );
    expect(signs.map(([path]) => path)).toContain('5-handover-record.docx');
    expect(signs.map(([path]) => path)).not.toContain('1-overview.docx');
    const record = reportMarkdown(handoverRecord(p, { locale: 'en', now: NOW }));
    expect(record.match(/^## .*/gm)).toEqual(['## Handover record']);
  });

  it('names in its first file each other one, and nothing that is missing', async () => {
    for (const running of [false, true])
      for (const locale of ['en', 'de'] as const) {
        const { by } = await read(project('zfs-3-node', running), locale);
        const [[first, text], ...rest] = [...by] as [[string, string], ...[string, string][]];
        expect(first).toMatch(/^0-/);
        const named = [...text.matchAll(/^- ([^:]+):/gm)].map((m) => m[1]!);
        for (const n of named)
          expect(
            rest.some(([path]) => path.startsWith(n)),
            n,
          ).toBe(true);
        for (const [path] of rest)
          expect(
            named.some((n) => path === n || path.startsWith(n)),
            path,
          ).toBe(true);
      }
  });

  it('shows the cluster before an open change, and says so', async () => {
    const p = project('ceph-3-node', true);
    p.change = {
      ...{ name: 'Add a server', startedAt: NOW.toISOString() },
      before: structuredClone(p.config),
    };
    p.config.cluster.nodeCount = 4;
    const { by } = await read(p);
    expect(by.get('0-read-me-first.txt')).toContain('“Add a server” is still open');
    for (const [path, text] of by)
      if (!path.endsWith('.json')) expect(text, path).not.toContain('pve4');
  });

  it('is a ZIP that unzip reads, with Word files that it reads as well', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-package-'));
    try {
      const files = await handoverPackage(project(), { locale: 'de', now: NOW, picture });
      const zip = join(dir, packageName('3-node Ceph cluster', 'de'));
      writeFileSync(zip, createZip(files, NOW));
      execFileSync('unzip', ['-q', zip, '-d', dir]);
      for (const f of files.filter((x) => x.path.endsWith('.docx')))
        execFileSync('unzip', ['-tq', join(dir, f.path)]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
