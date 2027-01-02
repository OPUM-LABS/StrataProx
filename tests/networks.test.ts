// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  allNodes,
  renderDatacenterCfg,
  renderInterfaces,
  roleIp,
} from '../src/engine/networkRenderer.ts';
import {
  freeVlan,
  networkCollisions,
  networkRows,
  sharedWith,
  sharePartners,
  withFreeVlan,
  withOwnNetwork,
  withoutNetwork,
} from '../src/engine/networks.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { networkCidr } from '../src/lib/ipv4.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  TRAFFIC_ROLES,
  type ProjectConfig,
  type TrafficRole,
} from '../src/model/schema.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id = 'zfs-3-node') =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
/** The ZFS cluster with two ports in each server, all in one bond. */
const small = (): ProjectConfig => {
  const c = sample();
  c.network.nicGroups = [{ speed: '10G', count: 2 }];
  return c;
};
const untag = (c: ProjectConfig, ...roles: TrafficRole[]) => {
  for (const r of roles) c.network.addressing.vlans[r].id = null;
  return c;
};
const files = (c: ProjectConfig) => allNodes(c).map((n) => renderInterfaces(c, planNetwork(c), n));
const roles = (c: ProjectConfig) => networkRows(c).map((r) => r.role);
const row = (c: ProjectConfig, role: TrafficRole) => networkRows(c).find((r) => r.role === role)!;
const ids = (c: ProjectConfig) => evaluate(c).findings.map((f) => `${f.severity}:${f.ruleId}`);

describe('the networks of the IP plan', () => {
  it('are those the design needs', () => {
    expect(roles(sample())).toEqual(['management', 'corosync0', 'corosync1', 'vm', 'migration']);
    expect(roles(sample('standalone'))).toEqual(['management', 'vm']);
    expect(roles(sample('nas-3-node'))).toContain('storage');
    expect(roles(sample('ceph-3-node'))).toContain('cephPublic');
    // Nothing the plan gives an address is missing from the list.
    for (const s of SAMPLES) {
      const { config } = s.build(NOW);
      for (const a of planNetwork(config).assignments) expect(roles(config)).toContain(a.role);
    }
  });

  it('say on which port they run, and who sets the VLAN', () => {
    expect(row(sample(), 'migration')).toMatchObject({ link: 'bond1', wire: 'port' });
    expect(row(sample(), 'corosync1')).toMatchObject({ link: 'nic1', wire: 'tagged' });
    expect(row(sample(), 'management')).toMatchObject({ link: 'nic1', wire: 'untagged' });
    expect(row(sample('mesh-3-node'), 'migration')).toMatchObject({ kind: 'shared', because: 'mesh' }); // prettier-ignore
    const flat = small();
    flat.network.switch.vlan8021q = false;
    expect(row(flat, 'migration')).toMatchObject({ kind: 'shared', because: 'noVlans' });
    expect(networkCollisions(flat)).toEqual([]);
  });
});

describe('a network that is taken out', () => {
  it('leaves its traffic in the other one, on its port and with its address', () => {
    const c = withoutNetwork(sample(), 'migration', 'management');
    const plan = planNetwork(c);
    const [node] = allNodes(c);
    expect(roleIp(plan, 'migration', node!)).toBe(roleIp(plan, 'management', node!));
    expect(files(c).join()).not.toContain('10.10.40.');
    expect(renderDatacenterCfg(c, plan)).toBeNull();
    // Its ports carry nothing any more, and the plan says so.
    expect(plan.links.filter((l) => l.purposes.includes('unused')).map((l) => l.name)).toEqual(['nic4', 'nic5']); // prettier-ignore
  });

  it('works for every network, partner and sample, and comes back as it was', () => {
    let tried = 0;
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      for (const role of TRAFFIC_ROLES) {
        if (!networkRows(c).some((r) => r.role === role && r.kind === 'own')) continue;
        for (const owner of sharePartners(c, role)) {
          const what = `${s.id}: ${role} in ${owner}`;
          const next = withoutNetwork(c, role, owner);
          tried++;
          expect(ProjectConfigSchema.safeParse(next).success, what).toBe(true);
          expect(row(next, role), what).toMatchObject({ kind: 'shared', with: owner });
          expect(networkCollisions(next), what).toEqual([]);
          const plan = planNetwork(next);
          for (const n of allNodes(next)) {
            if (role !== 'vm') expect(roleIp(plan, role, n), what).toBe(roleIp(plan, owner, n));
            const text = renderInterfaces(next, plan, n);
            const names = [...text.matchAll(/^iface (\S+)/gm)].map((m) => m[1]);
            expect(new Set(names).size, what).toBe(names.length);
            const ips = [...text.matchAll(/address (\S+)/g)].map((m) => m[1]);
            // The cables of a full mesh all have the server's one address.
            if (!plan.mesh) expect(new Set(ips).size, what).toBe(ips.length);
            if (role !== 'vm') {
              const net = networkCidr(c.network.addressing.vlans[role].subnet);
              expect(text, what).not.toContain(`address ${net.split('.').slice(0, 3).join('.')}.`);
            }
          }
          expect(withOwnNetwork(next, role), what).toEqual(c);
        }
      }
    }
    expect(tried).toBeGreaterThan(20);
  });

  it('takes along what already used it, and never leaves a circle', () => {
    let c = sample('nas-3-node');
    c = withoutNetwork(c, 'migration', 'storage');
    c = withoutNetwork(c, 'storage', 'management');
    expect(c.network.addressing.uses).toEqual({ migration: 'management', storage: 'management' });
    let d = withoutNetwork(sample('nas-3-node'), 'storage', 'migration');
    d = withoutNetwork(d, 'migration', 'management');
    expect(d.network.addressing.uses).toEqual({ migration: 'management', storage: 'management' });
    // Management has always a network of its own.
    expect(sharePartners(d, 'management')).toEqual([]);
  });

  it('does not count when the network it would use is not there', () => {
    const c = withoutNetwork(sample('ceph-3-node'), 'migration', 'cephPublic');
    c.storage.primary = 'zfs-replication';
    expect(row(c, 'migration').kind).toBe('own');
    expect(files(c).join()).toContain('10.10.40.');
  });

  it('can be the second Corosync link', () => {
    const c = withoutNetwork(sample(), 'corosync1', null);
    expect(row(c, 'corosync1').kind).toBe('none');
    expect(planNetwork(c).assignments.some((a) => a.role === 'corosync1')).toBe(false);
    expect(ids(c)).toContain('warning:live.corosync-link');
    expect(withOwnNetwork(c, 'corosync1')).toEqual(sample());
  });

  it('never puts both Corosync links into one network', () => {
    const c = withoutNetwork(sample(), 'corosync0', 'management');
    expect(sharePartners(c, 'corosync1')).not.toContain('management');
    // The free port goes to the other link.
    expect(row(c, 'corosync1')).toMatchObject({ kind: 'own', link: 'nic0' });
    const both = withoutNetwork(withoutNetwork(sample(), 'corosync1', 'management'), 'corosync0', 'management'); // prettier-ignore
    expect(both.network.addressing.uses).toEqual({ corosync0: 'management' });
  });

  it('puts the guests into the network of the servers', () => {
    const c = sample('standalone');
    c.network.addressing.vlans.management.id = 7;
    const next = withoutNetwork(c, 'vm', 'management');
    const vm = planNetwork(next).assignments.find((a) => a.role === 'vm')!;
    expect(vm.subnet).toBe(c.network.addressing.vlans.management.subnet);
    expect(vm.vlan).toBe(7);
    expect(guestNetworks(next, planNetwork(next))[0]!.tag).toBe(7);
  });

  it('keeps large frames off the management network', () => {
    const c = withoutNetwork(small(), 'migration', 'management');
    c.network.jumboFramesStorage = true;
    c.network.addressing.vlans.management.id = 10;
    const at = planNetwork(c).assignments.filter((a) => a.iface === 'vmbr0.10');
    expect(at.map((a) => a.mtu)).toEqual(at.map(() => 1500));
  });

  it('is no missing port, and storage in the network of the migration keeps its fast one', () => {
    const c = withoutNetwork(small(), 'migration', 'management');
    expect(ids(small())).toContain('warning:network.dedicated-storage-ports');
    expect(ids(c)).not.toContain('warning:network.dedicated-storage-ports');
    const nas = sample('nas-3-node');
    const at = (x: ProjectConfig) =>
      planNetwork(x).assignments.find((a) => a.role === 'storage')!.link;
    expect(at(withoutNetwork(nas, 'storage', 'migration'))).toBe(at(nas));
  });

  it('is kept in a project file', () => {
    const project = { ...createDefaultProject(NOW), config: withoutNetwork(sample(), 'migration', 'management') }; // prettier-ignore
    const read = parseProjectFile(serializeProject(project, NOW));
    expect(read.ok && read.project.config.network.addressing.uses).toEqual({
      migration: 'management',
    });
  });
});

describe('networks that cannot be told apart', () => {
  it('are two untagged ones on a port, but not on different ports', () => {
    expect(networkCollisions(untag(sample(), 'migration', 'corosync0'))).toEqual([]);
    const c = untag(small(), 'migration', 'corosync0', 'corosync1');
    expect(networkCollisions(c)).toEqual([
      { role: 'corosync0', with: 'management', vlan: null },
      { role: 'corosync1', with: 'management', vlan: null },
      { role: 'migration', with: 'management', vlan: null },
    ]);
    expect(ids(c)).toContain('critical:network.collision');
  });

  it('are two with one VLAN, on different ports too', () => {
    const c = sample();
    c.network.addressing.vlans.migration.id = 20;
    expect(networkCollisions(c)).toEqual([{ role: 'migration', with: 'corosync0', vlan: 20 }]);
    // The same network on purpose, as an imported cluster can have it.
    const same = small();
    same.network.addressing.vlans.migration = { ...same.network.addressing.vlans.management };
    expect(networkCollisions(same)).toEqual([]);
    expect(row(same, 'migration')).toMatchObject({ kind: 'shared', because: 'chosen' });
  });

  it('are only a warning for the guests, whose addresses the plan does not give', () => {
    const c = untag(small(), 'vm');
    c.network.stack = 'linux';
    expect(networkCollisions(c)).toEqual([{ role: 'vm', with: 'management', vlan: null }]);
    expect(ids(c)).toContain('warning:network.collision');
    // The subnet of an imported cluster's guests is a guess.
    c.meta.running = true;
    expect(networkCollisions(c)).toEqual([]);
  });

  it('are solved by a free VLAN each, or by sharing one network', () => {
    const start = untag(small(), 'migration', 'corosync0', 'corosync1', 'vm');
    start.network.stack = 'linux';
    let vlans = start;
    let shared = start;
    for (const { role } of networkCollisions(start)) vlans = withFreeVlan(vlans, role);
    for (let i = 0; i < 5; i++) {
      const p = networkCollisions(shared)[0];
      if (p) shared = withoutNetwork(shared, p.role, sharedWith(shared, p));
    }
    for (const c of [vlans, shared]) {
      expect(networkCollisions(c)).toEqual([]);
      expect(ids(c).filter((x) => x.includes('collision'))).toEqual([]);
    }
    const tags = networkRows(vlans).map((r) => vlans.network.addressing.vlans[r.role].id);
    expect(new Set(tags).size).toBe(tags.length);
    expect(planNetwork(vlans).bridges[0]!.vlanAware).toBe(true);
    expect(files(shared).join()).not.toMatch(/10\.10\.(20|21|40)\./);
  });

  it('get a VLAN that is free in the whole plan', () => {
    const c = sample();
    c.network.sdn.vnets[0]!.tag = 40;
    expect(freeVlan(c, 'migration')).toBe(10);
    c.network.oob = { ...c.network.oob, placement: 'shared', vlan: 10 };
    expect(freeVlan(c, 'migration')).toBe(11);
  });

  it('get other addresses when the old ones are taken by now', () => {
    const c = withoutNetwork(sample(), 'migration', 'management');
    c.network.addressing.vlans.corosync0 = { id: 40, subnet: '10.10.40.0/24' };
    const own = withOwnNetwork(c, 'migration');
    const { id, subnet } = own.network.addressing.vlans.migration;
    expect(id).not.toBe(40);
    expect(subnet).not.toBe('10.10.40.0/24');
    expect(networkCollisions(own)).toEqual([]);
    expect(ids(own).filter((x) => x.includes('network.subnets'))).toEqual([]);
  });
});

describe('on a cluster that runs', () => {
  const steps = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'x', startedAt: NOW.toISOString(), before }).change;

  it('a removed network is work on every server, and the cluster stops naming it first', () => {
    const before = sample();
    const target = withoutNetwork(before, 'migration', 'management');
    expect(diffNetwork(before, target).changes.map((c) => c.change)).toEqual([
      { area: 'vlan', op: 'change', role: 'migration' },
    ]);
    const off = steps(before, target).map((s) => s.id);
    expect(off.indexOf('change.migration-network')).toBeLessThan(off.indexOf('change.net.pve1'));
    const back = steps(target, before);
    const at = back.findIndex((s) => s.id === 'change.migration-network');
    expect(at).toBeGreaterThan(back.findIndex((s) => s.id === 'change.net.pve3'));
    expect(back[at]!.commands).toContain('--migration secure,network=10.10.40.0/24');
  });

  it('a second Corosync link less is a change of Corosync', () => {
    const before = sample();
    const target = withoutNetwork(before, 'corosync1', null);
    expect(diffNetwork(before, target).changes.map((c) => c.change.area)).toEqual(['corosync']);
    expect(steps(before, target).map((s) => s.id)).toContain('change.corosync.conf');
  });
});

it('the switch puts guests in the untagged network of the servers into the same VLAN', () => {
  const c = withoutNetwork(sample('standalone'), 'vm', 'management');
  const { switches } = switchPortPlan(c, planNetwork(c));
  for (const r of switches.flatMap((s) => s.rows)) expect(r.untagged).not.toBe(100);
});
