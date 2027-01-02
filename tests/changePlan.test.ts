// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  buildChangePlan,
  changeBlockers,
  diffProjects,
  removalBlocker,
  quickChanges,
  repairFor,
  repairKinds,
} from '../src/engine/changePlan.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig, type Repair } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const plan = (before: ProjectConfig, target: ProjectConfig) =>
  buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before });
const kinds = (before: ProjectConfig, target: ProjectConfig) =>
  diffProjects(before, target).items.map((i) => ('host' in i ? `${i.kind}:${i.host}` : i.kind));

function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}

describe('change plan (v1.8 item 4)', () => {
  it('finds nothing to do when the target is the cluster as it runs', () => {
    const c = sample('ceph-3-node');
    const p = plan(c, structuredClone(c));
    expect(p.items).toEqual([]);
    expect(p.unplanned).toEqual([]);
    expect(p.change).toEqual([]);
    expect(p.before.map((s) => s.id)).toEqual(['change.before.backup', 'change.before.health']);
    expect(p.after.map((s) => s.id)).toEqual([
      'change.after.health',
      'change.after.verify',
      'change.after.finish',
    ]);
  });

  it('adds a server: prepare it, join it, then Ceph; the firewall gets the new server', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 4;
    expect(kinds(before, target)).toEqual(['add-server:pve4', 'update']);
    const p = plan(before, target);
    // The firewall first: switched on, it would not let the new server join.
    expect(p.change.map((s) => s.id)).toEqual([
      'change.update.security.firewall',
      'change.add.pve4.prepare',
      'change.add.pve4',
      'change.add.pve4.security',
      'change.ceph.pve4',
    ]);
    const prepare = p.change[1]!;
    expect(prepare.listing?.download).toBe('strataprox-ports-pve4.txt');
    expect(prepare.commands).toMatch(/pve4/);
    expect(prepare.commands).not.toMatch(/pve[123]\b/);
    expect(p.change[2]!.commands).toBe(
      'pvecm add 10.10.10.11 --link0 10.10.20.14 --link1 10.10.21.14   # on the new server; asks for the root password of pve1',
    );
    const fw = p.change.find((s) => s.id === 'change.update.security.firewall')!;
    // Only what changes: the cluster's own file may hold more than StrataProx knows.
    expect(fw.files[0]!.code).toMatch(/^\[IPSET nodes\]\n\+ 10\.10\.10\.14/);
    expect(fw.files[0]!.code).not.toMatch(/enable:|policy_in|10\.10\.10\.11/);
    expect(p.after[0]!.commands).toContain('pvecm nodes');
  });

  it('adds Ceph gently: every OSD first, one move of data, guests first while it moves', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 5;
    const ceph = plan(before, target).change.find((s) => s.id === 'change.ceph.pve4-pve5')!;
    const lines = ceph.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    // Above the first line stands where to run it.
    expect(at(/^ceph versions/)).toBe(1);
    expect(at(/set norebalance/)).toBe(2);
    expect(lines.filter((l) => l.startsWith('pveceph osd create'))).toHaveLength(2);
    expect(lines.filter((l) => l.startsWith('pveceph install'))).toHaveLength(2);
    expect(at(/mon create/)).toBe(-1);
    expect(at(/high_client_ops/)).toBeGreaterThan(at(/osd create/));
    expect(at(/unset norebalance/)).toBeGreaterThan(at(/high_client_ops/));
    expect(at(/ceph -s/)).toBeGreaterThan(at(/unset norebalance/));
    expect(lines.at(-1)).toMatch(/^ceph config rm osd osd_mclock_profile/);
  });

  it('gives a new server a monitor while the cluster has fewer than three', () => {
    const before = sample('ceph-3-node');
    before.cluster.nodeCount = 2;
    const target = sample('ceph-3-node');
    const ceph = plan(before, target).change.find((s) => s.id === 'change.ceph.pve3')!;
    expect(ceph.commands).toContain('pveceph mon create');
  });

  it('takes the QDevice off while servers join, and sets it up again after', () => {
    const before = sample('homelab-2-node');
    expect(before.cluster.qdevice).toBe('available');
    const keep = structuredClone(before);
    keep.cluster.nodeCount = 4;
    const ids = plan(before, keep).change.map((s) => s.id);
    expect(ids.indexOf('change.qdevice.remove')).toBeLessThan(ids.indexOf('change.add.pve3'));
    expect(ids.indexOf('change.qdevice.setup')).toBeGreaterThan(ids.indexOf('change.add.pve4'));
    expect(plan(before, keep).change.find((s) => s.id === 'change.qdevice.setup')!.title).toBe(
      'Set the QDevice up again',
    );

    // Three servers need no QDevice: it goes for good.
    const odd = structuredClone(before);
    odd.cluster.nodeCount = 3;
    odd.cluster.qdevice = 'none';
    const p = plan(before, odd);
    expect(p.change.find((s) => s.id === 'change.qdevice.remove')!.title).toBe(
      'Remove the QDevice',
    );
    expect(p.change.some((s) => s.id === 'change.qdevice.setup')).toBe(false);
    expect(p.unplanned).not.toContain('qdevice');
  });

  it('lists what to order and what the rules say about the new size', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 4;
    const p = plan(before, target);
    expect(p.order.find((l) => l.id === 'servers')?.count).toBe(1);
    expect(p.order.every((l) => l.count > 0)).toBe(true);
    expect(p.rules.resolved.map((f) => f.ruleId)).toContain('ceph.min-nodes');
  });

  it('removes a server: guests off, Ceph drained and checked, then out, then its leftovers', () => {
    const before = sample('ceph-3-node');
    before.cluster.nodeCount = 4;
    const target = sample('ceph-3-node');
    const p = plan(before, target);
    expect(p.change.map((s) => s.id)).toEqual([
      'change.remove.pve4.guests',
      'change.remove.ceph.pve4',
      'change.remove.pve4',
      'change.remove.pve4.cleanup',
      'change.update.security.firewall-old',
      'change.cables.remove',
    ]);
    const [guests, ceph, leave, cleanup] = p.change;
    expect(guests!.commands).toMatch(/^ha-manager crm-command node-maintenance enable pve4/);
    expect(guests!.commands).toContain('qm list; pct list');

    // No data is destroyed before Ceph is healthy and says the OSDs are safe to destroy.
    const lines = ceph!.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/^ceph osd df tree .*× 1\.33/)).toBe(0);
    expect(at(/ceph osd out/)).toBeLessThan(at(/^ceph -s/));
    expect(at(/^ceph -s/)).toBeLessThan(at(/safe-to-destroy/));
    expect(at(/safe-to-destroy/)).toBeLessThan(at(/osd destroy/));
    expect(at(/osd destroy/)).toBeLessThan(at(/crush remove pve4/));
    expect(at(/mon destroy/)).toBe(-1);

    expect(leave!.commands).toContain('pvecm delnode pve4');
    expect(leave!.commands).toMatch(/shut pve4 down, then on pve1/);
    expect(cleanup!.commands).toContain('rm -r /etc/pve/nodes/pve4');
    // ssh-keygen cannot write there: /etc/pve knows no hard links.
    expect(cleanup!.commands).not.toContain('ssh-keygen');
  });

  it('warns when the target loses quorum safety, and moves the monitor of a removed server', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 2;
    target.storage.ceph.replicas = 2;
    const p = plan(before, target);
    expect(p.rules.added.map((f) => f.ruleId)).toContain('quorum.two-node-no-qdevice');
    expect(p.rules.added.some((f) => f.severity === 'critical')).toBe(true);
    const ceph = p.change.find((s) => s.id === 'change.remove.ceph.pve3')!;
    expect(ceph.commands).toContain('pveceph mon destroy pve3');
  });

  it('deletes replication jobs of a server that leaves', () => {
    const before = sample('homelab-2-node');
    before.cluster.nodeCount = 3;
    before.cluster.qdevice = 'none';
    const target = sample('homelab-2-node');
    expect(before.storage.primary).toBe('zfs-replication');
    const guests = plan(before, target).change.find((s) => s.id === 'change.remove.pve3.guests')!;
    expect(guests.commands).toContain('pvesr list');
    expect(guests.detail).toMatch(/Replication jobs to or from pve3/);
  });

  it('turns a single server into a cluster, then adds the others', () => {
    const before = sample('standalone');
    const target = structuredClone(before);
    target.cluster.deployment = 'cluster';
    target.cluster.nodeCount = 2;
    expect(kinds(before, target).slice(0, 2)).toEqual(['create-cluster:pve1', 'add-server:pve2']);
  });

  it('plans more or fewer Ceph disks, after an upgrade', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.ceph.nodes = {
      '2': { ...osd(before), osdsPerNode: osd(before).osdsPerNode + 2 },
    };
    target.meta.pveVersion = 9;
    before.meta.pveVersion = 8;
    const p = plan(before, target);
    expect(p.change[0]!.id).toBe('change.upgrade.ready');
    const disks = p.change.find((s) => s.id === 'change.osd.pve2')!;
    expect(disks.detail).toMatch(/pve2 gets 2 more OSDs/);

    const fewer = structuredClone(before);
    fewer.meta.pveVersion = 8;
    fewer.storage.ceph.nodes = { '2': { ...osd(before), osdsPerNode: 1 } };
    const out = plan(before, fewer).change.find((s) => s.id === 'change.osd.pve2')!;
    expect(out.commands).toContain('ceph osd out <ID>');
  });

  it('lists the update of a changed step with only the new lines', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.security.admins = [...before.security.admins, 'carol'];
    const step = plan(before, target).change.find((s) => s.id === 'change.update.security.admins')!;
    expect(step.commands).toContain('pveum user add carol@pve --groups admins');
    expect(step.commands).not.toContain('alice');
    expect(step.commands).not.toContain('pveum group add');
  });

  it('lists the storage network, the cluster name and downgrades without planning them', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.addressing.vlans.cephPublic = { id: 30, subnet: '10.20.30.0/24' };
    target.storage.dedicatedStorageNetwork = !before.storage.dedicatedStorageNetwork;
    target.cluster.clusterName = 'other';
    target.meta.pveVersion = 8;
    expect(diffProjects(before, target).unplanned).toEqual([
      'cephNetwork',
      'storageNetwork',
      'clusterName',
      'downgrade',
    ]);
    // Sizing is not a change to the cluster, nor are the boot disks of servers still to be
    // installed. Other boot disks in the servers that run are named, not planned.
    const sizing = structuredClone(before);
    sizing.storage.ceph.plannedDataTb = 99;
    expect(diffProjects(before, sizing)).toEqual({ items: [], unplanned: [] });
    sizing.storage.bootDisk = 'single';
    expect(diffProjects(before, sizing)).toEqual({ items: [], unplanned: ['bootDisk'] });
    sizing.cluster.nodeCount = 4;
    expect(diffProjects(before, sizing).unplanned).toEqual([]);
  });

  it('keeps the state before in the store, and cancelling puts it back', () => {
    const store = createProjectStore(memory(), () => NOW);
    const s = () => store.getState();
    s().startChange('  Add pve4 ');
    expect(s().change).toMatchObject({ name: 'Add pve4', startedAt: NOW.toISOString() });
    s().startChange('again'); // only one change at a time
    expect(s().change!.name).toBe('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    expect(s().change!.before.cluster.nodeCount).toBe(3);
    s().setChecklistStep('change.after.health', true);
    s().setChecklistStep('prep.hardware', true);
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(s()))).success).toBe(true);
    s().cancelChange();
    expect(s().change).toBeUndefined();
    expect(s().config.cluster.nodeCount).toBe(3);
    expect(s().checklistState).toEqual({ 'prep.hardware': true });
  });

  it('has its own route', () => {
    expect(parseHash('#/change')).toEqual({ view: 'change' });
    expect(toHash({ view: 'change' })).toBe('#/change');
  });
});

describe('upgrade from Proxmox VE 8 to 9 (v1.8 item 7)', () => {
  const upgrade = (id: string) => {
    const target = sample(id);
    const before = structuredClone(target);
    before.meta.pveVersion = 8;
    return plan(before, target);
  };

  it('checks every server, puts Ceph on Squid, then one server at a time, then PBS', () => {
    const p = upgrade('ceph-3-node');
    expect(p.change.map((s) => s.id)).toEqual([
      'change.upgrade.ready',
      'change.upgrade.ceph',
      'change.upgrade.pve1',
      'change.upgrade.pve2',
      'change.upgrade.pve3',
      'change.upgrade.after',
      'change.upgrade.pbs',
    ]);
    // HA groups becoming rules is the upgrade's own work, not a change to plan.
    expect(p.items.map((i) => i.kind)).toEqual(['upgrade']);
    const ready = p.change[0]!.commands!;
    expect(ready).toContain('pveversion   # at least 8.4.1');
    expect(ready).toContain('ceph --version');
    expect(ready).toMatch(/pve8to9 --full/);
  });

  it('upgrades Ceph in the order of the guide: monitors, managers, OSDs, then the release', () => {
    const lines = upgrade('ceph-3-node')
      .change.find((s) => s.id === 'change.upgrade.ceph')!
      .commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/set noout/)).toBeLessThan(at(/s\/reef\/squid/));
    expect(at(/full-upgrade/)).toBeLessThan(at(/ceph-mon.target/));
    expect(at(/ceph-mon.target/)).toBeLessThan(at(/ceph-mgr.target/));
    expect(at(/ceph-mgr.target/)).toBeLessThan(at(/ceph-osd.target/));
    expect(at(/ceph-osd.target/)).toBeLessThan(at(/require-osd-release squid/));
    expect(lines.at(-1)).toBe('ceph osd unset noout');
  });

  it('upgrades a server with its guests off, the new repository files, and back healthy', () => {
    const p = upgrade('ceph-3-node');
    const pve1 = p.change.find((s) => s.id === 'change.upgrade.pve1')!;
    const lines = pve1.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(lines[0]).toMatch(/^ha-manager crm-command node-maintenance enable pve1/);
    expect(at(/set noout/)).toBeGreaterThan(0);
    expect(at(/bookworm\/trixie/)).toBeLessThan(at(/^apt dist-upgrade/));
    expect(at(/^apt dist-upgrade/)).toBeLessThan(at(/^reboot /));
    expect(at(/^reboot /)).toBeLessThan(at(/^pvecm status/));
    // A card can have another name afterwards, and noout is a warning of its own.
    expect(at(/links-before/)).toBeLessThan(at(/^reboot /));
    expect(lines[at(/^ceph -s/)]).toMatch(/noout/);
    expect(lines.at(-1)).toBe('ha-manager crm-command node-maintenance disable pve1');
    expect(pve1.files.map((f) => f.name)).toEqual([
      '/etc/apt/sources.list.d/pve-enterprise.sources',
      '/etc/apt/sources.list.d/ceph.sources',
    ]);
    expect(pve1.files[0]!.code).toContain('Suites: trixie');
    expect(pve1.files[1]!.code).toContain('URIs: https://enterprise.proxmox.com/debian/ceph-squid');
    // noout once, for all servers; allowed again after the last one.
    const pve2 = p.change.find((s) => s.id === 'change.upgrade.pve2')!;
    expect(pve2.commands).not.toContain('set noout');
    expect(p.change.find((s) => s.id === 'change.upgrade.after')!.commands).toContain(
      'ceph osd unset noout',
    );
  });

  it('uses the no-subscription repository, and skips what a single server does not have', () => {
    const p = upgrade('standalone');
    expect(p.change.map((s) => s.id)).toEqual([
      'change.upgrade.ready',
      'change.upgrade.pve1',
      'change.upgrade.after',
    ]);
    const pve1 = p.change[1]!;
    expect(pve1.commands).not.toMatch(/ha-manager|migrate|noout|pvecm/);
    expect(pve1.files.map((f) => f.name)).toEqual(['/etc/apt/sources.list.d/proxmox.sources']);
    expect(pve1.files[0]!.code).toContain('Components: pve-no-subscription');
  });

  it('upgrades a PBS of its own from 3 to 4, its datastore read-only meanwhile', () => {
    const pbs = upgrade('homelab-2-node').change.find((s) => s.id === 'change.upgrade.pbs')!;
    const lines = pbs.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/pbs3to4 --full/)).toBeLessThan(at(/maintenance-mode read-only/));
    expect(at(/maintenance-mode read-only/)).toBeLessThan(at(/^apt dist-upgrade/));
    expect(lines.at(-1)).toBe(
      'proxmox-backup-manager datastore update store1 --delete maintenance-mode',
    );
    expect(pbs.files[0]!.code).toContain('/debian/pbs');
  });
});

describe('replace a failed disk or server (v1.8 item 8)', () => {
  const repair = (c: ProjectConfig, r: Repair) =>
    buildChangePlan(structuredClone(c), {
      name: 'test',
      startedAt: NOW.toISOString(),
      before: c,
      repair: r,
    });
  const lineOrder = (commands: string) => {
    const lines = commands.split('\n');
    return (re: RegExp) => lines.findIndex((l) => re.test(l));
  };

  it('replaces an OSD only after Ceph has recovered and says it is safe', () => {
    const p = repair(sample('ceph-3-node'), { kind: 'osd', node: 2 });
    expect(p.change.map((s) => s.id)).toEqual(['.out', '.destroy', '.swap', ''].map((x) => `change.repair.pve2.osd${x}`)); // prettier-ignore
    const at = lineOrder(p.change.map((s) => s.commands).join('\n'));
    expect(at(/^ceph osd tree down/)).toBe(0);
    expect(at(/^ceph osd out/)).toBeLessThan(at(/^ceph -s/));
    expect(at(/^ceph -s/)).toBeLessThan(at(/safe-to-destroy/));
    expect(at(/safe-to-destroy/)).toBeLessThan(at(/osd destroy/));
    expect(at(/osd destroy/)).toBeLessThan(at(/osd create/));
  });

  it('replaces a disk of the ZFS boot mirror and makes it bootable', () => {
    const c = sample('ceph-3-node');
    c.storage.bootDisk = 'zfs-mirror';
    const steps = repair(c, { kind: 'boot-disk', node: 1 }).change;
    expect(steps.map((s) => s.id)).toEqual(['.swap', '.copy', ''].map((x) => `change.repair.pve1.boot${x}`)); // prettier-ignore
    // Typed on another server it would take a healthy disk out there (round 32).
    expect(steps[0]!.commands).toMatch(/^\[ "\$\(hostname\)" = pve1 \] && zpool offline rpool/m);
    const at = lineOrder(steps.map((s) => s.commands).join('\n'));
    expect(
      at(
        /^\[ -n "\$OLD" \] && sgdisk \/dev\/disk\/by-id\/<HEALTHY-DISK> -R \/dev\/disk\/by-id\/<NEW-DISK>/,
      ),
    ).toBeLessThan(at(/&& sgdisk -G/));
    expect(at(/&& sgdisk -G/)).toBeLessThan(at(/^zpool replace -f rpool/));
    expect(at(/^zpool replace/)).toBeLessThan(
      at(/^proxmox-boot-tool format \/dev\/disk\/by-id\/<NEW-DISK>-part2/),
    );
    expect(at(/proxmox-boot-tool format/)).toBeLessThan(at(/proxmox-boot-tool init/));
  });

  it('replaces a dead server: off, guests elsewhere, Ceph cleaned, out, then back in', () => {
    const p = repair(sample('ceph-3-node'), { kind: 'server', node: 2 });
    expect(p.blockers).toEqual([]);
    // First whether it is dead at all: what follows takes it out for good.
    expect(p.change[0]!.detail).toContain('It is back? Stop here');
    expect(p.change.shift()!.id).toBe('change.repair.pve2.dead');
    expect(p.change.map((s) => s.id)).toEqual([
      'change.repair.pve2.off',
      'change.repair.pve2.guests',
      // Their guests run again first, then somebody looks after the backups of the others.
      'change.before.backup',
      'change.repair.pve2.ceph',
      'change.repair.pve2.leave',
      'change.add.pve2.prepare',
      'change.add.pve2',
      'change.add.pve2.security',
      'change.ceph.pve2',
      'change.repair.pve2.home',
    ]);
    // Three servers, three copies: Ceph cannot heal before the server is back, so no waiting.
    const ceph = lineOrder(p.change[3]!.commands!);
    expect(p.change[3]!.commands).not.toMatch(/wait for HEALTH_OK/);
    expect(p.change[3]!.detail).toMatch(/do not wait for HEALTH_OK/);
    expect(ceph(/^ceph pg stat/)).toBeLessThan(ceph(/^ceph osd purge/));
    expect(ceph(/^ceph -s .*HEALTH_WARN is expected/)).toBeGreaterThan(ceph(/crush remove/));
    expect(ceph(/^ceph mon remove pve2/)).toBeGreaterThan(-1);
    const leave = p.change[4]!.commands!;
    expect(leave).toContain('pvecm delnode pve2');
    expect(leave).toContain('rm -r /etc/pve/nodes/pve2');
    const join = p.change[6]!.commands!;
    expect(join).toMatch(/^pvecm add 10\.10\.10\.11 /);
    expect(join).toContain('pvecm updatecerts');
    // It ran a monitor: the new one gets one again.
    expect(p.change[8]!.commands).toContain('pveceph mon create');
    // The cluster is as planned: nothing to order, nothing new from the review.
    expect(p.order).toEqual([]);
    expect(p.rules.added).toEqual([]);
  });

  it('joins a replaced server through one that stays, with the QDevice off meanwhile', () => {
    const p = repair(sample('homelab-2-node'), { kind: 'server', node: 1 });
    expect(p.change.shift()!.id).toBe('change.repair.pve1.dead');
    const ids = p.change.map((s) => s.id);
    // Its vote is the majority until the guests run elsewhere.
    expect(ids.slice(0, 6)).toEqual([
      'change.repair.pve1.off',
      'change.repair.pve1.guests',
      'change.before.backup',
      'change.repair.ha-off',
      'change.qdevice.remove',
      'change.repair.pve1.leave',
    ]);
    expect(ids.at(-1)).toBe('change.qdevice.setup');
    // `pvecm qdevice remove` refuses while a server is off.
    const off = p.change[4]!.commands!;
    expect(off).not.toContain('pvecm qdevice remove');
    expect(off).toContain('mv /etc/pve/corosync.conf.new /etc/pve/corosync.conf');
    // One of two has no majority: Proxmox VE would refuse to delete the other.
    // It loses it as soon as the new file counts, and HA would restart it a minute later.
    const alone = lineOrder(off);
    expect(alone(/^pvecm expected 1/)).toBe(alone(/^mv /) + 1);
    expect(ids.indexOf('change.repair.ha-on')).toBeGreaterThan(ids.indexOf('change.add.pve1'));
    const leave = lineOrder(p.change[5]!.commands!);
    expect(leave(/^pvecm expected 1/)).toBeGreaterThan(-1);
    expect(leave(/^pvecm expected 1/)).toBeLessThan(leave(/^pvecm delnode/));
    expect(ids).not.toContain('change.repair.pve1.ceph');
    expect(p.change.find((s) => s.id === 'change.add.pve1')!.commands).toMatch(
      /^pvecm add 10\.10\.10\.12 /,
    );
    expect(p.change.find((s) => s.id === 'change.repair.pve1.guests')!.detail).toMatch(
      /ZFS replication/,
    );
  });

  it('installs a single server again and restores it', () => {
    const p = repair(sample('standalone'), { kind: 'server', node: 1 });
    expect(p.change.map((s) => s.id)).toEqual(['change.repair.pve1.reinstall']);
  });

  it('offers the common planned changes that fit the project', () => {
    const ceph = sample('ceph-3-node');
    ceph.meta.pveVersion = 9;
    expect(quickChanges(ceph)).toEqual([
      'guest-network',
      'add-server',
      'swap-server',
      'remove-server',
      'ceph-disks',
      'storage',
      'hardware',
      'ports',
    ]);
    const two = sample('homelab-2-node');
    two.cluster.qdevice = 'none';
    two.meta.pveVersion = 8;
    expect(quickChanges(two)).toEqual(
      expect.arrayContaining(['add-server', 'remove-server', 'upgrade', 'qdevice']),
    );
    expect(quickChanges(sample('standalone'))).not.toContain('remove-server');
  });

  it('offers what this project can replace, and links a simulated failure to it', () => {
    const ceph = sample('ceph-3-node');
    expect(repairKinds(ceph)).toContain('osd');
    expect(repairFor(ceph, { kind: 'disk', node: 2 })).toEqual({ kind: 'osd', node: 2 });
    expect(repairFor(ceph, { kind: 'server', node: 3 })).toEqual({ kind: 'server', node: 3 });
    expect(repairFor(ceph, { kind: 'switch', index: 0 })).toBeNull();
    const zfs = sample('homelab-2-node');
    zfs.storage.bootDisk = 'zfs-mirror';
    expect(repairKinds(zfs)).toEqual(['boot-disk', 'server']);
    expect(repairFor(zfs, { kind: 'disk', node: 1 })).toEqual({ kind: 'boot-disk', node: 1 });
    zfs.storage.bootDisk = 'single';
    expect(repairFor(zfs, { kind: 'disk', node: 1 })).toEqual({ kind: 'server', node: 1 });
    zfs.storage.bootDisk = 'hw-raid';
    expect(repairFor(zfs, { kind: 'disk', node: 1 })).toBeNull();
  });

  it('keeps what failed in the change, and in the link', () => {
    const store = createProjectStore(memory(), () => NOW);
    store.getState().startChange('Replace pve2', { repair: { kind: 'server', node: 2 } });
    expect(store.getState().change!.repair).toEqual({ kind: 'server', node: 2 });
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(store.getState()))).success).toBe(
      true,
    );
    expect(toHash({ view: 'change', repair: { kind: 'osd', node: 2 } })).toBe('#/change/osd-2');
    expect(parseHash('#/change/boot-disk-1')).toEqual({
      view: 'change',
      repair: { kind: 'boot-disk', node: 1 },
    });
    expect(parseHash('#/change/nonsense-1')).toEqual({ view: 'change' });
  });
});

function osd(c: ProjectConfig) {
  const { osdsPerNode, osdSizeTb, media } = c.storage.ceph;
  return { osdsPerNode, osdSizeTb, media };
}

describe('changes that cannot work, and parts to build in', () => {
  const grown = (id: string, count: number) => {
    const c = sample(id);
    c.cluster.nodeCount = count;
    return c;
  };
  const byId = (p: ReturnType<typeof plan>, id: string) => p.change.find((s) => s.id === id)!;

  it('gives no steps when Ceph would have fewer servers than copies', () => {
    const three = sample('ceph-3-node');
    const p = plan(three, grown('ceph-3-node', 2));
    expect(p.blockers).toEqual([{ kind: 'ceph-copies', hosts: ['pve3'], stays: 2, size: 3 }]);
    expect([...p.before, ...p.change, ...p.after]).toEqual([]);
    expect(removalBlocker(three, 1)).toEqual({ ...p.blockers[0], hosts: ['pve1'] });
    expect(removalBlocker(three, 3)).toEqual(p.blockers[0]);
    // Four servers leave three for the three copies.
    expect(removalBlocker(grown('ceph-3-node', 4), 2)).toBeNull();
    // Without Ceph nothing keeps a server from leaving.
    expect(removalBlocker(sample('nas-3-node'), 1)).toBeNull();
  });

  it('lowers the copies before the server leaves, when the target has fewer', () => {
    const target = grown('ceph-3-node', 2);
    target.storage.ceph.replicas = 2;
    const p = plan(sample('ceph-3-node'), target);
    expect(p.blockers).toEqual([]);
    const ids = p.change.map((s) => s.id);
    expect(ids.indexOf('change.ceph.replicas')).toBeGreaterThan(-1);
    expect(ids.indexOf('change.ceph.replicas')).toBeLessThan(
      ids.indexOf('change.remove.pve3.guests'),
    );
  });

  it('has no steps for a dead server of two with Ceph: its monitors have no majority', () => {
    const two = grown('ceph-3-node', 2);
    expect(changeBlockers(two, two, { kind: 'server', node: 2 })).toEqual([
      { kind: 'ceph-monitors', host: 'pve2' },
    ]);
    expect(changeBlockers(two, two, { kind: 'osd', node: 2 })).toEqual([]);
  });

  it('waits for Ceph to heal where it can: four servers, three copies', () => {
    const four = grown('ceph-3-node', 4);
    const p = buildChangePlan(structuredClone(four), {
      ...{ name: 'test', startedAt: NOW.toISOString(), before: four },
      repair: { kind: 'server', node: 2 },
    });
    expect(byId(p, 'change.repair.pve2.ceph').commands).toMatch(/^ceph -s .*wait for HEALTH_OK/m);
  });

  it('does not ask for a healthy cluster when something has failed', () => {
    const c = sample('ceph-3-node');
    const health = (repair?: Repair) =>
      buildChangePlan(structuredClone(c), {
        ...{ name: 'test', startedAt: NOW.toISOString(), before: c },
        ...(repair ? { repair } : {}),
      }).before.find((x) => x.id === 'change.before.health')!;
    expect(health().commands).toMatch(/^ceph -s {3}# HEALTH_OK$/m);
    const server = health({ kind: 'server', node: 2 });
    expect(server.title).toBe('Check that nothing else is broken');
    expect(server.commands).toMatch(/every server but pve2/);
    expect(server.commands).toMatch(/HEALTH_WARN is expected/);
    expect(health({ kind: 'osd', node: 2 }).commands).toMatch(/only the disk that is replaced/);
    // A mirrored boot disk leaves Ceph and the quorum alone.
    expect(health({ kind: 'boot-disk', node: 2 }).commands).toMatch(/^ceph -s {3}# HEALTH_OK$/m);
  });

  it('says that one of two servers has no majority, before the other is deleted', () => {
    const before = sample('homelab-2-node');
    before.cluster.qdevice = 'none';
    const target = structuredClone(before);
    target.cluster.deployment = 'standalone';
    target.cluster.nodeCount = 1;
    const lines = byId(plan(before, target), 'change.remove.pve2').commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/^pvecm expected 1/)).toBeGreaterThan(-1);
    expect(at(/^pvecm expected 1/)).toBeLessThan(at(/^pvecm delnode/));
    // Two of three still have it.
    const three = grown('nas-3-node', 3);
    const out = byId(plan(three, grown('nas-3-node', 2)), 'change.remove.pve3');
    expect(out.commands).not.toContain('expected');
  });

  it('switches a server off for new network cards, right before its new network', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    const last = target.network.nicGroups.at(-1)!;
    last.speed = '100G';
    const p = plan(before, target);
    const ids = p.change.map((s) => s.id);
    for (const h of ['pve1', 'pve2', 'pve3'])
      expect(ids.indexOf(`change.net.${h}`)).toBe(ids.indexOf(`change.hardware.${h}`) + 1);
    const step = byId(p, 'change.hardware.pve1');
    expect(step.detail).toContain(`${last.count}× 100 GbE`);
    const lines = step.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/node-maintenance enable pve1/)).toBe(0);
    expect(at(/set noout/)).toBeLessThan(at(/^shutdown/));
    expect(at(/unset noout/)).toBeGreaterThan(at(/^shutdown/));
    // The guests come back only once the new network runs.
    expect(at(/maintenance disable/)).toBe(-1);
    expect(byId(p, 'change.net.pve1').commands).toMatch(/maintenance disable pve1/);
  });

  it('plans more RAM or CPU, and only from a size that was known', () => {
    const before = sample('ceph-3-node');
    Object.assign(before.cluster.compute, { ramPerNodeGb: 256, coresPerSocket: 16 });
    const target = structuredClone(before);
    target.cluster.compute.ramPerNodeGb = 512;
    const p = plan(before, target);
    expect(p.onlyDesign).toBe(false);
    expect(p.change.map((s) => s.id)).toEqual([
      'change.hardware.pve1',
      'change.hardware.pve2',
      'change.hardware.pve3',
    ]);
    expect(p.change[0]!.detail).toMatch(/^RAM: 256 → 512 GB/);
    expect(p.change[0]!.commands).toMatch(/maintenance disable pve1$/);
    const unknown = structuredClone(before);
    unknown.cluster.compute.ramPerNodeGb = 0;
    const known = plan(unknown, target);
    expect(known.change).toEqual([]);
    expect(known.onlyDesign).toBe(true);
    // A new date or name is no change to the design.
    const touched = structuredClone(before);
    touched.meta.updatedAt = NOW.toISOString();
    expect(plan(before, touched).onlyDesign).toBe(false);
  });

  it('creates the new disk and takes the old one out when Ceph disks change size', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.ceph.osdSizeTb = before.storage.ceph.osdSizeTb * 2;
    const lines = byId(plan(before, target), 'change.osd.pve1').commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/osd create/)).toBe(0);
    expect(at(/osd destroy/)).toBeGreaterThan(at(/^ceph -s/));
  });
});
