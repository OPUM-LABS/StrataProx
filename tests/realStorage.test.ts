// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { readPoolLayouts } from '../src/engine/diskUse.ts';
import {
  diskDifferences,
  realUses,
  unusedDisks,
  diskPurpose,
  withRealDisks,
} from '../src/engine/realStorage.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, type TopologyOptions } from '../src/engine/topology.ts';
import { poolsOf } from '../src/engine/topologyLive.ts';
import { reachOf, saysOf } from '../src/engine/topologyReach.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { storageTable } from '../src/engine/storageTable.ts';
import { fillLines } from '../src/engine/storageFill.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { disksOn, planStorages } from '../src/model/extraStorage.ts';
import { ServerFactsSchema } from '../src/model/serverFacts.ts';
import { fakeServer, SERVERS, type Raw } from './clusterFixture.ts';

/** Servers that grew over the years: no two alike, and pools that only containers use. */
const TB = 1e12;
const disk = (name: string, tb: number, more: Raw = {}, children: Raw[] = []): Raw => ({
  ...{ name, path: `/dev/${name}`, size: tb * TB, type: 'disk', rota: false, tran: 'sata' },
  ...{ model: 'Disk', serial: `SN-${name}`, rm: false, children, ...more },
});
const nvme = { tran: 'nvme' };
const hdd = { tran: 'sas', rota: true };
const part = (name: string, more: Raw): Raw => ({ name, path: `/dev/${name}`, type: 'part', ...more }); // prettier-ignore
const lvm = (name: string, mountpoint: string | null = null): Raw => ({ name, path: `/dev/mapper/${name}`, type: 'lvm', mountpoint }); // prettier-ignore
const member = (d: string, label: string, tb: number, kind = hdd, uuid = ''): Raw =>
  disk(d, tb, kind, [part(`${d}1`, { fstype: 'zfs_member', label, partuuid: uuid })]);
const system = (d: string, tb: number, more: Raw = {}): Raw =>
  disk(d, tb, more, [
    part(`${d}p2`, { fstype: 'vfat', mountpoint: '/boot/efi' }),
    part(`${d}p3`, { fstype: 'LVM2_member', children: [lvm('pve-swap', '[SWAP]'), lvm('pve-root', '/')] }), // prettier-ignore
  ]);

const CFG = `dir: local
	path /var/lib/vz
	content iso,vztmpl

lvmthin: vm-fast
	thinpool vm-fast
	vgname vm-fast
	content rootdir,images
	nodes pve1,pve2

dir: incoming
	path /incoming
	content images
	nodes pve1`;
const pool = (name: string, layout: string, members: string[]) =>
  `  pool: ${name}\n state: ONLINE\nconfig:\n\n\tNAME  STATE  READ WRITE CKSUM\n\t${name}  ONLINE 0 0 0\n\t  ${layout}  ONLINE 0 0 0\n${members.map((m) => `\t    ${m}  ONLINE 0 0 0`).join('\n')}\n\nerrors: No known data errors\n`; // prettier-ignore
const CONTAINER = `# /etc/pve/nodes/pve1/lxc/200.conf
rootfs: vm-fast:vm-200-disk-0,size=8G
mp0: /deep/films,mp=/films
lxc.mount.entry: /quick/docs srv/docs none rbind,create=dir 0 0`;

function raws(): Raw[] {
  const [a, b, c] = SERVERS.map((s) => fakeServer(s)) as [Raw, Raw, Raw];
  for (const r of [a, b, c]) {
    r.guestConfigs = CONTAINER;
    r.guests = [{ vmid: 200, type: 'lxc', name: 'media', node: 'pve1', status: 'running', maxcpu: 2, maxmem: 2 ** 31, maxdisk: 8e9 }]; // prettier-ignore
    r.storage = { storageCfg: CFG, pveStorage: [], cephStatus: null };
  }
  const status = (list: [string, string, number, number][]) =>
    list.map(([storage, type, used, total]) => ({ storage, type, active: 1, used: used * TB, total: total * TB })); // prettier-ignore
  const pv = (list: [string, string][]) => ({
    report: [{ pv: list.map(([pv_name, vg_name]) => ({ pv_name, vg_name })) }],
  });
  const thin = (d: string, tb: number) =>
    disk(d, tb, { ...nvme, fstype: 'LVM2_member' }, [
      // A guest with a pool of its own in its disk: that is not one of the server.
      { ...lvm('vm--fast-vm--7--disk--0'), fstype: 'zfs_member', label: 'rpool' },
    ]);
  Object.assign(a.storage, {
    disks: {
      blockdevices: [
        system('sda', 0.75),
        thin('nvme0n1', 2),
        disk('nvme1n1', 1.02, nvme, [part('nvme1n1p1', { fstype: 'LVM2_member', children: [lvm('data-in', '/incoming')] })]), // prettier-ignore
        member('sdb', 'quick', 7.68, { tran: 'sata' } as never),
        member('sdc', 'quick', 7.68, { tran: 'sata' } as never),
        ...['sdd', 'sde', 'sdf', 'sdg'].map((d) => member(d, 'deep', 12)),
        disk('sdh', 4),
      ],
    },
    pvs: pv([['/dev/sdap3', 'pve'], ['/dev/nvme0n1', 'vm-fast'], ['/dev/nvme1n1p1', 'data']]), // prettier-ignore
    zpoolStatus: `${pool('deep', 'raidz1-0', ['w', 'x', 'y', 'z'])}\n${pool('quick', 'mirror-0', ['u', 'v'])}`, // prettier-ignore
    zpoolList: `deep\t${48 * TB}\t${40 * TB}\tONLINE\nquick\t${7.6 * TB}\t${3 * TB}\tONLINE`,
    zfsList: `deep\t${30 * TB}\t${5 * TB}\t/deep\nquick\t${3 * TB}\t${4.5 * TB}\t/quick`,
  });
  a.checks = { storageStatus: status([['local', 'dir', 0.1, 0.74], ['vm-fast', 'lvmthin', 0.8, 1.97], ['incoming', 'dir', 0.3, 1.02]]) }; // prettier-ignore
  Object.assign(b.storage, {
    disks: { blockdevices: [system('nvme1n1', 1.02, nvme), thin('nvme0n1', 1.02), ...['sda', 'sdb', 'sdc'].map((d) => member(d, '', 20, hdd, `uuid-${d}`))] }, // prettier-ignore
    pvs: pv([
      ['/dev/nvme1n1p3', 'pve'],
      ['/dev/nvme0n1', 'vm-fast'],
    ]),
    // Without a label: by the partitions the pool names.
    zpoolStatus: pool('deep', 'raidz1-0', ['uuid-sda', '/dev/sdb1', 'ata-Disk_SN-sdc-part1']),
    zpoolList: `deep\t${60 * TB}\t${30 * TB}\tONLINE`,
  });
  b.checks = {
    storageStatus: status([
      ['local', 'dir', 0.1, 1],
      ['vm-fast', 'lvmthin', 0.1, 1],
    ]),
  };
  Object.assign(c.storage, {
    disks: { blockdevices: [system('nvme0n1', 0.512, nvme), disk('sda', 0.48, { tran: 'usb' }, [part('sda1', { fstype: 'exfat', mountpoint: '/mnt/log' })])] }, // prettier-ignore
    pvs: pv([['/dev/nvme0n1p3', 'pve']]),
  });
  c.checks = { storageStatus: status([['local', 'dir', 0.2, 0.5]]) };
  return [a, b, c];
}
const servers = Object.fromEntries(raws().map((r, i) => [String(i + 1), factsOf(r)]));
const say = (node: number) =>
  realUses(servers, node)!.map((u) => [u.storages.join() || u.path || u.kind, u.set.map((d) => d.sizeTb).join('+')]); // prettier-ignore

describe('what the disks of a server are for', () => {
  it('is told for each server by itself', () => {
    expect(say(1)).toEqual([
      ['local', '0.75'],
      ['vm-fast', '2'],
      ['incoming', '1.02'],
      ['/deep', '12+12+12+12'],
      ['/quick', '7.68+7.68'],
    ]);
    expect(say(2)).toEqual([['local', '1.02'], ['vm-fast', '1.02'], ['/deep', '20+20+20']]); // prettier-ignore
    expect(say(3)).toEqual([['local', '0.512'], ['/mnt/log', '0.48']]); // prettier-ignore
    expect(realUses(servers, 1)!.map((u) => u.kind)).toEqual(['system', 'volume', 'folder', 'zfs', 'zfs']); // prettier-ignore
    expect(unusedDisks(servers, 1)).toEqual([{ sizeTb: 4, media: 'ssd', bus: 'sata' }]);
    expect(diskPurpose(servers['1']!, 'nvme1n1', 'System')).toBe('incoming');
    expect(diskPurpose(servers['1']!, 'sda', 'System')).toBe('System');
    for (const f of Object.values(servers)) expect(ServerFactsSchema.safeParse(f).success).toBe(true); // prettier-ignore
  });

  it('says how full a pool is by what fits, not by the raw size of its disks', () => {
    const [, , , deep] = realUses(servers, 1)!;
    expect(deep).toMatchObject({ layout: 'raidz1', sizeBytes: 35 * TB, usedBytes: 30 * TB });
    // Without the list of ZFS: the raw size without what is there for safety.
    expect(realUses(servers, 2)![2]).toMatchObject({ sizeBytes: 40 * TB, usedBytes: 20 * TB });
  });

  it('names the containers with folders on it, on their server only', () => {
    const on = (node: number, name: string) =>
      realUses(servers, node)!
        .find((u) => u.name === name)!
        .guests.map((g) => g.name);
    expect([on(1, 'deep'), on(1, 'quick'), on(2, 'deep')]).toEqual([['media'], ['media'], []]);
  });

  it('takes all disks of Ceph as one, though each is a volume group of its own', () => {
    const [raw] = raws();
    const osd = (d: string) => disk(d, 3.84, nvme, [lvm(`ceph--${d}-osd`)]);
    raw!.storage.disks.blockdevices = [system('sda', 0.75), osd('nvme0n1'), osd('nvme1n1')];
    raw!.storage.pvs = { report: [{ pv: [['/dev/sdap3', 'pve'], ['/dev/nvme0n1', 'ceph-1'], ['/dev/nvme1n1', 'ceph-2']].map(([pv_name, vg_name]) => ({ pv_name, vg_name })) }] }; // prettier-ignore
    delete raw!.storage.zpoolStatus;
    expect(factsOf(raw!).diskUse!.map((u) => [u.kind, u.disks])).toEqual([['system', ['sda']], ['ceph', ['nvme0n1', 'nvme1n1']]]); // prettier-ignore
  });

  it('reads the layouts, without spares, logs and a disk that is being replaced twice', () => {
    const text = `  pool: a\nconfig:\n\tNAME\n\ta\n\t  mirror-0\n\t    d1\n\t    d2\n\t  mirror-1\n\t    d3\n\t    d4\n\tlogs\n\t  d5\n\tspares\n\t  d6\n\nerrors: No\n  pool: b\nconfig:\n\tNAME\n\tb\n\t  d7\n\nerrors: No\n  pool: c\nconfig:\n\tNAME\n\tc\n\t  d8\n\t  d9\n`; // prettier-ignore
    expect(readPoolLayouts(text)).toMatchObject([
      { name: 'a', layout: 'mirror', disks: 4, groups: 2, members: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'] }, // prettier-ignore
      { name: 'b', layout: 'single', disks: 1 },
      { name: 'c', layout: 'stripe', disks: 2 },
    ]);
  });
});

describe('the table of the storages', () => {
  const imported = (list: Raw[]) => {
    const r = importCluster(list, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const { config } = imported(raws());
  const table = storageTable(config, servers)!;

  it('has every storage once, with what each server gives it', () => {
    expect(table.columns.map((c) => c.servers.map((s) => s.host))).toEqual([['pve1'], ['pve2'], ['pve3']]); // prettier-ignore
    expect(table.rows.map((r) => [r.kind, r.name, r.cells.map((c) => c.length).join('')])).toEqual([
      ['system', '', '111'],
      ['storage', 'vm-fast', '110'],
      ['storage', 'incoming', '100'],
      ['beside', 'deep', '110'],
      ['beside', 'quick', '100'],
      ['beside', '/mnt/log', '001'],
    ]);
    // On the same disks as the system: no row of its own.
    expect(table.rows[0]!.storages).toEqual(['local']);
    expect(table.rows.filter((r) => r.main).map((r) => r.name)).toEqual(['vm-fast']);
  });

  it('says what needs a look, the worst first, and nothing twice', () => {
    expect(table.looks).toMatchObject([
      { what: 'full', percent: 86, host: 'pve1', row: 'zfs deep' },
    ]);
    const worse = structuredClone(servers);
    const told = {
      used: 90,
      hours: 9000,
      written: 1e14,
      healthy: true,
      errors: null,
      recent: null,
    };
    worse['2']!.disks.find((d) => d.name === 'nvme0n1')!.wear = told;
    worse['1']!.disks.find((d) => d.name === 'sdd')!.wear = { ...told, used: null, moved: 4 };
    worse['1']!.zfs = [{ name: 'quick', well: false }];
    expect(storageTable(config, worse)!.looks.map((l) => [l.what, l.row, l.host, l.bad])).toEqual([
      ['full', 'zfs deep', 'pve1', true],
      ['pool', 'zfs quick', 'pve1', true],
      ['disk', 'vm-fast', 'pve2', true],
      ['disk', 'zfs deep', 'pve1', false],
    ]);
  });

  it('puts servers that are alike into one column when there are many, and says who was not read', () => {
    const c = structuredClone(config);
    c.cluster.nodeCount = 6;
    // 4 and 5 are like 3; nobody read 6.
    const like = (host: string) => ({ ...structuredClone(servers['3']!), host });
    const many = storageTable(c, { ...servers, '4': like('pve4'), '5': like('pve5') })!;
    expect(many.columns.map((x) => [x.servers.length, x.unread])).toEqual([[1, false], [1, false], [3, false], [1, true]]); // prettier-ignore
    expect(many.rows[0]!.cells.map((x) => x.length)).toEqual([1, 1, 3, 0]);
    expect(storageTable(c, {})).toBeNull();
  });
});

describe('the main drawing', () => {
  const { project } = (() => {
    const r = importCluster(raws(), createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r;
  })();
  const { config } = project;
  const plan = planNetwork(config);
  const pools = poolsOf(config, servers);
  const draw = (width: number, more: TopologyOptions = {}) =>
    buildTopology(config, plan, 'en', { width, pools, ...more });

  it('has a box for each pool under its server, and its disks in the server', () => {
    const topo = draw(900);
    const mine = topo.boxes.filter((b) => b.id.startsWith('pool-'));
    expect(mine.map((b) => [b.id, b.title])).toEqual([['pool-1-deep', 'deep'], ['pool-1-quick', 'quick'], ['pool-2-deep', 'deep'], ['pool-3-/mnt/log', '/mnt/log']]); // prettier-ignore
    for (const b of mine) {
      const server = topo.nodes.find((n) => n.servers[0] === Number(b.id.split('-')[1]))!;
      expect([b.x, b.w]).toEqual([server.x, server.w]);
      expect(b.y).toBeGreaterThan(server.y + server.h);
      expect(b.y + b.h).toBeLessThan(topo.height);
    }
    expect(mine[0]).toMatchObject({ sub: '4 × 12 TB · RAIDZ1 · 86 %', fill: { percent: 86, limit: 0.8 } }); // prettier-ignore
    const parts = topo.nodes[0]!.front!.parts.map((p) => p.key);
    expect(parts.filter((k) => k === 'disk:1:deep')).toHaveLength(4);
    const lit = reachOf(topo, 'pool-1-deep')!.lit;
    expect(['disk:1:deep', 'node1', 'pool-1-deep'].every((k) => lit.has(k))).toBe(true);
    expect(lit.has('disk:1:quick')).toBe(false);
    expect(saysOf(topo, 'pool-1-deep', MESSAGES.en)?.title).toBe('deep');
  });

  it('loses them with their server, and names them in a line for a group of servers', () => {
    const lost = draw(900, { failure: { kind: 'server', node: 1 } });
    expect(lost.boxes.filter((b) => b.id.startsWith('pool-') && b.failed).map((b) => b.id)).toEqual(['pool-1-deep', 'pool-1-quick']); // prettier-ignore
    expect(buildTopology(config, plan, 'en', { width: 900 }).boxes.some((b) => b.id.startsWith('pool-'))).toBe(false); // prettier-ignore
  });

  it('stands below what is wired to the servers, and covers nothing', () => {
    const c = createDefaultProject().config;
    c.cluster = { ...c.cluster, deployment: 'cluster', nodeCount: 3 };
    c.storage.primary = 'ceph';
    for (const width of [760, 1200]) {
      const topo = buildTopology(c, undefined, 'en', { width, pools });
      const mine = topo.boxes.filter((b) => b.id.startsWith('pool-') && b.h > 0);
      const ceph = topo.boxes.find((b) => b.id === 'ceph')!;
      for (const b of mine) {
        expect(b.y).toBeGreaterThan(ceph.y + ceph.h);
        const over = topo.boxes.filter((o) => o !== b && o.h > 0 && o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h); // prettier-ignore
        expect(over.map((o) => o.id)).toEqual([]);
        expect(b.y + b.h).toBeLessThan(topo.height);
      }
      expect(topo.nodes.some((n) => n.tiles) || mine.length === 4).toBe(true);
    }
  });
});

describe('the design of a cluster that was read', () => {
  const result = importCluster(raws(), createDefaultProject());
  const config = result.ok ? result.project.config : undefined!;

  it('has the disks of each server from the start', () => {
    const [main, incoming] = planStorages(config);
    expect(main).toMatchObject({ id: 'vm-fast', nodes: [1, 2] });
    expect([1, 2, 3].map((n) => disksOn(config, main!, n))).toEqual([
      { disks: 1, sizeTb: 2, media: 'nvme' },
      { disks: 1, sizeTb: 1.02, media: 'nvme' },
      null,
    ]);
    expect(disksOn(config, incoming!, 1)).toEqual({ disks: 1, sizeTb: 1.02, media: 'nvme' });
    expect(diskDifferences(config, servers)).toEqual([]);
  });

  it('can take them over later, when it was made before that', () => {
    const old = structuredClone(config);
    delete old.storage.local.nodes;
    Object.assign(old.storage.local, { sizeTb: 1.97, media: 'ssd' });
    old.storage.extra.forEach((e) => delete e.disks);
    expect(diskDifferences(old, servers).map((d) => [d.id, d.host, d.design?.sizeTb ?? null, d.real.sizeTb])).toEqual([['vm-fast', 'pve1', 1.97, 2], ['vm-fast', 'pve2', 1.97, 1.02], ['incoming', 'pve1', null, 1.02]]); // prettier-ignore
    expect(withRealDisks(old, servers).storage).toEqual(config.storage);
    // What no server tells stays as somebody entered it.
    expect(withRealDisks(old, {})).toBe(old);
  });

  it('is told what is tight: a pool from 80 % on, and RAIDZ1 with large disks', () => {
    const lines = fillLines(config, servers, 'en');
    expect(lines.map((l) => [l.text, l.help])).toEqual([['pve1 /deep is 86 % full', 'poolFull']]);
    const { findings } = evaluate(config, {}, undefined, 'en', servers, []);
    const hit = findings.find((f) => f.ruleId === 'live.raidz1-large');
    expect(hit?.items?.map((i) => `${i.name}: ${i.note}`)).toEqual(['pve1 deep: 4 × 12 TB', 'pve2 deep: 3 × 20 TB']); // prettier-ignore
  });
});
