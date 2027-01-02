// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Machines without Proxmox VE as the collector describes them in the installer (service/readings.ts). */

export interface BareDisk {
  model: string;
  serial: string;
  gb: number;
  /** `sata`, `nvme`; '' = behind a controller. */
  bus?: string;
  spins?: boolean;
  /** Host, channel, target, unit. */
  hctl?: string;
}

export interface BareMachine {
  serial: string;
  product: string;
  macs: string[];
  /** Mb/s of each port. */
  speeds: number[];
  sockets: number;
  cores: number;
  /** GB. */
  ram: number;
  disks: BareDisk[];
  /** Its cards for disks: driver, PCI class and name. */
  cards?: { driver: string; cls?: string; name: string }[];
}

/** Server `n` of three of one order: two disks for the system, four for data. */
export function machine(n: number): BareMachine {
  const mac = (i: number) => `02:00:00:00:0${n}:0${i}`;
  return {
    serial: `EXAMPLE-${n}`,
    product: 'Server 1000',
    macs: [1, 2, 3, 4].map(mac),
    speeds: [1000, 1000, 25000, 25000],
    ...{ sockets: 2, cores: 16, ram: 256 },
    disks: [
      ...[1, 2].map((i) => ({ model: 'Boot SSD', serial: `BOOT-${n}-${i}`, gb: 480, bus: 'sata' })),
      ...[1, 2, 3, 4].map((i) => ({
        ...{ model: 'Data SSD', serial: `DATA-${n}-${i}`, gb: 3840, bus: 'sata' },
      })),
    ],
  };
}

const letter = (i: number) => String.fromCharCode(97 + i);

/** What the collector writes there; the installer has an address of its own, which is not the server's. */
export function collected(m: BareMachine): string {
  let nvme = 0;
  let sd = 0;
  const cards = m.cards ?? [{ driver: 'ahci', cls: '0x010601', name: 'SATA Controller' }];
  const address = (i: number) => `0000:0${i + 1}:00.0`;
  return JSON.stringify({
    ...{ strataprox: 'collector', version: 1, collectedAt: '2001-01-01T00:00:00Z' },
    system: {
      ...{ hostname: 'proxmox', fqdn: 'proxmox', uefi: true, cpuFlags: 'fpu vmx', kernel: '' },
      dmi: { sys_vendor: 'Example', product_name: m.product, product_serial: m.serial },
      meminfo: `MemTotal:       ${Math.round(m.ram * 1048576 * 0.985)} kB\n`,
      cpu: {
        lscpu: [
          { field: 'Model name:', data: 'Example CPU' },
          { field: 'Socket(s):', data: String(m.sockets) },
          { field: 'Core(s) per socket:', data: String(m.cores) },
          { field: 'CPU(s):', data: String(m.sockets * m.cores * 2) },
        ],
      },
      devices: {
        pci: cards.map((c, i) => ({
          ...{ address: address(i), class: c.cls ?? '0x010400', driver: c.driver },
          ...{ vendor: '0x1000', device: '0x005d', group: '', render: '' },
        })),
        usb: [],
      },
      pciNames: cards.map((c, i) => `${address(i)} "RAID bus controller" "Example Ltd." "${c.name}"`).join('\n'), // prettier-ignore
    },
    network: {
      nics: m.macs.map((mac, i) => ({
        ...{ name: `eno${i + 1}`, mac, permMac: mac, driver: 'example', firmware: '' },
        // Only one cable is in.
        ...{ speed: i === 0 ? String(m.speeds[i]) : '-1', max: String(m.speeds[i]) },
        state: i === 0 ? 'up' : 'down',
      })),
      routes: [{ dst: 'default', gateway: '198.51.100.1', dev: 'eno1' }],
      addresses: [
        {
          ifname: 'eno1',
          addr_info: [{ family: 'inet', local: '198.51.100.201', prefixlen: 24 }],
        },
      ],
      resolv: 'nameserver 198.51.100.1\n',
    },
    storage: {
      disks: {
        blockdevices: m.disks.map((d) => ({
          name: d.bus === 'nvme' ? `nvme${nvme++}n1` : `sd${letter(sd++)}`,
          ...{ type: 'disk', size: d.gb * 1e9, rota: d.spins ?? false, rm: false },
          ...{ model: d.model, serial: d.serial, tran: d.bus || null, hctl: d.hctl ?? null },
          ...{ fstype: null, mountpoint: null },
        })),
      },
    },
  });
}
