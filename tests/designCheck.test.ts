// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { checkSummary, weightOf } from '../src/components/output/checkSummary.ts';
import { healthLines } from '../src/engine/changeChecks.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { checkPeers, verifyServers } from '../src/engine/verifyServers.ts';
import { runningState } from '../src/lib/operation.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { newProject } from '../src/store/newProject.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

/** “Check against the design” on a cluster that was built without StrataProx. */

const READ = '2026-12-23T11:00:00Z';
const NOW = Date.parse('2026-12-23T12:00:00Z');
const storage = (id: string, type: string) => ({ storage: id, type, active: 1, enabled: 1 });
/** What the fixture leaves out: storages, links, time and disks that are up. */
const whole = (s: Raw) => {
  s.collectedAt = READ;
  s.checks.corosync = 'nodeid:          2:	connected';
  s.checks.storageStatus = [
    storage('local', 'dir'),
    storage('ceph_vms', 'rbd'),
    storage('NAS_iso', 'nfs'),
    storage('backup1', 'pbs'),
  ];
  for (const n of s.storage.cephOsdTree.nodes)
    if (n.type === 'osd') Object.assign(n, { status: 'up', reweight: 1 });
};
type Change = (s: Raw, i: number) => void;
const project = (change: Change = () => {}) => {
  const r = importCluster(
    fakeCluster((s, i) => {
      whole(s);
      change(s, i);
    }),
    newProject(),
  );
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const design = project().config;
const read = (change: Change = () => {}) =>
  Object.fromEntries(
    fakeCluster((s, i) => {
      whole(s);
      change(s, i);
    }).map((s, i) => {
      const f = factsOf(s);
      f.live.timeSynced = true;
      f.live.pings = checkPeers(design, planNetwork(design)).map((p) => ({
        target: p.split(':')[0]!,
        mtu: Number(p.split(':')[1] ?? 1500),
        ok: true,
      }));
      return [String(i + 1), f];
    }),
  ) as Record<string, ServerFacts>;
const check = (servers: Record<string, ServerFacts>, config: ProjectConfig = design) =>
  checkSummary(verifyServers(config, planNetwork(config), servers), NOW);
const differs = (servers: Record<string, ServerFacts>, config?: ProjectConfig) =>
  check(servers, config).differs.map((l) => [l.hosts.join(), l.text].filter(Boolean).join(': '));
const edit = (change: (f: ServerFacts, i: number) => void, on = [1, 2, 3]) => {
  const servers = read();
  for (const i of on) change(servers[String(i)]!, i);
  return servers;
};
const port = (f: ServerFacts, name: string) => f.live.ifaces.find((x) => x.name === name)!;

describe('an imported cluster beside its own design', () => {
  it('differs in nothing, whatever its interfaces are called', () => {
    const sum = check(read());
    expect([sum.differs, sum.unknown]).toEqual([[], []]);
    expect(sum.fits).toBe(true);
    const lines = verifyServers(design, planNetwork(design), read()).servers[0]!.lines;
    expect(lines.map((l) => l.text)).toContain(
      'Management, Corosync link1: 192.168.10.11/24 on vmbr1',
    );
  });

  it('notices another port, another VLAN, another prefix and a missing bridge', () => {
    const swapped = edit(
      (f) => {
        port(f, 'eno1').master = '';
        port(f, 'ens1f0').master = 'vmbr1';
      },
      [2],
    );
    expect(differs(swapped)).toContain(
      'pve2: Management, Corosync link1: vmbr1 runs over ens1f0, planned over eno1',
    );
    const vlan = edit((f) => (port(f, 'bond0.30').name = 'bond0.31'), [1]);
    expect(differs(vlan)).toEqual([
      'pve1: Storage, Ceph public, Migration: bond0.31 is in VLAN 31, planned 30',
    ]);
    const prefix = edit((f) => (port(f, 'eno2').addrs = ['192.168.20.13/25']), [3]);
    expect(differs(prefix)).toEqual([
      'pve3: Corosync link0: eno2 has 192.168.20.13/25, planned 192.168.20.13/24',
    ]);
    const bridge = edit(
      (f) => {
        f.live.ifaces = f.live.ifaces.filter((x) => x.name !== 'vmbr0');
      },
      [1],
    );
    expect(differs(bridge)).toContain('pve1: There is no bridge vmbr0 for the guests');
  });

  it('compares the version, the hardware, the boot disks and the storages', () => {
    const servers = edit(
      (f) => {
        f.pveVersion = '8.4.1';
        f.memGib = 125;
        f.cpu!.coresPerSocket = 8;
        f.bootDisk = 'zfs-mirror';
        f.repository = 'no-subscription';
        f.live.storageStatus = f.live.storageStatus!.filter((s) => s.id !== 'NAS_iso');
        f.live.storageStatus.find((s) => s.id === 'ceph_vms')!.active = false;
      },
      [2],
    );
    servers['1']!.cephCluster!.osds.find((o) => o.host === 'pve2')!.up = false;
    // What does not work comes first, what is simply other than planned last.
    expect(differs(servers)).toEqual([
      'pve2: Storage ceph_vms is not available',
      'pve2: Storage NAS_iso is not set up',
      'pve2: 2 Ceph disks in use, planned 3',
      'pve2: Proxmox VE 8.4.1, planned 9',
      expect.stringMatching(/^pve2: Boot disks: .+, planned /),
      'pve2: Repository: planned pve-enterprise, the server pve-no-subscription',
      'pve2: 16 CPU cores, planned 32',
      'pve2: 128 GB RAM, planned 256 GB',
    ]);
  });

  it('more cores and faster ports are no fault; much more RAM is a note, as the papers name it', () => {
    const servers = edit((f) => {
      f.memGib = 503;
      f.cpu!.coresPerSocket = 32;
      for (const n of f.nics) if (n.name === 'eno1') n.speedMbps = 10000;
    });
    const lines = check(servers).differs;
    expect(lines.map((l) => [l.take, weightOf(l)])).toEqual([['hardware', 'note']]);
    expect(lines[0]!.text).toContain('more than the');
  });

  it('says what it does not compare', () => {
    expect(verifyServers(design, planNetwork(design), read()).notCompared).toEqual(
      expect.arrayContaining(['bondMode', 'firewall']),
    );
  });
});

describe('the result', () => {
  it('is green only when everything could be checked', () => {
    const noPings = check(edit((f) => (f.live.pings = null)));
    expect(noPings.differs).toEqual([]);
    expect(noPings.fits).toBe(false);
    // The same thing on three servers is one line.
    expect(noPings.unknown.map((l) => l.hosts)).toEqual([['pve1', 'pve2', 'pve3']]);
    const missing = read();
    delete missing['3'];
    expect(check(missing)).toMatchObject({ fits: false, unread: ['pve3'] });
    const noStorages = check(edit((f) => (f.live.storageStatus = []), [1]));
    expect(noStorages.differs).toEqual([]);
    expect(noStorages.fits).toBe(false);
  });

  it('is not green once the oldest read is more than a day old', () => {
    const servers = edit((f) => (f.collectedAt = '2026-12-21T11:00:00Z'), [2]);
    expect(check(servers)).toMatchObject({ differs: [], unknown: [], old: true, fits: false });
  });

  it('a known failure counts, whatever another server did not tell', () => {
    const links = edit((f, i) => (f.live.corosyncDown = i === 3 ? null : 1));
    // Both ends of one broken link report it.
    expect(differs(links)).toEqual(['1 Corosync link is not connected']);
    expect(healthLines(design, links, 'en').filter((l) => l.state === 'fail')).toHaveLength(1);
    const quorum = edit((f, i) => (f.live.quorate = i === 1 ? false : null));
    expect(differs(quorum)).toEqual(['The cluster has no quorum']);
  });

  it('takes the worst answer about Ceph', () => {
    const servers = edit((f) => (f.live.cephHealth = 'HEALTH_ERR'), [2]);
    expect(differs(servers)).toEqual(['Ceph: HEALTH_ERR']);
    expect(healthLines(design, servers, 'en').some((l) => l.text.includes('HEALTH_ERR'))).toBe(
      true,
    );
  });

  it('names who is offline, also when the design has fewer servers than the cluster', () => {
    const off = edit((f) => (f.live.online = ['pve1', 'pve2']));
    expect(differs(off)).toEqual(['Not online: pve3']);
    const smaller = structuredClone(design);
    smaller.cluster.nodeCount = 2;
    expect(differs(read(), smaller).join()).not.toMatch(/online/);
  });
});

describe('taking a value over into the design', () => {
  const store = (servers: Record<string, ServerFacts>) => {
    const s = createProjectStore(undefined);
    s.getState().loadProject({ ...project(), servers });
    return s;
  };
  const takeAll = (s: ReturnType<typeof store>) => {
    const { config, servers, takeFromServers } = s.getState();
    takeFromServers(
      check(servers, config).differs.flatMap((l) =>
        l.take ? l.nodes.map((node) => ({ node, what: l.take! })) : [],
      ),
    );
  };

  it('solves the difference and is no edit to carry out', () => {
    const s = store(
      edit((f) => {
        f.memGib = 125;
        f.repository = 'no-subscription';
        f.bootDisk = 'zfs-mirror';
      }),
    );
    takeAll(s);
    const { config, asRuns, servers } = s.getState();
    expect(config.cluster.compute.ramPerNodeGb).toBe(128);
    expect(config.backup.repository).toBe('no-subscription');
    expect(config.storage.bootDisk).toBe('zfs-mirror');
    expect(asRuns).toBeUndefined();
    expect(check(servers, config).differs).toEqual([]);
  });

  it('is not offered for the version while the servers differ, nor done during a change', () => {
    const mixed = edit((f) => (f.pveVersion = '8.4.1'), [2]);
    expect(check(mixed).differs.map((l) => l.take)).toEqual([undefined]);
    const s = store(edit((f) => (f.memGib = 125)));
    s.getState().startChange('More servers');
    takeAll(s);
    expect(s.getState().config.cluster.compute.ramPerNodeGb).toBe(256);
  });

  it('during a change the servers are compared with the cluster as it runs', () => {
    const s = store(read());
    s.getState().startChange('A fourth server');
    s.getState().updateCluster({ nodeCount: 4 });
    const now = runningState(s.getState());
    expect(differs(s.getState().servers)).toEqual([]);
    expect(check(now.servers, now.config).fits).toBe(true);
    expect(check(s.getState().servers, s.getState().config).fits).toBe(false);
  });
});
