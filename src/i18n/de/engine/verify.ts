import type { verify as en } from '../../en/engine/verify.ts';
import type { Translation } from '../../types.ts';

export const verify: Translation<typeof en> = {
  oldRead:
    'Diese Lesung enthält keine Interface-Details (Collector vor v1.5). Das Skript neu herunterladen und die Server nochmals lesen.',
  address: (roles, ip, iface) => `${roles}: ${ip} auf ${iface}`,
  addressMissing: (roles, ip) => `${roles}: kein Interface hat ${ip}`,
  ifaceMissing: (roles, iface) => `${roles}: Interface ${iface} gibt es nicht`,
  addressWrong: (roles, iface, planned, found) =>
    `${roles}: ${iface} hat ${found}, der Plan ${planned}`,
  none: 'keine',
  ifaceDown: (iface) => `${iface} hat seine Adresse, ist aber down`,
  portsUnnamed:
    'Der Plan hat keine Port-Namen, daher werden Ports und Bonds nicht geprüft. Die Server einlesen („Von Servern lesen …“ in der Planung), um die Namen zu übernehmen.',
  bondMissing: (bond) => `${bond} gibt es nicht oder ist kein Bond`,
  portMissing: (port) => `${port} gibt es nicht`,
  notInBond: (port, bond) => `${port} ist nicht in ${bond}`,
  portDown: (port) => `${port} hat keinen Link`,
  portSpeed: (port, actual, planned) => `${port} läuft mit ${actual}, der Plan ${planned}`,
  bondUp: (bond, ports, speed) =>
    `${bond}: ${ports} aktiv${speed ? ` mit ${speed}` : ' (Geschwindigkeit nicht gemeldet)'}`,
  portUp: (ports, speed) =>
    `${ports} aktiv${speed ? ` mit ${speed}` : ' (Geschwindigkeit nicht gemeldet)'}`,
  mtu: (iface, mtu) => `${iface}: MTU ${mtu}`,
  mtuWrong: (iface, mtu, planned) => `${iface}: MTU ${mtu}, der Plan ${planned}`,
  noPings:
    'Kein Ping-Test in dieser Lesung. Den Befehl oben (mit --peers) ausführen, damit sich die Server gegenseitig anpingen.',
  pingFailed: (target, mtu) =>
    mtu > 1500
      ? `Keine Antwort von ${target} mit ${mtu}-Byte-Paketen (MTU am Switch und auf ${target} prüfen)`
      : `Keine Antwort von ${target}`,
  pingsOk: (n) => (n === 1 ? '1 Adresse antwortet' : `${n} Adressen antworten`),
  timeUnknown: 'Zeitsynchronisation nicht gelesen (chrony fehlt?)',
  timeOk: 'Die Zeit ist synchron (chrony)',
  timeOff: 'Die Zeit ist nicht synchron (chronyc tracking)',
  repository: (repo) => `Repository pve-${repo}`,
  repositoryWrong: (planned, found) =>
    `Repository: der Plan pve-${planned}, der Server ${found ? `pve-${found}` : 'keines'}`,
  storageUnknown: 'Speicherstatus nicht gelesen',
  poolMissing: (name) => `ZFS-Pool ${name} fehlt`,
  poolHealthUnknown: (name) => `Zustand des ZFS-Pools ${name} nicht gelesen`,
  pool: (name, health) => `ZFS-Pool ${name}: ${health}`,
  storageMissing: (id) => `Speicher ${id} ist nicht eingerichtet`,
  storageActive: (id) => `Speicher ${id} ist verfügbar`,
  storageInactive: (id) => `Speicher ${id} ist nicht verfügbar`,
  pbsMissing: 'Kein Proxmox-Backup-Server-Speicher eingerichtet',
  pbsActive: (id) => `Backup-Speicher ${id} ist erreichbar`,
  pbsInactive: (id) => `Backup-Speicher ${id} ist nicht erreichbar`,
  notAllRead: (read, total) => `${read} von ${total} Servern gelesen`,
  clusterWrong: (name, n, hosts) => `Nicht im Cluster ${name} mit ${n} Servern: ${hosts}`,
  clusterOk: (name, n) => `Cluster ${name} mit ${n} Servern`,
  quorumUnknown: 'Quorum nicht gelesen',
  quorate: 'Der Cluster hat Quorum',
  notQuorate: 'Der Cluster hat kein Quorum',
  allOnline: (n) => `Alle ${n} Server online`,
  someOffline: (online, n) => `Nur ${online} von ${n} Servern online`,
  corosyncUnknown: 'Corosync-Links nicht gelesen',
  corosyncOk: 'Alle Corosync-Links verbunden',
  corosyncDown: (n) =>
    n === 1 ? '1 Corosync-Link ist nicht verbunden' : `${n} Corosync-Links sind nicht verbunden`,
  cephUnknown: 'Ceph-Zustand nicht gelesen',
  ceph: (health) => `Ceph: ${health}`,
};
