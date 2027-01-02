// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { againstDisk, diskRulesOf, swapNews } from '../src/engine/diskRoles.ts';
import { illPools } from '../src/engine/poolRepair.ts';
import { toHash } from '../src/lib/hashNav.ts';
import { lineGo } from '../src/lib/lineHelpGo.ts';
import { parseHash } from '../src/lib/routes.ts';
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

describe('round 32', () => {
  const system = (f: ServerFacts) => {
    const add = (name: string, serial: string) => f.disks.push({ ...structuredClone(f.disks[0]!), name, serial, used: true }); // prettier-ignore
    add('sdy', `SYS-${f.host}-1`);
    add('sdz', `SYS-${f.host}-2`);
    f.diskUse = [...(f.diskUse ?? []), { kind: 'system', name: 'rpool', storages: [], disks: ['sdy', 'sdz'] } as never]; // prettier-ignore
    f.zfs = [{ name: 'rpool', well: true } as never];
  };
  const ill = (f: ServerFacts) => void (f.zfs = [{ name: 'rpool', well: false } as never]);
  const copyBlock = (t: ReturnType<typeof begun>, servers: ReturnType<ReturnType<typeof begun>['read']>) =>
    t.plan(servers).change.find((x) => x.id.endsWith('.boot.copy'))!.commands!; // prettier-ignore

  it('the block that copies the system writes on no disk once the new one is in the mirror', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, system);
    const servers = t.read((f) => {
      if (!host(f, 'pve1')) return;
      f.disks.find((d) => d.name === 'sdz')!.serial = 'NEW-1';
      f.diskUse!.find((u) => u.kind === 'system')!.disks = ['sdy'];
    });
    const block = copyBlock(t, servers);
    /** Every line by itself, as in a terminal: one that fails does not stop the next. */
    const run = (mirror: string) => {
      const tools = `
        ls() { echo "/dev/disk/by-id/ata-NEW-1"; echo "/dev/disk/by-id/ata-SYS-pve1-1"; }; readlink() { echo /dev/sdz; }; lsblk() { :; }
        sgdisk() { echo "WRITES $*"; }
        zpool() { if [ "$1" = status ]; then printf '%b' '${mirror}'; else echo "ZPOOL $*"; fi; }`;
      const lines = block.split('\n').map((l) => `eval ${JSON.stringify(l).replace(/\$/g, '\\$').replace(/`/g, '\\`')}`); // prettier-ignore
      // The last guard ends a script; in a terminal it only ends its own line.
      return spawnSync('bash', ['-c', `${tools}\n${lines.join('\n')}\ntrue`]).stdout.toString(); // prettier-ignore
    };
    const row = (name: string, state: string) => `\\t    ${name}  ${state}  0  0  0\\n`;
    const first = run(row('/dev/sdy3', 'ONLINE') + row('sdq3', 'OFFLINE'));
    expect(first.match(/WRITES/g)).toHaveLength(2);
    expect(first).toContain('ZPOOL replace -f rpool sdq3');
    // Pasted again: it is in the mirror, also while ZFS still copies and the old one stands there.
    expect(run(row('/dev/sdy3', 'ONLINE') + row('/dev/sdz3', 'ONLINE'))).not.toContain('WRITES');
    expect(run(row('sdq3', 'OFFLINE') + row('/dev/sdz3', 'ONLINE'))).not.toContain('WRITES');
  });

  it('a mirror that is still broken proves no copy, and no healthy cluster', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, system);
    const put = (f: ServerFacts) => host(f, 'pve1') && void (f.disks.find((d) => d.name === 'sdz')!.serial = 'NEW-1'); // prettier-ignore
    expect(t.proven(t.read(put))).toContain('change.repair.pve1.boot.copy');
    expect(t.proven(t.read((f) => (put(f), ill(f))))).not.toContain('change.repair.pve1.boot.copy');
    const other = begun({ kind: 'osd', node: 1 }, system);
    const after = (servers: ReturnType<typeof other.read>) => {
      const s = other.s();
      const plan = other.plan(servers);
      return provenSteps(plan, s.change!, s.config, servers, () => true, Date.parse(LATER), 'en', other.p.guests).some((k) => k.startsWith('change.after.health')); // prettier-ignore
    };
    expect(after(other.read((f) => void (f.host === 'pve2' && ill(f))))).toBe(false);
  });

  it('each red line of a pool leads to that pool on that server', () => {
    const t = begun({ kind: 'osd', node: 1 }, system);
    const servers = t.read((f) => void (f.host === 'pve2' && ill(f)));
    const [line] = illPools(Object.values(servers), 'en');
    expect(lineGo(line!, t.p.config, undefined)).toMatchObject({ route: { view: 'change', repair: { kind: 'boot-disk', node: 2 } } }); // prettier-ignore
    const pool = { ...line!, host: 'pve1', pools: ['tank'] };
    const go = lineGo(pool, t.p.config, undefined) as { route: Parameters<typeof toHash>[0] };
    expect(parseHash(toHash(go.route))).toEqual({ view: 'change', repair: { kind: 'pool-disk', node: 1, pool: 'tank' } }); // prettier-ignore
  });

  it('a disk that was swapped before the change was begun is the new one', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, (f) => {
      system(f);
      if (f.host !== 'pve1') return;
      const d = f.disks.find((x) => x.name === 'sdz')!;
      d.serial = 'NEW-1';
      d.used = false;
      f.diskUse!.find((u) => u.kind === 'system')!.disks = ['sdy'];
    });
    const servers = t.read();
    expect(t.proven(servers)).toEqual(['change.repair.pve1.boot.swap']);
    expect(copyBlock(t, servers)).toContain('grep -m1 NEW-1');
    const rules = diskRulesOf(t.s().change!, 'pve1', servers)!;
    expect(againstDisk('NEW-DISK', '/dev/disk/by-id/ata-NEW-1', rules, {}, 'en')).toBe('');
  });

  it('what a repair in between has replaced, the change that waited does not want back', () => {
    const t = begun({ kind: 'osd', node: 1 }, system);
    t.s().startRepair('Boot disk', { kind: 'boot-disk', node: 1 });
    const servers = t.read((f) => host(f, 'pve1') && void (f.disks.find((d) => d.name === 'sdz')!.serial = 'NEW-1')); // prettier-ignore
    for (const [n, f] of Object.entries(servers)) t.s().storeServer(Number(n), f);
    t.s().finishChange('Before');
    const { change } = t.s();
    expect(change?.repair?.kind).toBe('osd');
    expect(swapNews(change!, t.s().servers['1'], 'en').wrong).toEqual([]);
    expect(change!.disksWere!.filter((d) => d.serial === 'NEW-1')).toHaveLength(1);
    // And it is known as one of ours, whoever looks for a foreign disk.
    expect(t.s().servers['1']!.ours).toEqual(['NEW-1']);
  });

  it('cancelled after the disk was taken offline, it says how it goes back', () => {
    const t = begun({ kind: 'boot-disk', node: 1 }, system);
    const undo = (servers: ReturnType<typeof t.read>) =>
      undoOf(t.s().change!, [], servers).join('\n');
    expect(undo(t.read(ill))).toContain('zpool online rpool');
    expect(undo(t.read())).toBe('');
  });
});
