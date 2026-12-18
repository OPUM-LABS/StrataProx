import { describe, expect, it } from 'vitest';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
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
    expect(p.change.map((s) => s.id)).toEqual([
      'change.add.pve4.prepare',
      'change.add.pve4',
      'change.ceph.pve4',
      'change.update.security.firewall',
    ]);
    const prepare = p.change[0]!;
    expect(prepare.listing?.download).toBe('strataprox-ports-pve4.txt');
    expect(prepare.commands).toMatch(/pve4/);
    expect(prepare.commands).not.toMatch(/pve[123]\b/);
    expect(p.change[1]!.commands).toBe(
      'pvecm add 10.10.10.11 --link0 10.10.20.14 --link1 10.10.21.14   # on the new server; asks for the root password of pve1',
    );
    const fw = p.change.find((s) => s.id === 'change.update.security.firewall')!;
    expect(fw.files[0]!.code).toContain('10.10.10.14');
    expect(p.after[0]!.commands).toContain('pvecm nodes');
  });

  it('adds Ceph gently: every OSD first, one move of data, guests first while it moves', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 5;
    const ceph = plan(before, target).change.find((s) => s.id === 'change.ceph.pve4-pve5')!;
    const lines = ceph.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/set norebalance/)).toBe(0);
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
      'change.update.security.firewall',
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
    expect(cleanup!.commands).toContain('ssh-keygen -f /etc/pve/priv/known_hosts -R 10.10.10.14');
  });

  it('warns when the target loses quorum safety, and moves the monitor of a removed server', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 2;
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

  it('lists the network, storage, cluster name and downgrades without planning them', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.addressing.vlans.vm = { id: 300, subnet: '10.10.30.0/24' };
    target.storage.ceph.replicas = 2;
    target.cluster.clusterName = 'other';
    target.meta.pveVersion = 8;
    expect(diffProjects(before, target).unplanned).toEqual([
      'network',
      'storage',
      'clusterName',
      'downgrade',
    ]);
    // Sizing and boot disks of servers still to be installed are not a change to the cluster.
    const sizing = structuredClone(before);
    sizing.storage.ceph.plannedDataTb = 99;
    sizing.storage.bootDisk = 'single';
    expect(diffProjects(before, sizing)).toEqual({ items: [], unplanned: [] });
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
    expect(at(/^apt dist-upgrade/)).toBeLessThan(at(/^reboot$/));
    expect(at(/^reboot$/)).toBeLessThan(at(/^pvecm status/));
    expect(lines.at(-1)).toBe('ha-manager crm-command node-maintenance disable pve1');
    expect(pve1.files.map((f) => f.name)).toEqual([
      '/etc/apt/sources.list.d/pve-enterprise.sources',
      '/etc/apt/sources.list.d/ceph.sources',
    ]);
    expect(pve1.files[0]!.code).toContain('Suites: trixie');
    expect(pve1.files[1]!.code).toContain('URIs: https://enterprise.proxmox.com/debian/ceph-squid');
    // noout once, for all servers; allowed again after the last one.
    const pve2 = p.change.find((s) => s.id === 'change.upgrade.pve2')!;
    expect(pve2.commands).not.toContain('noout');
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

function osd(c: ProjectConfig) {
  const { osdsPerNode, osdSizeTb, media } = c.storage.ceph;
  return { osdsPerNode, osdSizeTb, media };
}
