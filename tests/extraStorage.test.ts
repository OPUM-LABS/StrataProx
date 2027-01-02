// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import {
  changeBlockProtocol,
  changeKind,
  contentOf,
  idProblem,
  kindBlocked,
  newExtraStorage,
} from '../src/model/extraStorage.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, type DeepPartial } from './helpers.ts';

const NOW = new Date('2026-01-01T00:00:00Z');
const withExtra = (patch: DeepPartial<ProjectConfig>, build: (c: ProjectConfig) => void) => {
  const c = cleanConfig(patch);
  build(c);
  return c;
};
const ids = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);
const roundTrip = (c: ProjectConfig) => {
  const project = { ...SAMPLES[0]!.build(NOW), config: c };
  const r = parseProjectFile(serializeProject(project, NOW));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.project.config;
};

describe('several storages in the model and the wizard (v1.13 item 3)', () => {
  it('loads older projects with none', () => {
    const raw = structuredClone(cleanConfig()) as { storage: Record<string, unknown> };
    delete raw.storage.extra;
    expect(ProjectConfigSchema.parse(raw).storage.extra).toEqual([]);
  });

  it('saves Ceph + NFS for ISOs and backups', () => {
    const c = withExtra({ storage: { primary: 'ceph' } }, (c) =>
      c.storage.extra.push(newExtraStorage(c, 'shared-file')),
    );
    const nas = c.storage.extra[0]!;
    expect(nas).toMatchObject({ id: 'nas', fileProtocol: 'nfs' });
    expect(contentOf(nas)).toEqual(['iso', 'vztmpl', 'backup']);
    expect(roundTrip(c).storage.extra).toEqual(c.storage.extra);
    expect(ids(c)).not.toContain('storage.extra-id');
    const storage = summaryFacts(c, planNetwork(c)).find((g) => g.title === 'Storage')!;
    expect(storage.facts).toContainEqual([
      'Storage nas',
      'NAS (NFS): ISO images, Container templates, Backups',
    ]);
  });

  it('saves a SAN + local ZFS for scratch VMs, and a SAN + a second SAN', () => {
    const san = {
      storage: { primary: 'shared-block' as const, sharedBlockProtocol: 'fc' as const },
    };
    const scratch = withExtra(san, (c) => c.storage.extra.push(newExtraStorage(c, 'local-zfs')));
    expect(scratch.storage.extra[0]).toMatchObject({
      id: 'scratch-zfs',
      content: ['images', 'rootdir'],
    });
    expect(roundTrip(scratch).storage.extra).toEqual(scratch.storage.extra);

    const two = withExtra(san, (c) => {
      const e = newExtraStorage(c, 'shared-block');
      c.storage.extra.push({ ...changeBlockProtocol(e, 'nvme-tcp'), multipathPaths: 4 });
    });
    expect(two.storage.extra[0]).toMatchObject({
      id: 'san2',
      blockProtocol: 'nvme-tcp',
      multipathPaths: 4,
    });
    expect(roundTrip(two).storage.extra).toEqual(two.storage.extra);
    const storage = summaryFacts(two, planNetwork(two)).find((g) => g.title === 'Storage')!;
    expect(storage.facts).toContainEqual([
      'Storage san2',
      'SAN (NVMe/TCP, 4 paths): VM disks, Container disks',
    ]);
  });

  it('gives each new storage a free ID and flags taken ones', () => {
    const c = cleanConfig({ storage: { primary: 'shared-file' } });
    c.storage.extra.push(newExtraStorage(c, 'shared-file'));
    c.storage.extra.push(newExtraStorage(c, 'shared-file'));
    expect(c.storage.extra.map((e) => e.id)).toEqual(['nas', 'nas-2']);
    c.storage.extra[1]!.id = 'nas';
    expect(idProblem(c, 1)).toBe('duplicate');
    c.storage.extra[0]!.id = 'nas-vm';
    expect(idProblem(c, 0)).toBe('reserved');
    expect(ids(c)).toContain('storage.extra-id');
  });

  it('allows one Ceph per cluster, and none on a single server', () => {
    const ceph = cleanConfig({ storage: { primary: 'ceph' } });
    expect(kindBlocked(ceph, 'ceph')).toBe('oneCeph');
    const san = cleanConfig({ storage: { primary: 'shared-block' } });
    expect(kindBlocked(san, 'ceph')).toBeNull();
    san.storage.extra.push(newExtraStorage(san, 'ceph'));
    expect(kindBlocked(san, 'ceph', 0)).toBeNull();
    expect(kindBlocked(san, 'ceph')).toBe('oneCeph');
    expect(ids(san)).not.toContain('storage.extra-ceph');
    // Switching the main storage to Ceph leaves the extra one standing: a finding says so.
    san.storage.primary = 'ceph';
    expect(ids(san)).toContain('storage.extra-ceph');
    const single = cleanConfig({
      cluster: { deployment: 'standalone', nodeCount: 1 },
      storage: { primary: 'shared-file' },
    });
    expect(kindBlocked(single, 'ceph')).toBe('cephCluster');
  });

  it('keeps only content the new kind can hold', () => {
    const c = cleanConfig();
    c.storage.extra.push({ ...newExtraStorage(c, 'shared-file'), content: ['iso', 'images'] });
    expect(changeKind(c, 0, 'local-lvm')).toMatchObject({ id: 'scratch-lvm', content: ['images'] });
    c.storage.extra[0]!.content = ['iso'];
    expect(changeKind(c, 0, 'local-lvm').content).toEqual(['images', 'rootdir']);
    // An ID of the user's own stays.
    c.storage.extra[0]!.id = 'isos';
    expect(changeKind(c, 0, 'shared-block').id).toBe('isos');
    expect(changeBlockProtocol(newExtraStorage(c, 'shared-block'), 'sas').sanPortSpeed).toBe('12G');
  });
});
