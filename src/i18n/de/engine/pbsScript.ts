// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { pbsScript as en } from '../../en/engine/pbsScript.ts';
import type { Translation } from '../../types.ts';

export const pbsScript: Translation<typeof en> = {
  title: 'StrataProx-Skript für den Backup-Server',
  intro: [
    'Als root auf dem Proxmox Backup Server ausführen, sobald er installiert ist.',
    'Ohne Optionen zeigt es nur, was es tun würde; mit --apply tut es es.',
    'Es formatiert nie eine Disk. Token-Secrets werden einmal angezeigt und hier nicht gespeichert.',
  ],
  options: {
    apply: 'Paketquellen, Datastore, Zugriff und Jobs einrichten',
    offsite: 'dies ist der externe Backup-Server: holt die Kopie vom ersten',
  },
  sections: {
    datastore: 'Datastore',
    access: 'Zugriff für den Cluster',
    jobs: 'Pruning, Garbage Collection und Verifizierung',
    offsiteAccess: 'Lesezugriff für die externe Kopie',
    copy: 'Externe Kopie',
  },
  copySecret:
    'Den Wert oben jetzt kopieren: Er wird nur dieses eine Mal angezeigt. Dann Enter drücken.',
  askSystemDisk: 'Den Datastore trotzdem auf der System-Disk anlegen?',
  askReuse: 'Diesen Datastore weiter benutzen, mit allen Backups darin?',
  askNewSecret: (token) =>
    `Den Token ${token} gibt es schon. Ein neues Secret dafür erstellen? Nur, wenn der Cluster neu eingerichtet wurde: Ein laufender könnte nicht mehr sichern.`,
  askOwner:
    'Die Backups von %s Gästen gehören %s, darum sieht der Cluster sie nicht. Sie ihm übergeben? Nur, wenn das der verlorene Cluster war: Ein anderer könnte nicht mehr sichern.',
  askPrune:
    'Das Aufräumen wartet wegen der alten Backups. Sind alle Gäste zurückgeholt und laufen, sodass alte Backups wieder wie geplant gelöscht werden dürfen?',
  askPrimary: (known) => `Adresse des ersten Backup-Servers${known ? ` [${known}]` : ''}:`,
  askFingerprint: 'Sein Fingerprint (das Skript zeigt ihn dort am Ende an):',
  askSecret: 'Secret des Tokens sync@pbs!offsite:',
  msg: {
    noChrony:
      '! chrony ist hier nicht installiert. Trag die Zeitserver in dem Programm ein, das die Uhr dieser Maschine stellt.',
    needRoot: 'Als root ausführen: --apply ändert diesen Server.',
    notPbs: 'Dies ist kein Proxmox Backup Server (proxmox-backup-manager nicht gefunden).',
    exists: '= %s besteht',
    tokenExists:
      '= Token %s besteht. Ist sein Secret verloren: den Token in der Weboberfläche löschen und dieses Skript erneut ausführen.',
    tokenKept:
      '= Der Token ist erstellt. Die App gibt sein Secret dem Cluster-Skript; hier wird es nicht gezeigt.',
    tokenUnread: (token) =>
      `Das Secret des neuen Tokens liess sich nicht lesen. Den Token ${token} in der Weboberfläche löschen und diesen Schritt erneut ausführen.`,
    tokenByHand:
      '! Der Token %s fehlt hier, damit sein Secret nicht in der App erscheint. Ihn dort erstellen, wo der Offsite-Server eingerichtet wird: %s',
    reposDone: '= Die freie Paketquelle ist eingerichtet.',
    reposWould: '> würde die freie Paketquelle eintragen (pbs-no-subscription)',
    subscription:
      'Noch kein Subscription-Key: Ohne ihn gibt das Enterprise-Repository keine Updates. Später: dieses Skript erneut ausführen.',
    oldFound: '= Unter %s ist schon ein Datastore. Gäste mit Backups darin: %s.',
    oldLeft:
      'Nichts wurde geändert. Für einen leeren: dort eine andere Disk einhängen, dann dieses Skript erneut ausführen.',
    reuseFailed:
      'Der Datastore liess sich nicht weiter benutzen. Füge ihn in der Weboberfläche hinzu: Add Datastore, Name %s, unter Advanced „Reuse existing datastore“ ankreuzen. Dann dieses Skript erneut ausführen. Die Backups sind noch da.',
    ownerOther:
      '! Die Backups von %s Gästen gehören %s: Der Cluster sieht sie nicht. Mit --apply fragt das Skript, ob es sie übergeben soll.',
    pruneWaits:
      '! Vorerst wird kein altes Backup gelöscht: Das Aufräumen wartet, bis alle Gäste zurückgeholt sind. Dann dieses Skript erneut ausführen.',
    notMounted: '! Unter %s ist nichts eingehängt: Die Backups kämen auf die System-Disk.',
    mountFirst:
      'Gibt es eine Disk mit alten Backups? Häng sie unter %s ein und richte sie nicht neu ein: Das würde sie löschen. Sonst zuerst die Disk einrichten: Weboberfläche → Administration → Storage/Disks → Verzeichnis oder ZFS, Name %s. Dann dieses Skript erneut ausführen.',
    remoteWould: '> würde nach dem ersten Backup-Server fragen und ihn verbinden',
    remoteAdd: '> verbinde mit dem ersten Backup-Server %s',
    remoteLater:
      'Adresse, Fingerprint und Secret sind alle nötig. Dieses Skript damit erneut ausführen.',
    done: 'Fertig. Die passenden Schritte im StrataProx-Plan abhaken.',
    fingerprint: 'Das Cluster-Skript fragt nach dem Token-Secret und diesem Fingerprint:',
  },
};
