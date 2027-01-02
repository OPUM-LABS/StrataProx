// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { app as en } from '../en/app.ts';
import type { Translation } from '../types.ts';

export const app: Translation<typeof en> = {
  wizardSteps: 'Schritte der Planung',
  undo: {
    undo: 'Rückgängig',
    undoIn: (step) => `Rückgängig in ${step}`,
    redo: 'Wiederholen',
    nothing: 'Nichts rückgängig zu machen, seit das Projekt hier geöffnet wurde.',
    /** In place of the edits, while there are none. */
    versions: 'Ältere Versionen',
    saved: 'Jede Änderung wird sofort gespeichert.',
    waits:
      'StrataProx antwortet nicht. Deine Änderungen sind in diesem Browser und werden gesendet, sobald es wieder antwortet.',
    undoOf: (step) => `Letzte Änderung unter ${step} rückgängig machen`,
    redoOf: (step) => `Änderung unter ${step} wiederholen`,
    discard: (n) => (n === 1 ? '1 Änderung verwerfen' : `${n} Änderungen verwerfen`),
    changes: (n) =>
      n === 0 ? 'Was sich änderte' : `Was sich änderte (${n} ${n === 1 ? 'Schritt' : 'Schritte'})`,
    changesHint:
      'Zeigt, was deine Bearbeitungen aus der Planung gemacht haben. Dort kannst du sie auch alle verwerfen.',
    opened: 'Vorher',
    settings: 'Einstellungen, die anders sind',
    noDifference: 'Deine Bearbeitungen heben sich auf: Die Planung ist, wie sie davor war.',
    changesText:
      'Die Planung vor deinen Bearbeitungen hier, und jetzt. Nur was anders ist, steht hier. Nach einer Änderung aus einem anderen Tab zählt es ab da.',
    order: 'Zu bestellen',
    discardHint: 'Zurück zum Stand vor diesen Bearbeitungen. „Rückgängig“ holt alles zurück.',
    undone: (step) => `Rückgängig gemacht: eine Änderung unter ${step}`,
    redone: (step) => `Wiederholt: eine Änderung unter ${step}`,
    discarded: 'Alle Änderungen verworfen',
  },
  broken: {
    title: 'Diese Seite lässt sich nicht anzeigen',
    text: 'StrataProx hat beim Zeichnen einen Fehler gemacht. Dein Projekt ist gespeichert, nichts ist verloren.',
    undoText:
      'Wahrscheinlich kam er mit der letzten Änderung. Mach sie rückgängig, dann ist die Seite wieder da.',
    undo: 'Letzte Änderung rückgängig',
    again: 'Nochmals versuchen',
    projects: 'Zu den Projekten',
    versions:
      'Selbst gehostet findest du einen älteren Stand des Projekts unter Projekte → Versionen dieses Projekts.',
    detail: 'Was schiefging',
  },
  openCount: (n) => (n === 1 ? '1 Punkt offen' : `${n} Punkte offen`),
  stepAssumed: 'Kein Server sagt es: Hier ist etwas nur angenommen',
  stepClear: 'nichts offen',
  criticalCount: (n) => `${n} kritisch`,
  warningCount: (n) => `${n} ${n === 1 ? 'Warnung' : 'Warnungen'}`,
  skipToContent: 'Zum Inhalt springen',
  footer: {
    source: 'Quellcode',
    licence: 'Freie Software (AGPL-3.0)',
    coffee: 'Spendier mir einen Kaffee',
    disclaimer:
      'StrataProx kommt ohne Gewährleistung. Prüf jeden erzeugten Befehl, bevor du ihn ausführst: du nutzt die Pläne auf eigenes Risiko.',
  },
  taken: (name, now) =>
    `„${name}“ wurde in einem anderen Tab gelöscht. Dieser Tab zeigt jetzt „${now}“.`,
  changedElsewhere: (name) =>
    `„${name}“ wurde in einem anderen Tab geändert. Diese Seite zeigt es, wie es jetzt ist, und „Rückgängig“ beginnt ab hier neu.`,
  disclaimer: {
    title: 'StrataProx ist mitten in der Entwicklung. Keine Gewähr, Nutzung auf eigenes Risiko.',
    data: 'Daten können verloren gehen: Projekte liegen nur in diesem Browser, und ein Update kann ändern, wie. Exportiere sie regelmässig als JSON.',
    dataService:
      'StrataProx behält deine Projekte in seinem Datenordner, jedes mit älteren Versionen. Richte das Backup von StrataProx ein: Bei einem Update kann trotzdem etwas schiefgehen.',
    commands:
      'Erzeugte Befehle, Skripte und Konfigurationen können Fehler enthalten. Lies sie durch, probiere sie zuerst auf einem Testsystem aus und halte ein funktionierendes Backup deiner Server bereit.',
    ok: 'Verstanden',
  },
  restoreErrorTitle: 'Gespeichertes Projekt nicht wiederhergestellt',
  restoreErrorBody: (backupKey, reason) =>
    `Das geöffnete Projekt liess sich nicht lesen, darum ist jetzt ein leeres offen. Eine Kopie des Textes liegt unter "${backupKey}" im localStorage. Grund: ${reason}`,
  restoredCopyBody: (at, backupKey, reason) =>
    `Das geöffnete Projekt liess sich nicht lesen, darum ist jetzt eine ältere Kopie davon offen, zuletzt geändert am ${at}. Der unlesbare Text liegt unter "${backupKey}" im localStorage. Grund: ${reason}`,
  saveFailedTitle: 'Deine Änderungen werden nicht gespeichert',
  saveFailedBody:
    'Dieser Browser hat keinen Platz mehr für StrataProx. Exportiere das offene Projekt jetzt als Datei; lösch dann Projekte, die du nicht mehr brauchst. Was du bis dahin änderst, ist weg, sobald du die Seite schliesst.',
  saveFailedService:
    'Dieser Browser hat keinen Platz mehr für StrataProx. Solange diese Seite offen ist, werden deine Änderungen weiterhin an StrataProx gesendet. Lösch Projekte, die du nicht mehr brauchst.',
  importFailed: 'Import fehlgeschlagen – das aktuelle Projekt wurde nicht geändert',
  topBar: {
    signedIn: 'Angemeldet:',
    signedInAs: (name) =>
      `Angemeldet als ${name}. Was hier getan wird, steht unter diesem Namen im Protokoll.`,
    projectName: 'Projektname',
    pveVersion: 'Proxmox-VE-Version',
    wizard: 'Planung',
    deploymentPlan: 'Bereitstellungsplan',
    documentation: 'Dokumentation',
    change: 'Änderung',
    samplesTitle: 'Mit einem Beispielprojekt beginnen',
    importTitle: 'Cluster importieren',
    exportTitle: 'Projekt exportieren (JSON)',
    lightTheme: 'Zum hellen Design wechseln',
    darkTheme: 'Zum dunklen Design wechseln',
    expert: 'Expertenansicht',
    expertText:
      'Für alle, die Proxmox VE kennen: Befehle sind offen, Erklärungen und Note sind weg. Warnungen bleiben.',
    expertUnsaved: 'Das liess sich nicht speichern und gilt darum nur, bis du die Seite neu lädst.',
    expertOn: 'Expertenansicht einschalten',
    expertOff: 'Expertenansicht ausschalten',
    menu: 'Sprache, Darstellung und Einstellungen',
    reset: 'Projekt zurücksetzen',
    resetConfirm:
      'Projekt auf die Vorgaben zurücksetzen? Sein Name bleibt. Alle Änderungen gehen verloren – bei Bedarf vorher exportieren.',
    resetConfirmKept:
      'Projekt auf die Vorgaben zurücksetzen? Sein Name bleibt. Der jetzige Stand bleibt unter seinen Versionen auf der Seite Projekte, du kannst ihn also wiederherstellen.',
  },
  samples: {
    tags: {
      ...{ Replication: 'Replikation', 'Full mesh': 'Voll vermascht', 'Two rooms': 'Zwei Räume' },
      Standalone: 'Einzelner Server',
    },
    items: {
      'ceph-3-node': {
        title: '3-Server-Ceph-Cluster',
        description:
          'Hyperkonvergenter HA-Cluster mit 12 NVMe-OSDs, redundanten Switches, LACP-Bonds und getrennten Ceph-Public- und -Cluster-Netzwerken.',
      },
      'zfs-3-node': {
        title: '3-Server-Cluster mit ZFS-Replikation',
        description:
          'HA ohne gemeinsamen Speicher: Jeder Server hält seine VMs auf gespiegelten SSDs und repliziert sie über ein eigenes 10-GbE-Netz auf einen anderen. Beim Failover gehen die Änderungen seit der letzten Replikation verloren.',
      },
      'homelab-2-node': {
        title: '2-Server-Homelab + QDevice',
        description:
          'Zwei kleine Hosts mit ZFS-Replikation und gespiegelten Boot-Disks, HA dank QDevice auf dem Backup-Server, eigenem Corosync-Link, zwei Switches und externer Backup-Kopie.',
      },
      'mesh-3-node': {
        title: '3-Server-Ceph-Full-Mesh (FRR)',
        description:
          'Switchloses 25-GbE-Full-Mesh für Ceph mit FRR OpenFabric; nur die 1-GbE-Ports gehen an einen Switch.',
      },
      'san-4-node': {
        title: '4-Server-Cluster mit iSCSI-SAN',
        description:
          'Vorhandenes Dual-Controller-SAN per iSCSI-Multipath mit gemeinsamem LVM, QDevice wegen der geraden Serverzahl, PBS plus Veeam.',
      },
      'nas-3-node': {
        title: '3-Server-Cluster mit NFS-NAS',
        description:
          'HA mit den VMs auf einem NAS mit zwei Controllern, erreichbar über ein eigenes 10-GbE-Speichernetz an zwei Switches. Einfach zu betreiben; das NAS ist der eine Teil, von dem alles abhängt.',
      },
      'metro-4-node': {
        title: '4-Server-Cluster über zwei Räume',
        description:
          'In jedem Raum zwei Server, ein Switch und ein SAN-Array; die Arrays spiegeln sich, und der QDevice steht in einem dritten Raum. Fällt ein Raum aus, läuft der andere weiter.',
      },
      standalone: {
        title: 'Einzelner Host',
        description:
          'Ein Proxmox-VE-Host mit ZFS-Spiegel und Backups auf einen entfernten Proxmox Backup Server.',
      },
    },
  },
  ui: {
    dismiss: 'Schliessen',
    copy: 'Kopieren',
    copied: 'Kopiert',
    commandsLabel: 'Befehle',
    copyCommands: 'Befehle kopieren',
    download: 'Herunterladen',
    increase: 'Erhöhen',
    decrease: 'Verringern',
  },
};
