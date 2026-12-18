import type { change as en } from '../../en/engine/change.ts';
import type { Translation } from '../../types.ts';

export const change: Translation<typeof en> = {
  before: {
    backup: {
      title: 'Sicherstellen, dass jeder Gast ein frisches Backup hat',
      detail:
        'Eine Änderung an einem laufenden Cluster kann schiefgehen. Prüfen, dass kein Gast ohne Backup-Job ist, den Backup-Job jetzt einmal ausführen (Rechenzentrum → Backup → Jetzt ausführen) und prüfen, dass er ohne Fehler endete.',
      notBackedUp: '# Gäste, die kein Backup-Job abdeckt: sollten keine sein',
    },
    health: {
      title: 'Vor dem Start prüfen, dass der Cluster gesund ist',
      detail:
        'Nur von einem gesunden Cluster aus beginnen: jeder Server im Quorum, Ceph ohne Warnungen, kein HA-Dienst im Fehlerzustand. Was nicht stimmt, zuerst beheben.',
      quorum: '# Quorate: Yes, und jeder Server aufgeführt',
      ceph: '# HEALTH_OK',
      ha: '# kein Dienst im Zustand „error“',
    },
  },
  after: {
    health: {
      title: 'Nach der Änderung prüfen, dass der Cluster gesund ist',
      detail: (servers) =>
        `Dieselben Prüfungen wie vor der Änderung, jetzt mit ${servers === 1 ? 'einem Server' : `${servers} Servern`}. Nach geänderten Disks oder Servern braucht Ceph eine Weile zum Umverteilen: auf HEALTH_OK warten.`,
      nodes: '# jeder geplante Server, und nur diese',
    },
    verify: {
      title: 'Den Cluster gegen den Plan prüfen',
      detail:
        'Die Prüfung aus der Etappe Prüfen erneut ausführen und ihr Ergebnis dort laden: Sie vergleicht die Server Verbindung für Verbindung mit dem Ziel.',
    },
    finish: {
      title: 'Die Änderung in StrataProx abschließen',
      detail:
        'Läuft der Cluster so, wie das Ziel sagt, die Änderung abschließen (Schaltfläche oben): Das Ziel bleibt dein Projekt, und das Projekt, wie es vorher war, bleibt als eigener Eintrag erhalten, zum Nachsehen oder Vergleichen.',
    },
  },
  createCluster: {
    title: (cluster, host) => `Den Cluster ${cluster} auf ${host} anlegen`,
    detail:
      'Der einzelne Server wird das erste Mitglied eines Clusters. Seine Gäste bleiben, wo sie sind; die Server, die beitreten, dürfen keine Gäste haben.',
  },
  addServer: {
    title: (host) => `${host} hinzufügen`,
    detail: (host, first, ceph) =>
      `Proxmox VE auf ${host} installieren (seine Antwortdatei steht in der Etappe Vorbereiten) und sein Setup-Skript anwenden (Etappe Pro Server). Dann von ${host} aus beitreten: Es fragt nach dem root-Passwort von ${first} und darf keine Gäste haben.${ceph ? ' Danach Ceph darauf installieren und seine OSDs anlegen; Ceph verschiebt Daten im Hintergrund darauf.' : ''}`,
    join: (first) => `# auf dem neuen Server; fragt nach dem root-Passwort von ${first}`,
    osd: (count, size) => `# einmal pro OSD-Disk: ${count} × ${size}`,
    mon: '# auch einen Monitor, da der Cluster weniger als drei hat',
  },
  removeServer: {
    title: (host) => `${host} entfernen`,
    detail: (host, ceph, ha) =>
      `${ha ? `Der Wartungsmodus verschiebt die HA-Gäste von ${host}; andere Gäste von Hand migrieren.` : `Jeden Gast von ${host} migrieren.`}${ceph ? ' Seine OSDs auf „out“ setzen und warten, bis Ceph ihre Daten anderswohin kopiert hat (HEALTH_OK), bevor sie gelöscht werden.' : ''} Dann den Server endgültig herunterfahren und auf einem anderen Server aus dem Cluster entfernen. Er darf nie mit seiner alten Konfiguration wieder online gehen: vorher neu installieren.`,
    maintenance: '# HA-Gäste ziehen auf die anderen Server',
    migrate: '# andere Gäste: Massenmigration in der GUI, oder qm migrate <VMID> <Ziel>',
    osdList: '# seine OSD-IDs',
    osdOut: '# Ceph kopiert ihre Daten anderswohin',
    waitHealthy: '# vor dem Weitermachen auf HEALTH_OK warten',
    osdDestroy: '# für jedes seiner OSDs, auf diesem Server',
    monDestroy: '# er hatte einen Monitor',
    shutdown: (host) => `# ${host} herunterfahren, dann auf einem anderen Server:`,
    cleanup: '# seine übrige Konfiguration, sobald er aus dem Cluster ist',
  },
  osd: {
    title: (host) => `Die Ceph-Disks von ${host} ändern`,
    more: (host, count, size) =>
      `${host} bekommt ${count} ${count === 1 ? 'weiteres OSD' : 'weitere OSDs'} (je ${size}). Eines nach dem anderen anlegen; Ceph verschiebt Daten im Hintergrund darauf.`,
    fewer: (host, count) =>
      `${host} verliert ${count === 1 ? 'ein OSD' : `${count} OSDs`}. Jedes auf „out“ setzen, warten, bis Ceph seine Daten anderswohin kopiert hat (HEALTH_OK), dann löschen.`,
    replace: (host) =>
      `Die Disks von ${host} ändern Größe oder Art. Eine nach der anderen ersetzen: das neue OSD anlegen, ein altes auf „out“ setzen, auf HEALTH_OK warten, es löschen.`,
    create: '# einmal pro neuer Disk',
  },
  upgrade: {
    title: (from, to) => `Upgrade von Proxmox VE ${from} auf ${to}`,
    detail:
      'Der offiziellen Upgrade-Anleitung folgen, ein Server nach dem anderen: seine Gäste wegziehen, ihn aktualisieren, neu starten, prüfen, dass er wieder dabei ist, dann der nächste. Vorher das Prüfprogramm auf jedem Server ausführen und beheben, was es meldet. Mit Ceph muss Ceph vor dem Upgrade auf dem Release sein, das die Anleitung verlangt.',
    check: '# auf jedem Server, bis es keine Fehler mehr meldet',
  },
  update: {
    title: (title) => `Anpassen: ${title}`,
    detail: (detail) =>
      `Dieser Schritt ist im Ziel anders. Nur der Unterschied steht hier: die Zeilen, die jetzt auszuführen sind, und die nicht mehr geplanten als Kommentar; eine Datei steht ganz da. Was schon besteht, wird geändert (pvesh set oder in der GUI), nicht ein zweites Mal angelegt. Der Schritt wie geplant: ${detail}`,
    removed: (line) => `# nicht mehr geplant: ${line}`,
  },
  unplanned: {
    network:
      'Netzwerk (Ports, Bonds, VLANs, Adressen, SDN): Eine Änderung an einem laufenden Cluster kann den Zugang zu den Servern kappen. StrataProx plant sie noch nicht; Server für Server mit Konsolenzugang ändern.',
    storage:
      'Speicher (Art, Pools, Replikation, Protokolle): noch nicht von StrataProx geplant; Gäste auf neuen Speicher zu verschieben, geschieht von Hand (Disk verschieben, Speichermigration).',
    clusterName:
      'Der Cluster-Name: Ein Proxmox-VE-Cluster lässt sich nicht umbenennen. Den alten Namen behalten oder einen neuen Cluster bauen und die Gäste umziehen.',
    qdevice: 'Das QDevice: von Hand einrichten oder entfernen (siehe QDevice-Anleitung).',
    downgrade:
      'Zurück auf eine ältere Proxmox-VE-Version geht nicht: die Server stattdessen neu installieren.',
  },
};
