// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cephRelease } from '../src/engine/cephCapacity.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { newProject } from '../src/store/newProject.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const sample = (id: string, change: (c: ProjectConfig) => void = () => {}) => {
  const c = SAMPLES.find((s) => s.id === id)!.build(NOW).config;
  change(c);
  return c;
};
const VERSIONS = {
  squid: 'ceph version 19.2.3 (0123abc) squid (stable)',
  tentacle: 'ceph version 20.2.1 (0123abc) tentacle (stable)',
};
const cluster = (of: (i: number) => string | undefined) =>
  fakeCluster((s: Raw, i) => {
    const v = of(i);
    if (v) s.storage.cephVersion = v;
  });
const imported = (of: (i: number) => string | undefined) => {
  const r = importCluster(cluster(of), newProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const setup = (c: ProjectConfig) =>
  renderSetupScript(c, planNetwork(c), allNodes(c)[0]!, 'en').code;
const commands = (plan: ReturnType<typeof buildChangePlan>) =>
  [...plan.before, ...plan.change, ...plan.after].map((s) => s.commands ?? '').join('\n');

describe('the Ceph release', () => {
  it('is Tentacle for a new cluster on Proxmox VE 9 and Squid on 8, the same everywhere', () => {
    for (const [version, release] of [
      [9, 'tentacle'],
      [8, 'squid'],
    ] as const) {
      const c = sample('ceph-3-node', (x) => {
        x.meta.pveVersion = version;
        x.backup.repository = 'no-subscription';
      });
      expect(cephRelease(c)).toBe(release);
      const other = release === 'squid' ? 'tentacle' : 'squid';
      const list = generateChecklist(c)
        .map((s) => s.commands ?? '')
        .join('\n');
      for (const text of [setup(c), list]) {
        expect(text).toContain(`debian/ceph-${release}`);
        expect(text).not.toContain(`ceph-${other}`);
      }
      expect(list).toContain(`pveceph install --version ${release} `);
    }
  });

  it('is left alone by the setup script where Ceph is installed', () => {
    const c = sample('ceph-3-node', (x) => (x.backup.repository = 'no-subscription'));
    expect(setup(c)).toMatch(
      /if ! dpkg -s ceph-mon >\/dev\/null 2>&1; then\nput_file \/etc\/apt\/sources\.list\.d\/ceph\.sources/,
    );
  });

  it('is read from the servers; the oldest one counts, and without an answer Squid', () => {
    expect(factsOf(cluster(() => VERSIONS.tentacle)[0]!).cephMajor).toBe(20);
    expect(cephRelease(imported(() => VERSIONS.tentacle).config)).toBe('tentacle');
    expect(cephRelease(imported((i) => VERSIONS[i === 1 ? 'squid' : 'tentacle']).config)).toBe(
      'squid',
    );
    expect(cephRelease(imported(() => undefined).config)).toBe('squid');
  });

  it('follows a later read, also in an open change, and a new server gets the same', () => {
    const s = createProjectStore(undefined);
    s.getState().loadProject(imported(() => undefined));
    s.getState().startChange('A fourth server');
    s.getState().updateCluster({ nodeCount: 4 });
    cluster(() => VERSIONS.tentacle).forEach((raw, i) =>
      s.getState().storeServer(i + 1, factsOf(raw)),
    );
    const { config, change, servers } = s.getState();
    expect([cephRelease(config), cephRelease(change!.before)]).toEqual(['tentacle', 'tentacle']);
    const text = commands(buildChangePlan(config, change!, 'en', servers));
    expect(text).toContain('pveceph install --version tentacle ');
    expect(text).toContain('ceph versions   # must say tentacle');
  });

  it('stays through the upgrade from Proxmox VE 8 to 9', () => {
    const s = createProjectStore(undefined);
    s.getState().loadProject({
      ...newProject(),
      config: sample('ceph-3-node', (c) => {
        c.meta.pveVersion = 8;
        c.meta.running = true;
      }),
    });
    s.getState().startChange('Proxmox VE 9');
    s.getState().updateMeta({ pveVersion: 9 });
    expect(cephRelease(s.getState().config)).toBe('squid');
    s.getState().finishChange('before');
    expect(cephRelease(s.getState().config)).toBe('squid');
  });
});
