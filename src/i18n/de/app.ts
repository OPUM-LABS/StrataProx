import type { app as en } from '../en/app.ts';
import type { Translation } from '../types.ts';

export const app: Translation<typeof en> = {
  wizardSteps: 'Schritte der Planung',
  openCount: (n) => (n === 1 ? '1 Punkt offen' : `${n} Punkte offen`),
  stepClear: 'nichts offen',
  criticalCount: (n) => `${n} kritisch`,
  warningCount: (n) => `${n} ${n === 1 ? 'Warnung' : 'Warnungen'}`,
  skipToContent: 'Zum Inhalt springen',
  footer: {
    madeBy: 'Gemacht von',
    disclaimer:
      'StrataProx kommt ohne Gewährleistung. Prüfe jeden erzeugten Befehl, bevor du ihn ausführst: du nutzt die Pläne auf eigenes Risiko.',
  },
  disclaimer: {
    title: 'StrataProx ist mitten in der Entwicklung. Keine Gewähr, Nutzung auf eigenes Risiko.',
    data: 'Daten können verloren gehen: Projekte liegen nur in diesem Browser, und ein Update kann ändern, wie. Exportiere sie regelmässig als JSON.',
    commands:
      'Erzeugte Befehle, Skripte und Konfigurationen können Fehler enthalten. Lies sie durch, probiere sie zuerst auf einem Testsystem aus und halte ein funktionierendes Backup deiner Server bereit.',
    ok: 'Verstanden',
  },
  welcome: {
    title: 'Neu hier?',
    before: 'Die Vorgaben Schritt für Schritt anpassen oder',
    link: 'mit einem Beispielprojekt beginnen',
    after: '(3-Knoten-Ceph, 2-Knoten-Homelab mit QDevice, Full Mesh, SAN …).',
  },
  restoreErrorTitle: 'Gespeichertes Projekt nicht wiederhergestellt',
  restoreErrorBody: (backupKey, reason) =>
    `Das gespeicherte Projekt ließ sich nicht wiederherstellen, deshalb startet StrataProx mit den Vorgaben. Eine Kopie liegt unter „${backupKey}“ im localStorage. Grund: ${reason}`,
  importFailed: 'Import fehlgeschlagen – das aktuelle Projekt wurde nicht geändert',
  topBar: {
    projectName: 'Projektname',
    pveVersion: 'Proxmox-VE-Version',
    wizard: 'Planung',
    deploymentPlan: 'Bereitstellungsplan',
    documentation: 'Dokumentation',
    change: 'Änderung',
    samplesTitle: 'Mit einem Beispielprojekt beginnen',
    importTitle: 'Importieren…',
    importWords: 'Projektdatei oder laufender Cluster',
    exportTitle: 'Projekt exportieren (JSON)',
    lightTheme: 'Zum hellen Design wechseln',
    darkTheme: 'Zum dunklen Design wechseln',
    toggleTheme: 'Design umschalten',
    reset: 'Projekt zurücksetzen',
    resetConfirm:
      'Projekt auf die Vorgaben zurücksetzen? Alle Änderungen gehen verloren – bei Bedarf vorher exportieren.',
  },
  samples: {
    title: 'Mit einem Beispielprojekt beginnen',
    close: 'Schließen',
    footer:
      'Ein Beispiel öffnet sich als neues Projekt; das aktuelle bleibt unter Projekte erhalten.',
    items: {
      'ceph-3-node': {
        title: '3-Knoten-Ceph-Cluster',
        description:
          'Hyperkonvergenter HA-Cluster mit 12 NVMe-OSDs, redundanten Switches, LACP-Bonds und getrennten Ceph-Public- und -Cluster-Netzwerken.',
      },
      'zfs-3-node': {
        title: '3-Knoten-Cluster mit ZFS-Replikation',
        description:
          'HA ohne gemeinsamen Speicher: Jeder Server hält seine VMs auf gespiegelten SSDs und repliziert sie über ein eigenes 10-GbE-Netz auf einen anderen. Beim Failover gehen die Änderungen seit der letzten Replikation verloren.',
      },
      'homelab-2-node': {
        title: '2-Knoten-Homelab + QDevice',
        description:
          'Zwei kleine Hosts mit ZFS-Replikation und gespiegelten Boot-Disks, HA dank QDevice auf dem Backup-Server, eigenem Corosync-Link, zwei Switches und externer Backup-Kopie.',
      },
      'mesh-3-node': {
        title: '3-Knoten-Ceph-Full-Mesh (FRR)',
        description:
          'Switchloses 25-GbE-Full-Mesh für Ceph mit FRR OpenFabric; nur die 1-GbE-Ports gehen an einen Switch.',
      },
      'san-4-node': {
        title: '4-Knoten-Cluster mit iSCSI-SAN',
        description:
          'Vorhandenes Dual-Controller-SAN per iSCSI-Multipath mit gemeinsamem LVM, QDevice wegen der geraden Knotenzahl, PBS plus Veeam.',
      },
      'nas-3-node': {
        title: '3-Knoten-Cluster mit NFS-NAS',
        description:
          'HA mit den VMs auf einem NAS mit zwei Controllern, erreichbar über ein eigenes 10-GbE-Speichernetz an zwei Switches. Einfach zu betreiben; das NAS ist der eine Teil, von dem alles abhängt.',
      },
      'metro-4-node': {
        title: '4-Knoten-Cluster über zwei Räume',
        description:
          'In jedem Raum zwei Server, ein Switch und ein SAN-Array; die Arrays spiegeln sich, und der QDevice steht in einem dritten Raum. Fällt ein Raum aus, läuft der andere weiter.',
      },
      standalone: {
        title: 'Einzelner Host',
        description:
          'Ein Proxmox-VE-Host mit ZFS-Mirror und Backups auf einen entfernten Proxmox Backup Server.',
      },
    },
  },
  ui: {
    dismiss: 'Schließen',
    copy: 'Kopieren',
    copied: 'Kopiert',
    commandsLabel: 'Befehle',
    copyCommands: 'Befehle kopieren',
    download: 'Herunterladen',
    increase: 'Erhöhen',
    decrease: 'Verringern',
  },
};
