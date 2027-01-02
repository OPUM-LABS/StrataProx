// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { exportFiles, isInUse, zipFileName } from '../src/engine/exportBundle.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { crc32, createZip } from '../src/lib/zip.ts';
import { withDeviceName } from '../src/model/naming.ts';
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

  it('says in the README itself what the design still lacks', () => {
    const p = project('ceph-3-node');
    const readme = (x: ProjectData, locale: 'en' | 'de' = 'en') =>
      exportFiles(x, { now: NOW, locale })[0]!.data as string;
    p.config.notifications.mailto = '';
    expect(readme(p)).toMatch(/> \*\*The design is not finished: \d+ things? (is|are) open\.\*\*/);
    expect(readme(p)).toContain('> - Administration: Enter who gets the notifications');
    expect(readme(p, 'de')).toContain('Die Planung ist nicht fertig');
    // Once the servers are being set up, the page and the plan say what a change means.
    const first = buildDeploymentPlan(p.config, planNetwork(p.config)).prepare[0]!.key;
    p.checklistState = { [first]: true };
    expect(readme(p)).not.toContain('The design is not finished');
  });

  it('runs for every sample', () => {
    for (const s of SAMPLES) {
      const files = exportFiles(project(s.id), { now: NOW });
      expect(files.length).toBeGreaterThan(3);
      expect(createZip(files, NOW).length).toBeGreaterThan(0);
    }
  });
});

describe('the files of a cluster in use', () => {
  const running = (id = 'ceph-3-node') => {
    const p = project(id);
    p.config.meta.running = true;
    return p;
  };
  const changed = (edit: (c: ProjectData['config']) => void, id = 'ceph-3-node'): ProjectData => {
    const p = running(id);
    const before = structuredClone(p.config);
    edit(p.config);
    return { ...p, change: { name: 'Add a server', startedAt: NOW.toISOString(), before } };
  };
  const read = (p: ProjectData, locale: 'en' | 'de' = 'en') => {
    const files = exportFiles(p, { now: NOW, locale });
    const root = files[0]!.path.split('/')[0]!;
    const by = new Map(files.map((f) => [f.path.slice(root.length + 1), String(f.data)]));
    return { by, paths: [...by.keys()], scripts: files.filter((f) => f.executable).map((f) => f.path.slice(root.length + 1)) }; // prettier-ignore
  };

  it('never set it up again, for every sample', () => {
    for (const s of SAMPLES) {
      const { by, paths, scripts } = read(running(s.id));
      expect(scripts, s.id).toEqual(['strataprox-collect.sh']);
      expect(
        paths.filter((p) => /^\d-\w+\/|interfaces|answer|\.fw$|\.cfg$/.test(p)),
        s.id,
      ).toEqual([]);
      // Nor does a document carry them.
      for (const [path, text] of by)
        if (path !== 'strataprox-collect.sh')
          expect(text, `${s.id} ${path}`).not.toMatch(/strataprox-\w+\.sh --apply|#!\/(usr\/)?bin/);
    }
  });

  it('describe it, and say why the scripts are missing', () => {
    const { by, paths } = read(running());
    expect(paths).toEqual(
      expect.arrayContaining([
        ...['README.md', 'documentation.md', 'emergency.md', 'overview.svg', 'topology.svg'],
        ...['network/strataprox-ip-addresses.csv', 'network/strataprox-switch-ports.csv'],
      ]),
    );
    expect(by.get('README.md')).toContain('left out on purpose');
    expect(by.get('README.md')).not.toContain('A change is open');
    expect(by.get('documentation.md')).toContain('pve3');
    expect(read(running(), 'de').by.get('README.md')).toContain('fehlen absichtlich');
    // Every file named in the README is there.
    for (const m of by.get('README.md')!.matchAll(/^- (.+): /gm))
      for (const name of m[1]!.matchAll(/`([^`]+)`/g))
        expect(
          paths.some((p) => p === name[1] || p.startsWith(name[1]!)),
          name[1],
        ).toBe(true);
  });

  it('show an open change apart from the cluster as it runs', () => {
    const { by, paths, scripts } = read(changed((c) => (c.cluster.nodeCount = 4)));
    expect(by.get('README.md')).toContain('A change is open: “Add a server”');
    for (const [path, text] of by)
      if (!path.startsWith('change/') && !path.endsWith('.json'))
        expect(text, path).not.toContain('pve4');
    expect(by.get('change/change-plan.md')).toContain('pve4');
    expect(by.get('change/order.csv')).toMatch(/Servers,1,/);
    // The new server is not in use yet: only its script is there.
    expect(scripts).toEqual(['strataprox-collect.sh', 'change/pve4/strataprox-pve4.sh']);
    expect(paths.filter((p) => p.startsWith('change/')).length).toBeGreaterThan(2);
  });

  it('have no setup script for a change without a new server', () => {
    const { by, scripts } = read(changed((c) => (c.cluster.compute.ramPerNodeGb = 512)));
    expect(scripts).toEqual(['strataprox-collect.sh']);
    expect(by.get('change/change-plan.md')).toContain('## ');
  });

  it('have no setup script for a server that only gets another name', () => {
    const p = changed((c) => Object.assign(c, withDeviceName(c, 'server-3', 'host-c')));
    const { by, scripts } = read(p);
    expect(by.get('network/strataprox-ip-addresses.csv')).toContain('pve3');
    expect(p.config.network.naming?.own).toEqual({ 3: 'host-c' });
    expect(scripts).toEqual(['strataprox-collect.sh']);
  });

  it('say why a change cannot work, and what to do instead', () => {
    const { by, scripts } = read(changed((c) => (c.cluster.nodeCount = 2)));
    expect(scripts).toEqual(['strataprox-collect.sh']);
    expect(by.get('change/change-plan.md')).toContain('## This change cannot work');
    expect(by.get('change/change-plan.md')).toContain('- Add another server first');
  });

  it('have the script of a server that is installed again', () => {
    const p = changed(() => undefined);
    p.change!.repair = { kind: 'server', node: 2 };
    expect(read(p).scripts).toEqual(['strataprox-collect.sh', 'change/pve2/strataprox-pve2.sh']);
  });

  it('keep the whole project in its file', () => {
    const p = changed((c) => (c.cluster.nodeCount = 4));
    p.routinesDone = { x: '2026-12-01' };
    const { by } = read(p);
    const file = parseProjectFile([...by].find(([path]) => path.endsWith('.json'))![1]);
    if (!file.ok) throw new Error('file');
    expect(file.project.change!.name).toBe('Add a server');
    expect(file.project.config.cluster.nodeCount).toBe(4);
    expect(file.project.routinesDone).toEqual({ x: '2026-12-01' });
    // The page gives all of it to the ZIP, not a selection.
    const page = readFileSync('src/components/output/PassOnCard.tsx', 'utf8');
    expect(page).toMatch(/exportFiles\(project/);
    expect(page).toContain('pickProjectData(state)');
  });

  it('are those of a plan again for a design that is not in use', () => {
    expect(isInUse(project('ceph-3-node'))).toBe(false);
    expect(isInUse(running())).toBe(true);
    expect(isInUse(changed(() => undefined))).toBe(true);
  });
});

describe('what is passed on', () => {
  it('has for the customer no address, command or price, for every sample', () => {
    for (const s of SAMPLES)
      for (const running of [false, true])
        for (const locale of ['en', 'de'] as const) {
          const p = project(s.id);
          if (running) p.config.meta.running = true;
          p.config.report.level = 'overview';
          const { report } = buildReport(p, { locale, now: NOW });
          const text = reportMarkdown(report);
          expect(text, s.id).not.toMatch(/\b\d+\.\d+\.\d+\.\d+\b|```|€/);
          expect(report.chapters.length).toBeGreaterThan(3);
        }
  });
});
