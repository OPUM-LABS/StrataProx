// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

const mediaLabel = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' } as const;

/** Texts produced by src/engine/inventory.ts. */
export const inventory = {
  osdLayout: (count: number, sizeTb: string, media: 'nvme' | 'ssd' | 'hdd') =>
    `${count} × ${sizeTb} TB ${mediaLabel[media]}`,
  serial: (serial: string) => `serial ${serial}`,
  cpu: (sockets: number, model: string) => `${sockets} × ${model}`,
  ram: (gb: number) => `${gb} GB RAM`,
  noVirtualization:
    'CPU virtualization (VT-x / AMD-V) is off: switch it on in the BIOS before you run VMs.',
  guests: (n: number) =>
    `${n} ${n === 1 ? 'guest exists' : 'guests exist'} on this server, so it is in use. This page plans fresh installs; take over a running cluster with Projects → Import a cluster`,
  inCluster: (name: string, nodes: number) =>
    `The server is already in cluster “${name}” (${nodes} ${nodes === 1 ? 'server' : 'servers'}). The plan’s cluster steps assume a new cluster.`,
  cephConfigured: 'Ceph is already set up on this server; the plan assumes a new Ceph cluster.',
  hostUnusual: (host: string, planned: string) =>
    `The host name “${host}” cannot be used as a server name; this server stays “${planned}” in the plan.`,
  hostNames: (plan: string, server: string) =>
    `Host names: ${plan} … in the plan → ${server} … like the server`,
  hostOwn: (plan: string, server: string) => `Name of this server: ${plan} → ${server}`,
  hostNumber: (host: string, planned: string) =>
    `The server is called “${host}” but you load it as “${planned}”.`,
  domain: (plan: string, server: string) => `Domain: ${plan} → ${server}`,
  pveVersion: (plan: number, server: number) =>
    `Proxmox VE: ${plan} in the plan → ${server} installed`,
  management: (plan: string, server: string) =>
    `Management network and first address: ${plan} in the plan → ${server} on the server`,
  managementSame: (subnet: string) => `Management network matches the plan: ${subnet}`,
  hostIdOutOfRange: (cidr: string) =>
    `The address ${cidr} does not fit the plan’s numbering (first server’s host number 1–${254 - 32}); the first address stays as planned.`,
  gateway: (plan: string, server: string) => `Gateway: ${plan} → ${server}`,
  timeServers: (plan: string, server: string) => `Time servers: ${plan} → ${server}`,
  dns: (plan: string, server: string) => `DNS server: ${plan} → ${server}`,
  compute: (cores: number | string, ram: number | string) => `${cores} cores · ${ram} GB RAM`,
  computeChange: (plan: string, server: string) =>
    `Per server: ${plan} in the plan → ${server} on the server`,
  computeSame: (server: string) => `CPU and RAM per server match the plan: ${server}`,
  sockets: (plan: number, server: number) =>
    `CPUs per server: ${plan} in the plan → ${server} on the server`,
  computeDiffers:
    'The servers differ in CPU or RAM; compute sizing uses the smallest, so the load also fits there.',
  bootDisk: (plan: string, server: string) =>
    `Boot disks: ${plan} in the plan → ${server} on the server`,
  bootDisks: { single: 'single disk', 'zfs-mirror': 'ZFS mirror', 'hw-raid': 'hardware RAID' },
  ports: (plan: string, server: string) => `Ports: ${plan} in the plan → ${server} on the server`,
  portsSame: (ports: string) => `Ports match the plan: ${ports}`,
  portLayoutReset: 'Your own port assignment starts over, because it refers to ports that change.',
  allServers: 'The plan uses the same ports on every server, so this applies to all of them.',
  names: (names: string) => `Port names: ${names}`,
  namesSame: 'Port names match the plan',
  badName: (name: string) =>
    `“${name}” is not a name StrataProx can use in the network config (1–15 letters, digits, - or _).`,
  unknownSpeed: (name: string, speed: string) =>
    `The speed of ${name} is unknown (no link and no supported modes); it counts as ${speed}.`,
  plannedSpeed: (name: string, speed: string) =>
    `${name} does not tell its speed (virtual card or no link); the planned ${speed} stays.`,
  slowLink: (name: string, now: string, max: string) =>
    `${name} runs at ${now} but supports ${max}: check the cable or switch port.`,
  ceph: (plan: string, server: string) =>
    `Ceph disks: ${plan} in the plan → ${server} free on the server`,
  cephSame: (layout: string) => `Ceph disks match the plan: ${layout}`,
  noFreeDisks:
    'No free disks for Ceph: every disk has partitions, a file system or LVM. Ceph disks stay as planned.',
  mixedDisks: 'The free disks differ in size or type; the most common kind is used.',
  usedDisks: (names: string) => `In use, not counted for Ceph: ${names}`,
};
