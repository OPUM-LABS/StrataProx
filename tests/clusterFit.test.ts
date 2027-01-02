// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { nextGuestId } from '../src/engine/guestList.ts';
import {
  clusterFit,
  fitCell,
  freeCell,
  freeStart,
  guestIdsOf,
  type FitCluster,
  type FitFinding,
} from '../src/engine/clusterFit.ts';
import { isCompared, parseFitChange, type FitLink } from '../src/lib/customerFit.ts';
import { nothingIn } from '../src/lib/emptyProject.ts';
import { untouched } from '../src/lib/untouched.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { withFreeStart } from '../src/model/freeStart.ts';
import { pbsJobId, pbsLevels, pbsPath, pbsToken } from '../src/model/pbsNamespace.ts';
import { PbsNamespaceSchema, VmIdRangeSchema, type ProjectConfig } from '../src/model/schema.ts';
import { isUnanswered, namedProject } from '../src/store/newProject.ts';

const design = (edit?: (c: ProjectConfig) => void) => {
  const c = createDefaultConfig();
  c.backup.solution = 'pbs';
  c.backup.pbsAddress = '10.20.30.40';
  edit?.(c);
  return c;
};
const cluster = (id: string, config: ProjectConfig, guestIds: number[] = []): FitCluster => ({
  ...{ id, name: id.toUpperCase(), config, guestIds },
});
const free = (others: FitCluster[]) => freeStart(others, createDefaultConfig());
/** One that has nothing in common with `a`, apart from the backup server. */
const apart = (a: FitCluster, edit?: (c: ProjectConfig) => void) => {
  const c = withFreeStart(design(), free([a]));
  c.backup.pbsAddress = '10.20.30.40';
  edit?.(c);
  return c;
};
const kinds = (list: FitFinding[]) => list.map((f) => f.kind);
const get = (list: FitFinding[], kind: string) => list.find((f) => f.kind === kind);

describe('clusters of one customer', () => {
  const a = cluster('a', design(), [100, 101, 102]);

  it('are compared from two on', () => {
    expect(clusterFit([], 'lan')).toEqual([]);
    expect(clusterFit([a], 'lan')).toEqual([]);
  });

  it('that began with the same values meet everywhere, depending on how they are connected', () => {
    const b = cluster('b', design(), [101, 102, 200]);
    const of = (link: FitLink | null) => kinds(clusterFit([a, b], link));
    // Until somebody says how, only what never depends on it.
    expect(of(null)).toEqual(['host', 'cluster', 'vmid']);
    expect(of('none')).toEqual(['host', 'cluster', 'vmid']);
    expect(of('line')).toContain('network');
    expect(of('line')).not.toContain('address');
    expect(of('lan')).toEqual(expect.arrayContaining(['address', 'backup']));
    expect(get(clusterFit([a, b], 'lan'), 'address')!.severity).toBe('critical');
    expect(get(clusterFit([a, b], 'lan'), 'vmid')!.items.map((i) => i.what)).toEqual(['101', '102']); // prettier-ignore
  });

  it('need a namespace each in one datastore', () => {
    const at = (space: string, ids: number[], link: FitLink = 'line') =>
      clusterFit(
        [a, cluster('b', apart(a, (c) => { if (space) c.backup.pbsNamespace = space; }), ids)], // prettier-ignore
        link,
      );
    expect(get(at('', [101, 1000]), 'backup')).toMatchObject({ severity: 'critical', ids: 1 });
    // Without a common number nothing is mixed yet.
    expect(get(at('', [1000]), 'backup')).toMatchObject({ severity: 'warning', ids: 0 });
    // The first one still prunes everything.
    expect(kinds(at('north', [101]))).toContain('backupRoot');
    expect(kinds(at('north', [101]))).not.toContain('backup');
    expect(get(at('north', [101]), 'backupRoot')!.items[0]!.in).toEqual([{ project: 'a' }]);
    // Not connected, the same address is another server.
    expect(kinds(at('', [101], 'none'))).toEqual(['vmid']);
  });

  it('say which VLANs carry different networks on the same switches', () => {
    const b = cluster('b', apart(a, (c) => (c.network.addressing.vlans.corosync1.id = a.config.network.addressing.vlans.corosync1.id))); // prettier-ignore
    const vlan = get(clusterFit([a, b], 'lan'), 'vlan')!;
    expect(vlan.items.map((i) => i.what)).toEqual([
      String(a.config.network.addressing.vlans.corosync1.id),
    ]);
    expect(kinds(clusterFit([a, b], 'line'))).not.toContain('vlan');
  });

  it('keep an accepted finding only as long as it says the same', () => {
    const print = (ids: number[]) =>
      get(clusterFit([a, cluster('b', apart(a), ids)], 'line'), 'vmid')!.print;
    expect(print([101, 500])).toBe(print([101, 600]));
    expect(print([101])).not.toBe(print([101, 102]));
  });

  it('are ticked at first for a customer, and not among the own ones', () => {
    expect(isCompared(undefined, '0123456789ab', 'x')).toBe(true);
    expect(isCompared(undefined, 'own', 'x')).toBe(false);
    expect(isCompared({ projects: { x: true } }, 'own', 'x')).toBe(true);
    expect(parseFitChange({ link: 'line', more: 1 })).toEqual({ link: 'line' });
  });

  it('count planned guests and those on the servers once', () => {
    const p = { guests: [{ id: 101 }, { id: 100 }, { id: 9, draft: true }], servers: { 1: { guests: { list: [{ id: 101 }, { id: 300 }] } } } }; // prettier-ignore
    expect(guestIdsOf(p as never)).toEqual([100, 101, 300]);
  });
});

describe('a further cluster', () => {
  const a = cluster('a', design(), [100]);
  const b = cluster('b', apart(a), [1005]);

  it('begins with what the others do not use', () => {
    for (const others of [[a], [a, b]]) {
      const c = cluster('c', withFreeStart(createDefaultConfig(), free(others)));
      expect(clusterFit([...others.slice(-1), c], 'lan')).toEqual([]);
      expect(kinds(clusterFit([...others, c], 'lan')).filter((k) => !k.startsWith('backup'))).toEqual([]); // prettier-ignore
    }
    expect(free([a, b]).vmIds).toEqual({ from: 2000, to: 2999 });
    expect(free([a]).net).not.toBe(free([a, b]).net);
  });

  it('is still a new project that nobody answered', () => {
    const answers = { name: 'North', purpose: 'production', servers: 'planned' } as const;
    const p = namedProject(answers, new Date('2026-12-28T10:00:00Z'), free([a]));
    expect(p.config.cluster.vmIds).toEqual({ from: 1000, to: 1999 });
    expect(untouched(p.config)).toBe(true);
    expect(isUnanswered(p)).toBe(true);
    p.config.cluster.nodeCount += 1;
    expect(untouched(p.config)).toBe(false);
    expect(nothingIn(p)).toBe(false);
  });

  it('is shown beside the others', () => {
    const fresh = createDefaultConfig();
    expect(fitCell(a, 'vmid')).toBe('100');
    expect(freeCell(free([a, b]), [a, b], fresh, 'vmid')).toBe('2000–2999');
    expect(freeCell(free([a, b]), [a, b], fresh, 'night')).toMatch(/^\d\d:\d\d$/);
  });

  it('gives its guests numbers of its own range', () => {
    const range = { from: 2000, to: 2002 };
    expect(nextGuestId([100], 'linux', range)).toBe(2000);
    expect(nextGuestId([2000, 2001], 'linux', range)).toBe(2002);
    for (const bad of [
      { from: 99, to: 200 },
      { from: 300, to: 200 },
    ])
      expect(VmIdRangeSchema.safeParse(bad).success).toBe(false);
  });
});

describe('the namespace of a cluster', () => {
  it('names its token, its jobs and its rights; without one all stay as they were', () => {
    const one = design();
    expect([pbsToken(one), pbsJobId(one, 'keep'), pbsPath(one), pbsLevels(one)]).toEqual([
      'pve@pbs!cluster',
      'keep',
      '/datastore/store1',
      [],
    ]);
    const c = design((d) => (d.backup.pbsNamespace = 'sites/north'));
    expect([pbsToken(c), pbsJobId(c, 'verify'), pbsPath(c)]).toEqual([
      'pve@pbs!sites-north',
      'verify-sites-north',
      '/datastore/store1/sites/north',
    ]);
    for (const bad of ['a//b', '/a', 'a b', '-a', "a'b"])
      expect(PbsNamespaceSchema.safeParse(bad).success, bad).toBe(false);
  });

  it('comes to a running cluster as one step that leaves the old backups', () => {
    const before = design();
    const change = (target: ProjectConfig, from = before) =>
      buildChangePlan(target, { name: 't', startedAt: '2026-12-28T10:00:00Z', before: from })
        .change;
    const target = design((c) => (c.backup.pbsNamespace = 'north'));
    const steps = change(target);
    expect(steps.map((s) => s.id)).toEqual(['change.setting.pbsNamespace']);
    const { commands } = steps[0]!;
    expect(commands).toContain('/admin/datastore/store1/namespace --name north');
    expect(commands).toContain('pvesm set pbs1 --namespace north');
    expect(commands).not.toMatch(/generate-token|pvesm remove|pvesm add|prune/);
    expect(change(before, target)[0]!.commands).toContain('pvesm set pbs1 --delete namespace');
  });
});
