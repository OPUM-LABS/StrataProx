// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { subnetProblems } from '../src/engine/addressPlan.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { fibreChannel, portsForPaths } from '../src/engine/cables.ts';
import { formatTb } from '../src/engine/cephCapacity.ts';
import { computeSizing, formatShare } from '../src/engine/computeSizing.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { csvLine } from '../src/lib/csv.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string, change: (c: ProjectConfig) => void = () => {}) => {
  const c = SAMPLES.find((s) => s.id === id)!.build(new Date('2026-12-23T12:00:00Z')).config;
  change(c);
  return c;
};
const problems = (c: ProjectConfig) => subnetProblems(c, planNetwork(c));
const rules = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);

describe('networks', () => {
  it('a maintenance network that is too small says how many ports get no address', () => {
    expect(problems(sample('ceph-3-node'))).toEqual([]);
    const small = sample('ceph-3-node', (c) => (c.network.oob.subnet = '10.10.99.0/28'));
    small.cluster.nodeCount = 5;
    expect(problems(small)).toEqual([{ code: 'oobDontFit', subnet: '10.10.99.0/28', ports: 1 }]);
    expect(rules(small)).toContain('network.subnets');
  });

  it('the guests of a bridge do not get the addresses of a server network in another VLAN', () => {
    const vm = (subnet: string, vlan: number | null) =>
      sample('ceph-3-node', (c) => {
        c.network.stack = 'linux';
        c.network.addressing.vlans.vm = { id: vlan, subnet };
      });
    const ceph = sample('ceph-3-node').network.addressing.vlans.cephPublic;
    expect(problems(vm('10.10.100.0/24', 100))).toEqual([]);
    expect(problems(vm(ceph.subnet, 100))).toEqual([{ code: 'overlap', a: 'cephPublic', b: 'vm' }]);
    // In the network of the servers itself is a choice.
    const lan = sample('ceph-3-node').network.addressing.vlans.management;
    expect(problems(vm(lan.subnet, lan.id))).toEqual([]);
  });
});

describe('storage', () => {
  it('four paths over Fibre Channel are two HBA ports per server', () => {
    expect([1, 2, 3, 4, 8].map(portsForPaths)).toEqual([1, 2, 2, 2, 4]);
    const c = sample('san-4-node', (x) => {
      x.storage.sharedBlockProtocol = 'fc';
      x.storage.multipathPaths = 4;
    });
    const line = billOfMaterials(c, planNetwork(c), 'en').find((l) => l.id === 'fc')!;
    expect(line.count).toBe(8);
    expect(line.reason).toBe('2 per server for 4 paths to the SAN');
    // Two from each of four servers, and four at the array.
    expect(fibreChannel(c)[0]!.cables).toBe(12);
  });

  it('a mirrored SAN with one path has one finding about it', () => {
    const found = rules(sample('metro-4-node', (c) => (c.storage.multipathPaths = 1)));
    expect(found).toContain('storage.metro-paths');
    expect(found).not.toContain('storage.multipath');
  });

  it('RAM for ZFS is only taken where a pool is', () => {
    const c = sample('ceph-3-node', (x) => {
      x.storage.bootDisk = 'hw-raid';
      x.storage.primary = 'zfs-replication';
      x.storage.mainNodes = [1, 2];
    });
    expect(computeSizing(c).hosts.map((h) => h.zfsGb > 0)).toEqual([true, true, false]);
  });
});

describe('numbers and words', () => {
  it('say what they mean', () => {
    expect(formatTb(0.9999)).toBe('1 TB');
    expect(formatTb(0.96)).toBe('960 GB');
    expect(formatShare(1.002)).toBe('101 %');
    expect(formatShare(0.998)).toBe('100 %');
  });

  it('a bond is shown with the ports it has', () => {
    const c = sample('ceph-3-node', (x) => {
      x.network.portLayout = undefined;
    });
    const text = JSON.stringify(summaryFacts(c, planNetwork(c), 'en'));
    for (const l of planNetwork(c).links.filter((x) => x.kind === 'bond'))
      expect(text).toContain(`${l.name} (${l.members.length}× `);
  });

  it('one server is not told to use SDN for its cluster', () => {
    const c = sample('standalone', (x) => (x.cluster.nodeCount = 3));
    expect(rules(c)).not.toContain('network.sdn-for-cluster');
  });

  it('a cell that begins like a formula is text', () => {
    expect(csvLine(['=1+1', '-2', -2, '192.0.2.0/24'])).toBe("'=1+1,'-2,-2,192.0.2.0/24");
  });

  it('a project without names has no models and nobody who ordered', () => {
    const c = sample('ceph-3-node', (x) => {
      x.order = { models: { servers: 'Vendor X' }, delivery: { contact: 'Someone' }, exact: {} };
    });
    expect(JSON.stringify(configWithoutNames(c))).not.toMatch(/Vendor X|Someone/);
  });

  it('servers are called servers, and Swiss German has no ß', () => {
    const files = (d: string): string[] =>
      readdirSync(d).flatMap((f) =>
        statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)],
      );
    for (const f of files('src/i18n/de')) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/ß/);
      // What Proxmox VE calls so in its menus, and its terms for HA and SDN.
      const rest = text.replace(
        /Knoten →|→ Knoten|Exit-Knoten|Knoten-Affinit|Knoten-\/Ressourcen/g,
        '',
      );
      expect(rest.match(/.{0,30}Knoten.{0,30}/)?.[0], f).toBeUndefined();
    }
  });
});
