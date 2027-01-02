// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../../types.ts';
import type { inventory as en } from '../../en/engine/inventory.ts';

const mediaLabel = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' } as const;

export const inventory: Translation<typeof en> = {
  osdLayout: (count, sizeTb, media) => `${count} × ${sizeTb} TB ${mediaLabel[media]}`,
  serial: (serial) => `Seriennummer ${serial}`,
  cpu: (sockets, model) => `${sockets} × ${model}`,
  ram: (gb) => `${gb} GB RAM`,
  noVirtualization:
    'CPU-Virtualisierung (VT-x / AMD-V) ist aus: Vor dem Betrieb von VMs im BIOS einschalten.',
  guests: (n) =>
    `Auf diesem Server ${n === 1 ? 'gibt es 1 Gast' : `gibt es ${n} Gäste`}. Er ist also in Betrieb. Diese Seite plant Neuinstallationen; ein laufender Cluster kommt über Projekte → Cluster importieren in die App.`,
  inCluster: (name, nodes) =>
    `Der Server ist bereits im Cluster „${name}“ (${nodes} ${nodes === 1 ? 'Server' : 'Server'}). Die Cluster-Schritte des Plans gehen von einem neuen Cluster aus.`,
  cephConfigured:
    'Ceph ist auf diesem Server bereits eingerichtet; der Plan geht von einem neuen Ceph-Cluster aus.',
  hostUnusual: (host, planned) =>
    `Der Hostname „${host}“ ist als Servername nicht verwendbar; dieser Server bleibt im Plan „${planned}“.`,
  hostNames: (plan, server) => `Hostnamen: ${plan} … im Plan → ${server} … wie am Server`,
  hostOwn: (plan, server) => `Name dieses Servers: ${plan} → ${server}`,
  hostNumber: (host, planned) => `Der Server heisst „${host}“, wird aber als „${planned}“ geladen.`,
  domain: (plan, server) => `Domain: ${plan} → ${server}`,
  pveVersion: (plan, server) => `Proxmox VE: ${plan} im Plan → ${server} installiert`,
  management: (plan, server) =>
    `Management-Netz und erste Adresse: ${plan} im Plan → ${server} am Server`,
  managementSame: (subnet) => `Management-Netz wie geplant: ${subnet}`,
  hostIdOutOfRange: (cidr) =>
    `Die Adresse ${cidr} passt nicht zur Nummerierung des Plans (Hostnummer des ersten Servers 1–${254 - 32}); die erste Adresse bleibt wie geplant.`,
  gateway: (plan, server) => `Gateway: ${plan} → ${server}`,
  timeServers: (plan, server) => `Zeitserver: ${plan} → ${server}`,
  dns: (plan, server) => `DNS-Server: ${plan} → ${server}`,
  compute: (cores, ram) => `${cores} Kerne · ${ram} GB RAM`,
  computeChange: (plan, server) => `Pro Server: ${plan} im Plan → ${server} am Server`,
  computeSame: (server) => `CPU und RAM pro Server wie geplant: ${server}`,
  sockets: (plan, server) => `CPUs pro Server: ${plan} im Plan → ${server} am Server`,
  computeDiffers:
    'Die Server unterscheiden sich bei CPU oder RAM; die Dimensionierung nimmt den kleinsten, damit die Last auch dort passt.',
  bootDisk: (plan, server) => `Boot-Disks: ${plan} im Plan → ${server} am Server`,
  bootDisks: { single: 'einzelne Disk', 'zfs-mirror': 'ZFS-Spiegel', 'hw-raid': 'Hardware-RAID' },
  ports: (plan, server) => `Ports: ${plan} im Plan → ${server} am Server`,
  portsSame: (ports) => `Ports wie geplant: ${ports}`,
  portLayoutReset:
    'Deine eigene Port-Zuordnung beginnt neu, weil sie sich auf Ports bezieht, die sich ändern.',
  allServers: 'Der Plan nutzt auf jedem Server dieselben Ports, daher gilt das für alle.',
  names: (names) => `Port-Namen: ${names}`,
  namesSame: 'Port-Namen wie geplant',
  badName: (name) =>
    `„${name}“ kann StrataProx in der Netzwerkkonfiguration nicht verwenden (1–15 Buchstaben, Ziffern, - oder _).`,
  unknownSpeed: (name, speed) =>
    `Die Geschwindigkeit von ${name} ist unbekannt (kein Link, keine unterstützten Modi); sie zählt als ${speed}.`,
  plannedSpeed: (name, speed) =>
    `${name} meldet keine Geschwindigkeit (virtuelle Karte oder kein Link); die geplanten ${speed} bleiben.`,
  slowLink: (name, now, max) =>
    `${name} läuft mit ${now}, unterstützt aber ${max}: Kabel oder Switch-Port prüfen.`,
  ceph: (plan, server) => `Ceph-Disks: ${plan} im Plan → ${server} frei am Server`,
  cephSame: (layout) => `Ceph-Disks wie geplant: ${layout}`,
  noFreeDisks:
    'Keine freien Disks für Ceph: Jede Disk hat Partitionen, ein Dateisystem oder LVM. Die Ceph-Disks bleiben wie geplant.',
  mixedDisks:
    'Die freien Disks unterscheiden sich in Grösse oder Typ; die häufigste Art wird verwendet.',
  usedDisks: (names) => `Belegt, für Ceph nicht gezählt: ${names}`,
};
