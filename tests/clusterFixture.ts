// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The collector's raw data of a small running cluster, for the import tests: three servers
 * with 2 × 1 GbE and 2 × 10 GbE, LACP, Ceph on a VLAN of its own, a backup server and three
 * guests. Each part can be replaced.
 */

export interface FakeServer {
  host: string;
  ip: string;
  /** Last number of the server's addresses. */
  id: number;
}

export const SERVERS: FakeServer[] = [11, 12, 13].map((id, i) => ({
  host: `pve${i + 1}`,
  ip: `192.168.10.${id}`,
  id,
}));

const COROSYNC = `logging {
  debug: off
}

nodelist {
${SERVERS.map(
  (s, i) => `  node {
    name: ${s.host}
    nodeid: ${i + 1}
    quorum_votes: 1
    ring0_addr: 192.168.20.${s.id}
    ring1_addr: ${s.ip}
  }`,
).join('\n')}
}

quorum {
  provider: corosync_votequorum
}

totem {
  cluster_name: prod
  config_version: 5
}`;

export const STORAGE_CFG = `dir: local
	path /var/lib/vz
	content iso,vztmpl,backup

lvmthin: local-lvm
	thinpool data
	vgname pve
	content rootdir,images

rbd: ceph_vms
	content images,rootdir
	krbd 0
	pool vmdata

nfs: NAS_iso
	export /volume1/iso
	path /mnt/pve/NAS_iso
	server 192.168.30.50
	content iso,vztmpl

pbs: backup1
	datastore main
	server 192.168.10.60
	content backup
	encryption-key 1
	prune-backups keep-all=1
	username backup@pbs`;

const GUEST_CONFIGS = `# /etc/pve/nodes/pve1/qemu-server/100.conf
net0: virtio=BC:24:11:00:00:01,bridge=vmbr0,firewall=1,tag=100
onboot: 1
ostype: l26
agent: 1
cpu: x86-64-v2-AES
scsi0: ceph_vms:vm-100-disk-0,size=32G
ide2: none,media=cdrom
# /etc/pve/nodes/pve2/qemu-server/101.conf
hostpci0: 0000:41:00.0,pcie=1
ipconfig0: ip=10.0.100.21/24,gw=10.0.100.1
net0: virtio=BC:24:11:00:00:02,bridge=vmbr0,tag=100
onboot: 1
agent: enabled=1,fstrim_cloned_disks=1
cpu: cputype=host
scsi0: ceph_vms:vm-101-disk-0,size=64G
# /etc/pve/nodes/pve3/lxc/200.conf
net0: name=eth0,bridge=vmbr0,gw=10.0.200.1,hwaddr=BC:24:11:00:00:03,ip=10.0.200.5/24,tag=200,type=veth
onboot: 1
rootfs: ceph_vms:vm-200-disk-0,size=8G`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Raw = Record<string, any>;

export function fakeServer(s: FakeServer, all = SERVERS): Raw {
  const nic = (ifname: string, master: string) => ({
    ifname,
    link_type: 'ether',
    mtu: 9000,
    master,
    flags: ['BROADCAST', 'UP', 'LOWER_UP'],
  });
  const iface = (ifname: string, kind: string, data: object, extra: object = {}) => ({
    ifname,
    link_type: 'ether',
    mtu: 9000,
    flags: ['UP', 'LOWER_UP'],
    linkinfo: { info_kind: kind, info_data: data },
    ...extra,
  });
  const addr = (ifname: string, local: string) => ({
    ifname,
    addr_info: [{ family: 'inet', local, prefixlen: 24 }],
  });
  return {
    strataprox: 'collector',
    version: 1,
    collectedAt: '2026-12-19T10:00:00Z',
    system: {
      hostname: s.host,
      fqdn: `${s.host}.example.net`,
      pveversion: 'pve-manager/9.1.2/abc (running kernel: 6.17)',
      dmi: { sys_vendor: 'Dell Inc.', product_name: 'R660', product_serial: `S${s.id}` },
      cpu: {
        lscpu: [
          { field: 'Model name:', data: 'Xeon' },
          { field: 'Core(s) per socket:', data: '16' },
          { field: 'Socket(s):', data: '2' },
        ],
      },
      meminfo: 'MemTotal:       263000000 kB',
      uefi: true,
      iommuGroups: 40,
      cpuFlags: 'vmx',
      timezone: 'Europe/Zurich',
    },
    network: {
      nics: [
        ['eno1', 1000],
        ['eno2', 1000],
        ['ens1f0', 10000],
        ['ens1f1', 10000],
      ].map(([name, max]) => ({ name, speed: String(max), max: String(max), state: 'up' })),
      links: [
        { ifname: 'lo', link_type: 'loopback', mtu: 65536 },
        nic('eno1', 'vmbr1'),
        { ...nic('eno2', ''), flags: ['UP', 'LOWER_UP'] },
        nic('ens1f0', 'bond0'),
        nic('ens1f1', 'bond0'),
        iface('bond0', 'bond', { mode: '802.3ad' }, { master: 'vmbr0' }),
        iface('vmbr0', 'bridge', { vlan_filtering: 1 }),
        iface('vmbr1', 'bridge', { vlan_filtering: 0 }, { mtu: 1500 }),
        iface('bond0.30', 'vlan', { id: 30 }, { link: 'bond0' }),
        iface('tap100i0', 'tun', {}, { master: 'vmbr0' }),
      ],
      addresses: [
        addr('vmbr1', s.ip),
        addr('eno2', `192.168.20.${s.id}`),
        addr('bond0.30', `192.168.30.${s.id}`),
      ],
      routes: [{ dst: 'default', gateway: '192.168.10.1', dev: 'vmbr1' }],
      interfaces: 'auto lo',
      interfacesD: null,
      resolv: 'nameserver 192.168.10.2',
      hosts: `127.0.0.1 localhost\n${s.ip} ${s.host}.example.net ${s.host}`,
      lldp: null,
      sdn: null,
    },
    storage: {
      disks: {
        blockdevices: [
          {
            name: 'sda',
            size: 480e9,
            rota: false,
            tran: 'sata',
            type: 'disk',
            model: 'SSD',
            children: [
              {
                name: 'sda3',
                type: 'part',
                fstype: 'LVM2_member',
                children: [{ name: 'pve-root', type: 'lvm', fstype: 'ext4', mountpoint: '/' }],
              },
            ],
          },
          ...[0, 1, 2].map((i) => ({
            name: `nvme${i}n1`,
            size: 3840755982336,
            rota: false,
            tran: 'nvme',
            type: 'disk',
            model: 'NVMe',
            children: [{ name: `ceph--${i}`, type: 'lvm', fstype: 'ceph_bluestore' }],
          })),
        ],
      },
      zpoolList: null,
      zpoolStatus: null,
      storageCfg: STORAGE_CFG,
      pveStorage: [],
      cephStatus: { health: { status: 'HEALTH_OK' } },
      cephOsdTree: {
        nodes: [
          { id: -1, name: 'default', type: 'root', children: [-2, -3, -4] },
          ...all.flatMap((n, i) => [
            {
              id: -2 - i,
              name: n.host,
              type: 'host',
              children: [0, 1, 2].map((o) => i * 3 + o),
            },
            ...[0, 1, 2].map((o) => ({
              id: i * 3 + o,
              name: `osd.${i * 3 + o}`,
              type: 'osd',
              device_class: 'nvme',
              crush_weight: 3.49319,
            })),
          ]),
        ],
      },
      cephConf: 'cluster_network = 192.168.30.0/24\npublic_network = 192.168.30.11/24',
      cephPools: [
        { pool_name: '.mgr', size: 3 },
        { pool_name: 'vmdata', size: 3 },
      ],
      cephDf: { pools: [{ name: 'vmdata', stats: { stored: 2.34e12 } }] },
      multipath: null,
    },
    cluster: {
      status: [
        { type: 'cluster', name: 'prod', nodes: all.length, quorate: 1 },
        ...all.map((n) => ({ type: 'node', name: n.host, ip: n.ip, online: 1 })),
      ],
      corosync: COROSYNC,
      ha: 'quorum OK',
      haResources: 'vm: 100',
      jobs: 'vzdump: backup-1234\n\tschedule 22:30\n\tall 1\n\tenabled 1\n\tprune-backups keep-daily=7,keep-weekly=3\n\tstorage backup1\n\nvzdump: backup-off\n\tschedule 01:00\n\tenabled 0\n\tstorage local',
      datacenter: 'migration: secure,network=192.168.30.0/24',
    },
    guests: [
      { vmid: 100, type: 'qemu', name: 'web', node: 'pve1', status: 'running', maxcpu: 4, maxmem: 8 * 2 ** 30, maxdisk: 32 * 2 ** 30 }, // prettier-ignore
      { vmid: 101, type: 'qemu', name: 'gpu', node: 'pve2', status: 'running', maxcpu: 8, maxmem: 16 * 2 ** 30, maxdisk: 64 * 2 ** 30 }, // prettier-ignore
      { vmid: 200, type: 'lxc', name: 'dns', node: 'pve3', status: 'running', maxcpu: 1, maxmem: 512 * 2 ** 20, maxdisk: 8 * 2 ** 30 }, // prettier-ignore
      { vmid: 9000, type: 'qemu', name: 'tmpl', node: 'pve1', status: 'stopped', template: 1 },
    ],
    guestConfigs: GUEST_CONFIGS,
    guestDetails: 1,
    operations: {
      sources:
        '# /etc/apt/sources.list.d/pve.list\ndeb https://enterprise.proxmox.com/debian/pve trixie pve-enterprise',
      ssh: 'permitrootlogin yes\npasswordauthentication yes\nkbdinteractiveauthentication no',
      subscription: 'key: pve2s-xx\nlevel: s\nstatus: active',
      timeSync: null,
      services: '',
    },
    checks: { peers: null, corosync: null, storageStatus: [], bonding: null },
  };
}

/** All servers of the cluster, each changed by `change`. */
export const fakeCluster = (change: (s: Raw, i: number) => void = () => {}): Raw[] =>
  SERVERS.map((s, i) => {
    const raw = fakeServer(s);
    change(raw, i);
    return raw;
  });
