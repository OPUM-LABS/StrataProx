import type { clusterScript as en } from '../../en/engine/clusterScript.ts';
import type { Translation } from '../../types.ts';

export const clusterScript: Translation<typeof en> = {
  title: (cluster, first) => `StrataProx Cluster- und Speicher-Skript für ${cluster}, auf ${first}`,
  intro: [
    'Als root auf dem ersten Server ausführen, wenn jeder Server sein Setup-Skript angewendet hat.',
    'Ohne Optionen zeigt es nur, was es tun würde; mit --apply tut es es.',
    'Nach dem Anlegen des Clusters hält es an, bis die anderen Server beigetreten sind; dann erneut ausführen.',
    'OSDs kommen nur auf Disks, die beim Einlesen mit dem Collector leer waren und es noch sind;',
    'es fragt vor jeder und löscht nie eine Disk mit Daten.',
    'Es schreibt auch die Firewall-Datei (ausgeschaltet), die Admin-Benutzer und, bei Mail, das',
    'Benachrichtigungsziel; Passwörter und das Einschalten der Firewall bleiben bei dir.',
  ],
  options: {
    apply: 'den Cluster anlegen, Ceph einrichten und die Betriebs-Einstellungen schreiben',
  },
  sections: {
    cluster: 'Cluster',
    options: 'Cluster-Optionen',
    joins: 'Server im Cluster',
    ceph: 'Ceph',
    osds: 'Ceph-OSDs und Pool',
    firewall: 'Firewall (ausgeschaltet geschrieben)',
    admins: 'Admin-Benutzer',
    notifications: 'Benachrichtigungen',
  },
  later: {
    smtpPassword: (target) =>
      `SMTP-Passwort: Rechenzentrum → Benachrichtigungen → ${target} → Bearbeiten (oder leer lassen bei einem Relay ohne Anmeldung)`,
  },
  msg: {
    needRoot: 'Als root ausführen: --apply legt den Cluster an.',
    wouldRun: '> würde auf %s ausführen: %s',
    running: '> %s: %s',
    clusterExists: '= Cluster %s besteht.',
    clusterOther: 'Dieser Server ist im Cluster %s, nicht %s. Abgebrochen.',
    optionSame: '= %s',
    joinsMissing:
      'Noch nicht im Cluster: %s. Auf jedem davon ausführen (es fragt nach dem root-Passwort von %s):',
    joinCommand: '  auf %s: %s',
    runAgain: 'Dann dieses Skript erneut ausführen: Es macht mit dem Rest weiter.',
    allJoined: '= Alle %s Server sind im Cluster.',
    cephNetDown:
      '! Das Ceph-Netz antwortet von hier nicht: %s. Zuerst das Netz auf diesen Servern korrigieren, dann dieses Skript erneut ausführen.',
    cephNetDownMesh:
      '! Das Ceph-Mesh antwortet von hier nicht: %s. Zuerst das Mesh-Routing einrichten (der Fabric-Schritt im Plan), dann dieses Skript erneut ausführen.',
    cephInstalled: '= %s: Ceph ist installiert',
    cephInitDone: '= Ceph ist eingerichtet (/etc/pve/ceph.conf)',
    monExists: '= %s: Monitor läuft',
    mgrExists: '= Ein Manager läuft',
    diskGone:
      '! %s: Disk %s (Seriennummer %s) nicht gefunden. Den Server neu einlesen und dieses Skript neu herunterladen.',
    osdExists: '= %s: /dev/%s ist ein OSD',
    diskHasData:
      '! %s: /dev/%s ist nicht leer (Partitionen oder Dateisystem). Übersprungen: Dieses Skript löscht nie eine Disk.',
    askOsd: 'Auf %s /dev/%s (%s) ein OSD anlegen? Alles auf der Disk geht verloren.',
    osdSkipped: '  nicht angelegt',
    noRead:
      '! %s wurde nicht mit dem Collector gelesen, seine OSD-Disks sind unbekannt: von Hand anlegen (pveceph osd create /dev/<disk>).',
    poolExists: '= Pool %s besteht',
    fileSame: '= %s ist wie geplant',
    fileDiffers:
      '! %s besteht und weicht vom Plan ab (unten: - jetzt, + geplant). Behalten: von Hand ändern, wenn der Plan stimmt.',
    wouldWrite: '> würde %s schreiben',
    writing: '> schreibe %s',
    entryExists: '= %s steht in %s',
    wouldAppend: '> würde %s an %s anfügen',
    appending: '> füge %s an %s an',
    groupExists: '= Gruppe %s besteht',
    aclExists: '= Gruppe %s hat die Rolle Administrator auf /',
    userExists: '= Benutzer %s besteht',
    noAdmins:
      '! Keine Admin-Namen im Plan (Schritt Backup, „Admin-Zugriff“): die Benutzer von Hand anlegen.',
    later: 'Noch von dir zu tun (braucht ein Geheimnis):',
    done: 'Fertig. Die passenden Schritte im StrataProx-Plan abhaken.',
    manual:
      'Weiterhin von Hand (siehe Plan): QDevice, HA-Ressourcen für deine VMs, Replikationsjobs, gemeinsamer Speicher, Backup-Speicher und -Jobs, 2FA, die weiteren Sicherheitsschritte und das Einschalten der Firewall (Etappe Betreiben).',
  },
};
