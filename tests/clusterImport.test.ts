// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster, type ImportLine } from '../src/engine/clusterImport.ts';
import { collectorRoots } from '../src/engine/collector.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { compareServer, serverMarks } from '../src/engine/serverImport.ts';
import { guestNotices } from '../src/engine/guestList.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { mainStorageId } from '../src/model/extraStorage.ts';
import { newProject } from '../src/store/newProject.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { hostName } from '../src/model/naming.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { fakeCluster, fakeServer, SERVERS, STORAGE_CFG, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const run = (roots: Raw[]) => {
  const r = importCluster(roots, createDefaultProject());
  if (!r.ok) throw new Error(`${r.error} ${r.detail ?? ''}`);
  return { ...r, config: r.project.config };
};
const of = (lines: ImportLine[], state: ImportLine['state']) =>
  lines.filter((l) => l.state === state).map((l) => l.text);

describe('import of a running cluster', () => {
  it('plans the backup server as a VM when it is one of the guests', () => {
    const named = (name: string, ip?: string) =>
      run(
        fakeCluster((s) => {
          s.guests[1].name = name;
          if (ip) s.guestConfigs = s.guestConfigs.replace('ip=10.0.100.21/24', `ip=${ip}/24`);
        }),
      );
    const place = (r: ReturnType<typeof run>) => r.config.backup.pbsPlacement;
    const sure = named('gpu', '192.168.10.60');
    expect(place(sure)).toBe('vm');
    expect(of(sure.lines, 'found').join()).toContain('as the guest gpu (101)');
    expect(sure.config.meta.unread).not.toContain('backup.pbs-in-cluster');
    const guess = named('my-bkp');
    expect(place(guess)).toBe('vm');
    expect(of(guess.lines, 'unclear').join()).toContain('the guest my-bkp (101) is the backup');
    const none = run(fakeCluster());
    expect(place(none)).toBe('dedicated');
    expect(of(none.lines, 'missing').join()).toContain('Where the backup server runs');
  });

  it('takes over servers, names, addresses and options', () => {
    const { config, project } = run(fakeCluster());
    expect(config.meta).toMatchObject({ name: 'prod', mode: 'existing', running: true });
    expect(config.install).toMatchObject({
      done: true,
      country: 'ch',
      timezone: 'Europe/Zurich',
    });
    expect(config.cluster).toMatchObject({
      deployment: 'cluster',
      nodeCount: 3,
      clusterName: 'prod',
      haRequired: true,
      qdevice: 'none',
    });
    expect([1, 2, 3].map((n) => hostName(config, n))).toEqual(['pve1', 'pve2', 'pve3']);
    expect(config.network.addressing).toMatchObject({
      gateway: '192.168.10.1',
      dnsServer: '192.168.10.2',
      domain: 'example.net',
      firstHostId: 11,
    });
    expect(Object.keys(project.servers)).toEqual(['1', '2', '3']);
  });

  it('plans the networks and ports as they are', () => {
    const { config } = run(fakeCluster());
    const plan = planNetwork(config);
    expect(plan.assignments.map((a) => `${a.role} ${a.link} ${a.vlan ?? '-'} ${a.subnet}`)).toEqual(
      [
        'management eno1 - 192.168.10.0/24',
        'corosync0 eno2 - 192.168.20.0/24',
        'corosync1 eno1 - 192.168.10.0/24',
        'vm bond0 100 10.0.100.0/24',
        'storage bond0 30 192.168.30.0/24',
        'cephPublic bond0 30 192.168.30.0/24',
        'migration bond0 30 192.168.30.0/24',
      ],
    );
    expect(plan.links.find((l) => l.name === 'bond0')?.bondMode).toBe('802.3ad');
    expect(config.network.jumboFramesStorage).toBe(true);
  });

  it('reads Ceph from its OSDs and keeps the real storage names', () => {
    const { config } = run(fakeCluster());
    expect(config.storage.ceph).toEqual({
      osdsPerNode: 3,
      osdSizeTb: 3.84,
      media: 'nvme',
      replicas: 3,
      plannedDataTb: 2.3,
      // Not told by this read: the older one, as a new server can only go up from it.
      release: 'squid',
      // Commands about the pool need its own name, not that of the storage.
      pool: 'vmdata',
    });
    expect(mainStorageId(config)).toBe('ceph_vms');
    // Another main storage gets the plan's own name again.
    expect(
      mainStorageId({ ...config, storage: { ...config.storage, primary: 'shared-file' } }),
    ).toBe('nas-vm');
    expect(config.storage.extra).toMatchObject([
      { id: 'NAS_iso', kind: 'shared-file', content: ['iso', 'vztmpl'], addresses: ['192.168.30.50'] }, // prettier-ignore
    ]);
  });

  it('shows a server with other disks, and one without any', () => {
    const { config, lines } = run(
      fakeCluster((s) => {
        const nodes = s.storage.cephOsdTree.nodes;
        nodes.find((n: Raw) => n.name === 'pve2').children = [3];
        nodes.find((n: Raw) => n.name === 'pve3').children = [];
      }),
    );
    expect(config.storage.ceph.nodes).toEqual({
      '2': { osdsPerNode: 1, osdSizeTb: 3.84, media: 'nvme' },
    });
    expect(of(lines, 'unclear').join()).toContain('No Ceph disks: pve3');
  });

  it('takes over the backup server, its job and how long backups stay', () => {
    const { config } = run(fakeCluster());
    expect(config.backup).toMatchObject({
      solution: 'pbs',
      pbsAddress: '192.168.10.60',
      encrypt: true,
      schedule: '22:30',
      repository: 'enterprise',
      subscription: 'standard',
      retention: { last: 0, daily: 7, weekly: 3, monthly: 0, yearly: 0 },
    });
  });

  it('adds every guest with storage, network, address, start and HA; templates stay out', () => {
    const { project, config } = run(fakeCluster());
    expect(project.guests).toMatchObject([
      { id: 100, name: 'web', storage: 'ceph_vms', network: 'vmbr0', onboot: true, ha: true },
      { id: 101, address: '10.0.100.21/24', gateway: '10.0.100.1', device: 'pci', ha: false },
      { id: 200, kind: 'container', memoryGb: 0.5, address: '10.0.200.5/24' },
    ]);
    const plan = planNetwork(config);
    const problems = project.guests.map((g) => guestNotices(g, [], config, plan).notes.length);
    // The container is in a second VLAN: a network of its own, so the switch ports have it too.
    expect(problems).toEqual([0, 0, 0]);
    expect(config.network.guestVlans).toEqual([{ vlan: 200, name: '', subnet: '10.0.200.0/24' }]);
    const trunks = switchPortPlan(config, plan).switches.flatMap((s) => s.rows);
    expect(trunks.some((r) => r.tagged.includes(200))).toBe(true);
  });

  it('says what it could not match and what nobody told', () => {
    const { lines } = run(fakeCluster());
    expect(of(lines, 'unclear')).toEqual([]);
    expect(of(lines, 'found')).toContain('Further networks for guests: VLAN 200 on vmbr0');
    expect(of(lines, 'missing')).toHaveLength(6);
  });

  it('agrees with the servers afterwards, and survives an export', () => {
    const { project, config } = run(fakeCluster());
    for (const [node, facts] of Object.entries(project.servers)) {
      const report = compareServer(config, Number(node), facts, project.servers);
      expect(report.lines.filter((l) => l.kind === 'change')).toEqual([]);
      // Known to be in use: no word about fresh installs.
      expect(report.lines.map((l) => l.text).join()).not.toContain('Import existing cluster');
    }
    const marks = Object.values(serverMarks(config, project.servers));
    expect(marks.every((m) => m.state === 'from')).toBe(true);
    const back = parseProjectFile(serializeProject(project));
    expect(back.ok && back.project).toEqual(project);
  });
});

describe('clusters that do not fit the plan', () => {
  it('reads files of the older script and names what they lack', () => {
    const { config, lines, project } = run(
      fakeCluster((s) => {
        for (const k of ['cephConf', 'cephPools', 'cephDf']) delete s.storage[k];
        for (const k of ['haResources', 'jobs', 'datacenter']) delete s.cluster[k];
        delete s.guestConfigs;
      }),
    );
    expect(config.storage.ceph.osdsPerNode).toBe(3);
    expect(project.guests).toHaveLength(3);
    const missing = of(lines, 'missing').join('\n');
    for (const part of ['networks of Ceph', 'The backup job', 'network of the guests', 'copies'])
      expect(missing).toContain(part);
  });

  it('names a server the file does not have', () => {
    const { config, lines, project } = run([fakeServer(SERVERS[0]!), fakeServer(SERVERS[2]!)]);
    expect(config.cluster.nodeCount).toBe(3);
    expect(Object.keys(project.servers)).toEqual(['1', '3']);
    expect(of(lines, 'missing').join()).toContain('Not in the file: pve2');
  });

  it('keeps addresses that do not count up', () => {
    const { config, lines } = run(
      fakeCluster((s, i) => {
        if (i === 2) s.network.addresses[1].addr_info[0].local = '192.168.20.99';
      }),
    );
    expect(config.network.addressing.firstHostId).toBe(11);
    expect(config.network.addressing.own).toEqual({ '3': { corosync0: '192.168.20.99' } });
    expect(of(lines, 'found').join()).toContain('pve3 192.168.20.99');
  });

  it('orders the servers by address when their names do not', () => {
    const rename: Record<string, string> = { pve1: 'zeus', pve2: 'apollo', pve3: 'hera' };
    const named = JSON.parse(
      JSON.stringify(fakeCluster()).replace(/\bpve[123]\b/g, (m) => rename[m]!),
    ) as Raw[];
    const { config, lines } = run(named);
    expect([1, 2, 3].map((n) => hostName(config, n))).toEqual(['zeus', 'apollo', 'hera']);
    expect(of(lines, 'unclear').join()).not.toContain('counts addresses up');
  });

  it('takes one server with its own ZFS pool', () => {
    const one = fakeServer(SERVERS[0]!);
    one.cluster = { status: [{ type: 'node', name: 'pve1' }], corosync: null, ha: null };
    one.storage.storageCfg = 'zfspool: tank\n\tpool tank/vm\n\tcontent images,rootdir';
    one.storage.zpoolList = 'tank\t7680000000000\t100\tONLINE';
    one.storage.zpoolStatus =
      '  pool: tank\n state: ONLINE\nconfig:\n\n\tNAME STATE\n\ttank ONLINE\n\t  mirror-0 ONLINE\n\t    nvme-a ONLINE\n\t    nvme-b ONLINE\n\t  mirror-1 ONLINE\n\t    nvme-c ONLINE\n\t    nvme-d ONLINE\n\tlogs\n\t  nvme-e ONLINE\n\nerrors: No known data errors';
    one.storage.cephStatus = null;
    one.storage.cephOsdTree = null;
    one.storage.cephConf = null;
    const { config } = run([one]);
    expect(config.cluster).toMatchObject({ deployment: 'standalone', nodeCount: 1 });
    expect(config.storage.primary).toBe('zfs-replication');
    expect(config.storage.zfs).toMatchObject({
      place: 'own',
      layout: 'mirror',
      disksPerNode: 4,
      diskSizeTb: 3.84,
      media: 'nvme',
    });
    expect(mainStorageId(config)).toBe('tank');
  });

  it('takes over an SDN zone', () => {
    const { config, project } = run(
      fakeCluster((s) => {
        s.network.sdn =
          '# /etc/pve/sdn/zones.cfg\nvlan: prod\n\tbridge vmbr0\n\tipam pve\n# /etc/pve/sdn/vnets.cfg\nvnet: web\n\tzone prod\n\talias Web (DMZ)\n\ttag 100\nvnet: db\n\tzone prod\n\ttag 110\n# /etc/pve/sdn/subnets.cfg\nsubnet: prod-10.0.100.0-24\n\tvnet web\n\tgateway 10.0.100.1';
        s.guestConfigs = s.guestConfigs.replaceAll('bridge=vmbr0', 'bridge=web');
      }),
    );
    expect(config.network.stack).toBe('sdn');
    expect(config.network.sdn).toMatchObject({
      zoneType: 'vlan',
      zoneId: 'prod',
      vnets: [
        { id: 'web', alias: 'Web (DMZ)', tag: 100, subnet: '10.0.100.0/24', gateway: '10.0.100.1' },
        { id: 'db', tag: 110, subnet: '' },
      ],
    });
    expect(project.guests[0]!.network).toBe('web');
  });

  it('takes the storage most guests are on, and a SAN over Fibre Channel', () => {
    const { config, lines } = run(
      fakeCluster((s) => {
        s.storage.storageCfg = `${STORAGE_CFG}\n\nlvm: san1\n\tvgname vg-san\n\tshared 1\n\tcontent images,rootdir`;
        s.storage.disks.blockdevices.push({ name: 'sdx', size: 8e12, tran: 'fc', type: 'disk' });
        s.guestConfigs = s.guestConfigs.replaceAll('ceph_vms:', 'san1:');
      }),
    );
    expect(config.storage).toMatchObject({ primary: 'shared-block', sharedBlockProtocol: 'fc' });
    expect(mainStorageId(config)).toBe('san1');
    expect(config.storage.extra.map((e) => e.id)).toEqual(['ceph_vms', 'NAS_iso']);
    expect(config.storage.ceph.osdsPerNode).toBe(3);
    expect(of(lines, 'missing').join()).toContain('usable capacity');
  });

  it('takes the time servers over, and says when the servers ask different ones', () => {
    const asks = (lists: (string | null)[]) => {
      const roots = fakeCluster((s) => {
        const at = SERVERS.findIndex((x) => x.host === s.system.hostname);
        s.operations.timeServers = lists[at] ?? null;
      });
      return run(roots);
    };
    const own = '2.debian.pool.ntp.org\n192.0.2.53';
    const same = asks([own, own, own]);
    expect(same.config.network.addressing.timeServers).toEqual(['192.0.2.53']);
    expect(of(same.lines, 'found')).toContain('Time servers: 192.0.2.53');
    const mixed = asks([own, 'ntp.example.com', own]);
    expect(mixed.config.network.addressing.timeServers).toEqual(['192.0.2.53', 'ntp.example.com']);
    expect(of(mixed.lines, 'unclear').join()).toContain('Not every server asks the same');
    const usual = asks(['2.debian.pool.ntp.org', '2.debian.pool.ntp.org', '2.debian.pool.ntp.org']);
    expect(usual.config.network.addressing.timeServers).toBeUndefined();
    expect(of(usual.lines, 'found').join()).toContain('those of Debian');
    // An older script did not look.
    expect(
      asks([null, null, null])
        .lines.map((l) => l.text)
        .join(),
    ).not.toContain('Debian');
  });

  /** Two portals of one array: `second` is the network of the other path. */
  const withSan = (second: string) =>
    fakeCluster((s) => {
      const id = String(s.network.addresses[0].addr_info[0].local).split('.')[3]!;
      const portal = (n: number, ip: string) =>
        `iscsi: array${n}\n\tportal ${ip}\n\ttarget iqn.2026-01.net.example:array\n\tcontent none`;
      s.storage.storageCfg = [
        'dir: local\n\tpath /var/lib/vz\n\tcontent iso,vztmpl,backup',
        portal(1, '192.168.31.50'),
        portal(2, `${second}.51`),
        'lvm: san1\n\tvgname vg-san\n\tshared 1\n\tcontent images,rootdir',
      ].join('\n\n');
      s.storage.cephConf = s.storage.cephStatus = s.storage.cephOsdTree = null;
      s.cluster.datacenter = '';
      s.guestConfigs = s.guestConfigs.replaceAll('ceph_vms:', 'san1:');
      for (const l of s.network.links) if (/^ens1f/.test(l.ifname)) l.master = '';
      s.network.links = s.network.links.filter((l: Raw) => !/^bond0/.test(l.ifname));
      s.network.links.find((l: Raw) => l.ifname === 'eno1').master = 'vmbr0';
      s.network.links = s.network.links.filter((l: Raw) => l.ifname !== 'vmbr1');
      s.network.addresses = [
        ['vmbr0', '192.168.10'],
        ['eno2', '192.168.20'],
        ['ens1f0', '192.168.31'],
        ['ens1f1', '192.168.32'],
      ].map(([ifname, net]) => ({
        ifname,
        addr_info: [{ family: 'inet', local: `${net}.${id}`, prefixlen: 24 }],
      }));
    });

  it('knows a second storage network, one for each path to a SAN', () => {
    const { config, lines } = run(withSan('192.168.32'));
    expect(config.storage).toMatchObject({
      ...{ primary: 'shared-block', sharedBlockProtocol: 'iscsi', twoNetworks: true },
      sharedAddresses: ['192.168.31.50', '192.168.32.51'],
    });
    expect(config.network.addressing.vlans).toMatchObject({
      storage: { id: null, subnet: '192.168.31.0/24' },
      storage2: { id: null, subnet: '192.168.32.0/24' },
    });
    expect(config.network.portLayout!.flatMap((l) => l.roles)).toEqual(
      expect.arrayContaining(['storage', 'storage2']),
    );
    expect(of(lines, 'found').join()).toContain('192.168.32.0/24');
    const plan = planNetwork(config);
    const rendered = renderInterfaces(config, plan, allNodes(config)[1]!);
    for (const ip of ['192.168.31.12', '192.168.32.12']) expect(rendered).toContain(ip);
    expect(evaluate(config).findings.map((f) => f.ruleId)).not.toContain('storage.san-one-network');
  });

  it('keeps one storage network where both portals are in it', () => {
    const { config } = run(withSan('192.168.31'));
    expect(config.storage.twoNetworks).toBeUndefined();
    expect(config.network.addressing.vlans.storage.subnet).toBe('192.168.31.0/24');
  });

  it('reads a QDevice', () => {
    const { config } = run(
      fakeCluster((s) => {
        s.cluster.corosync = s.cluster.corosync.replace(
          'provider: corosync_votequorum',
          'provider: corosync_votequorum\n  device {\n    model: net\n    net {\n      host: 192.168.10.5\n    }\n  }',
        );
      }),
    );
    expect(config.cluster).toMatchObject({ qdevice: 'available', qdeviceAddress: '192.168.10.5' });
  });

  it('refuses servers of different clusters and empty files', () => {
    const other = fakeServer({ ...SERVERS[0]!, host: 'other1' });
    other.cluster.status[0].name = 'test';
    const base = createDefaultProject();
    expect(importCluster([...fakeCluster(), other], base)).toEqual({ ok: false, error: 'mixed' });
    expect(importCluster([], base)).toEqual({ ok: false, error: 'none' });
  });
});

describe('the collector for the import', SCRIPT_TEST, () => {
  it('reads the cluster’s setup without its secrets', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--cluster', '--stdout'], { cluster: true });
    for (const secret of ['S3cret', 'cipassword', 'sshkeys', 'api-token', 'description'])
      expect(text).not.toContain(secret);
    const roots = collectorRoots(text);
    expect(roots).toHaveLength(2);
    const { config, project, lines } = run(roots);
    // Only who has rights for everything, and only by name.
    expect(config.security).toMatchObject({
      admins: ['alice', 'bob', 'reader'],
      about: { reader: { role: 'look' } },
      realm: 'pve',
      adminSources: ['10.10.10.0/24', '192.0.2.7'],
      syslogServer: '10.10.10.50',
      certificate: 'acme',
    });
    expect(config.monitoring).toEqual({ system: 'influxdb', server: '10.10.10.40' });
    expect(config.notifications).toMatchObject({
      channel: 'smtp',
      more: ['gotify', 'webhook'],
      mailto: 'it@example.com',
      gotifyUrl: 'https://gotify.example.com',
    });
    expect(of(lines, 'unclear').join()).toContain('10.10.10.50, log.example.com');
    expect(config.cluster).toMatchObject({ clusterName: 'lab', nodeCount: 3, haRequired: true });
    expect(config.backup.schedule).toBe('21:30');
    expect(config.network.sdn.vnets.map((v) => v.id)).toEqual(['web']);
    expect(project.guests).toMatchObject([
      // The snapshot below has another network and storage.
      { id: 100, name: 'web', storage: 'local-zfs', network: 'web', onboot: true, ha: true },
    ]);
  });

  it('takes Windows, sizes and the folders of a server from the guests’ settings', () => {
    const r = importCluster(
      fakeCluster((s) => {
        s.guestConfigs = s.guestConfigs
          .replace('ostype: l26', 'ostype: win11')
          .replace(
            'size=8G',
            'size=8G\nmp0: /tank/media,mp=/srv/media\nmp1: ceph_vms:v,mp=/data,size=1G\nlxc.mount.entry: /tank/docs/ srv/docs none rbind,create=dir\nlxc.mount.entry: /dev/null sys/x none bind\nlxc.mount.entry: /tank/a:b srv/odd none rbind',
          );
        s.storage.zpoolList = 'tank\t1000000000000\t1\tONLINE';
        s.storage.zpoolStatus =
          '  pool: tank\n state: ONLINE\nconfig:\n\n\tNAME  STATE\n\ttank  ONLINE\n\t  sdx  ONLINE\n\nerrors: none';
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.project.guests.map((g) => g.kind)).toEqual(['windows', 'linux', 'container']);
    expect(r.project.guests[2]!.diskGb).toBe(8);
    expect(r.project.guests[2]!.folders).toEqual([
      { host: '/tank/media', guest: '/srv/media', nested: false },
      { host: '/tank/docs', guest: '/srv/docs', nested: true },
    ]);
    const text = r.lines.map((l) => l.text).join('\n');
    expect(text).toContain('tank (pve1, pve2, pve3)');
    expect(r.project.guests[2]!.disks).toEqual([
      { storage: 'ceph_vms', sizeGb: 1, path: '/data', backup: false },
    ]);
    expect(text).toContain('Not every mounted folder could be taken over of: dns');
  });

  it('takes over every disk and network card, the boot disk first', () => {
    const r = importCluster(
      fakeCluster((s) => {
        s.guestConfigs = s.guestConfigs.replace(
          'ostype: l26',
          'ostype: l26\nboot: order=virtio5;ide2\nide1: slow:vm-1-disk-9,size=100G,backup=0\nvirtio5: fast:vm-1-disk-1,size=40G\nscsi10: fast:vm-1-disk-3,size=512M\nnet1: virtio=AA:BB:CC:00:11:22,bridge=vmbr7\nipconfig1: ip=10.9.9.5/24',
        );
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    const g = r.project.guests.find((x) => x.disks.length > 0)!;
    expect(g).toMatchObject({ diskGb: 40, storage: 'fast' });
    expect(g.disks).toContainEqual({ storage: 'slow', sizeGb: 100, path: '', backup: false });
    expect(g.disks).toContainEqual({ storage: 'fast', sizeGb: 0.5, path: '', backup: true });
    expect(g.nets).toEqual([{ network: 'vmbr7', address: '10.9.9.5/24' }]);
  });

  it('knows a VLAN on the zone’s bridge as its VNet, and traffic that shares a network', () => {
    const r = importCluster(
      fakeCluster((s) => {
        s.network.sdn =
          '# /etc/pve/sdn/zones.cfg\nvlan: lan\n\tbridge vmbr0\n# /etc/pve/sdn/vnets.cfg\nvnet: web\n\tzone lan\n\ttag 100\nvnet: dns\n\tzone lan\n\ttag 200';
        s.cluster.corosync = s.cluster.corosync.replace(/\n\s+ring1_addr.*/g, '');
        s.cluster.datacenter = 'migration: secure,network=192.168.20.0/24';
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.project.guests.map((g) => g.network)).toEqual(['web', 'web', 'dns']);
    const ids = evaluate(r.project.config, {}, undefined, 'en', r.project.servers).findings;
    expect(ids.map((f) => f.ruleId)).not.toContain('network.subnets');
  });

  it('takes local storage with most guests as the main one, and a directory as an extra', () => {
    const r = importCluster(
      fakeCluster((s) => {
        s.guestConfigs = s.guestConfigs.replaceAll('ceph_vms:', 'fast:');
        s.storage.storageCfg =
          'dir: local\n\tpath /var/lib/vz\n\tcontent iso,images\n\nlvmthin: fast\n\tthinpool t\n\tvgname fast\n\tcontent images,rootdir\n\tnodes pve1,pve2\n\ndir: files\n\tpath /files\n\tcontent images,snippets\n';
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    const { storage } = r.project.config;
    expect(storage.primary).toBe('local');
    expect(storage.local).toEqual({ type: 'lvm-thin', place: 'own', sizeTb: 0 });
    expect(mainStorageId(r.project.config)).toBe('fast');
    expect(storage.extra).toMatchObject([
      { id: 'files', kind: 'local-dir', content: ['images', 'snippets'] },
    ]);
    const text = r.lines.map((l) => l.text).join('\n');
    expect(text).toContain('“fast” exists only on pve1, pve2');
    expect(r.project.config.storage.mainNodes).toEqual([1, 2]);
    expect(text).not.toContain('ZFS on the boot disks');
  });

  it('lists the installer’s own storage beside the main one when guests are on it', () => {
    const r = importCluster(
      fakeCluster((s) => {
        s.guestConfigs = s.guestConfigs.replace('ceph_vms:', 'local-lvm:');
        s.storage.storageCfg = s.storage.storageCfg.replace(
          /rbd: ceph_vms\n([\s\S]*?)content [^\n]*/,
          'rbd: ceph_vms\n$1content images',
        );
        s.storage.storageCfg += '\n\nlvmthin: local-lvm\n\tthinpool data\n\tvgname pve\n\tcontent rootdir,images\n'; // prettier-ignore
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    const { config } = r.project;
    expect(mainStorageId(config)).toBe('ceph_vms');
    expect(config.storage.mainContent).toEqual(['images']);
    // The pool has a name of its own.
    expect(config.storage.ceph.pool).toBe('vmdata');
    expect(config.storage.extra).toContainEqual(
      expect.objectContaining({ id: 'local-lvm', kind: 'local-lvm', place: 'system' }),
    );
    const findings = evaluate(config, {}, undefined, 'en', r.project.servers).findings;
    expect(findings.map((f) => f.ruleId)).not.toContain('storage.extra-id');
    expect(r.lines.map((l) => l.text).join('\n')).not.toContain('The plan does not list it');
  });
});
