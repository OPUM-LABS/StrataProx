import { putBack } from '../src/engine/putBack.ts';
import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { provenSteps } from '../src/engine/changeChecks.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { disproved, repairProof, undoOf } from '../src/engine/repairProof.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { Repair } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What Dario met in round 29: steps of a disk that StrataProx ticked though nobody had done them. */

const START = '2027-01-01T10:00:00.000Z';
const LATER = '2027-01-01T11:00:00.000Z';
const SERIAL = (n: number, i: number) => `DISK-${n}${i}`;

function begun(repair: Repair, edit: (f: ServerFacts) => void = () => undefined) {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  for (const [n, f] of Object.entries(p.servers)) {
    f.disks.forEach((d, i) => (d.serial = SERIAL(Number(n), i)));
    f.live.cephHealth = 'HEALTH_OK';
    edit(f);
  }
  const store = createProjectStore(undefined, () => new Date(START));
  store.getState().loadProject(p);
  store.getState().startRepair('Replace a disk', repair);
  const s = () => store.getState();
  /** Everything read again later, with what `change` did to it. */
  const read = (then: (f: ServerFacts) => void = () => undefined) => {
    const servers = structuredClone(p.servers);
    for (const f of Object.values(servers)) {
      f.collectedAt = LATER;
      then(f);
    }
    return servers;
  };
  const plan = (servers: typeof p.servers) => buildChangePlan(s().config, s().change!, 'en', servers, undefined, p.guests); // prettier-ignore
  const proven = (servers: typeof p.servers) => provenSteps(plan(servers), s().change!, s().config, servers, () => false, Date.parse(LATER), 'en', p.guests).filter((k) => k.startsWith('change.repair.')); // prettier-ignore
  const not = (servers: typeof p.servers, ticked: string[]) => disproved(plan(servers).change, (k) => ticked.some((x) => k.endsWith(x)), s().change!, s().config, servers).map((x) => x.id); // prettier-ignore
  return { s, p, read, plan, proven, not };
}
const host = (f: ServerFacts, name: string) => f.host === name;

describe('a Ceph disk', () => {
  // The leftover of another Ceph counts as a disk of Ceph, and is none of its disks.
  const foreign = (f: ServerFacts) => {
    if (!host(f, 'pve1')) return;
    f.disks.push({ ...structuredClone(f.disks[0]!), name: 'nvme9n1', serial: 'OLD-CEPH-1', used: true }); // prettier-ignore
    f.diskUse?.find((u) => u.kind === 'ceph')?.disks.push('nvme9n1');
  };
  it('is neither out nor destroyed after a mere read, also beside one of another Ceph', () => {
    const t = begun({ kind: 'osd', node: 1 }, foreign);
    expect(t.s().change!.disksWere!.filter((d) => d.what === 'ceph').length).toBeGreaterThan(t.s().change!.osdsWere!.length); // prettier-ignore
    expect(t.proven(t.read())).toEqual([]);
    expect(t.not(t.read(), ['.osd.out', '.osd.destroy'])).toEqual(['change.repair.pve1.osd.out', 'change.repair.pve1.osd.destroy']); // prettier-ignore
  });
  it('is named by its serial number once its OSD is destroyed', () => {
    const t = begun({ kind: 'osd', node: 1 }, foreign);
    const first = t.p.servers['1']!.cephCluster!.osds.find((o) => o.host === 'pve1')!.id;
    const disk = t.p.servers['1']!.diskUse!.find((u) => u.kind === 'ceph')!.disks[0]!;
    const servers = t.read((f) => {
      if (f.cephCluster) f.cephCluster.osds = f.cephCluster.osds.filter((o) => o.id !== first);
      if (!host(f, 'pve1')) return;
      f.disks.find((d) => d.name === disk)!.used = false;
      const use = f.diskUse!.find((u) => u.kind === 'ceph')!;
      use.disks = use.disks.filter((d) => d !== disk);
    });
    expect(t.proven(servers)).toEqual(['change.repair.pve1.osd.out', 'change.repair.pve1.osd.destroy']); // prettier-ignore
    const swap = t.plan(servers).change.find((x) => x.id.endsWith('.osd.swap'))!;
    const serial = t.p.servers['1']!.disks.find((d) => d.name === disk)!.serial;
    expect(swap.detail).toContain('Pull this one:');
    expect(swap.detail).toContain(serial);
    expect(swap.commands).not.toContain('OLD-CEPH-1');
  });
  it('that was only taken out is taken in again with the command that is named', () => {
    const t = begun({ kind: 'osd', node: 1 });
    const first = t.p.servers['1']!.cephCluster!.osds.find((o) => o.host === 'pve1')!.id;
    const servers = t.read((f) => f.cephCluster?.osds.forEach((o) => (o.in = o.id !== first)));
    expect(undoOf(t.s().change!, ['change.repair.pve1.osd.out'], servers)).toEqual([`ceph osd in ${first}`]); // prettier-ignore
    // Destroyed, and the disk still in the server: it goes back in.
    expect(undoOf(t.s().change!, ['change.repair.pve1.osd.out', 'change.repair.pve1.osd.destroy'], servers)[1]).toMatch(/^pveceph osd create \/dev\//); // prettier-ignore
  });
});

describe('a boot disk', () => {
  const swapped = (inUse: boolean) => (f: ServerFacts) => {
    if (!host(f, 'pve1')) return;
    const use = f.diskUse!.find((u) => u.kind === 'system')!;
    const name = use.disks.at(-1)!;
    f.disks.find((d) => d.name === name)!.serial = 'NEW-DISK-1';
    if (!inUse) use.disks = use.disks.filter((d) => d !== name);
  };
  const mirror = (f: ServerFacts) => {
    const free = f.disks.filter((d) => !f.diskUse?.some((u) => u.disks.includes(d.name)));
    while (free.length < 2) {
      const d = { ...structuredClone(f.disks[0]!), name: `sdx${free.length}`, serial: `SYSTEM-${f.host}-${free.length}` }; // prettier-ignore
      f.disks.push(d);
      free.push(d);
    }
    f.diskUse = [...(f.diskUse ?? []), { kind: 'system', name: 'rpool', storages: [], disks: free.slice(0, 2).map((d) => d.name) } as never]; // prettier-ignore
  };
  it('that was ticked too early has to be made bootable once more', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, mirror);
    const early = ['.boot.copy', '.boot'];
    // Swapped, and nothing copied: both ticks go, also the one no read can see.
    expect(t.not(t.read(swapped(false)), early)).toEqual(['change.repair.pve1.boot.copy', 'change.repair.pve1.boot']); // prettier-ignore
    const copied = t.read(swapped(true));
    expect(t.not(copied, early)).toEqual([]);
    // StrataProx never ticks it itself.
    expect(t.proven(copied)).toEqual(['change.repair.pve1.boot.swap', 'change.repair.pve1.boot.copy']); // prettier-ignore
    expect(repairProof(t.s().change!, t.s().config, copied, 'change.repair.pve1.boot')).toBeNull();
  });
  it('has the names of both disks in its commands once they are read', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, mirror);
    const copy = t.plan(t.read(swapped(false))).change.find((x) => x.id.endsWith('.boot.copy'))!;
    expect(copy.commands).toContain('grep -m1 NEW-DISK-1');
    expect(copy.commands).toContain('sgdisk ${HEALTHY:?} -R ${NEW:?}');
    expect(copy.commands).not.toContain('<NEW-DISK>');
  });
});

describe('a cancelled change of a Ceph disk', () => {
  const h = { left: 2, replaced: { kind: 'osd' as const, host: 'pve2' }, osdsWere: [4, 5, 6], finishedAt: '2027-01-01T10:00:00Z' }; // prettier-ignore
  const read = (at: string, osds: [number, boolean][]) =>
    ({ '1': { host: 'pve1', collectedAt: at, guests: { list: null }, live: {}, cephCluster: { osds: osds.map(([id, on]) => ({ id, host: 'pve2', up: on, in: on })) } } }) as never; // prettier-ignore
  const after = '2027-01-01T11:00:00Z';
  it('is settled by the servers, and only by them', () => {
    expect(putBack(h, read(after, [[4, true], [5, true], [6, true]]))).toBe(true); // prettier-ignore
    // One with a new number counts as well: it is the disk that matters.
    expect(putBack(h, read(after, [[4, true], [6, true], [7, true]]))).toBe(true); // prettier-ignore
    expect(putBack(h, read(after, [[4, true], [5, false], [6, true]]))).toBe(false); // prettier-ignore
    expect(putBack(h, read(after, [[4, true], [6, true]]))).toBe(false); // prettier-ignore
    // Read before it was cancelled: that says nothing.
    expect(putBack(h, read('2027-01-01T09:00:00Z', [[4, true], [5, true], [6, true]]))).toBeNull(); // prettier-ignore
  });
});
