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

  it('adds a server: join, Ceph and its OSDs, and the firewall gets the new server', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.cluster.nodeCount = 4;
    expect(kinds(before, target)).toEqual(['add-server:pve4', 'update']);
    const p = plan(before, target);
    const add = p.change.find((s) => s.id === 'change.add.pve4')!;
    expect(add.commands).toContain('pvecm add 10.10.10.11 --link0 10.10.20.14 --link1 10.10.21.14');
    expect(add.commands).toContain('pveceph install --repository enterprise');
    expect(add.commands).toContain('pveceph osd create /dev/<disk>');
    expect(add.commands).not.toContain('mon create');
    const fw = p.change.find((s) => s.id === 'change.update.security.firewall')!;
    expect(fw.files[0]!.code).toContain('10.10.10.14');
    expect(p.after[0]!.commands).toContain('pvecm nodes');
  });

  it('removes a server only after its guests and its Ceph data have moved', () => {
    const before = sample('ceph-3-node');
    before.cluster.nodeCount = 4;
    const target = sample('ceph-3-node');
    const step = plan(before, target).change.find((s) => s.id === 'change.remove.pve4')!;
    const lines = step.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/node-maintenance enable pve4/)).toBe(0);
    expect(at(/ceph osd out/)).toBeLessThan(at(/ceph -s/));
    expect(at(/ceph -s/)).toBeLessThan(at(/osd destroy/));
    expect(at(/osd destroy/)).toBeLessThan(at(/pvecm delnode pve4/));
    expect(step.commands).not.toContain('mon destroy');
  });

  it('turns a single server into a cluster, then adds the others', () => {
    const before = sample('standalone');
    const target = structuredClone(before);
    target.cluster.deployment = 'cluster';
    target.cluster.nodeCount = 2;
    expect(kinds(before, target).slice(0, 2)).toEqual(['create-cluster:pve1', 'add-server:pve2']);
  });

  it('plans more or fewer Ceph disks, and an upgrade with the checker', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.ceph.nodes = {
      '2': { ...osd(before), osdsPerNode: osd(before).osdsPerNode + 2 },
    };
    target.meta.pveVersion = 9;
    before.meta.pveVersion = 8;
    const p = plan(before, target);
    expect(p.change[0]!.commands).toBe(
      'pve8to9 --full   # on every server, until it reports no failures',
    );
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

function osd(c: ProjectConfig) {
  const { osdsPerNode, osdSizeTb, media } = c.storage.ceph;
  return { osdsPerNode, osdSizeTb, media };
}
