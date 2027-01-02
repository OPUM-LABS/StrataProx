// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cephNumbers, osdTrends, slowAgain, usedTrend } from '../src/engine/cephNumbers.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { forecastLines } from '../src/engine/forecast.ts';
import { summarize, type DaySummary } from '../src/engine/readHistory.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { fakeCluster } from './clusterFixture.ts';

type Raw = { storage: Record<string, unknown> };
interface Told {
  /** Milliseconds and percent of each of the nine disks. */
  ms?: number[];
  used?: number[];
  states?: [string, number][];
  down?: number;
}
/** What `ceph … -f json` prints on a cluster of three servers with three disks each. */
function raw({ ms, used, states = [['active+clean', 129]], down }: Told = {}): Raw[] {
  const servers = structuredClone(fakeCluster()) as unknown as Raw[];
  for (const s of servers) {
    const tree = s.storage.cephOsdTree as {
      nodes: { id: number; type: string; status?: string }[];
    };
    for (const n of tree.nodes) if (n.type === 'osd') n.status = n.id === down ? 'down' : 'up';
    s.storage.cephStatus = {
      health: { status: 'HEALTH_OK' },
      pgmap: {
        pgs_by_state: states.map(([state_name, count]) => ({ state_name, count })),
        ...{ write_bytes_sec: 42e6, write_op_per_sec: 900, degraded_ratio: 0.02 },
      },
    };
    s.storage.cephPools = [
      { pool_name: '.mgr', size: 3, min_size: 2, pg_num: 1 },
      { pool_name: 'vmdata', size: 3, min_size: 2, pg_num: 128 },
    ];
    s.storage.cephDf = {
      stats: { total_bytes: 100, total_used_raw_bytes: 41 },
      pools: [
        { name: 'vmdata', stats: { stored: 2.34e12, percent_used: 0.43, max_avail: 3.1e12 } },
      ],
    };
    if (used)
      s.storage.cephOsdDf = {
        nodes: used.map((utilization, id) => ({ id, kb: 3750738264, utilization, pgs: 43 })),
      };
    if (ms)
      s.storage.cephOsdPerf = {
        osdstats: {
          osd_perf_infos: ms.map((x, id) => ({ id, perf_stats: { commit_latency_ms: x, apply_latency_ms: x } })), // prettier-ignore
        },
      };
  }
  return servers;
}
const FAST = [2, 3, 2, 3, 2, 2, 3, 2, 3];
const EVEN = [41, 42, 40, 41, 43, 41, 42, 40, 41];
const project = (told?: Told) => {
  const r = importCluster(raw(told) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const numbers = (told?: Told) => {
  const { config, servers = {} } = project(told);
  return cephNumbers(config, servers)!;
};

describe('Ceph in numbers', () => {
  it('has every disk and pool as Ceph tells it, and keeps it in the project file', () => {
    const p = project({ ms: FAST, used: EVEN });
    const read = parseProjectFile(serializeProject(p));
    if (!read.ok) throw new Error(read.errors.join());
    const c = cephNumbers(read.project.config, read.project.servers!)!;
    expect(c.osds).toHaveLength(9);
    expect(c.osds[4]).toEqual({
      ...{ id: 4, host: 'pve2', kind: 'nvme', sizeBytes: 3750738264 * 1024 },
      ...{ used: 0.43, pgs: 43, ms: 2, marks: [] },
    });
    // Ceph's own pool is nobody's business.
    expect(c.pools).toEqual([
      {
        ...{ name: 'vmdata', size: 3, minSize: 2, pgs: 128 },
        ...{ storedBytes: 2.34e12, used: 0.43, freeBytes: 3.1e12 },
      },
    ]);
    expect(c).toMatchObject({ used: 0.41, detailed: true, uneven: null, degraded: 0.02 });
    expect(c.data).toMatchObject({ state: 'good', parts: 129 });
    // What did not happen at that moment is not in Ceph's answer.
    expect(c.traffic).toEqual({ read: 0, written: 42e6, reads: 0, writes: 900, repaired: 0 });
  });

  it('marks what is wrong with a disk', () => {
    const c = numbers({
      ...{ ms: [2, 3, 2, 3, 240, 2, 3, 2, 3], used: [41, 42, 40, 41, 43, 88, 42, 40, 41], down: 7 },
    });
    expect(c.osds.filter((o) => o.marks.length > 0).map((o) => [o.id, o.marks])).toEqual([
      [4, ['slow']],
      [5, ['full']],
      [7, ['down']],
    ]);
    expect(c.osds[4]!.usual).toBe(3);
    // One that does not run has no speed.
    expect(c.osds[7]!.ms).toBeNull();
    expect(c.uneven).toEqual({ from: 0.4, to: 0.88 });
  });

  it('tells data that is being copied from data that cannot be reached', () => {
    const state = (...states: [string, number][]) => numbers({ states }).data!.state;
    expect(state(['active+clean', 100], ['active+clean+scrubbing+deep', 2])).toBe('good');
    expect(state(['active+clean', 90], ['active+undersized+degraded', 10])).toBe('works');
    expect(state(['active+remapped+backfilling', 3])).toBe('works');
    expect(state(['active+clean', 128], ['active+clean+inconsistent', 1])).toBe('bad');
    expect(state(['active+clean', 128], ['peering', 1])).toBe('bad');
  });

  it('never makes up what a release does not tell', () => {
    const c = numbers();
    expect(c.detailed).toBe(false);
    expect(c.osds[0]).toMatchObject({ used: null, pgs: null, ms: null, marks: [] });
    const { config, servers = {} } = project();
    for (const f of Object.values(servers)) delete f.cephCluster;
    expect(cephNumbers(config, servers)).toBeNull();
    // Other names, or nonsense in their place.
    const odd = raw({ ms: FAST });
    for (const s of odd)
      Object.assign(s.storage, { cephOsdDf: { nodes: [{ id: 0, utilization: 'x', kb: -1 }, null] }, cephOsdPerf: 'x', cephDf: [], cephStatus: 5 }); // prettier-ignore
    expect(importCluster(odd as never, createDefaultProject()).ok).toBe(true);
  });

  it('is read by the collector, which only asks', () => {
    for (const ask of ['osd df', 'osd perf', 'osd tree', 'osd pool ls detail'])
      expect(COLLECTOR_SCRIPT).toContain(`ceph_json ${ask})`);
  });
});

describe('Ceph over the nights', () => {
  const bundle = (told: Told) =>
    JSON.stringify({ strataprox: 'collector-bundle', version: 1, servers: raw(told), errors: [] });
  const night = (n: number, told: Told): DaySummary =>
    summarize(bundle(told), new Date(Date.UTC(2026, 11, n, 12)));
  const SLOW = FAST.map((x, i) => (i === 4 ? 180 : x));

  it('keeps little for each night, once for the whole cluster', () => {
    const d = night(1, { ms: SLOW, used: EVEN });
    expect(d.ceph).toMatchObject({ used: 41, slow: [4] });
    expect(d.ceph!.osds).toHaveLength(9);
    expect(d.ceph!.osds[4]).toEqual([4, 43, 180]);
    // A read from before has none, and that is no Ceph with nothing in it.
    expect('ceph' in night(1, {})).toBe(false);
  });

  it('warns of a disk that is slow again and again, not of one bad night', () => {
    const nights = (slow: number[]) =>
      [1, 2, 3, 4, 5, 6, 7].map((n) =>
        night(n, { ms: slow.includes(n) ? SLOW : FAST, used: EVEN }),
      );
    expect(slowAgain(nights([3]))).toEqual([]);
    expect(slowAgain(nights([1, 2, 3]))).toEqual([]);
    const bad = nights([3, 4, 6, 7]);
    expect(slowAgain(bad)).toEqual([{ id: 4, host: 'pve2', slow: 4, reads: 7 }]);
    expect(forecastLines(bad, 'en')).toMatchObject([
      { state: 'fail', help: 'osdSlow', text: 'Ceph: the disk osd.4 in pve2 was much slower than the others in 4 of the last 7 reads.' }, // prettier-ignore
    ]);
    expect(forecastLines(bad, 'de')[0]!.text).toContain('osd.4');
    const t = osdTrends(bad).get(4)!;
    expect([t.ms.length, t.used.at(-1)!.value, t.slow, t.reads]).toEqual([7, 43, 4, 7]);
    expect(usedTrend(bad)).toHaveLength(7);
    // Replaced meanwhile, or no longer read: nothing to warn of.
    const gone = { ...bad.at(-1)!, day: '2026-12-08', ceph: { ...bad.at(-1)!.ceph!, osds: [] } };
    expect(slowAgain([...bad, gone])).toEqual([]);
    const silent = { ...bad.at(-1)!, day: '2026-12-09' };
    delete silent.ceph;
    expect(slowAgain([...bad, silent])).toEqual([]);
  });
});
