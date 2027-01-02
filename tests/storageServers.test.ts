// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { storageCapacity } from '../src/engine/storageCapacity.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { newProject } from '../src/store/newProject.ts';
import { newExtraStorage, planStorages, storageNodes } from '../src/model/extraStorage.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

function cluster(): ProjectConfig {
  const { config } = newProject();
  config.cluster.deployment = 'cluster';
  config.cluster.nodeCount = 3;
  config.storage.primary = 'local';
  config.storage.local = { type: 'lvm-thin', place: 'own', sizeTb: 2 };
  config.storage.mainNodes = [1, 3];
  config.storage.extra = [{ ...newExtraStorage(config, 'local-dir'), id: 'files', nodes: [3] }];
  return config;
}

describe('a storage only some servers have', () => {
  it('counts only the servers that have it', () => {
    const config = cluster();
    expect(storageCapacity(config)!.usableTb).toBe(4);
    const parts = billOfMaterials(config, planNetwork(config));
    expect(parts.find((p) => p.id === 'local')!.count).toBe(2);
    expect(parts.find((p) => p.id === 'local-files')!.count).toBe(1);
  });

  it('means all servers when the list says nothing', () => {
    const config = cluster();
    config.storage.mainNodes = [1, 2, 3];
    expect(planStorages(config)[0]!.nodes).toBeUndefined();
    config.storage.mainNodes = [7];
    expect(storageNodes(config)).toEqual([1, 2, 3]);
  });

  it('is limited to its servers in the deployment plan', () => {
    const config = cluster();
    const steps = generateChecklist(config, planNetwork(config), 'en');
    const main = steps.find((s) => s.id === 'storage.local')!;
    expect(main.title).toBe('Create vm-lvm on pve1, pve3');
    expect(main.commands).toContain('\npvesm set vm-lvm --nodes pve1,pve3');
    expect(main.commands).not.toContain('every node');
    const extra = steps.find((s) => s.id === 'storage.extra.files')!;
    expect(extra.commands).toContain('pvesm set files --nodes pve3');
  });

  it('is lost only with a server that has it', () => {
    const config = cluster();
    const plan = planNetwork(config);
    const text = (node: number) =>
      simulateFailure(config, plan, { kind: 'server', node })
        .effects.map((e) => e.text)
        .join('\n');
    expect(text(3)).toContain('files');
    expect(text(1)).not.toContain('files');
  });

  it('says that moving it to other servers is not planned', () => {
    const after = cluster();
    after.storage.mainNodes = [1, 2];
    expect(diffStorage(cluster(), after).unplanned).toEqual(['storageServers']);
    expect(diffStorage(cluster(), cluster()).unplanned).toEqual([]);
  });
});

describe('one Corosync link', () => {
  it('shows no second link, and the check names it', () => {
    const config = cluster();
    const roles = () => planNetwork(config).assignments.map((a) => a.role);
    const gap = () => evaluate(config).findings.some((f) => f.ruleId === 'live.corosync-link');
    expect(roles()).toContain('corosync1');
    expect(gap()).toBe(false);
    config.network.oneCorosyncLink = true;
    expect(roles()).toContain('corosync0');
    expect(roles()).not.toContain('corosync1');
    expect(gap()).toBe(true);
  });
});

describe('checks on ports', () => {
  it('look at every server and name the ones they are about', () => {
    const config = cluster();
    config.network.nicGroups = [{ speed: '10G', count: 4 }];
    const find = () => evaluate(config).findings.find((f) => f.ruleId === 'spof.single-nic');
    expect(find()).toBeUndefined();
    config.network.nodePorts = { '2': { nicGroups: [{ speed: '10G', count: 1 }] } };
    expect(find()!.detail).toContain('This is about pve2.');
    const one = { nicGroups: [{ speed: '10G' as const, count: 1 }] };
    config.network.nodePorts = { '1': one, '2': one, '3': one };
    expect(find()!.detail).not.toContain('This is about');
  });
});
