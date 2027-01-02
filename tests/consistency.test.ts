// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { derive } from '../src/model/derive.ts';
import {
  canAddExtra,
  kindBlocked,
  newExtraStorage,
  planStorages,
} from '../src/model/extraStorage.ts';
import {
  CEPH_MEDIA,
  EXTRA_KINDS,
  METRO_VENDORS,
  NIC_SPEEDS,
  ProjectConfigSchema,
  SAN_PROTOCOLS,
  SDN_ZONE_TYPES,
  type ProjectConfig,
} from '../src/model/schema.ts';
import { diffProjects } from '../src/engine/changePlan.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { storageNetwork, switchCount } from '../src/engine/switchFailure.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';

/**
 * Random but valid configurations, compared across the parts of the app that judge the same
 * plan: what the simulation shows, the rules must warn about, and so on. The generator is
 * seeded, so a failure names a configuration that comes back on the next run.
 */
const NOW = new Date('2026-12-19T10:00:00Z');
/** Many plans per test: past vitest's 5 s default on a shared CI runner. */
// 13 seconds here; a build on GitHub with all tests at once takes five times as long.
const SLOW = { timeout: 240_000 };
const COUNT = Number(process.env.CONFIGS ?? 300);

function random(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    pick: <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]!,
    chance: (p: number) => next() < p,
    int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)),
  };
}

function randomConfig(seed: number): ProjectConfig {
  const { pick, chance, int } = random(seed * 7919 + 13);
  const c = createDefaultConfig(NOW);
  const n = pick([1, 2, 2, 3, 3, 4, 5, 6, 8, 12]);
  Object.assign(c.cluster, {
    nodeCount: n,
    deployment: n === 1 ? 'standalone' : 'cluster',
    haRequired: n > 1 && chance(0.7),
    qdevice: n > 1 && chance(0.4) ? 'available' : 'none',
    qdeviceDualUplink: chance(0.6),
  });
  c.meta.pveVersion = pick([8, 9] as const);
  c.network.nicGroups = Array.from({ length: int(1, 3) }, () => ({
    count: int(1, 4),
    speed: pick(NIC_SPEEDS),
    ...(chance(0.3) && { rdma: true }),
  }));
  Object.assign(c.network.switch, {
    vlan8021q: chance(0.8),
    lacp8023ad: chance(0.7),
    redundantSwitches: chance(0.7),
  });
  c.network.stack = pick(['linux', 'sdn'] as const);
  c.network.sdn.zoneType = pick(SDN_ZONE_TYPES);
  c.network.oob.placement = pick(['separate', 'shared', 'none'] as const);
  c.network.jumboFramesStorage = chance(0.5);
  const s = c.storage;
  Object.assign(s, {
    primary: pick(['zfs-replication', 'ceph', 'ceph', 'shared-block', 'shared-file']),
    sharedBlockProtocol: pick(SAN_PROTOCOLS),
    sanMirror: {
      mode: pick(['single', 'single', 'metro']),
      vendor: pick(METRO_VENDORS),
      witness: chance(0.6),
    },
    multipathPaths: int(1, 4),
    sharedFileProtocol: pick(['nfs', 'smb']),
    bootDisk: pick(['single', 'zfs-mirror', 'hw-raid']),
    dedicatedStorageNetwork: chance(0.5),
    sharedDualUplink: chance(0.6),
    storageTopology: pick(['switched', 'switched', 'full-mesh']),
    meshMode: pick(['frr-openfabric', 'frr-ospf', 'routed-simple', 'broadcast-bond']),
  });
  Object.assign(s.ceph, {
    osdsPerNode: int(1, 8),
    media: pick(CEPH_MEDIA),
    replicas: pick([2, 3]),
  });
  s.zfs.place = pick(['own', 'system'] as const);
  if (chance(0.35))
    for (let i = int(1, 3); i > 0 && canAddExtra(c); i--) {
      const kind = pick(EXTRA_KINDS);
      if (!kindBlocked(c, kind)) s.extra.push(newExtraStorage(c, kind));
    }
  Object.assign(c.backup, {
    solution: pick(['none', 'pbs', 'pbs', 'veeam', 'pbs+veeam', 'other']),
    pbsPlacement: pick(['dedicated', 'vm', 'remote']),
    offsiteCopy: chance(0.6),
    dualUplink: chance(0.6),
    encrypt: chance(0.7),
    repository: pick(['enterprise', 'no-subscription']),
    features: {
      gpuPassthrough: chance(0.5),
      nestedVirt: chance(0.5),
      vlanAwareBridges: chance(0.5),
    },
  });
  c.security.admins = chance(0.6) ? ['alice', 'bob'] : [];
  Object.assign(c.security, {
    sshKeysOnly: chance(0.5),
    syslogServer: chance(0.4) ? pick(['10.10.10.8', '10.10.10.9']) : '',
    certificate: pick(['self-signed', 'acme', 'custom']),
    osdEncryption: chance(0.4),
  });
  c.notifications.channel = pick(['smtp', 'gotify', 'webhook', 'none'] as const);
  Object.assign(c.monitoring, {
    system: pick(['none', 'influxdb', 'graphite', 'agent']),
    server: pick(['', '10.10.10.40', '10.10.10.41']),
  });
  Object.assign(c.power, {
    ups: pick(['none', 'one', 'two']),
    connection: pick(['network', 'usb']),
    serverWatts: pick([0, 450]),
  });
  Object.assign(c.migration, { source: pick(['none', 'vmware', 'hyperv']), vsan: chance(0.3) });
  if (chance(0.5))
    Object.assign(c.rooms, {
      servers: Array.from({ length: n }, () => pick(['a', 'b'])),
      switches: [pick(['a', 'b']), pick(['a', 'b'])],
      storage: pick(['a', 'b']),
      backup: pick(['a', 'b']),
      qdevice: pick(['a', 'b', 'c']),
    });
  return ProjectConfigSchema.parse(c);
}

const each = (check: (c: ProjectConfig, id: number) => string[], count = COUNT) => {
  const found: string[] = [];
  for (let id = 1; id <= count; id++)
    found.push(...check(randomConfig(id), id).map((x) => `#${id}: ${x}`));
  return found;
};

describe('the parts of the app agree on random configurations', () => {
  it('warns about the network when a switch failure is an outage', SLOW, () => {
    expect(
      each((c) => {
        const plan = planNetwork(c);
        const outage = Array.from({ length: switchCount(c) }, (_, index) =>
          simulateFailure(c, plan, { kind: 'switch', index }),
        ).find((r) => r.verdict === 'outage');
        if (!outage || (switchCount(c) < 2 && !derive(c).isCluster)) return [];
        const told = evaluate(c, {}).findings.some((f) =>
          [
            'spof.single-nic',
            'spof.single-switch',
            'spof.single-uplink',
            'storage.shared-single-uplink',
          ].includes(f.ruleId),
        );
        return told ? [] : [outage.effects[0]!.text];
      }),
    ).toEqual([]);
  });

  it('calls the storage network dedicated only when it has its own ports', () => {
    expect(
      each((c) => {
        const plan = planNetwork(c);
        const facts = summaryFacts(c, plan).flatMap((g) => g.facts);
        const value = facts.find(([label]) => label === 'Storage network')?.[1];
        const { shared } = storageNetwork(c, plan);
        const rules = evaluate(c, {}).findings.map((f) => f.ruleId);
        return [
          ...(value === 'Dedicated' && shared ? [`“Dedicated”, but on ${shared}`] : []),
          ...(!shared && rules.includes('ceph.dedicated-network') ? ['warned without cause'] : []),
        ];
      }),
    ).toEqual([]);
  });

  it('puts RoCE on RDMA ports whenever a server has some besides the Corosync port', () => {
    expect(
      each((c) => {
        const roce = planStorages(c).some(
          (p) => p.kind === 'shared-block' && p.blockProtocol === 'nvme-roce',
        );
        if (!roce) return [];
        const plan = planNetwork(c);
        const { links } = storageNetwork(c, plan);
        const rdma = (name: string) =>
          plan.links.find((l) => l.name === name)?.members.every((m) => m.rdma) ?? false;
        const spare = plan.links.some((l) => !l.purposes.includes('corosync') && rdma(l.name));
        const used = plan.assignments.find((a) => a.role === 'storage')?.link;
        return spare && used && !rdma(used) ? [`${used} of ${links.join(', ')}`] : [];
      }),
    ).toEqual([]);
  });

  it('draws no box over another or outside its room', SLOW, () => {
    expect(
      each((c) => {
        const topo = buildTopology(c, planNetwork(c), 'en');
        const boxes = topo.boxes.filter((b) => b.h > 4);
        const found = boxes.filter((b) => b.w < 40).map((b) => `${b.id} is ${b.w} wide`);
        boxes.forEach((a, i) =>
          boxes.slice(i + 1).forEach((b) => {
            if (
              a.x < b.x + b.w - 1 &&
              b.x < a.x + a.w - 1 &&
              a.y < b.y + b.h - 1 &&
              b.y < a.y + a.h - 1
            )
              found.push(`${a.id} over ${b.id}`);
          }),
        );
        // Machines in rooms A and B stand inside their area.
        const areas = topo.rooms.filter((r) => r.id === 'room-a' || r.id === 'room-b');
        if (areas.length === 2)
          for (const b of [
            ...boxes.filter((x) => /^switch|^qdevice$|^veeam$/.test(x.id)),
            ...topo.nodes,
          ])
            if (
              b.y > areas[0]!.y &&
              !areas.some((r) => b.x >= r.x - 1 && b.x + b.w <= r.x + r.w + 1)
            )
              found.push(`a box at ${Math.round(b.x)} crosses the line between the rooms`);
        return found;
      }),
    ).toEqual([]);
  });

  it('notices every setting that changes the steps or files', SLOW, () => {
    // What the servers are told to do, without the checks and routines that follow from it.
    const work = (c: ProjectConfig) => {
      const p = buildDeploymentPlan(c, planNetwork(c));
      return JSON.stringify(
        [p.perNode[0]!, p.cluster]
          .flat()
          .map((s) => [s.id, s.commands, s.files.map((f) => f.code)]),
      );
    };
    expect(
      each(
        (before, id) => {
          const other = randomConfig(id + COUNT);
          const found: string[] = [];
          const unchanged = work(before);
          for (const section of [
            'cluster',
            'network',
            'storage',
            'backup',
            'security',
            'notifications',
            'monitoring',
            'power',
          ] as const)
            for (const key of Object.keys(before[section])) {
              // Sizes of servers and clusters have tests of their own.
              if (['nodeCount', 'deployment'].includes(key)) continue;
              const value = (other[section] as Record<string, unknown>)[key];
              // The same value makes the same plan.
              if (isDeepStrictEqual(value, (before[section] as Record<string, unknown>)[key]))
                continue;
              const after = structuredClone(before);
              (after[section] as Record<string, unknown>)[key] = structuredClone(value);
              if (!ProjectConfigSchema.safeParse(after).success || unchanged === work(after))
                continue;
              const { items, unplanned } = diffProjects(before, after);
              if (items.length + unplanned.length === 0) found.push(`${section}.${key}`);
            }
          // Dozens of plans per configuration: fewer of them will do.
          return found;
        },
        Math.ceil(COUNT / 4),
      ),
    ).toEqual([]);
  });
});
