// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { planStorages, storageDetails } from '../src/model/extraStorage.ts';
import { ArrayDisksSchema, ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import {
  withArrayDisks,
  withKind,
  withMain,
  withNewStorage,
  withoutStorage,
} from '../src/model/storageEdit.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const NOTE = '12 × 8 TB, RAID 6, 1 spare';

/** A NAS for new VMs, and a SAN beside it. */
function design(): ProjectConfig {
  let c = createDefaultConfig();
  c.cluster.nodeCount = 3;
  c.storage.primary = 'shared-file';
  c = withNewStorage(c, 'shared-block');
  return c;
}
const ids = (c: ProjectConfig) => planStorages(c).map((p) => p.id);
const noted = (c: ProjectConfig) =>
  Object.fromEntries(planStorages(c).map((p) => [p.id, storageDetails(c, p).arrayDisks]));

describe('the disks in a NAS or SAN', () => {
  it('are noted for the right one, and taken away again', () => {
    const c = design();
    const [nas, san] = ids(c) as [string, string];
    const both = withArrayDisks(withArrayDisks(c, nas, NOTE), san, '24 × 3.84 TB');
    expect(noted(both)).toEqual({ [nas]: NOTE, [san]: '24 × 3.84 TB' });
    expect(ProjectConfigSchema.parse(both)).toEqual(both);
    expect(withArrayDisks(withArrayDisks(both, nas, ''), san, '')).toEqual(c);
    // A design from before a change may not have it.
    expect(withArrayDisks(c, 'elsewhere', NOTE)).toBe(c);
  });

  it('go along when new VMs go to the other storage, and with a storage that goes', () => {
    const c = design();
    const [nas, san] = ids(c) as [string, string];
    const both = withArrayDisks(withArrayDisks(c, nas, NOTE), san, '24 × 3.84 TB');
    const turned = withMain(both, 0);
    expect(planStorages(turned)[0]!.id).toBe(san);
    expect(noted(turned)).toEqual({ [nas]: NOTE, [san]: '24 × 3.84 TB' });
    expect(noted(withoutStorage(both, planStorages(both)[0]!))).toEqual({ [san]: '24 × 3.84 TB' });
    // Only the NAS had some: the SAN in its place must not get them.
    const one = withMain(withArrayDisks(c, nas, NOTE), 0);
    expect(noted(one)).toEqual({ [nas]: NOTE, [san]: '' });
    // Another kind of storage has other disks.
    const local = withKind(both, planStorages(both)[1]!, 'local-zfs');
    expect(JSON.stringify(local.storage.extra)).not.toContain('24 × 3.84');
  });

  it('stand in the order list and in the documents, and change no step', () => {
    const c = design();
    const [nas] = ids(c) as [string];
    const with_ = withArrayDisks(c, nas, NOTE);
    const items = billOfMaterials(with_, planNetwork(with_), 'en').map((l) => l.item);
    expect(items.some((x) => x.startsWith('NAS') && x.includes(NOTE))).toBe(true);
    const report = JSON.stringify(
      buildReport(
        {
          config: { ...with_, report: { ...with_.report, level: 'design' } },
          ...{ riskAcceptances: {}, checklistState: {}, servers: {} },
        },
        { locale: 'en', now: new Date('2026-12-27T12:00:00Z') },
      ),
    );
    expect(report).toContain(`Disks in ${nas}`);
    expect(buildDeploymentPlan(with_, planNetwork(with_)).cluster).toEqual(
      buildDeploymentPlan(c, planNetwork(c)).cluster,
    );
  });

  it('are no change of a cluster that runs', () => {
    const store = createProjectStore();
    const s = store.getState;
    const project = createDefaultProject();
    const config = { ...design(), meta: { ...project.config.meta, running: true } };
    s().loadProject({ ...project, config });
    const [nas] = ids(s().config) as [string];
    // Another type is one: it is asked about first.
    s().changeStorages((c) => withKind(c, planStorages(c)[0]!, 'ceph'));
    expect(s().held).toBeTruthy();
    s().loadProject({ ...project, config });
    s().changeStorages((c) => withArrayDisks(c, nas, NOTE), true);
    expect(noted(s().config)[nas]).toBe(NOTE);
    expect(s().held || s().change || s().asRuns).toBeFalsy();
  });

  it('cannot break a table', () => {
    expect(ArrayDisksSchema.safeParse(' 12 × 8 TB ').data).toBe('12 × 8 TB');
    for (const bad of ['a | b', 'a\nb', 'x'.repeat(81)])
      expect(ArrayDisksSchema.safeParse(bad).success).toBe(false);
  });
});
