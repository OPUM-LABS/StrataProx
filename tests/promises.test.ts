// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cephLoss, cephMonitors } from '../src/engine/cephCapacity.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf, installedRamGb } from '../src/engine/collector.ts';
import { openQuestions, withAnswer } from '../src/engine/confirm.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { haReadiness } from '../src/engine/haReadiness.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { stepOutcomes } from '../src/components/wizard/outcomes.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { derive } from '../src/model/derive.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { withFreeServers } from '../src/model/serverOrder.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster, fakeServer, SERVERS, type Raw } from './clusterFixture.ts';

/** What StrataProx promises has to hold: the words, the checks and the simulation agree. */

const NOW = new Date('2026-12-23T12:00:00Z');
const sample = (id: string, change: (c: ProjectConfig) => void = () => {}) => {
  const c = SAMPLES.find((s) => s.id === id)!.build(NOW).config;
  change(c);
  return c;
};
const findings = (c: ProjectConfig) => evaluate(c).findings;
const finding = (c: ProjectConfig, id: string) => findings(c).find((f) => f.ruleId === id);
const passed = (c: ProjectConfig, id: string) => evaluate(c).passed.some((p) => p.id === id);
const chips = (c: ProjectConfig) => stepOutcomes(c, planNetwork(c), MESSAGES.en);
const room = (c: ProjectConfig, site: 0 | 1) =>
  simulateFailure(c, planNetwork(c), { kind: 'site', site });

describe('RAM read from a server', () => {
  it('is the RAM built in, whatever modules make it up', () => {
    const sizes = [8, 16, 32, 48, 64, 80, 96, 128, 192, 256, 384, 448, 512, 576, 768, 896, 1024, 1152, 1280, 1536, 2048, 2304, 3072]; // prettier-ignore
    for (const gb of sizes)
      for (const share of [0.98, 0.984, 0.99])
        expect(installedRamGb(Math.round(gb * share * 10) / 10), `${gb} × ${share}`).toBe(gb);
  });
});

describe('two rooms', () => {
  const ceph = (servers: ('a' | 'b')[]) =>
    sample('ceph-3-node', (c) => {
      c.cluster.nodeCount = servers.length;
      c.cluster.qdevice = 'available';
      Object.assign(c.rooms, { servers, switches: ['a', 'b'], qdevice: 'c' });
    });

  it('Ceph across both stops for part of the data, whichever fails', () => {
    // 3 copies on 3 + 3 servers: 10 of 20 ways leave one copy or none, one of them none.
    expect(cephLoss(6, 3, 3, 2)).toEqual({ stopped: 0.5, gone: 0.05 });
    expect(cephLoss(3, 1, 3, 2)).toEqual({ stopped: 0, gone: 0 });
    expect(cephLoss(4, 1, 2, 2).stopped).toBe(0.5);
    for (const servers of [
      ['a', 'a', 'b', 'b'],
      ['a', 'a', 'b', 'b', 'a', 'b'],
    ] as ('a' | 'b')[][])
      // prettier-ignore
      for (const site of [0, 1] as const) expect(room(ceph(servers), site).verdict).toBe('outage');
  });

  it('are only promised with a switch in each, and a QDevice that reaches both', () => {
    const metro = (change: (c: ProjectConfig) => void) => sample('metro-4-node', change);
    expect(
      passed(
        metro(() => {}),
        'quorum.site-loss',
      ),
    ).toBe(true);
    const switches = metro((c) => (c.rooms.switches = ['a', 'a']));
    expect(finding(switches, 'quorum.site-loss')?.detail).toMatch(/Both switches stand in room A/);
    expect(room(switches, 0).verdict).toBe('outage');
    const witness = metro((c) =>
      Object.assign(c.cluster, { qdeviceDualUplink: false, qdeviceUplink: 'a' }),
    );
    expect(finding(witness, 'quorum.site-loss')?.detail).toMatch(/hangs on one switch only/);
    expect(room(witness, 0).verdict).toBe('outage');
    expect(room(witness, 1).verdict).not.toBe('outage');
  });

  it('say when the guests do not fit into one of them', () => {
    const full = sample('metro-4-node', (c) => (c.cluster.compute.plannedRamGb = 1300));
    expect(finding(full, 'compute.room-headroom')?.severity).toBe('warning');
    expect(room(full, 1).verdict).toBe('outage');
    expect(finding(sample('metro-4-node'), 'compute.room-headroom')).toBeUndefined();
  });

  it('agree with the simulation for every sample and split', () => {
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      if (c.cluster.deployment !== 'cluster') continue;
      for (const qdevice of ['none', 'available'] as const)
        for (const switches of [
          ['a', 'a'],
          ['a', 'b'],
        ] as const) {
          const x = structuredClone(c);
          x.cluster.qdevice = qdevice;
          const n = x.cluster.nodeCount;
          x.rooms.servers = Array.from({ length: n }, (_, i) => (i < n / 2 ? 'a' : 'b'));
          x.rooms.switches = [...switches];
          x.rooms.qdevice = 'c';
          if (!passed(x, 'quorum.site-loss')) continue;
          for (const site of [0, 1] as const) {
            const text = room(x, site).effects.map((e) => e.text).join(' '); // prettier-ignore
            expect(text, `${s.id} ${qdevice} ${switches}`).not.toMatch(
              /loses quorum|and each other/,
            );
          }
        }
    }
  });
});

describe('how many servers may fail', () => {
  it('counts Ceph and replicas, not only the majority', () => {
    const five = (id: string) => sample(id, (c) => (c.cluster.nodeCount = 5));
    expect(derive(five('ceph-3-node'))).toMatchObject({ toleratedNodeFailures: 2, survives: 1 });
    expect(derive(five('zfs-3-node')).survives).toBe(1);
    expect(derive(five('nas-3-node')).survives).toBe(2);
    const two = sample('ceph-3-node', (c) => (c.storage.ceph.replicas = 2));
    expect(derive(two).survives).toBe(0);
    expect(chips(two).servers[0]).toMatchObject({ tone: 'warn' });
    // With two copies a disk is enough to stop part of the data.
    for (const kind of ['server', 'disk'] as const)
      expect(simulateFailure(two, planNetwork(two), { kind, node: 1 }).verdict).toBe('outage');
  });

  it('does not call it running on when its guests stay down', () => {
    const off = sample('nas-3-node', (c) => (c.cluster.haRequired = false));
    const down = simulateFailure(off, planNetwork(off), { kind: 'server', node: 1 });
    expect(down.verdict).toBe('outage');
  });
});

describe('the short verdicts of the design', () => {
  it('are green only where the simulation and the checks agree', () => {
    for (const s of SAMPLES) {
      const base = s.build(NOW).config;
      for (const nics of [
        null,
        [
          { count: 1, speed: '10G' as const },
          { count: 2, speed: '1G' as const },
        ],
      ]) {
        // prettier-ignore
        const c = structuredClone(base);
        if (nics && s.id !== 'mesh-3-node') c.network.nicGroups = nics;
        const plan = planNetwork(c);
        const good = chips(c).switches.some((o) => o.text === MESSAGES.en.wizard.guide.outcome.switchRedundant); // prettier-ignore
        const fine = [0, 1].every(
          (index) => simulateFailure(c, plan, { kind: 'switch', index }).verdict !== 'outage',
        );
        if (good) expect(fine, s.id).toBe(true);
      }
    }
    const local = sample('nas-3-node', (c) => (c.storage.primary = 'local'));
    expect(chips(local).ha[0]!.tone).toBe('warn');
    const pair = sample('homelab-2-node', (c) => (c.cluster.qdevice = 'none'));
    expect(chips(pair).ha[0]!.tone).toBe('warn');
    const remote = sample('ceph-3-node', (c) => {
      c.backup.offsiteCopy = false;
      c.backup.pbsPlacement = 'remote';
    });
    expect(chips(remote).backup.every((o) => o.tone === 'good')).toBe(true);
  });
});

describe('a cluster that was read', () => {
  const zfs = (replication: string | null | undefined) => (s: Raw) => {
    s.storage.storageCfg = 'zfspool: local-zfs\n\tpool rpool/data\n\tcontent images,rootdir\n';
    s.storage.pveStorage = [{ storage: 'local-zfs', type: 'zfspool', content: 'images,rootdir' }];
    if (replication !== undefined) s.cluster.replication = replication;
  };
  const read = (change: (s: Raw) => void) => {
    const r = importCluster(fakeCluster(change), createDefaultProject());
    if (!r.ok) throw new Error('not imported');
    return r.project;
  };
  const verdict = (c: ProjectConfig) => haReadiness(c, derive(c), evaluate(c)).status;

  it('is not called ready for HA when nothing is replicated', () => {
    const none = read(zfs('')).config;
    expect(none.storage.primary).toBe('zfs-replication');
    expect(none.storage.zfs.replicated).toBe(false);
    expect(finding(none, 'storage.local-ha')?.severity).toBe('critical');
    expect(verdict(none)).toBe('blocked');
    expect(simulateFailure(none, planNetwork(none), { kind: 'server', node: 1 }).verdict).toBe(
      'outage',
    );
    const jobs = read(zfs('local: 100-0\n\ttarget pve2\n')).config;
    expect(jobs.storage.zfs.replicated).toBe(true);
    expect(finding(jobs, 'storage.local-ha')).toBeUndefined();
  });

  it('asks when the file does not tell', () => {
    const old = read(zfs(undefined)).config;
    expect(openQuestions(old)).toContain('replication');
    expect(passed(old, 'storage.local-ha')).toBe(false);
    const text = simulateFailure(old, planNetwork(old), { kind: 'server', node: 1 }).effects;
    expect(text.map((e) => e.text).join()).toMatch(/is not known/);
    expect(finding(withAnswer(old, 'replication', 'no'), 'storage.local-ha')).toBeDefined();
    expect(finding(withAnswer(old, 'replication', 'yes'), 'storage.local-ha')).toBeUndefined();
  });

  it('names pools with too few copies, and too few monitors', () => {
    const check = (change: (s: Raw) => void) => {
      const p = read(change);
      return evaluate(p.config, {}, undefined, 'en', p.servers, p.guests);
    };
    const pool = (size: number, min_size: number) => (s: Raw) =>
      void (s.storage.cephPools = [{ pool_name: '.mgr', size: 3 }, { pool_name: 'vmdata', size, min_size }]); // prettier-ignore
    const at = (e: ReturnType<typeof check>, id: string) =>
      e.findings.find((f) => f.ruleId === id)?.severity;
    expect(at(check(pool(1, 1)), 'live.ceph-copies')).toBe('critical');
    expect(check(pool(1, 1)).passed.some((p) => p.id === 'ceph.replicas')).toBe(false);
    expect(at(check(pool(3, 1)), 'live.ceph-copies')).toBe('warning');
    expect(at(check(pool(3, 2)), 'live.ceph-copies')).toBeUndefined();

    const one = (s: Raw) => void (s.storage.cephStatus.quorum_names = ['pve2']);
    expect(at(check(one), 'live.ceph-monitors')).toBe('warning');
    const { config } = read(one);
    expect(cephMonitors(config)).toEqual([2]);
    const down = (node: number) =>
      simulateFailure(config, planNetwork(config), { kind: 'server', node }).verdict;
    expect(down(2)).toBe('outage');
    expect(down(1)).not.toBe('outage');
  });

  it('reads the jobs of the replication, without those switched off', () => {
    const facts = (text: string) => {
      const raw = fakeServer(SERVERS[0]!);
      raw.cluster.replication = text;
      return factsOf(raw).replication;
    };
    expect(
      facts('local: 100-0\n\ttarget pve2\n\nlocal: 101-0\n\ttarget pve3\n\tdisable 1\n'),
    ).toEqual([{ guest: 100, target: 'pve2' }]);
    expect(factsOf(fakeServer(SERVERS[0]!)).replication).toBeUndefined();
  });

  it('gives a new server no address another one has, in any network', () => {
    const c = sample('ceph-3-node');
    c.network.addressing.own = { '1': { corosync0: '10.10.20.14' } };
    c.cluster.nodeCount = 4;
    expect(finding(c, 'network.subnets')?.detail).toMatch(/pve1 and pve4 have the same address/i);
    expect(finding(withFreeServers(c, 3), 'network.subnets')).toBeUndefined();
  });
});
