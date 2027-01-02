// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { diffProjects } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { asksDataSsd, consumerPools, onOwnSsds } from '../src/engine/ssdWear.ts';
import { newExtraStorage, planStorages } from '../src/model/extraStorage.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const NOW = new Date('2026-12-20T12:00:00Z');
const make = (patch: (c: ProjectConfig) => void) => {
  const c = createDefaultConfig(NOW);
  patch(c);
  return c;
};
const zfs = (c: ProjectConfig) => {
  c.storage.primary = 'zfs-replication';
  c.storage.zfs.place = 'own';
};
const found = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);
const step = (c: ProjectConfig, id: string) =>
  generateChecklist(c, planNetwork(c), 'en').find((s) => s.id === id);

describe('wear of SSDs (v1.38)', () => {
  it('says nothing, good or bad, while the kind of SSD is not known', () => {
    const c = make(zfs);
    const e = JSON.stringify(evaluate(c));
    for (const id of ['storage.consumer-zfs', 'storage.consumer-boot']) expect(e).not.toContain(id);
    expect(step(c, 'storage.ssd-care')).toBeUndefined();
  });

  it('warns about ZFS on consumer SSDs and plans their care', () => {
    const c = make((x) => {
      zfs(x);
      x.storage.dataSsd = 'consumer';
    });
    expect(found(c, 'storage.consumer-zfs')?.severity).toBe('warning');
    expect(step(c, 'storage.ssd-care')?.commands).toContain('periodic-trim=enable vm-zfs');
    expect(step(c, 'operate.disk-health')?.commands).toContain('smartctl -A');
    const disks = billOfMaterials(c, planNetwork(c), 'en').find((l) => l.id === 'zfs');
    expect(disks?.item).toContain('consumer class');
  });

  it('warns about Ceph on consumer SSDs, not on hard disks', () => {
    const c = make((x) => {
      x.storage.primary = 'ceph';
      x.storage.dataSsd = 'consumer';
    });
    expect(found(c, 'ceph.consumer-ssd')?.severity).toBe('warning');
    c.storage.ceph.media = 'hdd';
    expect(asksDataSsd(c)).toBe(false);
    expect(found(c, 'ceph.consumer-ssd')).toBeUndefined();
  });

  it('counts the boot disks when the VMs are on them, else only recommends', () => {
    const c = make((x) => {
      zfs(x);
      x.storage.dataSsd = 'enterprise';
      x.storage.bootDisk = 'zfs-mirror';
      x.storage.bootSsd = 'consumer';
    });
    expect(found(c, 'storage.consumer-boot')?.severity).toBe('info');
    expect(found(c, 'storage.consumer-zfs')).toBeUndefined();
    c.storage.zfs.place = 'system';
    expect(found(c, 'storage.consumer-zfs')?.field).toBe('storage.bootSsd');
    expect(found(c, 'storage.consumer-boot')).toBeUndefined();
    expect(consumerPools(c)).toEqual(['rpool']);
  });

  it('asks for the class of every storage on SSDs in the servers', () => {
    const extra = (x: ProjectConfig) => {
      const nas = newExtraStorage(x, 'shared-file');
      x.storage.extra = [{ ...nas, id: 'scratch', kind: 'local-zfs' }];
    };
    const asked = (patch: (c: ProjectConfig) => void) => {
      const c = make(patch);
      return planStorages(c)
        .filter((p) => onOwnSsds(c, p))
        .map((p) => p.id);
    };
    expect(asked(zfs)).toEqual(['vm-zfs']);
    expect(asked((x) => (zfs(x), extra(x)))).toEqual(['vm-zfs', 'scratch']);
    expect(asked((x) => void (x.storage.primary = 'ceph'))).toEqual(['vm-pool']);
    expect(asked((x) => void (x.storage.primary = 'shared-block'))).toEqual([]);
    expect(asked((x) => ((x.storage.primary = 'shared-block'), extra(x)))).toEqual(['scratch']);
  });

  it('names LVM-thin only for a single server', () => {
    const c = make((x) => {
      zfs(x);
      x.storage.dataSsd = 'consumer';
    });
    expect(found(c, 'storage.consumer-zfs')?.detail).not.toContain('LVM-thin');
    c.cluster.deployment = 'standalone';
    expect(found(c, 'storage.consumer-zfs')?.detail).toContain('LVM-thin');
  });

  it('names new disks as work that is not planned, but not a kind that became known', () => {
    const unplanned = (from: 'consumer' | undefined) => {
      const a = make(zfs);
      a.storage.dataSsd = from;
      const b = structuredClone(a);
      b.storage.dataSsd = 'enterprise';
      return diffProjects(a, b).unplanned;
    };
    expect(unplanned('consumer')).toContain('ssdClass');
    expect(unplanned(undefined)).not.toContain('ssdClass');
  });
});
