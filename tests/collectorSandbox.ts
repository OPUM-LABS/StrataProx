// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';

/**
 * Runs the real collector script against a fake server: /sys and /etc in a temp folder,
 * stubs for ip, lsblk, lscpu, ethtool, pvesh and friends. Returns the script's stdout.
 * The fake server: pve1 (Dell R660, serial ABC1234), 2 × 1 GbE + 2 × 25 GbE, ZFS mirror
 * boot on two SATA SSDs, four free 3.84 TB NVMe disks, 128 GiB RAM, 2 × 16 cores.
 *
 * Other servers: a fake `ssh` runs the script it is sent as pveN (from the host name or
 * 10.10.10.1N); hosts named `bad*` and 10.10.10.13 cannot be reached. With `cluster`, pve1 is
 * in cluster "lab" with pve2 (10.10.10.12) and pve3 (10.10.10.13).
 */
/** Makes a database as rpm has it: each package is a header with an index in front of its texts. */
const RPM_DATABASE = `
import sqlite3, struct, sys
def header(tags):
    index, data = b"", b""
    for tag, value in tags:
        if isinstance(value, int):
            data += b"\\0" * (-len(data) % 4); index += struct.pack(">IIII", tag, 4, len(data), 1); data += struct.pack(">I", value)
        else: index += struct.pack(">IIII", tag, 6, len(data), 1); data += value.encode() + b"\\0"
    return struct.pack(">II", len(tags), len(data)) + index + data
PACKAGES = ([(1000, "acl"), (1001, "2.3.1"), (1002, "3.el9"), (1004, "S3cret"), (1011, "AlmaLinux"), (1044, "acl-2.3.1-3.el9.src.rpm")],
             [(1000, "nodejs"), (1001, "18.1"), (1002, "1"), (1003, 1), (1011, "Some One (x)!"), (1044, "nodejs-18.1-1.src.rpm"), (5096, "nodejs:18:9:c")],
             [(1000, "gpg-pubkey"), (1001, "S3cret"), (1002, "1")])
if sys.argv[2:] == ["suse"]:
    # A page of slots, then the packages in units of 16 bytes.
    slots, blobs = struct.pack("<4s7I", b"RpmP", 0, 1, 1, 4, 0, 0, 0), b""
    for n, tags in enumerate(PACKAGES, 1):
        b = header(tags); b = struct.pack("<4sIII", b"BlbS", n, 1, len(b)) + b; b += b"\\0" * (-len(b) % 16)
        slots += struct.pack("<4sIII", b"Slot", n, 256 + len(blobs) // 16, len(b) // 16); blobs += b
    while len(slots) < 4096: slots += struct.pack("<4sIII", b"Slot", 0, 0, 0)
    open(sys.argv[1], "wb").write(slots + blobs); sys.exit()
db = sqlite3.connect(sys.argv[1]); db.execute("PRAGMA journal_mode=WAL")
db.execute("CREATE TABLE Packages (hnum INTEGER PRIMARY KEY AUTOINCREMENT, blob BLOB NOT NULL)")
for tags in PACKAGES:
    db.execute("INSERT INTO Packages (blob) VALUES (?)", (header(tags),))
db.commit(); db.close()`;

export function runCollectorSandbox(
  extraArgs: string[] = ['--stdout'],
  {
    cluster = false,
    rpm = false,
    hostile = false,
    pbs,
  }: {
    cluster?: boolean;
    rpm?: boolean | 'suse';
    hostile?: boolean;
    /** It is a backup server too; an `old` one lists only the jobs that fetch. */
    pbs?: 'new' | 'old';
  } = {},
): string {
  const root = mkdtempSync(join(tmpdir(), 'strataprox-collect-'));
  const put = (path: string, content: string, mode?: number) => {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    if (mode) chmodSync(full, mode);
  };
  try {
    // ---------------------------------------------------------------- /sys
    const dmi: Record<string, string> = {
      sys_vendor: 'Dell Inc.',
      product_name: 'PowerEdge R660',
      product_serial: 'ABC1234',
      product_version: '',
      board_vendor: 'Dell Inc.',
      board_name: '0ABCDE',
      board_serial: '.ABC1234.CN1234.',
      chassis_serial: 'ABC1234',
      bios_vendor: 'Dell Inc.',
      bios_version: '2.1.5',
      bios_date: '05/02/2025',
    };
    for (const [k, v] of Object.entries(dmi)) put(`sys/class/dmi/id/${k}`, `${v}\n`);
    const nics = [
      ['eno1', '1000', 'up', 'tg3', '0000:04:00.0', 'aa:00:00:00:00:01'],
      ['eno2', '-1', 'down', 'tg3', '0000:04:00.1', 'aa:00:00:00:00:02'],
      ['enp65s0f0np0', '25000', 'up', 'mlx5_core', '0000:41:00.0', 'aa:00:00:00:00:03'],
      ['enp65s0f1np1', '10000', 'up', 'mlx5_core', '0000:41:00.1', 'aa:00:00:00:00:04'],
    ];
    for (const [name, speed, state, driver, pci, mac] of nics) {
      const dev = `sys/devices/pci0000:00/${pci}`;
      put(`${dev}/vendor`, '0x8086\n');
      mkdirSync(join(root, `sys/bus/pci/drivers/${driver}`), { recursive: true });
      symlinkSync(join(root, `sys/bus/pci/drivers/${driver}`), join(root, dev, 'driver'));
      put(`sys/class/net/${name}/speed`, `${speed}\n`);
      put(`sys/class/net/${name}/operstate`, `${state}\n`);
      put(`sys/class/net/${name}/address`, `${mac}\n`);
      symlinkSync(join(root, dev), join(root, `sys/class/net/${name}/device`));
    }
    // A bridge and a bond: no device link, so not physical ports.
    put('sys/class/net/vmbr0/speed', '1000\n');
    put('sys/class/net/bond0/speed', '50000\n');
    mkdirSync(join(root, 'sys/firmware/efi'), { recursive: true });
    for (let i = 0; i < 40; i++)
      mkdirSync(join(root, `sys/kernel/iommu_groups/${i}`), { recursive: true });

    // Two SATA SSDs, four NVMe disks, a hard disk, a USB stick and a ZFS volume.
    const blocks = [
      ...['sda', 'sdb', 'nvme0n1', 'nvme1n1', 'nvme2n1', 'nvme3n1'].map((n) => [n, '0', '0']),
      ['sdc', '1', '0'],
      ['sdd', '0', '1'],
    ];
    for (const [name, rotational, removable] of blocks) {
      put(`sys/block/${name}/queue/rotational`, `${rotational}\n`);
      // As the kernel prints it; sdb has none.
      if (name !== 'sdb')
        put(`sys/block/${name}/stat`, '  10 0 80 5 20 3 2000000000 9 0 0 0 0 0 0 0 0 0\n');
      put(`sys/block/${name}/removable`, `${removable}\n`);
      mkdirSync(join(root, `sys/block/${name}/device`), { recursive: true });
    }
    put('sys/block/zd0/queue/rotational', '0\n');
    put('sys/block/sda/dev', '8:0\n');
    put('sys/block/sdc/dev', '8:32\n');
    put('sys/block/zd0/dev', '230:0\n');
    put('sys/fs/cgroup/cgroup.controllers', 'cpu io memory\n');
    // sdc is a hard disk, 253:1 a logical volume: both do not count.
    const cgroup = (path: string, gb: number) =>
      put(
        `sys/fs/cgroup/${path}/io.stat`,
        `253:1 rbytes=5 wbytes=${gb}000000000 rios=1 wios=1 dbytes=0 dios=0\n8:0 rbytes=5 wbytes=${gb}000000000 rios=1 wios=1 dbytes=0 dios=0\n8:32 rbytes=5 wbytes=7000000000 rios=1 wios=1 dbytes=0 dios=0\n`,
      );
    cgroup('system.slice', 560);
    cgroup('system.slice/pvescheduler.service', 450);
    cgroup('system.slice/systemd-journald.service', 100);
    cgroup('system.slice/cron.service', 1);
    cgroup('qemu.slice', 90);
    cgroup('qemu.slice/100.scope', 60);
    cgroup('lxc', 50);
    cgroup('lxc/200', 50);

    // ---------------------------------------------------------------- /etc and /proc
    put(
      'proc/meminfo',
      'MemTotal:       131621720 kB\nMemFree:        120000000 kB\nMemAvailable:   4194304 kB\nSwapTotal:      8388604 kB\nSwapFree:       1048572 kB\n',
    );
    put('proc/cpuinfo', 'processor\t: 0\nflags\t\t: fpu vme vmx sse\n');
    put(
      'proc/swaps',
      'Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n/dev/zd0                                partition\t8388604\t\t7340032\t\t-2\n',
    );
    put('proc/sys/vm/swappiness', '60\n');
    put('proc/vmstat', 'nr_free_pages 5\noom_kill 4\n');
    // 200 may use 512 MB; the inner group of a container does not count.
    for (const [path, used, max, killed] of [
      ['lxc/200', 536870912, '536870912', 3],
      ['lxc/200/ns', 1, 'max', 9],
      ['qemu.slice/100.scope', 2147483648, 'max', 0],
    ] as const) {
      put(`sys/fs/cgroup/${path}/memory.swap.current`, `${used}\n`);
      put(`sys/fs/cgroup/${path}/memory.swap.max`, `${max}\n`);
      put(
        `sys/fs/cgroup/${path}/memory.events`,
        `low 0\nhigh 0\nmax 12\noom 5\noom_kill ${killed}\noom_group_kill 0\n`,
      );
    }
    put('proc/uptime', '864000.25 1000.00\n');
    put('etc/timezone', 'Europe/Zurich\n');
    put(
      'etc/network/interfaces',
      [
        'auto lo',
        'iface lo inet loopback',
        '',
        'iface eno1 inet manual',
        '',
        'auto vmbr0',
        'iface vmbr0 inet static',
        '\taddress 10.10.10.11/24',
        '\tgateway 10.10.10.1',
        '\tbridge-ports eno1',
        '\tbridge-stp off',
        '\tbridge-fd 0',
        '',
        'source /etc/network/interfaces.d/*',
        '',
      ].join('\n'),
    );
    put('etc/resolv.conf', 'search lab.example.com\nnameserver 10.10.10.1\n');
    // The last line has no end; a key is only a number here, and stays on the server all the same.
    put('etc/chrony/chrony.conf', '# server 192.0.2.9\npool 2.debian.pool.ntp.org iburst\nkeyfile /etc/chrony/chrony.keys\nserver 192.0.2.53 iburst key 47110815'); // prettier-ignore
    put('etc/chrony/sources.d/own.sources', 'server ntp.example.com iburst\n');
    put('etc/chrony/chrony.keys', '47110815 SHA256 S3cret\n');
    put('etc/hosts', '127.0.0.1 localhost\n10.10.10.11 pve1.lab.example.com pve1\n');
    put(
      'etc/pve/storage.cfg',
      'dir: local\n\tpath /var/lib/vz\n\tcontent iso,vztmpl,backup\n\nzfspool: local-zfs\n\tpool rpool/data\n\tsparse\n\tcontent images,rootdir\n',
    );
    put(
      'etc/apt/sources.list',
      'deb http://deb.debian.org/debian bookworm main contrib\ndeb http://security.debian.org/debian-security bookworm-security main contrib\n',
    );
    put(
      'etc/apt/sources.list.d/pve-enterprise.list',
      'deb https://enterprise.proxmox.com/debian/pve bookworm pve-enterprise\n',
    );
    if (cluster) {
      put(
        'etc/pve/nodes/pve1/qemu-server/100.conf',
        'agent: 1\ntags: prod;strataprox-packages;strataprox-services\nlxc.mount.entry: /tank/media srv/media none rbind 0 0\ndescription: S3cret note\ncipassword: S3cret\nsshkeys: S3cret\nnet0: virtio=AA:00:00:00:00:01,bridge=web\nonboot: 1\nhostpci0: mapping=gpu,pcie=1\nusb0: host=10c4:ea60\nvirtiofs0: media,cache=auto\nscsi0: local-zfs:vm-100-disk-0,size=32G\n\n[before-update]\ndescription: S3cret\nsnaptime: 1700000000\nnet0: virtio=AA:00:00:00:00:01,bridge=old\nscsi0: old:vm-100-disk-0\n',
      );
      put('var/run/qemu-server/100.pid', `${process.pid}\n`);
      // 102 has no agent in it, 103 one that cannot answer now, 104 is off.
      for (const id of [102, 103, 104]) {
        put(
          `etc/pve/nodes/pve1/qemu-server/${id}.conf`,
          'agent: enabled=1\ntags: no-strataprox-packages;x\n[old]\ntags: strataprox-packages\n',
        );
        if (id !== 104) put(`var/run/qemu-server/${id}.pid`, `${process.pid}\n`);
      }
      // 110 is a Linux VM, 111 has no agent that answers, 112 is Windows that lets nothing run.
      for (const id of [110, 111, 112]) {
        put(`etc/pve/nodes/pve1/qemu-server/${id}.conf`, 'tags: strataprox-services\n');
        put(`var/run/qemu-server/${id}.pid`, `${process.pid}\n`);
      }
      for (const id of [200, 201])
        put(
          `etc/pve/nodes/pve1/lxc/${id}.conf`,
          `hostname: S3cret\nostype: debian\n${id === 200 ? 'swap: 512\ndev0: /dev/dri/card1,mode=0666\ndev1: /dev/dri/renderD128,gid=104\n' : ''}`,
        );
      put(
        'etc/pve/vzdump.cron',
        '# old jobs\n0 1 * * 6 root vzdump 100 --mailto S3cret@example.com\n',
      );
      put('etc/pve/ha/resources.cfg', 'vm: 100\n\tcomment S3cret\n');
      put(
        'etc/pve/jobs.cfg',
        'vzdump: backup-1\n\tcomment S3cret\n\tschedule 21:30\n\tall 1\n\tenabled 1\n\tstorage backup\n',
      );
      put(
        'etc/pve/notifications.cfg',
        [
          'smtp: mailer',
          '\tcomment S3cret',
          '\tfrom-address pve@example.com',
          '\tmailto it@example.com',
          '\tmailto boss@example.com',
          '\tmode starttls',
          '\tserver mail.example.com',
          '\tusername S3cret',
          '',
          'gotify: push',
          '\tserver https://u:S3cret@gotify.example.com/?token=S3cret',
          '',
          'webhook: chat',
          '\tbody S3cret',
          '\theader name=Authorization,value=S3cret',
          '\tmethod post',
          '\tsecret name=token,value=S3cret',
          '\turl https://chat.example.com/hook/S3cret',
          '',
          'matcher: default-matcher',
          '\tcomment S3cret',
          '\tmode all',
          '\ttarget mailer',
          '\ttarget push',
          '\ttarget chat',
          '',
        ].join('\n'),
      );
      put(
        'etc/pve/user.cfg',
        [
          'user:alice@pve:1:0:Alice:S3cret:S3cret@example.com:S3cret:S3cret:',
          'user:bob@pve:1:0::::::',
          'user:gone@pve:0:0::::::',
          'user:reader@pve:1:0::::::',
          'user:root@pam:1:0:::S3cret@example.com:::',
          'token:alice@pve!mon:0:1:S3cret:',
          'role:VMstart:VM.Audit,VM.PowerMgmt:',
          'pool:web:S3cret:100,101:ceph::',
          'acl:0:/pool/web:alice@pve!mon,@readers:VMstart:',
          '',
          'group:admins:alice@pve,gone@pve:S3cret:',
          'group:readers:reader@pve::',
          '',
          'acl:1:/:@admins,bob@pve:Administrator:',
          'acl:1:/:@readers:PVEAuditor:',
          'acl:1:/vms:reader@pve:Administrator:',
          '',
        ].join('\n'),
      );
      put(
        'etc/pve/firewall/cluster.fw',
        '[OPTIONS]\n\nenable: 1\n\n[IPSET management] # S3cret\n\n10.10.10.0/24 # S3cret\n192.0.2.7\n\n[IPSET other]\n\n198.51.100.1\n',
      );
      put(
        'etc/pve/domains.cfg',
        'pam: pam\n\tcomment S3cret\n\npve: pve\n\tdefault 1\n\nldap: corp\n\tserver1 ldap.example.com\n\tbase_dn dc=example,dc=com\n\tbind_dn cn=reader,dc=example,dc=com\n\tcomment S3cret\n\ttfa type=yubico,id=S3cret,key=S3cret\n\nopenid: sso\n\tissuer-url https://sso.example.com\n\tclient-id pve\n\tclient-key S3cret\n',
      );
      put(
        'etc/pve/firewall/100.fw',
        '[OPTIONS]\n\nenable: 1\n\n[RULES]\n\nIN HTTPS(ACCEPT) -log nolog # S3cret\n|IN SSH(ACCEPT) -source +management\n# S3cret\n',
      );
      put(
        'etc/pve/status.cfg',
        'influxdb: figures\n\tserver 10.10.10.40\n\tport 8086\n\ttoken S3cret\n\tbucket S3cret\n',
      );
      put('etc/pve/nodes/pve1/config', 'acmedomain0: pve1.example.com,plugin=dns\n');
      put(
        'etc/rsyslog.d/strataprox.conf',
        '# *.* @@192.0.2.99\n*.* action(type="omfwd" target="10.10.10.50" port="514" protocol="tcp")\nauth.* @@log.example.com:6514\n',
      );
      put('etc/pve/priv/notifications.cfg', 'smtp: mailer\n\tpassword S3cret\n');
      put('etc/pve/datacenter.cfg', 'http_proxy: http://u:S3cret@proxy:3128\nkeyboard: de\n');
      put('etc/pve/sdn/zones.cfg', 'vlan: lab\n\tbridge vmbr0\n');
      put('etc/pve/sdn/vnets.cfg', 'vnet: web\n\tzone lab\n\ttag 50\n');
      put('etc/pve/sdn/ipams.cfg', 'netbox: nb\n\ttoken api-token\n');
      put('etc/pve/sdn/dns.cfg', 'powerdns: dns\n\tkey api-token\n');
    }
    // ---------------------------------------------------------------- cards for guests
    const card = (
      address: string,
      [cls, vendor, device]: [string, string, string],
      { driver = '', group = '', render = '', subsystem = '' } = {},
    ) => {
      const at = `sys/bus/pci/devices/${address}`;
      put(`${at}/class`, `${cls}\n`);
      put(`${at}/vendor`, `${vendor}\n`);
      put(`${at}/device`, `${device}\n`);
      if (subsystem) put(`${at}/subsystem_vendor`, `${subsystem}\n`);
      if (subsystem) put(`${at}/subsystem_device`, '0x1467\n');
      if (driver)
        symlinkSync(join(root, `sys/bus/pci/drivers/${driver}`), join(root, at, 'driver'));
      if (group)
        symlinkSync(`../../../kernel/iommu_groups/${group}`, join(root, at, 'iommu_group'));
      if (render) mkdirSync(join(root, at, 'drm', render), { recursive: true });
      return at;
    };
    card('0000:00:02.0', ['0x038000', '0x8086', '0x4680'], { driver: 'i915', group: '0', render: 'renderD128' }); // prettier-ignore
    card('0000:01:00.0', ['0x030000', '0x10de', '0x2204'], { driver: 'nouveau', group: '14', subsystem: '0x1458' }); // prettier-ignore
    card('0000:01:00.1', ['0x040300', '0x10de', '0x1aef'], { group: '14', subsystem: '0x1458' });
    card('0000:03:00.0', ['0x030000', '0x1a03', '0x2000']);
    card('0000:00:1f.0', ['0x060100', '0x8086', '0x7a84']);
    // A virtual function of a network card.
    const vf = card('0000:41:02.0', ['0x020000', '0x15b3', '0x1018']);
    mkdirSync(join(root, vf, 'physfn'));
    put(
      'etc/pve/mapping/pci.cfg',
      'gpu\n\tdescription S3cret\n\tmap id=10de:2204,iommugroup=14,node=pve1,path=0000:01:00,subsystem-id=1458:1467,description=S3cret\n\tmdev 0\n',
    );
    put('etc/pve/mapping/directory.cfg', 'media\n\tmap node=pve1,path=/mnt/media\n');

    // ---------------------------------------------------------------- USB and UPS
    const usb = (at: string, files: Record<string, string>) => {
      for (const [k, v] of Object.entries(files)) put(`sys/bus/usb/devices/${at}/${k}`, `${v}\n`);
    };
    usb('usb1', { idVendor: '1d6b', bDeviceClass: '09', product: 'UPS hub' });
    usb('1-4', { idVendor: '10c4', idProduct: 'ea60', bDeviceClass: '00', manufacturer: 'Silicon Labs', product: 'CP2102N', serial: 'S3cret' }); // prettier-ignore
    mkdirSync(join(root, 'sys/bus/usb/devices/1-4/1-4:1.0/ttyUSB0'), { recursive: true });
    usb('1-1', { idVendor: '03f0', bDeviceClass: '00', manufacturer: 'HP', product: 'Keyboard' });
    put(
      'sys/bus/usb/devices/1-1/1-1:1.0/0003:03F0:0001.0001/report_descriptor',
      '\x05\x01\x09\x06',
    );
    usb('1-2', { idVendor: '3746', bDeviceClass: '00', manufacturer: 'EcoFlow', product: 'EF-UPS-RIVER 3  Plus FW:1.2 .I USB FW:3 ', serial: 'S3cret' }); // prettier-ignore
    // An unknown maker: only its description tells that it is a UPS.
    usb('1-3', { idVendor: 'abcd', bDeviceClass: '00', manufacturer: 'Acme', product: 'Box "1"' });
    const descriptor = join(
      root,
      'sys/bus/usb/devices/1-3/1-3:1.0/0003:ABCD:0001.0002/report_descriptor',
    );
    mkdirSync(dirname(descriptor), { recursive: true });
    writeFileSync(descriptor, Buffer.from([0x05, 0x84, 0x09, 0x04, 0xa1, 0x01]));
    put(
      'etc/nut/ups.conf',
      'maxretry = 3\n\n[ecoflow]\n  driver = usbhid-ups\n  community = S3cret\n',
    );
    put(
      'etc/nut/upsmon.conf',
      '# MONITOR old@localhost 1 u S3cret master\nMONITOR apc@localhost 1 upsadmin S3cret master\nMONITOR "ups1@192.0.2.5:3493" 1 admin "S3 cret" slave\nMONITOR $(id)@x 1 a S3cret slave\nSHUTDOWNCMD "/sbin/shutdown -h"\n',
    );
    mkdirSync(join(root, 'root'), { recursive: true });

    // ---------------------------------------------------------------- stubs
    const bin = join(root, 'bin');
    const stub = (name: string, body: string) =>
      put(`bin/${name}`, `#!/bin/bash\n${body}\n`, 0o755);
    stub(
      'hostname',
      'h=${STRATAPROX_FAKE_HOST:-pve1}; [ "${1:-}" = -f ] && echo "$h.lab.example.com" || echo "$h"',
    );
    if (pbs) {
      stub('proxmox-backup-manager', 'echo "proxmox-backup-server 4.1.2-1 running version: 4.1.2"');
      const last =
        '"last-run-state":"OK","last-run-endtime":1766365200,"last-run-upid":"UPID:S3cret"';
      const push = `{"id":"away","store":"store1","remote":"S3cret-host","remote-store":"S3cret","owner":"S3cret@pbs","comment":"S3cret","schedule":"05:00","sync-direction":"push",${last}}`; // prettier-ignore
      const pull = `{"id":"in","store":"other","remote":"S3cret-host","remote-store":"S3cret","schedule":"06:00","last-run-state":"no route to S3cret-host","last-run-endtime":1766365200}`; // prettier-ignore
      stub(
        'proxmox-backup-debug',
        `[ "$1 $2" = "api get" ] || { echo "S3cret: $*"; exit 1; }
case "$3 $4 $5" in
  "/status/datastore-usage --output-format json") echo '[{"store":"store1","total":5000000000000,"used":2000000000000,"avail":3000000000000,"estimated-full-date":1782000000,"history":[0.1,0.2],"backend-type":"filesystem"}]' ;;
  "/admin/sync --sync-direction all") ${pbs === 'old' ? 'echo "Error: S3cret unknown parameter" >&2; exit 255' : `echo '[${push},${pull}]'`} ;;
  "/admin/sync --output-format json") echo '[${pull}]' ;;
  "/admin/verify --output-format json") echo '[]' ;;
  "/admin/prune --output-format json") echo '[{"id":"keep","store":"store1","schedule":"02:00","keep-daily":14,"keep-weekly":4,"comment":"S3cret",${last}},{"id":"part","store":"store1","ns":"S3cret/x","schedule":"03:00","keep-last":3}]' ;;
  "/admin/gc --output-format json") echo '[{"store":"store1","disk-bytes":2000000000000,"index-data-bytes":47000000000000,"upid":"UPID:S3cret"}]' ;;
  *) echo "S3cret: $*"; exit 1 ;;
esac`,
      );
    }
    stub(
      'ssh',
      `for a in "$@"; do case "$a" in *@*) target=\${a#*@} ;; esac; done
case "$target" in
  bad*|10.10.10.13) echo "ssh: connect to host $target port 22: No route to host" >&2; exit 255 ;;
  10.10.10.1?) target=pve\${target: -1} ;;
esac
# Run the remote command as ssh would, as that host.
STRATAPROX_FAKE_HOST=$target exec bash -c "\${@: -1}"`,
    );
    stub('id', 'echo 0');
    stub(
      'apt-get',
      `case "$*" in *-s*dist-upgrade) ;; *) echo "not a dry run: $*" >&2; exit 9 ;; esac
echo "Calculating upgrade..."
echo "Remv old-tool [1.0]"
echo "Inst bash [5.2.15-2] (5.2.15-3 Debian:12.15/oldstable [amd64])"
echo "Inst libc6 [2.36-9] (2.36-9+deb12u15 Debian-Security:12/oldstable-security [amd64]) [libc-bin:amd64 ]"
echo "Inst proxmox-kernel-6.8.12-10-pve-signed (6.8.12-10 Proxmox:8.4/stable [amd64])"
echo "Conf bash (5.2.15-3 Debian:12.15/oldstable [amd64])"`,
    );
    put('boot/vmlinuz-6.8.12-9-pve', '');
    put('boot/vmlinuz-6.8.12-10-pve', '');
    put('var/lib/apt/lists/partial/.keep', '');
    stub(
      'sshd',
      'echo "port 22"; echo "permitrootlogin yes"; echo "passwordauthentication no"; echo "banner S3cret"',
    );
    stub('pveversion', 'echo "pve-manager/8.4.1/2a5fa54a8503f96d (running kernel: 6.8.12-9-pve)"');
    stub(
      'ethtool',
      `case "$1" in
  -P) echo "Permanent address: aa:00:00:00:00:0\${2: -1}" ;;
  -i) echo "driver: x"; echo "firmware-version: 22.41.1000" ;;
  eno*) printf '\\tSupported link modes:   10baseT/Half 100baseT/Full\\n\\t                        1000baseT/Full\\n\\tSupported pause frame use: No\\n' ;;
  enp*) printf '\\tSupported link modes:   10000baseCR/Full\\n\\t                        25000baseCR/Full\\n\\tSupported pause frame use: Symmetric\\n' ;;
esac`,
    );
    stub(
      'lscpu',
      `cat <<'J'
{"lscpu":[{"field":"Architecture:","data":"x86_64"},{"field":"Model name:","data":"Intel(R) Xeon(R) Gold 6430"},{"field":"Thread(s) per core:","data":"2"},{"field":"Core(s) per socket:","data":"16"},{"field":"Socket(s):","data":"2"},{"field":"CPU(s):","data":"64"},{"field":"Virtualization:","data":"VT-x"}]}
J`,
    );
    const disk = (
      name: string,
      size: number,
      tran: string,
      model: string,
      serial: string,
      children = '',
    ) =>
      `{"name":"${name}","path":"/dev/${name}","size":${size},"rota":false,"tran":"${tran}","type":"disk","model":"${model}","serial":"${serial}","vendor":"ATA     ","wwn":null,"fstype":null,"mountpoint":null,"rm":false,"hctl":null${children}}`;
    const zfsParts = (n: string) =>
      `,"children":[{"name":"${n}1","path":"/dev/${n}1","size":1031168,"rota":false,"tran":null,"type":"part","model":null,"serial":null,"vendor":null,"wwn":null,"fstype":null,"mountpoint":null,"rm":false,"hctl":null},{"name":"${n}3","path":"/dev/${n}3","size":479000000000,"rota":false,"tran":null,"type":"part","model":null,"serial":null,"vendor":null,"wwn":null,"fstype":"zfs_member","mountpoint":null,"rm":false,"hctl":null}]`;
    const nvme = [0, 1, 2, 3].map((i) =>
      disk(`nvme${i}n1`, 3840755982336, 'nvme', 'KCD6XLUL3T84', `NVME${i}`),
    );
    stub(
      'lsblk',
      `cat <<'J'
{"blockdevices":[${[
        disk('sda', 480103981056, 'sata', 'MZ7L3480HCHQ', 'S6KJNA0W1', zfsParts('sda')),
        disk('sdb', 480103981056, 'sata', 'MZ7L3480HCHQ', 'S6KJNA0W2', zfsParts('sdb')),
        ...nvme,
      ].join(',')}]}
J`,
    );
    stub(
      'ip',
      `n=\${STRATAPROX_FAKE_HOST:-pve1}; ip=10.10.10.1\${n#pve}
case "$*" in
  "-j -d link") echo '[{"ifname":"lo","link_type":"loopback"},{"ifname":"eno1","link_type":"ether","master":"vmbr0","mtu":1500,"operstate":"UP"},{"ifname":"eno2","link_type":"ether","mtu":1500,"operstate":"DOWN"},{"ifname":"vmbr0","link_type":"ether","mtu":1500,"flags":["BROADCAST","UP","LOWER_UP"],"linkinfo":{"info_kind":"bridge"}}]' ;;
  "-j addr") echo '[{"ifname":"vmbr0","addr_info":[{"family":"inet","local":"'$ip'","prefixlen":24}]}]' ;;
  "-j route") echo '[{"dst":"default","gateway":"10.10.10.1","dev":"vmbr0"},{"dst":"10.10.10.0/24","dev":"vmbr0","prefsrc":"'$ip'"}]' ;;
  "-o -4 addr show") echo "5: vmbr0    inet $ip/24 brd 10.10.10.255 scope global vmbr0" ;;
esac`,
    );
    // 10.10.10.13 is off; 10.10.20.x drops jumbo frames from pve2.
    stub(
      'ping',
      `case "$*" in
  *10.10.10.13*) exit 1 ;;
  *"-s 8972"*10.10.20.*) [ "\${STRATAPROX_FAKE_HOST:-pve1}" = pve2 ] && exit 1 ;;
esac
exit 0`,
    );
    stub(
      'corosync-cfgtool',
      `[ -n "\${STRATAPROX_FAKE_CLUSTER:-}" ] || exit 1
printf 'Local node ID 1, transport knet\nLINK ID 0 udp\n\taddr\t= 10.10.10.11\n\tstatus:\n\t\tnodeid:          1:\tlocalhost\n\t\tnodeid:          2:\tconnected\n\t\tnodeid:          3:\tdisconnected\n'`,
    );
    // As smartctl 7.4 answers; its exit code is not 0 when a disk has something to tell.
    stub(
      'smartctl',
      `case "\${@: -1}" in
  /dev/nvme0n1) echo '{"serial_number":"NVME0","smart_status":{"passed":true},"power_on_time":{"hours":17532},"nvme_smart_health_information_log":{"critical_warning":0,"percentage_used":40,"data_units_written":1000000000,"power_on_hours":17532}}'; exit 64 ;;
  /dev/sda) echo '{"smart_status":{"passed":true},"logical_block_size":512,"power_on_time":{"hours":8766},"ata_smart_attributes":{"table":[{"id":177,"name":"Wear_Leveling_Count","value":97,"raw":{"value":30}},{"id":241,"name":"Total_LBAs_Written","value":99,"raw":{"value":2000000000}}]}}' ;;
  /dev/sdc) [ "$1 $2" = '-n standby' ] || { echo '{"smart_status":{"passed":true}}'; exit 0; }
    echo '{"smartctl":{"messages":[{"string":"Device is in STANDBY mode, exit(2)","severity":"information"}]}}'; exit 2 ;;
  *) echo 'Smartctl open device failed'; exit 2 ;;
esac`,
    );
    // Asked for more than the pools themselves, it would tell the names of folders.
    stub(
      'zfs',
      `[ "$*" = 'list -H -p -d 0 -o name,used,avail,mountpoint' ] || { echo 'rpool/S3cret'; exit 0; }
printf 'rpool\\t3000000000\\t457000000000\\t/rpool\\n'`,
    );
    stub(
      'zpool',
      `case "$1" in
  list) printf 'rpool\\t476741369856\\t3000000000\\tONLINE\\n' ;;
  status) printf '  pool: rpool\\n state: ONLINE\\nconfig:\\n\\n\\tNAME        STATE\\n\\trpool       ONLINE\\n\\t  mirror-0  ONLINE\\n\\t    sda3    ONLINE\\n\\t    sdb3    ONLINE\\n\\nerrors: No known data errors\\n' ;;
esac`,
    );
    stub(
      'pvesh',
      `case "$2" in
  /storage) echo '[{"storage":"local","type":"dir"},{"storage":"local-zfs","type":"zfspool"}]' ;;
  /cluster/status)
    if [ -n "\${STRATAPROX_FAKE_CLUSTER:-}" ]; then
      echo '[{"type":"cluster","name":"lab","nodes":3,"quorate":1},{"type":"node","name":"pve1","ip":"10.10.10.11","local":1,"online":1},{"type":"node","name":"pve2","ip":"10.10.10.12","local":0,"online":1},{"type":"node","name":"pve3","ip":"10.10.10.13","local":0,"online":0}]'
    else
      echo '[{"type":"node","name":"pve1","ip":"10.10.10.11","local":1,"online":1}]'
    fi ;;
  /cluster/resources)
    if [ -n "\${STRATAPROX_FAKE_CLUSTER:-}" ]; then
      echo '[{"vmid":100,"type":"qemu","name":"web","node":"pve1","status":"running","maxcpu":2,"maxmem":4294967296,"maxdisk":34359738368}]'
    else echo '[]'; fi ;;
  /nodes/*/agent/file-read)
    if [ "$2 $3" = '/nodes/pve1/qemu/110/agent/file-read --file' ]; then
      case "$4" in
        /proc/net/tcp) echo '{"content":"  sl  local_address rem_address   st\\n   0: 00000000:1538 00000000:0000 0A 0\\n   1: 0B1E140A:1538 0A1E140A:D903 01 0\\n   2: 0B1E140A:1538 0101A8C0:D904 06 0\\n   3: 0B1E140A:0016 6301A8C0:D905 01 0\\n"}' ;;
        /etc/resolv.conf) echo '{"content":"search S3cret\\nnameserver 127.0.0.53\\n"}' ;;
        *) echo "Agent error"; exit 255 ;;
      esac; exit 0
    fi
    [ "$2 $3" = '/nodes/pve1/qemu/100/agent/file-read --file' ] || { echo 'S3cret: asked for another VM'; exit 1; }
    case "$4" in
      /etc/os-release) echo '{"bytes-read":9,"content":"ID=debian\\nVERSION_ID=\\"13\\"\\nVERSION_CODENAME=trixie\\n"}' ;;
      /proc/version) echo '{"content":"Linux version 6.12.43+deb13-amd64 (debian-kernel@lists.debian.org) (x86_64-linux-gnu-gcc-14 (Debian 14.2.0-19) 14.2.0, GNU ld (GNU Binutils for Debian) 2.44) #1 SMP PREEMPT_DYNAMIC Debian 6.12.43-1 (2025-08-27)\\n"}' ;;
      /proc/sys/kernel/osrelease) echo '{"content":"6.12.43+deb13-amd64\\n"}' ;;
      /var/lib/dpkg/status) echo '{"content":"Package: bash\\nStatus: install ok installed\\nMaintainer: M\u00fcller S3cret\\nVersion: 5.2-1\\n\\n"}' ;;
      *) echo "Agent error: can't open file"; exit 255 ;;
    esac ;;
  /nodes/*/tasks) echo '[{"type":"vzdump","id":"","user":"root@pam","upid":"UPID:pve1:x","starttime":1766350000,"endtime":1766353600,"status":"OK"},{"type":"vzdump","id":"100","user":"root@pam","starttime":1766260000,"endtime":1766260100,"status":"secret detail"},{"type":"vzdump","id":"","user":"root@pam","starttime":1766360000}]' ;;
  /nodes/*/storage/local/content) [ "$4" = vztmpl ] && { echo '[{"volid":"local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst","size":1},{"volid":"local:vztmpl/bad name.tar.zst","size":1}]'; exit 0; }; echo '[{"volid":"local:iso/debian-13.iso","size":1},{"volid":"local:iso/virtio-win-0.1.285.iso","size":1},{"volid":"local:iso/bad name,x.iso","size":1}]' ;;
  /nodes/*/storage/backup/content) [ "$4" = backup ] || { echo '[]'; exit 0; }; echo '[{"volid":"backup:backup/vm/100/2026-12-21T01:00:00Z","vmid":100,"ctime":1766278800,"size":9,"notes":"S3cret","verification":{"state":"ok","upid":"UPID:S3cret"}},{"volid":"backup:backup/vm/100/2026-12-22T01:00:00Z","vmid":100,"ctime":1766365200,"size":9,"verification":{"state":"failed","upid":"UPID:S3cret"}},{"volid":"backup:backup/ct/200/2026-12-22T01:00:00Z","vmid":200,"ctime":1766365300,"size":9}]' ;;
  /nodes/*/storage) [ "$4" = backup ] && { echo '[{"storage":"backup","type":"pbs","active":1}]'; exit 0; }; echo '[{"storage":"local","type":"dir","active":1},{"storage":"backup","type":"pbs","active":1}]' ;;
esac`,
    );
    stub(
      'systemctl',
      `case "$*" in
  "is-active nut-monitor") echo active ;;
  is-active*) echo inactive; exit 3 ;;
  show*) cat <<'U'
NRestarts=0
Id=ssh.service
ActiveState=active
SubState=running

NRestarts=158748
Id=nut-driver@ecoflow.service
ActiveState=activating
SubState=auto-restart

NRestarts=61
Id=nut-driver@MD5_ec52a46e729d0f293c5e1560e949cd29.service
ActiveState=activating
SubState=auto-restart

Id=mnt-nas.mount
ActiveState=failed
SubState=failed
U
  ;;
esac`,
    );
    stub(
      'upsc',
      `case "$1" in
  ups1@192.0.2.5:3493) echo "Init SSL without certificate database" >&2; case "$2" in battery.runtime) echo 2520 ;; ups.load) echo 18 ;; *) echo "OL CHRG" ;; esac ;;
  *) echo "Error: Unknown UPS" >&2; exit 1 ;;
esac`,
    );
    stub(
      'lspci',
      `[ "$1" = -Dmm ] && cat <<'L'
0000:00:02.0 "Display controller" "Intel Corporation" "AlderLake-S GT1 [UHD Graphics 770]" -r0c "ASUSTeK" "Device 8694"
0000:01:00.0 "VGA compatible controller" "NVIDIA Corporation" "GA102 [GeForce RTX 3090]" -ra1 "Gigabyte" "Device 1467"
L`,
    );
    // As `journalctl -k -o short-unix` prints the lines of the kernel.
    stub(
      'journalctl',
      `[ "$1" = -k ] || exit 1; cat <<'L'
1766000000.100000 pve1 kernel: S3cret other line
1766000001.100000 pve1 kernel: memory: usage 14680064kB, limit 14680064kB, failcnt 29171
1766000001.100000 pve1 kernel: anon 14315556864
1766000001.100000 pve1 kernel: shmem 294658048
1766000001.100000 pve1 kernel: Tasks state (memory values in pages):
1766000001.100000 pve1 kernel: [  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name
1766000001.100000 pve1 kernel: [ 101498] 165534 101498   231084   149112   149107        4         1  1802240        0             0 Plex Media Serv
1766000001.100000 pve1 kernel: [ 101545] 165534 101545    16288     8217     8213        4         0   151552        0             0 Plex Script Hos
1766000001.100000 pve1 kernel: [ 101925] 165534 101925    14101     6025     6021        4         0   135168        0             0 Plex Script Hos
1766000001.100000 pve1 kernel: [     77] 165534     77  6013273  1713835  1713831        4         0 14061568        0             0 Plex Transcoder
1766000001.123456 pve1 kernel: oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),cpuset=ns,mems_allowed=0,oom_memcg=/lxc/200,task_memcg=/lxc/200/ns/system.slice/x.service,task=Plex Transcoder,pid=77,uid=100997
1766000001.200000 pve1 kernel: Memory cgroup out of memory: Killed process 77 (Plex Transcoder) total-vm:24053092kB, anon-rss:6855324kB, file-rss:16kB, shmem-rss:0kB, UID:165534 pgtables:13732kB oom_score_adj:0
1766000001.300000 pve1 kernel: oom_reaper: reaped process 77 (S3cret), now anon-rss:0kB, file-rss:0kB, shmem-rss:0kB
1766000002.123456 pve1 kernel: oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),cpuset=docker-ab.scope,mems_allowed=0,oom_memcg=/lxc/200/ns/system.slice/docker-ab.scope,task_memcg=/lxc/200/ns/system.slice/docker-ab.scope,task=ffmpeg,pid=78,uid=100000
1766000003.123456 pve1 kernel: oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=qemu.slice,mems_allowed=0,global_oom,task_memcg=/qemu.slice/100.scope,task=kvm,pid=79,uid=0
1766000004.123456 pve1 kernel: oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=/,mems_allowed=0,global_oom,task_memcg=/system.slice/pvedaemon.service,task=pvedaemon worke,pid=80,uid=0
L`,
    );
    // Container 200 runs, 201 does not.
    stub(
      'lxc-info',
      `[ "$2" = 200 ] && printf 'PID:            4242\\n' || { echo "$2 doesn't exist" >&2; exit 1; }`,
    );
    put(
      'proc/4242/root/etc/os-release',
      'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\nHOME_URL="https://S3cret.example.com/"\n',
    );
    put(
      'var/lib/dpkg/status',
      'Package: bash\nStatus: install ok installed\nMaintainer: S3cret\nVersion: 5.2.37-2+b10\nDescription: S3cret\n more\n\nPackage: bsdutils\nStatus: hold ok installed\nSource: util-linux (2.41.5-0+deb13u1)\nVersion: 1:2.41.5-0+deb13u1\n\nPackage: gone\nStatus: deinstall ok config-files\nVersion: 1\n',
    );
    // Only files of programs count, and not those of Docker, whose images never change.
    for (const [pid, group, comm, file] of [
      [
        1,
        '/system.slice/ssh.service',
        'sshd',
        '/usr/lib/x86_64-linux-gnu/libcrypto.so.3 (deleted)',
      ],
      [
        2,
        '/lxc/200/ns/system.slice/nginx.service',
        'nginx',
        '/usr/lib/x86_64-linux-gnu/libssl.so.3 (deleted)',
      ],
      [3, '/qemu.slice/100.scope', 'kvm', '/usr/bin/qemu-system-x86_64 (deleted)'],
      [4, '/system.slice/cron.service', 'cron', '/usr/sbin/cron'],
      [5, '/system.slice/x.service', 'x', '/memfd:S3cret (deleted)'],
      [6, '/lxc/200/ns/system.slice/docker-ab.scope', 'y', '/usr/bin/y (deleted)'],
    ] as const) {
      put(
        `proc/${pid}/maps`,
        `7f00-7f01 r-xp 00000000 fd:00 12     ${file}\n7f02-7f03 rw-p 00000000 fd:00 13     /usr/lib/data (deleted)\n`,
      );
      put(`proc/${pid}/cgroup`, `0::${group}\n`);
      put(`proc/${pid}/comm`, `${comm}\n`);
    }
    put('proc/cmdline', 'BOOT_IMAGE=S3cret quiet mitigations=off\n');
    put('sys/devices/system/cpu/vulnerabilities/mds', 'Vulnerable: no microcode\n');
    put('sys/devices/system/cpu/vulnerabilities/meltdown', 'Not affected\n');
    put('etc/os-release', 'ID=debian\nVERSION_ID="13"\nVERSION_CODENAME=trixie\n');
    put('proc/4242/root/lib/apk/db/installed', 'P:libcrypto3\nV:3.5.1-r0\no:openssl\nm:S3cret\n\n');
    put('proc/4242/root/var/lib/docker/image/x', '');
    // Two containers of Docker in container 200: one with a shell, one without; and one of Podman.
    const app = (pid: number, digit: string, engine: string) => {
      put(
        `proc/${pid}/cgroup`,
        `0::/lxc/200/ns/system.slice/${engine}-${digit.repeat(64)}.scope\n`,
      );
      return `proc/${pid}/root`;
    };
    // What it waits for and whom it talks to: 10.20.30.10 to a database, a name server and out into
    // the world; from a container of Docker, with a network of its own, to a cache.
    const hex = (ip: string) => ip.split('.').reverse().map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase(); // prettier-ignore
    const line = (a: string, p: number, b: string, q: number, state: string) =>
      `   0: ${hex(a)}:${p.toString(16).padStart(4, '0').toUpperCase()} ${hex(b)}:${q.toString(16).padStart(4, '0').toUpperCase()} ${state} 00000000:00000000 00:00000000 00000000     0        0 1\n`;
    put(
      'proc/4242/net/tcp',
      `  sl  local_address rem_address   st\n${[
        line('0.0.0.0', 443, '0.0.0.0', 0, '0A'),
        line('127.0.0.1', 25, '0.0.0.0', 0, '0A'),
        line('10.20.30.10', 51000, '10.20.30.11', 5432, '01'),
        line('10.20.30.10', 51001, '203.0.113.9', 443, '01'),
        line('10.20.30.10', 443, '192.168.1.77', 51002, '01'),
        line('10.20.30.10', 51003, '10.20.30.12', 445, '02'),
      ].join('')}`,
    );
    put(
      'proc/4242/net/tcp6',
      `  sl  local_address rem_address   st\n   0: 00000000000000000000000000000000:0050 00000000000000000000000000000000:0000 0A 0\n   1: 0000000000000000FFFF0000${hex('10.20.30.10')}:C73A 0000000000000000FFFF0000${hex('10.20.30.13')}:0599 06 0\n`,
    );
    put(
      'proc/4242/net/fib_trie',
      `Main:\n  +-- 0.0.0.0/0 3 0 5\n     |-- 10.20.30.0\n        /24 link UNICAST\n     |-- 10.20.30.10\n        /32 host LOCAL\n     |-- 127.0.0.1\n        /32 host LOCAL\n`,
    );
    put('proc/4242/root/etc/resolv.conf', 'search S3cret\nnameserver 10.20.30.2\nnameserver 203.0.113.1\n'); // prettier-ignore
    const web = app(5001, 'a', 'docker');
    put(`${web}/etc/os-release`, 'ID=alpine\nVERSION_ID=3.22.1\n');
    put(`${web}/lib/apk/db/installed`, 'P:musl\nV:1.2.5-r10\no:musl\n\n');
    app(5002, 'a', 'docker');
    const bare = app(5003, 'b', 'docker');
    put(`${bare}/etc/os-release`, 'ID=debian\nVERSION_ID="12"\n');
    put(
      `${bare}/var/lib/dpkg/status.d/base`,
      'Package: tzdata\nVersion: 2026a-0+deb12u1\nMaintainer: S3cret\n',
    );
    put(
      `${bare}/var/lib/dpkg/status.d/ssl`,
      'Package: libssl3\nSource: openssl\nVersion: 3.0.11-1',
    );
    put(`${bare}/var/lib/dpkg/status.d/ssl.md5sums`, 'S3cret');
    app(5004, 'c', 'libpod');
    const inside = 'proc/4242/root';
    put(`${inside}/etc/docker/daemon.json`, '{"data-root":"/srv/docker","S3cret":1}');
    for (const [digit, name] of [
      ['a', 'web'],
      ['b', 'api'],
    ] as const)
      put(
        `${inside}/srv/docker/containers/${digit.repeat(64)}/config.v2.json`,
        JSON.stringify({
          Name: `/${name}`,
          Config: { Image: `ghcr.io/x/${name}:1`, Env: ['PASSWORD=S3cret'] },
        }),
      );
    put(
      `${inside}/var/lib/containers/storage/overlay-containers/containers.json`,
      JSON.stringify([
        {
          id: 'c'.repeat(64),
          names: ['db'],
          metadata: '{"image-name":"docker.io/library/postgres:17","x":"S3cret"}',
        },
      ]),
    );
    if (hostile) {
      rmSync(join(root, inside, 'lib/apk'), { recursive: true, force: true });
      const entry = (i: number) =>
        `Package: p${i}\nStatus: install ok installed\nVersion: 1.${i}\n\n`;
      put(
        `${inside}/var/lib/dpkg/status`,
        `Package: forged\nStatus: install ok installed\nVersion: 1\n\n\x01os\nID=debian\nid=1\n\x01dpkg\nPackage: huge\nStatus: install ok installed\nVersion: ${'9'.repeat(5_000_000)}\n\n${Array.from({ length: 30_000 }, (_, i) => entry(i)).join('')}`,
      );
      for (let i = 0; i < 400; i++)
        put(`proc/${6000 + i}/cgroup`, `0::/lxc/666/docker/${i.toString(16).padStart(64, '0')}\n`);
    }
    if (rpm) {
      put('proc/4242/root/var/lib/rpm/x', '');
      const suse = rpm === 'suse';
      const at = join(root, `proc/4242/root/var/lib/rpm/${suse ? 'Packages.db' : 'rpmdb.sqlite'}`);
      execFileSync('python3', ['-I', '-c', RPM_DATABASE, at, ...(suse ? ['suse'] : [])]);
    }
    // As `qm` prints the answer of the agent.
    stub(
      'qm',
      `case "$*" in
  "guest cmd 102 get-osinfo") echo "QEMU guest agent is not running" >&2; exit 255 ;;
  "guest cmd 103 get-osinfo") echo "Agent error: The command guest-get-osinfo has been disabled" >&2; exit 255 ;;
  "guest cmd 100 get-osinfo"|"guest cmd 112 get-osinfo") echo "a warning" >&2 ;;
  "guest cmd 110 get-osinfo") echo '{"id":"debian","name":"Debian GNU/Linux","version-id":"13"}'; exit 0 ;;
  "guest cmd 111 get-osinfo") echo "QEMU guest agent is not running" >&2; exit 255 ;;
  'guest exec 100 --timeout 15 -- C:\\Windows\\System32\\sc.exe query bufsize= 262144') printf '%s\n' '{' '   "err-data" : "",' '   "exitcode" : 0,' '   "exited" : 1,' '   "out-data" : "\\r\\nSERVICE_NAME: MSSQL$ERP\\r\\nDISPLAY_NAME: SQL Server (ERP)\\r\\n        STATE : 4  RUNNING\\r\\n\\r\\nSERVICE_NAME: S3cretAgent\\r\\nDISPLAY_NAME: W3SVC of S3cret\\r\\n\\r\\nSERVICE_NAME: NTDS\\r\\n"' '}'; exit 0 ;;
  'guest exec 100 --timeout 15 -- C:\\Windows\\System32\\netstat.exe -a -n -p TCP') printf '%s\n' '{' '   "exitcode" : 0,' '   "exited" : 1,' '   "out-data" : "\\r\\nAktive Verbindungen\\r\\n\\r\\n  Proto  Lokale Adresse         Remoteadresse         Status\\r\\n  TCP    0.0.0.0:135            0.0.0.0:0              ABHÖREN\\r\\n  TCP    0.0.0.0:51433          0.0.0.0:0              ABHÖREN\\r\\n  TCP    10.20.30.13:51433      10.20.30.10:51004      HERGESTELLT\\r\\n  TCP    10.20.30.13:49800      10.20.30.2:389         HERGESTELLT\\r\\n  TCP    10.20.30.13:49801      203.0.113.7:443        HERGESTELLT\\r\\n"' '}'; exit 0 ;;
  *) echo "not asked for: $*" >&2; exit 9 ;;
esac
echo '{"id":"mswindows","kernel-release":"20348","machine":"x86_64","name":"Microsoft Windows","pretty-name":"Windows Server 2022 Standard","version":"Microsoft Windows Server 2022","version-id":"2022"}'`,
    );
    stub('pve-firewall', '[ "$1" = status ] && echo "Status: enabled/running (pending changes)"');
    put(
      'etc/pve/nodes/pve1/host.fw',
      '[OPTIONS]\nenable: 1\n[RULES]\nIN ACCEPT -source 192.0.2.9 # S3cret\n',
    );
    // A graphics card has a power value too; only the power meter is the server's.
    put('sys/class/hwmon/hwmon0/name', 'amdgpu\n');
    put('sys/class/hwmon/hwmon0/power1_average', '900000000\n');
    put('sys/class/hwmon/hwmon1/name', 'power_meter\n');
    put('sys/class/hwmon/hwmon1/power1_average', '231000000\n');
    put('dev/ipmi0', '');
    stub(
      'ipmitool',
      `if [ "$*" = "lan print" ]; then
  printf 'Set in Progress         : Set Complete\\nIP Address Source       : Static Address\\nIP Address              : 192.0.2.21\\nSubnet Mask             : 255.255.255.0\\nMAC Address             : aa:bb:cc:dd:ee:ff\\nSNMP Community String   : S3cret\\nDefault Gateway IP      : 192.0.2.1\\n802.1q VLAN ID          : 50\\n'; exit 0
fi
[ "$*" = "dcmi power reading" ] || exit 1
printf '\\n    Instantaneous power reading:                   224 Watts\\n    Minimum during sampling period:                 64 Watts\\n    Maximum during sampling period:                412 Watts\\n    Average power reading over sample period:      220 Watts\\n\\n    IPMI timestamp:                           12/22/2026 10:00:00 UTC\\n    Sampling period:                          00000001 Seconds.\\n    Power reading state is:                   activated\\n'`,
    );
    stub('pvesubscription', 'printf "key: pve2s-S3cret\\nlevel: s\\nstatus: active\\n"');
    // A command that hangs or fails must not break the output.
    stub('multipath', 'exit 1');
    stub(
      'chronyc',
      'printf "Reference ID    : C0A80001 (10.10.10.1)\\nLeap status     : Normal\\n"',
    );

    // Run from a file, as on a server: the bundle mode sends that file to the others.
    put('strataprox-collect.sh', COLLECTOR_SCRIPT, 0o755);
    return execFileSync('bash', [join(root, 'strataprox-collect.sh'), ...extraArgs], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...(cluster ? { STRATAPROX_FAKE_CLUSTER: '1' } : {}),
        PATH: `${bin}:/usr/bin:/bin`,
        STRATAPROX_SYS: join(root, 'sys'),
        STRATAPROX_ROOT: root,
        STRATAPROX_TIMEOUT: '5',
        HOME: root,
      },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
