// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { blockerText, buildChangePlan } from '../src/engine/changePlan.ts';
import { changedCommands } from '../src/engine/changeUpdate.ts';
import type { PlanStep } from '../src/engine/deploymentPlan.ts';
import { renderClusterFw } from '../src/engine/firewall.ts';
import { firewallChanges } from '../src/engine/firewallChange.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces, roleIp } from '../src/engine/networkRenderer.ts';
import { networkStages } from '../src/engine/networkStages.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { hasCeph } from '../src/model/extraStorage.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  type PrimaryStorage,
  type ProjectConfig,
  type Repair,
} from '../src/model/schema.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const plan = (before: ProjectConfig, target: ProjectConfig, repair?: Repair) => {
  expect(ProjectConfigSchema.safeParse(target).success).toBe(true);
  return buildChangePlan(target, {
    ...{ name: 'test', startedAt: NOW.toISOString(), before },
    ...(repair ? { repair } : {}),
  });
};
const from = (before: ProjectConfig, change: (c: ProjectConfig) => void) => {
  const target = structuredClone(before);
  change(target);
  return target;
};
const ids = (steps: PlanStep[]) => steps.map((s) => s.id.replace('change.', ''));
const byId = (steps: PlanStep[], id: string) => steps.find((s) => s.id === `change.${id}`)!;
const addressesIn = (file: string) =>
  new Set([...file.matchAll(/^\s+address ([\d.]+)/gm)].map((m) => m[1]!));

const STORAGES: PrimaryStorage[] = [
  'ceph',
  'zfs-replication',
  'local',
  'shared-file',
  'shared-block',
];

/** What must hold in every plan, whatever is changed. */
function check(before: ProjectConfig, target: ProjectConfig, what: string) {
  const p = plan(before, target);
  if (p.blockers.length > 0) {
    expect(p.change, what).toEqual([]);
    return false;
  }
  const steps = ids(p.change);
  const at = (id: string) => steps.indexOf(id);
  const hosts = allNodes(target).filter((n) => n.index <= allNodes(before).length);
  const [was, now] = [planNetwork(before), planNetwork(target)];

  // The networks: what a step uses is there when it runs.
  for (const n of hosts) {
    const old = allNodes(before).find((m) => m.index === n.index)!;
    let there = addressesIn(renderInterfaces(before, was, old));
    const storage = (c: ProjectConfig, net: typeof was, node: typeof n) =>
      (hasCeph(c) ? (['cephPublic', 'cephCluster'] as const) : (['storage'] as const))
        .map((r) => roleIp(net, r, node))
        .filter((ip): ip is string => ip !== null);
    // With an SDN fabric the mesh's address is in no file of the server.
    const final = addressesIn(renderInterfaces(target, now, n));
    const needs = storage(target, now, n).filter((ip) => final.has(ip));
    const had = storage(before, was, old).filter((ip) => there.has(ip));
    let retired = false;
    for (const s of p.change) {
      if (s.id === `change.net.${n.hostname}` || s.id === `change.net-last.${n.hostname}`)
        there = addressesIn(s.files[0]!.code);
      if (/^change\.(shared|setup|moves|extra)\./.test(s.id))
        for (const ip of needs) expect(there, `${what}: ${s.id}`).toContain(ip);
      if (!retired) for (const ip of had) expect(there, `${what}: ${s.id}`).toContain(ip);
      if (s.id === 'change.retire') retired = true;
      if (s.id === 'change.create-cluster')
        expect(there, what).toContain(roleIp(now, 'corosync0', n));
    }
    expect(there, `${what}: ${n.hostname} at the end`).toEqual(
      addressesIn(renderInterfaces(target, now, n)),
    );
  }
  // The switches: old VLANs go once the last guest and the last server have left them.
  const off = at('vlans.switch-remove');
  if (off >= 0)
    for (const id of steps)
      if (/^(moves|retire|remove|net|shared|setup)/.test(id))
        expect(at(id), `${what}: ${id}`).toBeLessThan(off);

  // HA: paused once and started again, and never needed while it is paused.
  let paused: string | null = null;
  for (const s of p.change) {
    if (s.id.endsWith('.ha-off')) {
      expect(paused, what).toBeNull();
      paused = s.id;
    } else if (s.id.endsWith('.ha-on')) {
      expect(s.id, what).toBe(paused?.replace('ha-off', 'ha-on'));
      paused = null;
    } else if (paused) {
      expect(s.commands ?? '', `${what}: ${s.id}`).not.toMatch(
        /node-maintenance|ha-manager status/,
      );
    }
    // One of two switched off: the other one holds on, and HA does not restart it.
    const two = allNodes(before).length === 2 && before.cluster.deployment === 'cluster';
    const witness = before.cluster.qdevice === 'available' || at('qdevice.setup') === 0;
    if (two && !witness && /^(shutdown|reboot)/m.test(s.commands ?? '')) {
      expect(s.commands, `${what}: ${s.id}`).toMatch(/^pvecm expected 1/m);
      if (before.cluster.haRequired) expect(paused, `${what}: ${s.id}`).not.toBeNull();
    }
  }
  expect(paused, what).toBeNull();

  // No step asks about Ceph or a cluster that is not there yet.
  const cephFrom = hasCeph(before) ? 0 : steps.findIndex((id) => /ceph-init/.test(id));
  const clusterFrom = before.cluster.deployment === 'cluster' ? 0 : at('create-cluster');
  p.change.forEach((s, i) => {
    if (/^ceph /m.test(s.commands ?? ''))
      expect(i, `${what}: ${s.id}`).toBeGreaterThanOrEqual(cephFrom);
    if (/^pvecm status/m.test(s.commands ?? ''))
      expect(i, `${what}: ${s.id}`).toBeGreaterThanOrEqual(clusterFrom);
  });
  return true;
}

describe('every change of the main storage', () => {
  it.each(SAMPLES.map((s) => s.id).filter((id) => id !== 'standalone'))('from %s', (id) => {
    const before = sample(id);
    let planned = 0;
    for (const primary of STORAGES)
      for (const nics of [null, [{ count: 4, speed: '10G' as const }]]) {
        if (nics && id === 'mesh-3-node') continue;
        const c = from(before, (x) => void (nics && (x.network.nicGroups = nics)));
        const target = from(c, (x) => void (x.storage.primary = primary));
        // StrataProx says itself that it does not plan these.
        if (plan(c, target).unplanned.length > 0) continue;
        if (check(c, target, `${id} to ${primary}${nics ? ', 4 × 10G' : ''}`)) planned++;
      }
    expect(planned).toBeGreaterThan(id === 'mesh-3-node' ? 0 : 5);
  });
});

describe('changes to a running cluster', () => {
  const two = (change: (c: ProjectConfig) => void = () => {}) =>
    from(sample('homelab-2-node'), (c) => {
      c.cluster.qdevice = 'none';
      Object.assign(c.cluster.compute, { ramPerNodeGb: 64, coresPerSocket: 8 });
      change(c);
    });

  it('keep the rules above', () => {
    const more = (c: ProjectConfig) => void (c.cluster.compute.ramPerNodeGb = 128);
    const cases: [string, ProjectConfig, (c: ProjectConfig) => void][] = [
      ['RAM, two servers', two(), more],
      ['RAM and a QDevice', two(), (c) => (more(c), void (c.cluster.qdevice = 'available'))],
      ['8 to 9, two servers', two((c) => (c.meta.pveVersion = 8)), (c) => (c.meta.pveVersion = 9)],
      ['MTU, two servers', two(), (c) => (c.network.jumboFramesStorage = !c.network.jumboFramesStorage)], // prettier-ignore
      ['two to one', sample('homelab-2-node'), (c) => Object.assign(c.cluster, { deployment: 'standalone', nodeCount: 1 })], // prettier-ignore
      ['one to three', sample('standalone'), (c) => Object.assign(c.cluster, { deployment: 'cluster', nodeCount: 3 })], // prettier-ignore
      ['three to four', sample('ceph-3-node'), (c) => (c.cluster.nodeCount = 4)],
      ['iSCSI to FC', sample('san-4-node'), (c) => (c.storage.sharedBlockProtocol = 'fc')],
      ['LACP off', sample('ceph-3-node'), (c) => (c.network.switch.lacp8023ad = false)],
      [
        'more ports and another link',
        sample('nas-3-node'),
        (c) => {
          c.network.nicGroups.push({ count: 2, speed: '25G' });
          c.network.addressing.vlans.corosync1 = { id: 22, subnet: '10.10.22.0/24' };
        },
      ],
    ];
    for (const [what, before, change] of cases)
      expect(check(before, from(before, change), what), what).toBe(true);
  });

  it('sets the QDevice up before a server of two goes off', () => {
    const p = plan(
      two(),
      two((c) => {
        c.cluster.compute.ramPerNodeGb = 128;
        c.cluster.qdevice = 'available';
      }),
    );
    expect(ids(p.change)[0]).toBe('qdevice.setup');
    expect(ids(p.change)).not.toContain('lonely.ha-off');
  });

  it('names the network for migration once a single server has become a cluster', () => {
    const p = plan(
      sample('standalone'),
      from(sample('standalone'), (c) =>
        Object.assign(c.cluster, { deployment: 'cluster', nodeCount: 3 }),
      ),
    );
    const steps = ids(p.change);
    expect(steps.indexOf('net.pve1')).toBeLessThan(steps.indexOf('create-cluster'));
    expect(steps.indexOf('migration-network')).toBeGreaterThan(steps.indexOf('add.pve3'));
  });

  it('gives no steps when every Corosync link would move at once', () => {
    const before = sample('ceph-3-node');
    const target = from(before, (c) => {
      const { vlans } = c.network.addressing;
      vlans.corosync0 = { id: 25, subnet: '10.10.25.0/24' };
      vlans.corosync1 = { id: 26, subnet: '10.10.26.0/24' };
    });
    const p = plan(before, target);
    expect(p.blockers).toEqual([{ kind: 'corosync-links', links: 2, renumbered: false }]);
    expect(p.change).toEqual([]);
    expect(blockerText(p.blockers[0]!, 'en').ways).toHaveLength(1);
    const moved = from(before, (c) => void (c.network.addressing.firstHostId = 31));
    expect(blockerText(plan(before, moved).blockers[0]!, 'de').ways).toHaveLength(2);
  });

  it('gives no steps when the new network needs the ports of the old one', () => {
    const before = sample('ceph-3-node');
    const target = from(before, (c) => {
      c.storage.primary = 'shared-file';
      c.network.portLayout = [
        { ports: ['0.0'], roles: ['corosync'] },
        { ports: ['0.1'], roles: ['management', 'corosync1'] },
        { ports: ['1.0', '1.1', '1.2', '1.3'], roles: ['frontend', 'storage', 'migration'] },
      ];
    });
    const p = plan(before, target);
    expect(p.blockers.map((b) => b.kind)).toEqual(['network-overlap']);
    expect(blockerText(p.blockers[0]!, 'en').text).toContain('pve1, pve2, pve3');
  });

  it('puts a monitor and a manager in place of those that leave', () => {
    const before = from(sample('ceph-3-node'), (c) => (c.cluster.nodeCount = 5));
    const p = buildChangePlan(
      from(before, (c) => (c.cluster.nodeCount = 4)),
      { name: 'x', startedAt: NOW.toISOString(), before, moved: 2 },
    );
    const step = p.change.find((s) => s.id.startsWith('change.remove.ceph'))!;
    const lines = step.commands!.split('\n');
    // Its number no longer tells which ones have a monitor: they are looked up first.
    expect(lines[0]).toMatch(/^ceph mon stat/);
    expect(lines[1]).toMatch(/^pveceph mon create/);
    const two2 = from(sample('ceph-3-node'), (c) => (c.cluster.nodeCount = 2));
    const joined = plan(two2, sample('ceph-3-node'));
    expect(byId(joined.change, 'ceph.pve3').commands).toMatch(/mon create.*\npveceph mgr create/);
  });

  it('makes room in Ceph before anything is emptied', () => {
    const before = from(sample('ceph-3-node'), (c) => (c.cluster.nodeCount = 5));
    const more = ids(
      plan(
        before,
        from(before, (c) => {
          c.cluster.nodeCount = 4;
          c.storage.ceph.osdsPerNode += 2;
        }),
      ).change,
    );
    expect(more.indexOf('osd.pve1')).toBeLessThan(more.indexOf('remove.ceph.pve5'));
    const fewer = ids(
      plan(
        before,
        from(before, (c) => {
          c.storage.ceph.osdsPerNode -= 1;
          c.storage.ceph.replicas = 2;
        }),
      ).change,
    );
    expect(fewer.indexOf('ceph.replicas')).toBeLessThan(fewer.indexOf('osd.pve1'));
  });

  it('leaves the servers alone when the SDN goes, and moves the guests', () => {
    const before = sample('ceph-3-node');
    const p = plan(
      before,
      from(before, (c) => void (c.network.stack = 'linux')),
    );
    expect(ids(p.change)).toEqual(['vnets']);
    const c = p.change[0]!.commands!;
    expect(c).toMatch(/qm set <VMID> --net0 virtio,bridge=vmbr0,tag=100/);
    expect(c.indexOf('qm set')).toBeLessThan(c.indexOf('pvesh delete /cluster/sdn/zones/'));
  });

  it('keeps a mesh until the last guest has left Ceph', () => {
    for (const pveVersion of [8, 9] as const) {
      const before = from(sample('mesh-3-node'), (c) => void (c.meta.pveVersion = pveVersion));
      const target = from(before, (c) => {
        c.storage.primary = 'local';
        // The ports of the mesh are not needed for anything else.
        c.network.portLayout = [
          {
            ports: ['0.0', '0.1'],
            roles: ['corosync', 'management', 'corosync1', 'frontend', 'migration'],
          },
        ];
      });
      const keep = ['cephPublic', 'cephCluster', 'storage'] as const;
      const { first, last } = networkStages(before, target, 1, keep);
      const ports = planNetwork(before).mesh!.ports;
      const file = first ?? renderInterfaces(before, planNetwork(before), allNodes(before)[0]!);
      for (const p of ports) expect(file).toContain(`iface ${p} inet`);
      expect(last).not.toBeNull();
      const steps = ids(plan(before, target).change);
      expect(steps.indexOf('mesh-off')).toBeGreaterThan(steps.indexOf('retire'));
      expect(steps.indexOf('mesh-off')).toBeLessThan(steps.indexOf('net-last.pve1'));
      // A NAS needs these ports at the switches, while Ceph still needs the mesh.
      const nas = from(before, (c) => void (c.storage.primary = 'shared-file'));
      expect(plan(before, nas).blockers.map((b) => b.kind)).toEqual(['network-overlap']);
    }
  });

  it('gets a mesh of FRR ready for Proxmox VE 9', () => {
    const before = from(sample('mesh-3-node'), (c) => void (c.meta.pveVersion = 8));
    const file = renderInterfaces(before, planNetwork(before), allNodes(before)[0]!);
    expect(file).toMatch(/post-up .*is-active --quiet frr\.service && .*restart frr\.service/);
    const p = plan(
      before,
      from(before, (c) => void (c.meta.pveVersion = 9)),
    );
    const steps = ids(p.change);
    expect(steps.indexOf('upgrade.mesh')).toBeLessThan(steps.indexOf('upgrade.pve1'));
    expect(byId(p.change, 'upgrade.mesh').commands).toContain('fabricd=yes');
  });
});

describe('what exists already', () => {
  const t = MESSAGES.en.engine.change.update;
  it('is changed, not created a second time', () => {
    const job = (at: string) => `pvesh create /cluster/backup --schedule '${at}' --storage pbs1`;
    expect(changedCommands(job('21:00'), job('22:00'), t)).toEqual([
      expect.stringMatching(/^pvesh get \/cluster\/backup /),
      "pvesh set /cluster/backup/<JOB-ID> --schedule '22:00' --storage pbs1",
    ]);
    const keep = (n: number) =>
      `proxmox-backup-manager prune-job create keep --store store1 --keep-daily ${n}`;
    expect(changedCommands(keep(7), keep(14), t)).toEqual([
      'proxmox-backup-manager prune-job update keep --store store1 --keep-daily 14',
    ]);
    const to = (ip: string) => `pvesm add pbs pbs1 --server ${ip} --datastore store1`;
    const moved = changedCommands(to('192.0.2.1'), to('192.0.2.2'), t);
    expect(moved.map((l) => l.split(' ').slice(0, 3).join(' '))).toEqual([
      'cp /etc/pve/priv/storage/pbs1.enc /root/pbs1.enc',
      'pvesm remove pbs1',
      'pvesm add pbs',
      'pvesm set pbs1',
    ]);
  });
  it('is created when it is new, and what goes is only named', () => {
    const add = 'pveum user add ben@pve';
    expect(changedCommands('', add, t)).toEqual([add]);
    expect(changedCommands(add, '', t)).toEqual([t.removed(add)]);
  });
});

describe('the firewall during a change', () => {
  it('lets the new in first and the old out last', () => {
    const a = '[OPTIONS]\nenable: 0\n[RULES]\nIN A\nIN B';
    const b = '[OPTIONS]\nenable: 1\n[RULES]\nIN B\nIN C';
    expect(firewallChanges(a, b, 'new')).toBe('[RULES]\n+ IN C');
    expect(firewallChanges(a, b, 'old')).toBe(
      '[OPTIONS]\n- enable: 0\n+ enable: 1\n\n[RULES]\n- IN A',
    );
  });
  it('lets the servers ping each other, and the routing of a mesh through', () => {
    const c = sample('mesh-3-node');
    const fw = (x: ProjectConfig) => renderClusterFw(x, planNetwork(x));
    expect(fw(c)).toMatch(/^IN Ping\(ACCEPT\) -source \+nodes /m);
    expect(fw(c)).toMatch(/^IN Ping\(ACCEPT\) -source \+ceph /m);
    expect(fw(c)).not.toContain('OSPF');
    c.storage.meshMode = 'frr-ospf';
    expect(fw(c)).toMatch(/^IN OSPF\(ACCEPT\) -source \+ceph /m);
  });
});

it('one file is enough when nothing new is needed before the old goes', () => {
  const before = sample('ceph-3-node');
  const target = from(before, (c) => void (c.storage.primary = 'local'));
  const keep = ['cephPublic', 'cephCluster', 'storage'] as const;
  expect(networkStages(before, target, 1, keep)).toMatchObject({ first: null, overlap: false });
  expect(networkStages(before, before, 1, keep)).toEqual({
    first: null,
    last: null,
    overlap: false,
  });
});
