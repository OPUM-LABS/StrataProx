// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { verify as en } from '../../en/engine/verify.ts';
import type { Translation } from '../../types.ts';

export const verify: Translation<typeof en> = {
  oldRead:
    'Dieses Lesen enthält keine Interface-Details (Sammelskript vor v1.5). Das Skript neu herunterladen und die Server nochmals lesen.',
  version: (v) => `Proxmox VE ${v}`,
  versionWrong: (v, planned) => `Proxmox VE ${v}, geplant ${planned}`,
  coresUnknown: 'CPU nicht gelesen',
  cores: (n, planned) =>
    n === planned ? `${n} CPU-Kerne` : `${n} CPU-Kerne, mehr als die ${planned} geplanten`,
  coresFewer: (n, planned) => `${n} CPU-Kerne, geplant ${planned}`,
  ramUnknown: 'RAM nicht gelesen',
  ram: (gb, planned) =>
    gb === planned ? `${gb} GB RAM` : `${gb} GB RAM, mehr als die ${planned} GB geplanten`,
  ramLess: (gb, planned) => `${gb} GB RAM, geplant ${planned} GB`,
  boot: (what) => `Boot-Disks: ${what}`,
  bootWrong: (what, planned) => `Boot-Disks: ${what}, geplant ${planned}`,
  addressAs: (roles, ip, iface, planned) => `${roles}: ${ip} auf ${iface}, geplant als ${planned}`,
  otherVlan: (roles, iface, vlan, planned) =>
    `${roles}: ${iface} ist im VLAN ${vlan}, geplant ${planned}`,
  otherPorts: (roles, iface, ports, planned) =>
    `${roles}: ${iface} läuft über ${ports}, geplant über ${planned}`,
  bridge: (name) => `Bridge ${name} für die Gäste`,
  sshKeys: 'SSH lässt nur Schlüssel zu',
  sshPasswords: 'SSH lässt noch Passwörter zu, die Planung nur Schlüssel',
  haMissing: (names) =>
    `Die Hochverfügbarkeit ist im Projekt an und auf den Servern aus für: ${names}`,
  lldp: 'Die Switches sagen, wer sie sind (LLDP)',
  lldpMissing: 'lldpd ist nicht installiert, darum lässt sich die Verkabelung nicht prüfen',
  lldpSilent: 'Kein Switch sagt, wer er ist. Ist LLDP dort an?',
  cabled: (n) => `${n === 1 ? '1 Kabel geht' : `${n} Kabel gehen`} zum geplanten Switch`,
  plugged: (port, there, planned) => `${port} steckt in ${there}, geplant ist ${planned}`,
  oneSwitch: (link, name) =>
    `Alle Ports von ${link} gehen zu ${name}. Fällt dieser Switch aus, ist der ganze Link weg`,
  ringsTogether: (name) =>
    `Beide Corosync-Links gehen zu ${name}. Fällt dieser Switch aus, verliert der Server den Cluster`,
  jobs: {
    theJob: 'der Backup-Job',
    same: 'Die Backup-Jobs sind wie geplant',
    missing: (name) => `Backup-Job nicht da: ${name}`,
    apart: (name, what) => `Backup-Job ${name}: ${what}`,
    time: (real, planned) => `läuft um ${real}, geplant um ${planned}`,
    whom: 'sichert andere Gäste als geplant',
    storage: (real, planned) => `geht nach ${real || '–'}, geplant nach ${planned}`,
    keep: (real, planned) => `behält ${real}, geplant ${planned}`,
  },
  sizeApart: (id, real, design) =>
    `Laut den Servern fasst ${id} ${real}, die Planung errechnet ${design} aus ihren Disks. Finde heraus, was stimmt, bevor du damit planst: „ceph df“ auf einem Server, und die Disks unter Planung → Speicher`,
  vnets: 'Jedes VNet ist da',
  vnetsMore: (ids) =>
    `Auf den Servern und nicht in der Planung: das VNet ${ids}. Nimm es dort heraus (Rechenzentrum → SDN → VNets, dann „Anwenden“), oder nimm es in die Planung auf`,
  vnetsMissing: (ids) =>
    `VNet nicht da: ${ids}. Leg es an und klick auf „Anwenden“ (Rechenzentrum → SDN), sonst haben seine VMs kein Netz`,
  bridgeMissing: (name) => `Es gibt keine Bridge ${name} für die Gäste`,
  serverNets: (names) => `Nicht in der Planung: die Linux VLANs ${names}`,
  moreBridges: (names) => `Nicht in der Planung: die Bridges ${names}`,
  bridgeCalled: (there, planned) => `Die Bridge für die Gäste heisst ${there}, nicht ${planned}`,
  faster: (speed, planned) => `${speed}, schneller als die geplanten ${planned}`,
  osdsUnknown: 'Ceph-Disks nicht gelesen',
  osds: (n, planned) =>
    n === planned
      ? `${n} Ceph-Disks in Betrieb`
      : `${n} Ceph-Disks in Betrieb, mehr als die ${planned} geplanten`,
  osdsFewer: (n, planned) => `${n} Ceph-Disks in Betrieb, geplant ${planned}`,
  onlineUnknown: 'Welche Server online sind, wurde nicht gelesen',
  notReadYet: (hosts) => `Neu seit dem letzten Lesen und noch nicht gelesen: ${hosts}`,
  offline: (hosts) => `Nicht online: ${hosts}`,
  address: (roles, ip, iface) => `${roles}: ${ip} auf ${iface}`,
  addressMissing: (roles, ip) => `${roles}: kein Port hat ${ip}`,
  addressWrong: (roles, iface, planned, found) =>
    `${roles}: ${iface} hat ${found}, geplant ${planned}`,
  none: 'keine',
  ifaceDown: (iface) => `${iface} hat seine Adresse, ist aber down`,
  portCount: (has) => `Netzwerkports: ${has}`,
  portCountOther: (has, wants) => `Netzwerkports: ${has}, die Planung hat ${wants}`,
  disksOther: (storage, has, wants) => `Disks von ${storage}: ${has}, die Planung hat ${wants}`,
  portsUnnamed:
    'Die Planung hat keine Port-Namen, daher werden Ports und Bonds nicht geprüft. Die Namen kommen mit dem nächsten Lesen der Server: Lies sie neu und übernimm sie, wo danach gefragt wird.',
  bondMissing: (bond) => `${bond} gibt es nicht oder ist kein Bond`,
  portMissing: (port) => `${port} gibt es nicht`,
  notInBond: (port, bond) => `${port} ist nicht in ${bond}`,
  portDown: (port) => `${port} hat keinen Link`,
  noCable: (port) => `${port} hat mit Absicht kein Kabel`,
  portSpeed: (port, actual, planned) => `${port} läuft mit ${actual}, geplant ${planned}`,
  bondUp: (bond, ports, speed) =>
    `${bond}: ${ports} aktiv${speed ? ` mit ${speed}` : ' (Geschwindigkeit nicht gemeldet)'}`,
  portUp: (ports, speed) =>
    `${ports} aktiv${speed ? ` mit ${speed}` : ' (Geschwindigkeit nicht gemeldet)'}`,
  mtu: (iface, mtu) => `${iface}: MTU ${mtu}`,
  mtuWrong: (iface, mtu, planned) => `${iface}: MTU ${mtu}, geplant ${planned}`,
  noPings:
    'Kein Ping-Test in dieser Lesung. Lies die Server von dieser Seite aus neu, dann pingen sie sich gegenseitig an.',
  pingFailed: (target, mtu) =>
    mtu > 1500
      ? `Keine Antwort von ${target} mit ${mtu}-Byte-Paketen (MTU am Switch und auf ${target} prüfen)`
      : `Keine Antwort von ${target}`,
  pingsOk: (n) => (n === 1 ? '1 Adresse antwortet' : `${n} Adressen antworten`),
  dnsUnknown: 'DNS-Server nicht gelesen',
  dns: (ip) => `DNS-Server ${ip}`,
  dnsSelf: (ip) =>
    `DNS-Server: Der Server fragt einen eigenen Dienst (${ip}); wen dieser fragt, wurde nicht gelesen`,
  dnsDiffers: (planned, found) => `DNS-Server: geplant ${planned}, der Server verwendet ${found}`,
  dnsWrong: (planned, found) =>
    `DNS-Server: geplant ${planned}, der Server verwendet ${found}. Das Einrichtungsskript ändert es`,
  timeServers: (list) => `Zeitserver ${list}`,
  timeServersWrong: (list) =>
    `Der Server fragt diese Zeitserver nicht: ${list}. Das Einrichtungsskript trägt sie ein`,
  timeUnknown: 'Zeitsynchronisation nicht gelesen (chrony fehlt?)',
  timeOk: 'Die Zeit ist synchron (chrony)',
  timeOff: 'Die Zeit ist nicht synchron (chronyc tracking)',
  repository: (repo) => `Repository pve-${repo}`,
  repositoryWrong: (planned, found) =>
    `Repository: geplant pve-${planned}, der Server ${found ? `pve-${found}` : 'keines'}`,
  storageUnknown: 'Speicherstatus nicht gelesen',
  poolMissing: (name) => `ZFS-Pool ${name} fehlt`,
  poolHealthUnknown: (name) => `Zustand des ZFS-Pools ${name} nicht gelesen`,
  pool: (name, health) => `ZFS-Pool ${name}: ${health}`,
  storageUnlisted: (id) => `Speicher ${id} ist da, aber der Server sagt nicht, ob er aktiv ist`,
  storageMissing: (id) => `Speicher ${id} ist nicht eingerichtet`,
  storageActive: (id) => `Speicher ${id} ist verfügbar`,
  storageInactive: (id) => `Speicher ${id} ist nicht verfügbar`,
  pbsMissing: 'Kein Proxmox-Backup-Server-Speicher eingerichtet',
  pbsActive: (id) => `Backup-Speicher ${id} ist erreichbar`,
  pbsInactive: (id) => `Backup-Speicher ${id} ist nicht erreichbar`,
  notAllRead: (read, total) => `${read} von ${total} Servern gelesen`,
  notJoinedYet: (hosts, name) => `Noch nicht im Cluster ${name}: ${hosts}`,
  hearersOk: 'Die Meldungen über Ausfälle gehen an die, die in der Planung stehen',
  hearersOther:
    'Die Meldungen über Ausfälle gehen an jemand anderen, als in der Planung steht. Schau unter Rechenzentrum → Benachrichtigungen nach',
  hearersNone:
    'Niemand bekommt Meldungen über Ausfälle: Unter Rechenzentrum → Benachrichtigungen verschickt sie keine Regel',
  clusterWrong: (name, n, hosts) => `Nicht im Cluster ${name} mit ${n} Servern: ${hosts}`,
  clusterOk: (name, n) => `Cluster ${name} mit ${n} Servern`,
  quorumUnknown: 'Quorum nicht gelesen',
  quorate: 'Der Cluster hat eine Mehrheit (quorat)',
  notQuorate: 'Der Cluster hat kein Quorum',
  serverOff:
    'Er ist aus oder noch nicht im Cluster. Was er vorher sagte, wird erst wieder verglichen, wenn er zurück ist',
  followsOff: (what) => `${what}. Das folgt aus dem Server, der aus ist`,
  cephNoout: 'Ceph lässt seine Daten, wo sie sind (noout), wie verlangt',
  allOnline: (n) => `Alle ${n} Server online`,
  corosyncUnknown: 'Corosync-Links nicht gelesen',
  corosyncOk: 'Alle Corosync-Links verbunden',
  corosyncDown: (n) =>
    n === 1 ? '1 Corosync-Link ist nicht verbunden' : `${n} Corosync-Links sind nicht verbunden`,
  cephUnknown: 'Ceph-Zustand nicht gelesen',
  ceph: (health) => `Ceph: ${health}`,
};
