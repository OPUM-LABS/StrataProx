/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportFiles, zipFileName } from '../src/engine/exportBundle.ts';
import { crc32, createZip } from '../src/lib/zip.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const project = (id: string): ProjectData => ({
  config: SAMPLES.find((s) => s.id === id)!.build(NOW).config,
  riskAcceptances: {},
  checklistState: {},
  servers: {},
  guests: [],
});

describe('ZIP writer', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes an archive that unzip reads back, with executable scripts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-zip-'));
    try {
      const zip = join(dir, 'a.zip');
      writeFileSync(
        zip,
        createZip(
          [
            { path: 'p/README.md', data: '# Zürich ✓\n' },
            { path: 'p/x/run.sh', data: '#!/bin/bash\necho hi\n', executable: true },
          ],
          NOW,
        ),
      );
      execFileSync('unzip', ['-tq', zip]);
      execFileSync('unzip', ['-q', zip, '-d', join(dir, 'out')]);
      expect(readFileSync(join(dir, 'out/p/README.md'), 'utf8')).toBe('# Zürich ✓\n');
      expect(statSync(join(dir, 'out/p/x/run.sh')).mode & 0o111).not.toBe(0);
      expect(statSync(join(dir, 'out/p/README.md')).mode & 0o111).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('all files of the plan', () => {
  it('has the plan, the project file, the collector and the scripts in stage folders', () => {
    const files = exportFiles(project('ceph-3-node'), { now: NOW });
    const paths = files.map((f) => f.path);
    const root = paths[0]!.split('/')[0]!;
    expect(paths.every((p) => p.startsWith(`${root}/`))).toBe(true);
    expect(new Set(paths).size).toBe(paths.length);
    for (const p of [
      'README.md',
      'strataprox-collect.sh',
      '2-servers/pve1/strataprox-pve1.sh',
      '2-servers/pve3/strataprox-pve3.sh',
      '3-cluster/strataprox-cluster.sh',
    ])
      expect(paths).toContain(`${root}/${p}`);
    expect(paths.filter((p) => p.endsWith('.json'))).toHaveLength(1);
    expect(
      paths.some((p) => p.startsWith(`${root}/2-servers/pve2/`) && p.includes('interfaces')),
    ).toBe(true);
    for (const f of files) expect(f.executable ?? false).toBe(f.path.endsWith('.sh'));
    const json = files.find((f) => f.path.endsWith('.json'))!;
    expect(parseProjectFile(json.data as string).ok).toBe(true);
  });

  it('writes the README in the chosen language and names the ZIP after the project', () => {
    const files = exportFiles(project('ceph-3-node'), { now: NOW, locale: 'de' });
    expect(files[0]!.data).toContain('## 1. Übersicht');
    expect(zipFileName('Lab Cluster')).toBe('lab-cluster.zip');
  });

  it('has answer files when the servers still need installing', () => {
    const p = project('ceph-3-node');
    p.config.meta.mode = 'existing';
    p.config.install.done = false;
    p.config.install.method = 'auto';
    const paths = exportFiles(p, { now: NOW }).map((f) => f.path);
    expect(paths.filter((x) => x.includes('/1-prepare/') && x.endsWith('.toml'))).toHaveLength(3);
  });

  it('runs for every sample', () => {
    for (const s of SAMPLES) {
      const files = exportFiles(project(s.id), { now: NOW });
      expect(files.length).toBeGreaterThan(3);
      expect(createZip(files, NOW).length).toBeGreaterThan(0);
    }
  });
});
