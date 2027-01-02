// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { openItems, subscriptionOpen } from '../src/engine/openItems.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { untouched } from '../src/lib/untouched.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { followsCount } from '../src/model/suggested.ts';
import { isEmptyProject, namedProject, newProject } from '../src/store/newProject.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** What someone sees who opens StrataProx for the first time. */

const fresh = (purpose: 'production' | 'homelab' = 'production') => {
  const s = createProjectStore(undefined);
  s.getState().loadProject(namedProject({ name: 'Lab', purpose, servers: 'planned' }));
  return s;
};
type Store = ReturnType<typeof fresh>;
const count = (s: Store, n: number) =>
  s
    .getState()
    .updateCluster(
      n === 1 ? { deployment: 'standalone' } : { deployment: 'cluster', nodeCount: n },
    );
const design = (s: Store) => {
  const { cluster, storage, network } = s.getState().config;
  return [storage.primary, cluster.haRequired, cluster.qdevice, network.stack];
};

describe('the suggestions of a new design', () => {
  it('follow the number of servers and pass the health check', () => {
    for (const purpose of ['production', 'homelab'] as const) {
      const s = fresh(purpose);
      const expected = {
        1: ['zfs-replication', false, 'none', 'linux'],
        2: ['zfs-replication', true, 'available', 'sdn'],
        3: ['ceph', true, 'none', 'sdn'],
        5: ['ceph', true, 'none', 'sdn'],
      };
      for (const n of [1, 2, 3, 5, 2, 1, 3] as const) {
        count(s, n);
        expect(design(s), `${purpose} ${n}`).toEqual(expected[n]);
        const { config } = s.getState();
        expect(followsCount(config)).toBe(true);
        expect(evaluate(config).counts.critical, `${purpose} ${n}`).toBe(0);
      }
    }
  });

  it('leave alone what somebody chose', () => {
    const s = fresh();
    s.getState().updateStorage({ primary: 'shared-file' });
    s.getState().updateNetwork({ stack: 'linux' });
    count(s, 2);
    expect(design(s)).toEqual(['shared-file', true, 'available', 'linux']);
    expect(followsCount(s.getState().config)).toBe(false);
    const ceph = fresh();
    ceph.getState().updateCeph({ osdsPerNode: 6 });
    count(ceph, 2);
    expect(design(ceph)[0]).toBe('ceph');
  });

  it('leave a running cluster and a change alone', () => {
    const s = fresh();
    const { config } = s.getState();
    s.setState({ config: { ...config, meta: { ...config.meta, running: true } } });
    count(s, 2);
    expect(design(s)).toEqual(['ceph', true, 'none', 'sdn']);
    const built = fresh();
    built.getState().startChange('One server less');
    count(built, 2);
    expect(design(built)).toEqual(['ceph', true, 'none', 'sdn']);
  });
});

describe('the subscription', () => {
  it('is asked for production until there is an answer, and none is one', () => {
    const s = fresh();
    const open = () => {
      const { config } = s.getState();
      const item = openItems(config, evaluate(config).findings, 0).find(
        (i) => i.kind === 'missing' && i.id === 'subscription',
      );
      // The section stands in “Cluster & Compute”.
      if (item) expect(item.step).toBe('cluster');
      return item !== undefined;
    };
    expect(open()).toBe(true);
    s.getState().confirmDesign('subscription');
    expect(s.getState().config.backup.repository).toBe('no-subscription');
    expect(open()).toBe(false);
    expect(subscriptionOpen(fresh('homelab').getState().config)).toBe(false);
    const paid = fresh();
    paid.getState().updateBackup({ repository: 'enterprise' });
    expect(subscriptionOpen(paid.getState().config)).toBe(false);
  });
});

it('a design nobody has touched gets no score', () => {
  expect(untouched(newProject().config)).toBe(true);
  expect(isEmptyProject(newProject())).toBe(true);
  const s = fresh();
  expect(untouched(s.getState().config)).toBe(true);
  count(s, 2);
  // Within the same millisecond it could still count as untouched.
  const { config } = s.getState();
  const later = new Date(Date.parse(config.meta.createdAt) + 50).toISOString();
  expect(untouched({ ...config, meta: { ...config.meta, updatedAt: later } })).toBe(false);
});

it('Ceph on one server stands under Storage, where it was chosen', () => {
  const s = fresh();
  count(s, 1);
  s.getState().updateStorage({ primary: 'ceph' });
  const f = evaluate(s.getState().config).findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
  expect([f.step, f.field]).toEqual(['storage', 'storage.primary']);
});

describe('a finished sample', () => {
  it('is rated from the start, and has the name it has in the list', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(new Date('2026-12-23T10:00:00Z'));
      expect(untouched(config), s.id).toBe(false);
      expect(config.meta.name).toBe(MESSAGES.en.app.samples.items[s.id]!.title);
    }
    expect(untouched(createDefaultConfig())).toBe(true);
  });
});
