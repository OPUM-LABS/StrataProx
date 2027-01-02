// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { createDefaultProject } from './defaults.ts';
import { parseProjectFile, projectFileName, serializeProject } from './projectFile.ts';

const project = createDefaultProject(new Date('2026-01-01T00:00:00Z'));

describe('project file round trip', () => {
  it('serialises and parses back to the same data', () => {
    const result = parseProjectFile(serializeProject(project));
    expect(result).toEqual({ ok: true, project });
  });

  it('keeps risk acceptances and checklist state', () => {
    const withExtras = {
      ...project,
      riskAcceptances: {
        'ceph.min-nodes': {
          reason: 'Lab only',
          acceptedAt: '2026-01-02T00:00:00.000Z',
          fingerprint: 'nodes=2',
        },
      },
      checklistState: { 'install.iso': true },
    };
    const result = parseProjectFile(serializeProject(withExtras));
    expect(result.ok && result.project).toEqual(withExtras);
  });
});

describe('parseProjectFile rejects bad input with readable errors', () => {
  const file = () => JSON.parse(serializeProject(project));

  it('invalid JSON', () => {
    const r = parseProjectFile('{ nope');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors[0]).toMatch(/Not valid JSON/);
  });

  it('a different JSON document', () => {
    const r = parseProjectFile(JSON.stringify({ hello: 'world' }));
    expect(!r.ok && r.errors[0]).toMatch(/not a StrataProx project file/);
  });

  it('a file from a newer app version', () => {
    const r = parseProjectFile(JSON.stringify({ ...file(), schemaVersion: 99 }));
    expect(!r.ok && r.errors[0]).toMatch(/newer StrataProx/);
  });

  it('invalid fields, reported with their path', () => {
    const f = file();
    f.project.config.cluster.nodeCount = 64;
    f.project.config.network.addressing.gateway = 'gateway';
    const r = parseProjectFile(JSON.stringify(f));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.startsWith('config.cluster.nodeCount:'))).toBe(true);
      expect(r.errors.some((e) => e.startsWith('config.network.addressing.gateway:'))).toBe(true);
    }
  });
});

describe('projectFileName', () => {
  it.each([
    ['Homelab Cluster', 'homelab-cluster.strataprox.json'],
    ['  Zürich DC / Rack 4 ', 'zuerich-dc-rack-4.strataprox.json'],
    ['!!!', 'project.strataprox.json'],
  ])('%s → %s', (name, expected) => expect(projectFileName(name)).toBe(expected));
});
