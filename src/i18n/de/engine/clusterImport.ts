// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { clusterImport as en } from '../../en/engine/clusterImport.ts';
import type { Translation } from '../../types.ts';

export const clusterImport: Translation<typeof en> = {
  kinds: {
    ceph: 'Ceph',
    'shared-block': 'SAN',
    'shared-file': 'NAS',
    'local-zfs': 'lokales ZFS',
    'local-lvm': 'lokales LVM',
    'local-dir': 'lokales Verzeichnis',
  },
  media: { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' },
  layouts: { mirror: 'gespiegelt', raidz1: 'RAID-Z1', raidz2: 'RAID-Z2' },
  roles: {
    management: 'Management',
    corosync0: 'Corosync-Link 0',
    corosync1: 'Corosync-Link 1',
    vm: 'Gäste',
    storage: 'Storage',
    storage2: 'Speicher, zweiter Pfad',
    cephPublic: 'Ceph Public',
    cephCluster: 'Ceph Cluster',
    migration: 'Migration',
    backup: 'Backup',
  },

  cluster: (name, n, hosts) => `Cluster „${name}“ mit ${n} Servern: ${hosts}`,
  standalone: (host) => `Ein Server ohne Cluster: ${host}`,
  clusterName: (real, plan) =>
    `Der Clustername „${real}“ passt nicht zu den Regeln für neue Cluster; im Plan steht „${plan}“.`,
  unread: (hosts) =>
    `Nicht in der Datei: ${hosts}. Name und Adresse sind aus dem Cluster bekannt, die Hardware gilt als gleich. Das Skript mit --cluster ausführen oder auch deren Dateien laden.`,
  hostName: (real, plan) =>
    `Der Hostname „${real}“ ist im Plan nicht verwendbar; dort heisst der Server „${plan}“.`,
  qdevice: (ip) => `QDevice unter ${ip}`,
  qdeviceName: (host) =>
    `Es gibt ein QDevice, aber es ist mit Namen eingetragen (${host}). Die IP-Adresse eintragen.`,
  noQdevice: 'Kein QDevice',
  ha: (n) => `Hochverfügbarkeit für ${n} ${n === 1 ? 'Gast' : 'Gäste'}`,
  noHa: 'Kein Gast nutzt Hochverfügbarkeit',
  compute: (text) => `Pro Server: ${text}`,
  hardware: (cores, ram) => `${cores} Kerne, ${ram} GB RAM`,
  version: (v) => `Proxmox VE ${v}`,
  versions: (v) =>
    `Auf den Servern laufen verschiedene Versionen (${v}). Alle auf dieselbe Version bringen.`,
  rooms: 'In welchen Räumen Server, Switches und Storage stehen. Der Plan geht von einem Raum aus.',

  other: (what) => `Nicht gelesen: ${what}.`,
  left: {
    admins: 'Admin-Konten',
    ssh: 'SSH-Einstellungen',
    certificate: 'Zertifikate',
    notifications: 'Benachrichtigungen',
    ups: 'USV',
  },
  admins: (names, realm) => `Admin-Konten im Realm ${realm}: ${names}`,
  noAdmins: 'Nur root verwaltet den Cluster',
  fewerRights: (names) => `Konten mit weniger Rechten: ${names}`,
  otherAdmins: (names) =>
    `Weitere Konten mit allen Rechten, für die der Entwurf keinen Platz hat: ${names}`,
  certificate: {
    'self-signed': 'Zertifikat der Weboberfläche: das eigene von Proxmox VE',
    acme: 'Zertifikat der Weboberfläche: von ACME (etwa Let’s Encrypt)',
    custom: 'Zertifikat der Weboberfläche: ein hochgeladenes',
  },
  syslog: (ip) => `Logs gehen auch an ${ip}`,
  syslogOther: (list) =>
    `Logs gehen an ${list}. Der Entwurf kennt einen Server, mit seiner IP-Adresse.`,
  adminSources: (list) => `Die Server lassen sich verwalten von: ${list}`,
  manager: 'Ein Token des Proxmox Datacenter Managers: seine Adresse in der Planung eintragen',
  metrics: (kind, server) => `Messwerte gehen an ${kind} auf ${server}`,
  osdEncryption: 'Die Ceph-Disks sind verschlüsselt',
  passthrough: (n) =>
    `${n === 1 ? '1 Gast hat eine Karte' : `${n} Gäste haben eine Karte`} eines Servers für sich`,
  size: (id, tb) => `${id} fasst ${tb} TB`,
  notifications: (ways) => `Benachrichtigungen: ${ways}`,
  notificationsNone: 'Benachrichtigungen: nur die eingebaute Mail an root',
  byMail: (to, server) => `Mail an ${to} über ${server}`,
  mailUser: (user) =>
    `Benachrichtigungen gehen an die Mail-Adresse des Benutzers ${user}, die nicht gelesen wird. Trag sie ein, damit die Planung sie kennt.`,
  mailMore: (addresses) => `Benachrichtigungen gehen auch an ${addresses}`,
  noFailures: 'Keine Benachrichtigungsregel meldet fehlgeschlagene Backups.',
  sendmail: (to) =>
    `Die Server schicken auch selbst Mails, ohne Mailserver, an ${to}. Dafür hat der Entwurf keinen Platz, und solche Mails landen oft im Spam.`,
  otherTargets: {
    second: (names) => `Mehr Benachrichtigungsziele einer Art, als der Entwurf Platz hat: ${names}`,
    unused: (names) => `Benachrichtigungsziele, an die keine Regel etwas schickt: ${names}`,
  },

  ports: (text) => `Ports pro Server: ${text}`,
  network: (role, subnet, iface, vlan) =>
    `${role}: ${subnet} auf ${iface}${vlan === null ? '' : `, VLAN ${vlan}`}`,
  notOnServer: (role, subnet, host) =>
    `${role}: ${subnet} ist konfiguriert, aber kein Port von ${host} hat eine Adresse darin, wie bei einem Full Mesh. Prüfen, wie es angeschlossen ist.`,
  noManagement: 'Das Management-Netz: Der Server hat keine Standardroute.',
  corosyncUnknown:
    'Das Netz von Corosync wurde in der Datei nicht gefunden. Der Plan legt es ins Management-Netz.',
  oneCorosync: 'Corosync hat nur einen Link, der Plan also auch. Ein zweiter Link lohnt sich.',
  moreCorosync: (n) => `Corosync hat ${n} Links; der Plan zeigt die ersten zwei.`,
  noCephNetwork:
    'Die Netze von Ceph. Die Datei stammt von einem älteren Skript; das aktuelle ausführen oder sie eintragen.',
  time: (list) => `Zeitserver: ${list}`,
  dnsOwn: (dns, planned) =>
    `DNS-Server: Die Server fragen ${dns}, das kann die Planung nicht festhalten. ${planned} ist nur ein Vorschlag: Trag den ein, von dem sie ihre Namen bekommen`,
  timeDebian: 'Die Server holen die Zeit von denen von Debian, aus dem Internet',
  timeDiffers: (list) =>
    `Nicht jeder Server fragt dieselben Zeitserver. Die Planung hat alle: ${list}`,
  storageRouted: (ips) =>
    `Der Storage (${ips}) liegt in keinem Netz der Server, wird also über einen Router erreicht. Der Plan erwartet ein Storage-Netz.`,
  migrationMoved:
    'Migrationen laufen über das Management-Netz. Der Plan zeigt sie im Storage-Netz, das meist schneller ist.',
  migrationManagement: 'Migrationen haben kein eigenes Netz; sie laufen über das Management-Netz.',
  guestNetwork: (bridge, vlan) =>
    `Gäste auf ${bridge}${vlan === null ? ', ohne VLAN' : `, VLAN ${vlan}`}`,
  guestNetworkOld:
    'Das Netz der VMs. Die Datei stammt von einem älteren Skript; das aktuelle ausführen oder es eintragen.',
  guestSubnet: (plan) =>
    `Das Subnetz der Gäste: Die Server kennen es nicht. Im Plan steht ${plan}, bis das richtige eingetragen ist.`,
  guestVlans: (list, bridge) => `Weitere Netze für Gäste: VLAN ${list} auf ${bridge}`,
  guestNetworks: (others, main) =>
    `Einige Gäste sind in Netzen, für die der Plan keinen Platz hat (${others}). Als Netz der VMs zeigt er ${main}; die anderen sind in der Liste markiert.`,
  bridge: (bridge) => `Die Bridge der Gäste heisst ${bridge}`,
  bridgeName: (bridge) =>
    `Die Bridge der Gäste ist ${bridge}, ein Name, den der Plan nicht übernehmen kann; dort heisst sie vmbr0. In kopierten Befehlen den Namen anpassen.`,
  untagged: (bridge) => `${bridge} ohne Tag`,
  serverNets: (list) => `Weitere Netze der Server: ${list}`,
  moreBridges: (list) => `Weitere Bridges für Gäste: ${list}`,
  otherBridges: (list) =>
    `Bridges auf einem VLAN-Interface oder mit einem Namen, den der Plan nicht übernehmen kann: ${list}. Sie sind nicht im Plan, und ein Port daran kann dort frei aussehen.`,
  bridgeAddresses: (list) =>
    `Adressen auf weiteren Bridges, die nicht von Server zu Server hochzählen, darum hat der Plan sie nicht: ${list}`,
  sdn: (zone, type, vnets) => `SDN-Zone „${zone}“ (${type}) mit den Netzen ${vnets}`,
  sdnLeft: (vnets) => `Nicht im Plan, der eine SDN-Zone kennt: ${vnets}`,
  sdnOther: (zones) =>
    `SDN ist auf eine Art eingerichtet, die der Plan nicht kennt, oder ohne Netze: ${zones}`,
  bonds: (list) => `Ports, wie sie genutzt werden, mit ${list}`,
  noBonds: 'Ports, wie sie genutzt werden, ohne Bonds',
  bondMode: (list) =>
    `Der Plan kennt nur LACP und active-backup; er zeigt active-backup für ${list}.`,
  noLayout: (bridge) =>
    `Unter der Bridge ${bridge} wurde kein Port gefunden; der Plan verteilt die Ports selbst.`,
  openVSwitch:
    'Die Server nutzen Open vSwitch. Der Plan arbeitet mit Linux-Bridges und verteilt die Ports selbst.',
  twoStorageLinks: (a, b) =>
    `Der gemeinsame Storage (${a}) und Ceph (${b}) nutzen verschiedene Ports; der Plan zeigt sie auf denselben.`,
  mtu: (net, mtu) => `${net} mit MTU ${mtu}`,
  switches: (n) => `${n} ${n === 1 ? 'Switch' : 'Switches'} über LLDP erkannt`,
  switchNames: (names) => `Switches: ${names}`,
  switchesMore: (names) =>
    `Es wurden mehr Switches gesehen, als die Planung zeigt: ${names}. Füge sie unter Switches hinzu, wenn Server an ihnen stecken.`,
  pluggedOther: (list) =>
    `Anders eingesteckt, als der Plan zeigt; für sie können seine Switch-Ausfälle falsch sein: ${list}`,
  bmc: (list, vlan, management) =>
    `Fernwartung über die Switches des Clusters${management ? ', im Netz des Managements' : vlan === null ? '' : `, VLAN ${vlan}`}: ${list}`,
  bmcWhere: (list) =>
    `Die Fernwartung hat ein eigenes Netz: ${list}. Sag im Entwurf, ob sie einen eigenen Switch hat oder ein VLAN auf denen des Clusters.`,
  bmcOther: (list) => `Controller in einem anderen Netz als die übrigen: ${list}`,
  bmcTool: (hosts) =>
    `Fernwartung: ${hosts} ${hosts.includes(',') ? 'haben' : 'hat'} einen Controller, aber nicht das Programm, das ihn fragt. Installiere es dort (apt install ipmitool) und importiere noch einmal, oder trag das Netz ein.`,
  upsLasts: (minutes, load) =>
    `Der Akku der USV hält ${minutes} Minuten${load === null ? ' bei der jetzigen Last' : ` bei ${load} % Last`}. Mit allen Servern unter Volllast ist es weniger.`,
  switchesUnknown:
    'Wie viele Switches es gibt, und ob Bonds über beide gehen. Server mit installiertem lldpd können es sagen.',
  oob: 'Fernwartung (iDRAC, iLO, IPMI), falls vorhanden.',
  hostIds: (list) => `Adressen, die nicht von Server zu Server hochzählen: ${list}`,

  main: (kind, id) => `Haupt-Storage: ${kind}, Name „${id}“`,
  otherPools: (list) =>
    `ZFS-Pools, die in Proxmox VE kein Speicher sind: ${list}. Sie stehen nicht im Plan, und was darauf liegt, ist nicht in den Backup-Jobs.`,
  localSize: 'Wie viel Platz der lokale Speicher hat.',
  onlyOn: (id, hosts) => `„${id}“ gibt es nur auf ${hosts}`,
  noMain: (list) =>
    `Der Storage der Gäste (${list}) kann im Plan kein Haupt-Storage sein. Der Plan zeigt stattdessen ZFS auf den Boot-Disks, das es hier nicht gibt.`,
  noStorage:
    'In der Datei wurde kein Speicher für Gäste gefunden. Der Plan zeigt stattdessen ZFS auf den Boot-Disks.',
  san: (protocol) => `SAN über ${protocol}`,
  sanProtocol:
    'Das Protokoll des SAN liess sich nicht erkennen. Im Plan steht iSCSI; bitte prüfen.',
  sharedCapacity: 'Die nutzbare Kapazität des SAN oder NAS.',
  boot: (text) => `Boot-Disk: ${text}`,
  systemStorage: (id, n) =>
    `${n} ${n === 1 ? 'Gast' : 'Gäste'} auf „${id}“, dem Storage des Installers. Der Plan führt ihn nicht auf.`,
  secondCeph: (id) => `„${id}“ ist ein weiterer Ceph-Pool; der Plan kennt einen.`,
  otherStorage: (id, type) => `„${id}“ (${type}) hat im Plan keine Entsprechung.`,
  extra: (list) => `Weitere Storages: ${list}`,
  addressByName: (id, host) =>
    `„${id}“ wird über den Namen erreicht (${host}). Die IP-Adresse eintragen.`,
  noOsds: 'Die Ceph-Disks (OSDs) wurden in der Datei nicht gefunden. Bitte eintragen.',
  osds: (all, per, size, media) =>
    `${all} Ceph-Disks (OSDs), ${per} pro Server mit ${size} TB ${media}`,
  mixedOsds:
    'Ceph-Disks mit verschiedener Grösse oder Art in einem Server. Der Plan zeigt die übliche.',
  withoutOsds: (hosts) =>
    `Keine Ceph-Disks: ${hosts}. Der Plan gibt jedem Server welche, die Kapazität ist deshalb zu hoch.`,
  replicas: (pool, n) => `Pool „${pool}“ hält ${n} Kopien`,
  replicasOther: (pool, n) =>
    `Die Anzahl Kopien im Pool „${pool}“: nicht bekannt oder nicht 2 oder 3. Im Plan steht ${n}.`,
  stored: (tb) => `Heute ${tb} TB Daten im Pool. Im Plan erhöhen, wenn die Daten wachsen werden.`,
  replicated: (n) =>
    n === 1
      ? 'Replikation: 1 Job kopiert einen Gast auf einen anderen Server'
      : `Replikation: ${n} Jobs kopieren Gäste auf andere Server`,
  notReplicated:
    'Keine Replikationsjobs: Die Disks der Gäste liegen nur auf dem Server, auf dem sie laufen',
  monitors: (hosts) => `Ceph-Monitore auf: ${hosts}`,
  zfsSystem: 'ZFS auf den Boot-Disks',
  zfsPool: (name, n, size, layout) => `ZFS-Pool „${name}“ mit ${n} Disks zu ${size} TB, ${layout}`,
  zfsUnclear: (name) =>
    `Die Disks des ZFS-Pools „${name}“ liessen sich nicht zuordnen. Anzahl, Grösse und Aufbau eintragen.`,

  repository: {
    enterprise: 'Enterprise-Paketquelle',
    'no-subscription': 'No-Subscription-Paketquelle',
  },
  namespace: (name) => `Die Backups gehen in den Namespace ${name}`,
  pbs: (server, encrypted) =>
    `Proxmox Backup Server unter ${server}, ${encrypted ? 'verschlüsselt' : 'ohne Verschlüsselung'}`,
  pbsByName: (server) =>
    `Der Backup-Server ist mit Namen eingetragen (${server}). Die IP-Adresse eintragen.`,
  morePbs: (ids) => `Mehrere Backup-Storages (${ids}); der Plan kennt einen Backup-Server.`,
  pbsGuest: (guest) => `Der Backup-Server läuft in diesem Cluster, als Gast ${guest}.`,
  pbsMaybeGuest: (guest) =>
    `Dem Namen nach ist der Gast ${guest} der Backup-Server, deshalb steht er im Plan als VM in diesem Cluster. Ändern, falls er anderswo läuft.`,
  pbsPlacement:
    'Wo der Backup-Server läuft: auf eigener Hardware, als VM oder an einem anderen Standort.',
  vzdumpOnly: (ids) =>
    `Backups gehen ohne Backup-Server auf ${ids}. Im Plan steht dafür „kein Backup“. Holt ein anderes Produkt sie dort ab, füge es im Schritt Backup als Ziel hinzu.`,
  noPbs:
    'Kein Backup gefunden. Falls Veeam oder ein anderes Produkt das übernimmt, füge es im Schritt Backup als Ziel hinzu.',
  jobsOld:
    'Der Backup-Job. Die Datei stammt von einem älteren Skript; das aktuelle ausführen oder ihn eintragen.',
  noJob: 'In Proxmox VE ist kein Backup-Job eingerichtet.',
  job: (when, what, storage) =>
    `Backup-Job um ${when}: ${what}${storage ? `, auf „${storage}“` : ''}`,
  jobGuests: (n) => `${n} ${n === 1 ? 'Gast' : 'Gäste'}`,
  jobsLeft: (n) =>
    n === 1
      ? 'Ein Backup-Job hat einen Zeitplan oder Namen, den der Plan nicht aufnehmen kann. Er ist in Proxmox VE zu sehen.'
      : `${n} Backup-Jobs haben einen Zeitplan oder Namen, den der Plan nicht aufnehmen kann. Sie sind in Proxmox VE zu sehen.`,
  retention: (list) => `Aufbewahrte Backups: ${list}`,
  keep: {
    last: 'neueste',
    daily: 'tägliche',
    weekly: 'wöchentliche',
    monthly: 'monatliche',
    yearly: 'jährliche',
  },
  retentionUnknown:
    'Wie viele Backups aufbewahrt werden. Das bestimmt der Backup-Server, nicht der Cluster.',

  guests: (vms, cts) => `${vms} VM${vms === 1 ? '' : 's'} und ${cts} Container`,
  load: (vcpu, ram) => `Laufende Gäste zusammen: ${vcpu} vCPUs und ${ram} GB RAM`,
  guestsUnread: 'Die Gäste: Die Datei enthält sie nicht.',
  guestsOld:
    'Storage, Netz und Autostart der Gäste. Die Datei stammt von einem älteren Skript; mit dem aktuellen sind sie dabei.',
  guestChecksOld:
    'Snapshots, Guest Agent und CPU-Typ der Gäste. Die Datei stammt von einem älteren Skript; mit dem aktuellen lassen sie sich prüfen.',
  sshKeys: 'SSH nimmt nur Schlüssel an',
  sshPasswords: 'SSH nimmt Passwörter an',
  ups: (names) => `Alle Server fahren mit der USV herunter: ${names}`,
  upsPartly: (names) =>
    `Eine USV ist vorhanden: ${names}. Nicht jeder Server fährt mit ihr herunter, deshalb steht sie noch nicht im Plan. Die Prüfung sagt, was fehlt.`,
  upsServer: (first, real) =>
    `Die USV ist an ${real} angeschlossen. Der Plan nennt dafür immer den ersten Server (${first}); das ist bei den Schritten zur USV zu beachten.`,
  upsRuntime: 'Wie lange die Batterie der USV hält und welche Netzteile an ihr hängen.',
  guestSystems: 'Wofür jeder Gast da ist, und die Adressen von VMs, die ihre per DHCP bekommen.',
  devicesLeft: (names) => `Nur das erste von mehreren Geräten übernommen bei: ${names}`,
  foldersLeft: (names) => `Nicht alle eingebundenen Ordner übernommen bei: ${names}`,
};
