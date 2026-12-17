import type { common as en } from '../en/common.ts';
import type { Translation } from '../types.ts';

export const common: Translation<typeof en> = {
  language: 'Sprache',
  none: 'keine',
  yes: 'Ja',
  no: 'Nein',
  num: (formatted) => formatted.replace(/(\d)\.(\d)/g, '$1,$2'),
  validationError: (message: string) => translateValidation(message),
  steps: {
    cluster: { title: 'Cluster & Compute', summary: 'Knoten, HA und Quorum' },
    network: { title: 'Netzwerk', summary: 'NICs, Switches und VLANs' },
    storage: { title: 'Speicher', summary: 'Primärer Speicher und Bootdisks' },
    backup: { title: 'Backup & Betrieb', summary: 'Backups, Repositories und Funktionen' },
  },
  stepOf: (n, total) => `Schritt ${n} von ${total}`,
  viewDeploymentPlan: 'Bereitstellungsplan anzeigen',
  labels: {
    trafficRole: {
      management: 'Management',
      corosync0: 'Corosync link0',
      corosync1: 'Corosync link1',
      vm: 'VM-Verkehr',
      storage: 'Speicher',
      cephPublic: 'Ceph Public',
      cephCluster: 'Ceph Cluster',
      migration: 'Migration',
      backup: 'Backup',
    },
    primaryStorage: {
      'zfs-replication': 'Lokales ZFS + Replikation',
      ceph: 'Ceph (hyperkonvergent)',
      'shared-block': 'Gemeinsamer Blockspeicher (SAN)',
      'shared-file': 'Gemeinsamer Dateispeicher (NAS)',
    },
    meshMode: {
      'frr-openfabric': 'FRR OpenFabric',
      'frr-ospf': 'FRR OSPF',
      'routed-simple': 'Geroutet (einfach)',
      'broadcast-bond': 'Broadcast-Bond',
    },
    backupSolution: {
      none: 'Keine',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam Backup & Replication',
      'pbs+veeam': 'PBS + Veeam',
    },
    pbsPlacement: {
      dedicated: 'Eigener physischer Server',
      vm: 'VM in diesem Cluster',
      remote: 'Entfernt / extern',
    },
    cephMedia: { nvme: 'NVMe', ssd: 'SATA/SAS-SSD', hdd: 'HDD' },
    severity: { critical: 'Kritisch', warning: 'Warnung', info: 'Empfehlung' },
  },
};

const FIXED: Record<string, string> = {
  'Use 1–15 letters, digits or dashes (Proxmox cluster name rules)':
    '1–15 Buchstaben, Ziffern oder Bindestriche (Regeln für Proxmox-Clusternamen)',
  'Lowercase letters, digits and dashes; must start with a letter':
    'Kleinbuchstaben, Ziffern und Bindestriche; muss mit einem Buchstaben beginnen',
  'Enter a valid DNS domain, e.g. home.arpa': 'Gültige DNS-Domain eingeben, z. B. home.arpa',
  'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24':
    'IPv4-Subnetz in CIDR-Schreibweise eingeben, z. B. 10.10.20.0/24',
  'Enter an IPv4 subnet in CIDR notation, e.g. 10.20.0.0/24':
    'IPv4-Subnetz in CIDR-Schreibweise eingeben, z. B. 10.20.0.0/24',
  'Use 1–15 letters, digits, - or _, starting with a letter':
    '1–15 Buchstaben, Ziffern, - oder _, beginnend mit einem Buchstaben',
  'Project name is required': 'Projektname ist erforderlich',
  'Enter an IPv4 address': 'IPv4-Adresse eingeben',
  'Up to 8 lowercase letters or digits, starting with a letter':
    'Bis zu 8 Kleinbuchstaben oder Ziffern, beginnend mit einem Buchstaben',
  'Letters, digits, spaces and ( ) - _ . only':
    'Nur Buchstaben, Ziffern, Leerzeichen und ( ) - _ .',
  'At least 0.1 TB': 'Mindestens 0,1 TB',
  'At most 100 TB': 'Höchstens 100 TB',
  'Give a short justification': 'Bitte kurz begründen',
  'Invalid value': 'Ungültiger Wert',
  'Invalid name': 'Ungültiger Name',
  'VLAN ID must be a number': 'Die VLAN-ID muss eine Zahl sein',
  'VLAN ID must be between 1 and 4094': 'Die VLAN-ID muss zwischen 1 und 4094 liegen',
  'Enter a number, e.g. 1.92': 'Zahl eingeben, z. B. 1,92',
};

const WHAT: Record<string, string> = {
  'VLAN tag': 'Der VLAN-Tag',
  VNI: 'Die VNI',
  'AS number': 'Die AS-Nummer',
};

/** German for the English validation messages; unknown messages stay English. */
function translateValidation(message: string): string {
  const fixed = FIXED[message];
  if (fixed) return fixed;
  let m = /^Must be between (\S+) and (\S+)( TB)?$/.exec(message);
  if (m)
    return `Muss zwischen ${m[1]} und ${m[2]}${m[3] ?? ''} liegen`.replace(/(\d)\.(\d)/g, '$1,$2');
  m = /^(.+) must be a whole number$/.exec(message);
  if (m) return `${WHAT[m[1]!] ?? m[1]} muss eine ganze Zahl sein`;
  m = /^(.+) must be between (\d+) and (\d+)$/.exec(message);
  if (m) return `${WHAT[m[1]!] ?? m[1]} muss zwischen ${m[2]} und ${m[3]} liegen`;
  m = /^“(.+)” is used for a generated bond, bridge or loopback$/.exec(message);
  if (m) return `„${m[1]}“ ist für ein erzeugtes Bond-, Bridge- oder Loopback-Interface reserviert`;
  m = /^“(.+)” is already used by another NIC$/.exec(message);
  if (m) return `„${m[1]}“ wird bereits von einer anderen NIC verwendet`;
  m = /^“(.+)” is already used by the unnamed (\S+)$/.exec(message);
  if (m) return `„${m[1]}“ ist bereits der automatische Name von ${m[2]}`;
  return message;
}
