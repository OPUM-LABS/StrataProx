import type { output as en } from '../en/output.ts';
import type { Translation } from '../types.ts';

export const output: Translation<typeof en> = {
  view: {
    eyebrow: 'Bereitstellungsplan',
    sections: 'Abschnitte des Bereitstellungsplans',
    tabs: {
      summary: 'Übersicht',
      network: 'Netzwerkmatrix',
      config: 'Konfiguration',
      checklist: 'Checkliste',
      qdevice: 'QDevice-Anleitung',
      export: 'Export',
    },
  },
  summary: {
    checklist: 'Checkliste',
    stepsDone: (done, total) => `${done} von ${total} Schritten erledigt`,
    topology: 'Topologie',
    openIssues: (n) => `Offene Befunde (${n})`,
    noOpenIssues: 'Keine offenen kritischen Probleme oder Warnungen.',
    acceptedRisks: (n) => `Akzeptierte Risiken (${n}) — dieses Design weicht von Best Practices ab`,
    acceptedAt: (date) => `Akzeptiert am ${date}`,
    checksPassed: (passed, total, info) =>
      `${passed} von ${total} Best-Practice-Prüfungen bestanden · ${info} ${info === 1 ? 'Empfehlung' : 'Empfehlungen'} in der Seitenleiste „Architektur-Zustand“.`,
  },
  network: {
    trafficTitle: 'Verkehrs- und VLAN-Zuordnung',
    trafficDescription:
      'Welches Interface welchen Verkehr trägt, auf jedem Knoten gleich; Adressen werden pro Knoten hochgezählt.',
    colTraffic: 'Verkehr',
    colInterface: 'Interface',
    colCarrier: 'Physischer Träger',
    colVlan: 'VLAN',
    colSubnet: 'Subnetz',
    colAddresses: 'Knotenadressen',
    colMtu: 'MTU',
    fullMesh: (ports) => `Full Mesh: ${ports}`,
    untagged: 'untagged',
    perGuestNic: 'pro Gast-NIC',
    sharesAddress: (role) => `teilt Adresse mit ${role}`,
    portsTitle: 'Physische Ports (pro Knoten)',
    colNic: 'NIC',
    colSpeed: 'Geschwindigkeit',
    colMemberOf: 'Mitglied von',
    colPurpose: 'Zweck',
    meshLink: 'Direkte Verbindung zwischen Knoten (siehe Verkabelung)',
    purpose: {
      frontend: 'VM-Bridge (vmbr0)',
      storage: 'Speicher / Migration',
      cephCluster: 'Ceph-Cluster-Netzwerk',
      management: 'Management',
      corosync: 'Corosync (dediziert)',
      unused: 'Nicht verwendet',
    },
    cablingTitle: (mode) => `Mesh-Verkabelung — ${mode}`,
    cablingDescription:
      'Diese Ports direkt mit DAC-/Glasfaserkabeln verbinden; kein Switch dazwischen.',
    colCable: 'Kabel',
    colFrom: 'Von',
    colTo: 'Nach',
    notesTitle: 'Hinweise zu diesem Layout',
  },
  config: {
    node: 'Knoten',
    nodeLabel: 'Knoten:',
    interfacesDescription:
      'Mit `ifreload -a` anwenden (über die Konsole, nicht per SSH über das geänderte Interface).',
    sdnFabric: 'SDN Fabric (Proxmox VE 9, empfohlen)',
    manualAlternative: ' (manuelle Alternative)',
    hostsTitle: '/etc/hosts (alle Knoten)',
    clusterTitle: 'Cluster erstellen & beitreten',
    cephTitle: 'Ceph-Initialisierung',
    sdnZonesTitle: 'SDN-Zonen & VNets (clusterweit)',
    sdnZonesDescription:
      'Nach dem Erstellen des Clusters ausführen. Entspricht Rechenzentrum → SDN in der GUI.',
  },
  checklist: {
    progress: 'Fortschritt der Bereitstellung',
    progressText: (done, total, percent) => `${done} / ${total} Schritte · ${percent} %`,
    progressLabel: 'Fortschritt der Checkliste',
    confirmReset: 'Alle Schritte der Checkliste zurücksetzen?',
    reset: 'Fortschritt zurücksetzen',
  },
  qdevice: {
    tone: {
      required: 'Erforderlich für Ihren 2-Knoten-Cluster',
      recommended: 'Empfohlen bei gerader Knotenanzahl',
      discouraged: 'Nicht empfohlen bei ungerader Knotenanzahl',
      'not-applicable': 'Nicht anwendbar auf einen Einzelknoten',
    },
    votes: (nodes, total, quorum) =>
      `${nodes} Knoten + QDevice = ${total} Stimmen · Quorum ${quorum} · Witness `,
    docs: 'Proxmox-Dokumentation',
    changeSettings: 'QDevice-Einstellungen ändern',
    on: 'auf',
  },
  export: {
    markdownText:
      'Der vollständige Plan für Wiki, Git-Repository oder Ticket: Übersicht, Prüfung, Netzwerk, Konfigurationen, Anleitung und Checkliste mit Haken.',
    downloadMd: '.md herunterladen',
    printTitle: 'Drucken / PDF',
    printText:
      'Ein Drucklayout aller Abschnitte und aller Knoten. Als Drucker „Als PDF speichern“ wählen, um ein PDF zu erhalten.',
    print: 'Drucken…',
    jsonTitle: 'Projektdatei (JSON)',
    jsonText:
      'Alle Eingaben inkl. akzeptierter Risiken und Checklisten-Haken. Auf jedem Gerät über die obere Leiste wieder importieren.',
    downloadJson: '.json herunterladen',
    englishOnly: 'Exporte sind immer auf Englisch.',
    includeConfigs: 'Konfigurationsdateien pro Knoten ins Markdown aufnehmen',
    includeConfigsDescription: 'Ausschalten für ein kürzeres Dokument bei großen Clustern.',
    preview: (file) => `${file} — Vorschau`,
  },
};
