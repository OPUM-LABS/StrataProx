// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withSecondLink } from '../src/engine/plugIn.ts';
import { withMaintenance, withSwitchCount } from '../src/model/switchEdit.ts';
import { withNewStorage } from '../src/model/storageEdit.ts';
import { withAbility } from '../src/model/switchEdit.ts';
import { moveNetwork, movePort, portCards } from '../src/engine/portPlan.ts';
import { describe, expect, it } from 'vitest';
import { diffProjects } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { FIX_IDS, fixableRules, fixesFor, type FixId } from '../src/engine/fixes.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig, type ProjectData } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const project = (config: ProjectConfig): ProjectData => ({ ...createDefaultProject(NOW), config });
const findingsOf = (p: ProjectData) =>
  evaluate(p.config, p.riskAcceptances, undefined, 'en', p.servers, p.guests).findings;
const solutions = (p: ProjectData, ruleId: string) => {
  const finding = findingsOf(p).find((f) => f.ruleId === ruleId);
  if (!finding) throw new Error(`${ruleId} is not found`);
  return fixesFor(p, finding);
};

/** A design with each problem, and the solutions it gets. */
/** The second port of the VMs' pair. */
const bondPort = (c: ProjectConfig) =>
  portCards(c).find((x) => x.networks.some((n) => n.role === 'vm'))!.ports[1]!.ref;

const CASES: Record<string, [(c: ProjectConfig) => void, FixId[]]> = {
  'cluster.pve-eol': [(c) => void (c.meta.pveVersion = 8), ['pve9']],
  'quorum.site-loss': [
    (c) => {
      c.cluster.nodeCount = 4;
      c.rooms.servers = ['a', 'a', 'b', 'b'];
    },
    ['qdevice'],
  ],
  'quorum.ha-single-node': [
    (c) => {
      c.cluster.deployment = 'standalone';
      c.cluster.nodeCount = 1;
      c.cluster.haRequired = true;
    },
    ['threeServers', 'haOff'],
  ],
  'quorum.two-node-no-qdevice': [
    (c) => {
      c.cluster.nodeCount = 2;
      c.storage.primary = 'zfs-replication';
    },
    ['qdevice', 'threeServers'],
  ],
  'quorum.even-no-qdevice': [(c) => void (c.cluster.nodeCount = 4), ['qdevice']],
  'quorum.qdevice-odd': [(c) => void (c.cluster.qdevice = 'available'), ['noQdevice']],
  'quorum.qdevice-room': [
    (c) => {
      c.cluster.nodeCount = 4;
      c.cluster.qdevice = 'available';
      c.rooms.qdevice = 'a';
    },
    ['qdeviceRoomC'],
  ],
  'quorum.qdevice-single-uplink': [
    (c) => {
      c.cluster.nodeCount = 4;
      c.cluster.qdevice = 'available';
      c.cluster.qdeviceDualUplink = false;
    },
    ['qdeviceBoth'],
  ],
  'compute.ram-fit': [(c) => ram(c, 128, 380), ['moreRam']],
  'compute.ha-headroom': [(c) => ram(c, 256, 480), ['moreRam']],
  'windows.kms-count': [
    (c) => {
      c.windows.vms = 2;
      c.windows.activation = 'kms';
    },
    ['adActivation'],
  ],
  'spof.single-nic': [oneNic, ['corosyncPorts']],
  'corosync.no-dedicated-link': [oneNic, ['corosyncPorts']],
  'network.port-layout': [
    (c) => void (c.network.portLayout = [{ ports: ['0.0'], roles: ['management'] }]),
    ['autoPorts'],
  ],
  'spof.single-uplink': [
    (c) => void (c.network.portLayout = movePort(c, bondPort(c), null) ?? []),
    ['autoPorts'],
  ],
  'network.switch-alone': [
    (c) => {
      const third = withSwitchCount(c, 3);
      const alone = withMaintenance(third, 'none');
      Object.assign(c, alone);
    },
    ['maintenanceHere'],
  ],
  'corosync.single-link': [oneNic, ['corosyncPorts']],
  'spof.single-switch': [
    (c) => void (c.network.switch.redundantSwitches = false),
    ['secondSwitch'],
  ],
  'network.oob-none': [(c) => void (c.network.oob.placement = 'none'), ['oobSwitch']],
  'network.oob-shared': [(c) => void (c.network.oob.placement = 'shared'), ['oobSwitch']],
  'network.collision': [
    (c) => {
      oneNic(c);
      c.network.nicGroups = [{ speed: '10G', count: 2 }];
      c.network.addressing.vlans.migration.id = null;
      c.network.addressing.vlans.corosync0.id = null;
    },
    ['freeVlans', 'shareNetworks'],
  ],
  'network.switch-loop': [
    (c) => {
      // Two that cannot act as one, without LACP: the second cable is a way round.
      c.network.switch = withAbility(c, 0, { with: null }).network.switch;
      Object.assign(c, withSecondLink(withSecondLink(c, [0, 1]), [0, 1]));
      c.network.switch = withAbility(c, 0, { lacp: false }).network.switch;
    },
    ['oneWay'],
  ],
  'network.pair-one-cable': [(c) => void (c.network.switch.pairCables = 1), ['pairCables']],
  'network.cable-too-long': [
    (c) => void (c.network.cables = { '1.0': { kind: 'dac', lengthM: 20 } }),
    ['fibre', 'rackLengths'],
  ],
  'storage.paths-one-bond': [
    (c) => {
      san(c);
      c.storage.sharedBlockProtocol = 'iscsi';
      c.storage.twoNetworks = true;
      c.storage.extra = withNewStorage(c, 'shared-file').storage.extra;
    },
    ['oneNetwork'],
  ],
  'network.switches-apart': [
    (c) => void (c.network = withAbility(c, 0, { with: null }).network),
    ['switchLink'],
  ],
  'network.vlan-mixed': [
    (c) => void (c.network = withAbility(c, 0, { vlan: false }).network),
    ['vlans'],
  ],
  'network.vm-cut-off': [
    (c) => {
      c.backup.solution = 'pbs';
      c.backup.pbsPlacement = 'vm';
    },
    ['fastManagement'],
  ],
  'network.storage-behind': [
    (c) => {
      ceph(c);
      // A plan from before the storage got the fastest ports by itself.
      delete c.network.storageFirst;
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G' },
        { count: 2, speed: '100G' },
      ];
    },
    ['fastStorage'],
  ],
  'corosync.busy-link': [
    (c) => {
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
      ];
      c.network.portLayout = moveNetwork(c, 'migration', '0.0') ?? [];
    },
    ['autoPorts'],
  ],
  'network.no-vlan': [
    (c) => {
      oneNic(c);
      c.network.switch.vlan8021q = false;
    },
    ['vlans'],
  ],
  'network.dedicated-storage-ports': [
    (c) => {
      c.network.nicGroups = [{ count: 2, speed: '10G' }];
      c.storage.dedicatedStorageNetwork = true;
    },
    ['storagePorts'],
  ],
  'network.slow-links': [
    (c) => {
      c.network.nicGroups = [{ count: 4, speed: '1G' }];
      c.storage.primary = 'shared-file';
    },
    ['storagePorts'],
  ],
  'network.lacp-unsupported': [(c) => void (c.network.switch.lacp8023ad = false), ['lacp']],
  'network.mlag-without-lacp': [(c) => void (c.network.switch.lacp8023ad = false), ['lacp']],
  'network.sdn-for-cluster': [(c) => void (c.network.stack = 'linux'), ['sdn']],
  'sdn.vlan-switch': [
    (c) => {
      c.network.stack = 'sdn';
      c.network.switch.vlan8021q = false;
    },
    ['vlans'],
  ],
  'network.vlan-aware-without-8021q': [
    (c) => {
      c.backup.features.vlanAwareBridges = true;
      c.network.switch.vlan8021q = false;
    },
    ['vlans'],
  ],
  'ceph.min-nodes': [
    (c) => {
      ceph(c);
      c.cluster.nodeCount = 2;
      c.cluster.qdevice = 'available';
    },
    ['threeServers', 'fourthServer', 'replication'],
  ],
  'ceph.network-speed': [
    (c) => {
      ceph(c);
      c.network.nicGroups = [{ count: 4, speed: '1G' }];
    },
    ['storagePorts'],
  ],
  'ceph.dedicated-network': [
    (c) => {
      ceph(c);
      c.storage.dedicatedStorageNetwork = false;
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
      ];
    },
    ['storagePorts', 'directStorage'],
  ],
  'network.switch-ports': [
    (c) => {
      ceph(c);
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '10G' },
      ];
      const groups = [
        { count: 24, speed: '1G' as const, name: '' },
        { count: 4, speed: '10G' as const, name: '' },
      ];
      c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
    },
    ['directStorage'],
  ],
  'ceph.replicas': [
    (c) => {
      ceph(c);
      c.storage.ceph.replicas = 2;
    },
    ['threeCopies'],
  ],
  'ceph.capacity': [
    (c) => {
      ceph(c);
      c.storage.ceph.plannedDataTb = 7;
    },
    ['moreOsds'],
  ],
  'ceph.osd-count': [
    (c) => {
      ceph(c);
      c.storage.ceph.osdsPerNode = 1;
    },
    ['moreOsds'],
  ],
  'ceph.media': [
    (c) => {
      ceph(c);
      c.storage.ceph.media = 'hdd';
    },
    ['ssdMedia'],
  ],
  'ceph.consumer-ssd': [
    (c) => {
      ceph(c);
      c.storage.dataSsd = 'consumer';
    },
    ['enterpriseSsd', 'replication'],
  ],
  'storage.zfs-hdd': [
    (c) => {
      zfs(c);
      c.storage.zfs.media = 'hdd';
    },
    ['ssdMedia'],
  ],
  'storage.consumer-zfs': [
    (c) => {
      zfs(c);
      c.storage.dataSsd = 'consumer';
    },
    ['enterpriseSsd'],
  ],
  'storage.consumer-boot': [(c) => void (c.storage.bootSsd = 'consumer'), ['enterpriseBoot']],
  'storage.zfs-hw-raid': [
    (c) => {
      zfs(c);
      c.storage.zfs.place = 'system';
      c.storage.bootDisk = 'hw-raid';
    },
    ['ownDisks', 'bootMirror'],
  ],
  'storage.local-ha': [
    (c) => {
      c.storage.primary = 'local';
      c.cluster.haRequired = true;
    },
    ['replication', 'haOff'],
  ],
  'storage.local-single': [
    (c) => {
      c.storage.primary = 'local';
      c.cluster.haRequired = false;
    },
    ['replication'],
  ],
  'storage.capacity': [
    (c) => {
      zfs(c);
      c.storage.plannedDataTb = 9;
    },
    ['moreDisks'],
  ],
  'storage.san-one-network': [
    (c) => {
      san(c);
      c.storage.sharedBlockProtocol = 'iscsi';
    },
    ['twoNetworks'],
  ],
  'storage.multipath': [
    (c) => {
      san(c);
      c.storage.multipathPaths = 1;
    },
    ['twoPaths'],
  ],
  'storage.metro-witness': [
    (c) => {
      metro(c);
      c.storage.sanMirror.witness = false;
    },
    ['witness'],
  ],
  'storage.metro-paths': [
    (c) => {
      metro(c);
      c.storage.multipathPaths = 1;
    },
    ['twoPaths'],
  ],
  'storage.nvme-speed': [
    (c) => {
      san(c);
      c.storage.sharedBlockProtocol = 'nvme-tcp';
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
      ];
    },
    ['fasterPorts', 'storagePorts'],
  ],
  'storage.roce-shared-link': [
    (c) => {
      san(c);
      c.storage.sharedBlockProtocol = 'nvme-roce';
      c.storage.dedicatedStorageNetwork = false;
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G', rdma: true },
      ];
    },
    ['storagePorts'],
  ],
  'storage.roce-rdma': [
    (c) => {
      san(c);
      c.storage.sharedBlockProtocol = 'nvme-roce';
      c.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 4, speed: '25G' },
      ];
    },
    ['rdma'],
  ],
  'storage.shared-single-uplink': [
    (c) => {
      c.storage.primary = 'shared-file';
      c.storage.sharedDualUplink = false;
    },
    ['storageBoth'],
  ],
  'spof.boot-disk': [(c) => void (c.storage.bootDisk = 'single'), ['bootMirror']],
  'mesh.routing-mode': [
    (c) => {
      ceph(c);
      c.storage.storageTopology = 'full-mesh';
      c.storage.meshMode = 'routed-simple';
    },
    ['frr'],
  ],
  'backup.none': [(c) => void (c.backup.solution = 'none'), ['pbs', 'otherBackup']],
  'backup.pbs-in-cluster': [(c) => void (c.backup.pbsPlacement = 'vm'), ['pbsOwn']],
  'backup.no-offsite': [(c) => void (c.backup.offsiteCopy = false), ['offsite']],
  'backup.offsite-building': [(c) => void (c.rooms.offsite = 'building'), ['offsiteOutside']],
  'backup.slow-line': [(c) => void (c.backup.dataTb = 12), ['fastManagement']],
  'backup.single-uplink': [(c) => void (c.backup.dualUplink = false), ['backupBoth']],
  'backup.short-retention': [
    (c) => void (c.backup.retention = { last: 3, daily: 7, weekly: 0, monthly: 0, yearly: 0 }),
    ['retention'],
  ],
  'spof.router-one-switch': [
    (c) => {
      c.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [] };
    },
    ['firewallBoth'],
  ],
  'storage.sites-ceph': [
    (c) => {
      c.rooms.servers = ['a', 'a', 'b'];
      c.rooms.switches = ['a', 'b'];
    },
    ['replication'],
  ],
  'backup.datastore-size': [
    (c) => {
      c.backup.dataTb = 10;
      c.backup.pbsDiskTb = 5;
    },
    ['datastore'],
  ],
  'backup.unencrypted': [(c) => void (c.backup.encrypt = false), ['encrypt']],
  'operations.no-alerts': [(c) => void (c.notifications.channel = 'none'), ['mail']],
  'operations.ceph-alerts': [
    (c) => {
      ceph(c);
      c.notifications.channel = 'gotify';
    },
    ['mail'],
  ],
  'operations.no-subscription': [
    (c) => {
      c.backup.repository = 'no-subscription';
      c.cluster.haRequired = true;
    },
    ['subscription'],
  ],
  'security.wide-sources': [
    (c) => void (c.security.adminSources = ['172.16.0.0/12']),
    ['adminNetwork'],
  ],
  'security.ssh-passwords': [(c) => void (c.security.sshKeysOnly = false), ['sshKeys']],
  'power.no-ups': [(c) => void (c.power.ups = 'none'), ['ups']],
  'power.short-runtime': [
    (c) => {
      c.power.ups = 'one';
      c.power.runtimeMin = 5;
    },
    ['battery'],
  ],
};
function ram(c: ProjectConfig, each: number, planned: number) {
  c.cluster.haRequired = true;
  Object.assign(c.cluster.compute, { ramPerNodeGb: each, plannedRamGb: planned });
}
function oneNic(c: ProjectConfig) {
  c.network.nicGroups = [{ count: 1, speed: '10G' }];
}
function ceph(c: ProjectConfig) {
  c.storage.primary = 'ceph';
}
function zfs(c: ProjectConfig) {
  c.storage.primary = 'zfs-replication';
  c.storage.zfs.place = 'own';
}
function san(c: ProjectConfig) {
  c.storage.primary = 'shared-block';
}
function metro(c: ProjectConfig) {
  san(c);
  c.cluster.nodeCount = 4;
  c.cluster.qdevice = 'available';
  c.rooms.servers = ['a', 'a', 'b', 'b'];
  c.storage.sanMirror = { mode: 'metro', vendor: 'other', witness: true };
}

describe('every finding with a solution', () => {
  // Several storages on one link need a storage of their own: tested on its own below.
  it('is tested here', () => {
    expect(
      [...Object.keys(CASES), 'storage.shared-storage-link', 'compute.load-list'].sort(),
    ).toEqual(fixableRules().sort());
    const seen = new Set(Object.values(CASES).flatMap(([, ids]) => ids));
    expect(FIX_IDS.filter((id) => !seen.has(id))).toEqual([
      'managementBoth',
      'pairSlower',
      'oneCable',
      'slowerPorts',
      'cablesBack',
      'countGuests',
      'switchSockets',
      'serverModules',
      'modulesAndOut',
    ]); // tests/networkHave.test.ts, tests/roundNineteen.test.ts, tests/smallerPoints.test.ts, tests/roundThirtyOne.test.ts
  });

  it.each(Object.entries(CASES))('%s is solved', (ruleId, [change, ids]) => {
    const c = cleanConfig();
    change(c);
    const p = project(c);
    const before = structuredClone(c);
    const fixes = solutions(p, ruleId);
    expect(fixes.map((f) => f.id)).toEqual(ids);
    expect(c).toEqual(before);
    const rank = { critical: 2, warning: 1, info: 0 };
    const was = findingsOf(p).find((f) => f.ruleId === ruleId)!;
    for (const f of fixes) {
      expect(ProjectConfigSchema.safeParse(f.config).success).toBe(true);
      const now = evaluate(f.config);
      const left = now.findings.find((x) => x.ruleId === ruleId);
      expect(left ? rank[left.severity] : -1).toBeLessThan(rank[was.severity]);
      expect(f.score.to).toBe(now.score);
      expect(f.added.every((x) => x.severity !== 'critical')).toBe(true);
      expect(f.asChange).toBe(false);
    }
  });

  it('gives the servers of both rooms a way to the QDevice', () => {
    const c = cleanConfig();
    c.cluster.nodeCount = 4;
    c.cluster.qdevice = 'available';
    c.cluster.qdeviceDualUplink = true;
    c.rooms.servers = ['a', 'a', 'b', 'b'];
    c.rooms.switches = ['a', 'b'];
    c.rooms.qdevice = 'c';
    const fix = solutions(project(c), 'quorum.site-loss').find((f) => f.id === 'managementBoth');
    expect(fix).toBeDefined();
    expect(evaluate(fix!.config).findings.map((f) => f.ruleId)).not.toContain('quorum.site-loss');
  });

  it('gives storages that share a link ports of their own', () => {
    const c = cleanConfig();
    ceph(c);
    c.storage.dedicatedStorageNetwork = false;
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    c.storage.extra = [
      {
        ...{ id: 'nas', kind: 'shared-file', fileProtocol: 'nfs', blockProtocol: 'iscsi' },
        ...{ sanPortSpeed: '32G', multipathPaths: 2, content: ['images'], room: 'a' },
        addresses: [],
      },
    ];
    const f = findingsOf(project(c)).find((x) => x.ruleId === 'storage.shared-storage-link');
    expect(f).toBeDefined();
    const [fix] = fixesFor(project(c), f!);
    expect(fix!.count).toEqual([0, 2]);
    // With that speed they share it well.
    expect(fix!.left).toBe('info');
  });
});

describe('what comes with a solution', () => {
  it('names the parts, the yearly cost and what else it solves', () => {
    const [fix] = solutions(createDefaultProject(NOW), 'ceph.dedicated-network');
    // The new ports are for Ceph, so it is faster as well.
    expect(fix!.solved.map((f) => f.ruleId)).toEqual(['ceph.network-speed']);
    expect(fix!.left).toBeNull();
    expect(fix!.buy[0]).toEqual({ count: 6, item: expect.stringMatching(/25 GbE/) as string });
    expect(fix!.score).toEqual({ from: 76, to: 84 });
    const [sub] = solutions(createDefaultProject(NOW), 'operations.no-subscription');
    expect(sub!.perYear.from).toBe(0);
    expect(sub!.perYear.to).toBeGreaterThan(0);
  });

  it('looks at the link Ceph really uses, not at the fastest port', () => {
    const c = cleanConfig();
    ceph(c);
    c.storage.ceph.media = 'nvme';
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ];
    const speed = (x: ProjectConfig) =>
      evaluate(x).findings.find((f) => f.ruleId === 'ceph.network-speed')?.severity;
    expect(speed(c)).toBe('warning');
    // Two more are for Ceph; in a plan from before they go to the VMs.
    const more = structuredClone(c);
    more.network.nicGroups.push({ count: 2, speed: '25G' });
    expect(speed(more)).toBeUndefined();
    delete more.network.storageFirst;
    expect(speed(more)).toBe('warning');
    const [fix] = solutions(project(c), 'ceph.network-speed');
    expect(fix!.id).toBe('fasterPorts');
    expect(speed(fix!.config)).toBeUndefined();
  });

  it('takes the smallest number that solves it without a new problem', () => {
    const c = cleanConfig();
    ram(c, 128, 380);
    const [fix] = solutions(project(c), 'compute.ram-fit');
    expect(fix!.added).toEqual([]);
    const [from, to] = fix!.count!;
    expect(from).toBe(128);
    expect(fix!.config.cluster.compute.ramPerNodeGb).toBe(to);
  });

  it('keeps what reaches further than the new retention', () => {
    const c = cleanConfig();
    c.backup.retention = { last: 3, daily: 20, weekly: 0, monthly: 0, yearly: 0 };
    const [fix] = solutions(project(c), 'backup.short-retention');
    expect(fix!.config.backup.retention).toMatchObject({ last: 3, daily: 20, weekly: 4 });
  });

  it('does not call another storage a solution for three servers with Ceph', () => {
    const p = createDefaultProject(NOW);
    expect(solutions(p, 'ceph.min-nodes').map((f) => f.id)).toEqual(['fourthServer']);
  });

  it('adds no ports where they were assigned by hand', () => {
    const p = createDefaultProject(NOW);
    p.config.network.portLayout = [{ ports: ['0.0'], roles: ['frontend', 'management'] }];
    expect(solutions(p, 'ceph.dedicated-network')).toEqual([]);
  });

  it('has a name in both languages', () => {
    for (const l of ['en', 'de'] as const) {
      const { titles, counted } = MESSAGES[l].health.fix;
      expect(Object.keys({ ...titles, ...counted }).sort()).toEqual([...FIX_IDS].sort());
    }
  });
});

describe('on a cluster that runs', () => {
  const imported = (() => {
    const raw = fakeCluster();
    const r = importCluster(raw as never, createDefaultProject(NOW));
    if (!r.ok) throw new Error('import');
    const servers = Object.fromEntries(raw.map((s, i) => [String(i + 1), factsOf(s as never)]));
    return { ...r.project, servers };
  })();

  it('offers only what is work StrataProx has steps for', () => {
    const all = findingsOf(imported).flatMap((f) => fixesFor(imported, f));
    expect(all.length).toBeGreaterThan(0);
    for (const f of all) {
      expect(f.asChange).toBe(true);
      const { items, unplanned } = diffProjects(imported.config, f.config);
      expect(items.length).toBeGreaterThan(0);
      expect(unplanned).toEqual([]);
    }
    // A mirror needs a new installation: no change can do that.
    expect(all.map((f) => f.id)).not.toContain('bootMirror');
    const consumer = structuredClone(imported);
    consumer.config.storage.dataSsd = 'consumer';
    expect(solutions(consumer, 'ceph.consumer-ssd').map((f) => f.id)).not.toContain(
      'enterpriseSsd',
    );
  });

  it('starts a change with it, or puts it into the open one', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    const s = () => store.getState();
    s().loadProject(imported);
    const [fix] = findingsOf(imported).flatMap((f) => fixesFor(imported, f));
    s().solve(fix!.config, 'Solve it');
    expect(s().change?.name).toBe('Solve it');
    expect(s().change?.before).toEqual(imported.config);
    expect(diffProjects(s().change!.before, s().config).items.length).toBeGreaterThan(0);
    // The open change keeps its name.
    s().solve(fix!.config, 'Another');
    expect(s().change?.name).toBe('Solve it');
    s().cancelChange();
    expect(s().config.storage).toEqual(imported.config.storage);
  });

  it('is a plain edit in a plan, which can be put back', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    const s = () => store.getState();
    const before = s().config;
    const [fix] = solutions(createDefaultProject(NOW), 'backup.no-offsite');
    s().solve(fix!.config, null);
    expect(s().change).toBeUndefined();
    expect(s().config.backup.offsiteCopy).toBe(true);
    s().solve(before, null);
    expect(s().config.backup).toEqual(before.backup);
  });
});
