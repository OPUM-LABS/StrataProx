// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { backup as en } from '../../en/rules/backup.ts';
import type { Translation } from '../../types.ts';

export const backup: Translation<typeof en> = {
  'backup.same-storage': {
    label: 'Backups liegen getrennt von den Disks',
    title: (ids) => `${ids} hält Gast-Disks und ihre Backups`,
    detail:
      'Fällt dieser Speicher aus, wird er gelöscht oder von Ransomware verschlüsselt, sind Gäste und Backups zusammen weg. Backups auf einem anderen Gerät ablegen, am besten auf einem Proxmox Backup Server.',
  },
  'backup.none': {
    label: 'Backups sind geplant',
    title: 'Kein Backup geplant',
    titleJobs: 'Backups ohne Backup-Server',
    detailJobs:
      'Die Backup-Jobs schreiben volle Kopien auf einen Storage. Das funktioniert, aber jede braucht wieder den ganzen Platz, niemand prüft sie später, und wer die Server kontrolliert, kann sie löschen. Ein Proxmox Backup Server speichert nur, was sich geändert hat, prüft es und hält es getrennt.',
    detail:
      'HA, RAID, Ceph-Replikation und Snapshots schützen vor Hardwareausfällen – nicht vor Löschen, Datenkorruption, Ransomware oder dem Verlust des ganzen Clusters. Unter Backup ein Ziel hinzufügen: einen Proxmox Backup Server, ein NAS oder das Produkt, das deine Backups macht.',
  },
  'backup.pbs-in-cluster': {
    label: 'Backup-Server unabhängig vom Cluster',
    title: 'PBS läuft im Cluster, den er sichert',
    detail:
      'Gehen der Cluster oder sein Speicher verloren, sind die Backups ebenfalls weg – genau dann, wenn sie gebraucht werden. PBS auf separater Hardware betreiben oder seinen Datastore zumindest auf einen entfernten PBS synchronisieren.',
  },
  'backup.offsite-building': {
    label: 'Die Offsite-Kopie liegt ausserhalb des Gebäudes',
    title: 'Offsite-Kopie im selben Gebäude',
    detail:
      'Die Offsite-Kopie steht in einem anderen Raum desselben Gebäudes: Sie übersteht einen Brand im Serverraum, aber keinen, der das Gebäude erfasst, und auch kein Hochwasser oder einen Einbruch dort. Eine Kopie ausserhalb des Gebäudes (anderer Standort oder Anbieter) deckt das ab.',
  },
  'backup.guest-left-out': {
    label: 'Jede VM, die noch angelegt wird, ist in einem Backup-Job',
    title: (n) =>
      n === 1 ? 'Eine VM ist in keinem Backup-Job' : `${n} VMs sind in keinem Backup-Job`,
    detail:
      'Die Backup-Jobs sichern nur die Gäste, die sie nennen. Diese sind geplant, aber in keinem davon. Nimm sie in einen Job auf, oder lass einen Job alle Gäste sichern.',
  },
  'backup.vm-space': {
    label: 'Der Backup-Server als VM hat Platz für seine Backups',
    title: (size) => `Kein Platz für ${size} Backups auf dem Speicher der VMs`,
    detail: (id, room) =>
      `Der Backup-Server läuft als VM, sein Datastore liegt also mit allen anderen Gästen auf ${id}. Plane dort höchstens ${room}. Nimm einen eigenen Server, oder gib ihm einen Speicher ausserhalb des Clusters.`,
  },
  'backup.no-offsite': {
    label: 'Externe Kopie (3-2-1)',
    title: 'Keine Backup-Kopie an einem anderen Ort',
    detail:
      'Alle Backups liegen am selben Ort wie der Cluster. Feuer, Diebstahl oder Ransomware können beides zerstören. Halt eine zweite Kopie an einem anderen Ort: mit einem Sync-Job zu einem zweiten Backup-Server, oder mit einem Copy-Job von Veeam (3-2-1-Regel).',
    detailOther:
      'Alle Backups liegen am selben Ort wie der Cluster. Feuer, Diebstahl oder Ransomware können beides zerstören. Die Backup-Lösung kann eine zweite Kopie an einem anderen Standort halten (3-2-1-Regel).',
    detailStorage:
      'Alle Backups liegen am selben Ort wie der Cluster. Feuer, Diebstahl oder Ransomware können beides zerstören. Das NAS kann sie auf ein zweites Gerät an einem anderen Standort kopieren (3-2-1-Regel).',
  },
  'backup.single-uplink': {
    label: 'Backup-Server an beiden Switches',
    title: 'Der Backup-Server hängt an einem Switch',
    detail:
      'Fällt dieser Switch aus, ist der Backup-Server abgeschnitten: Backups pausieren, und nichts lässt sich wiederherstellen, bis der Switch wieder läuft. Gib ihm eine zweite NIC am anderen Switch (Backup → der Backup-Server → Verkabelt mit).',
  },
  'backup.slow-line': {
    label: 'Tempo des Wegs zum Backup-Server',
    title: (hours) => `Alles zurückzuholen würde etwa ${hours} Stunden dauern`,
    detail: (tb, gbps, hours) =>
      `Backups nehmen das Management-Netz, und das hängt an einem Port mit ${gbps} GbE. Der nächtliche Lauf kopiert nur, was sich geändert hat. Aber das erste Backup und eine Wiederherstellung nach einem Verlust kopieren alle ${String(tb).replace('.', ',')} TB: etwa ${hours} Stunden. Leg das Management-Netz auf einen schnelleren Port (Netzwerk → Server-Ports), oder nimm diese Zeit in Kauf.`,
  },
  'backup.veeam': {
    label: 'Hinweise zur Veeam-Integration',
    title: 'Veeam benötigt sein Plug-in und Worker',
    detail:
      'Veeam Backup & Replication 12.2 oder neuer mit dem Proxmox-VE-Plug-in. Es stellt kleine Worker-VMs im Cluster bereit, die die Gast-Disks lesen; diesen Netzwerkzugriff auf das Veeam-Repository geben.',
  },
  'operations.no-subscription': {
    label: 'Repository für den Produktivbetrieb geeignet',
    title: 'No-Subscription-Repository auf einem HA-Cluster',
    detail:
      'Updates aus pve-no-subscription sind weniger gründlich getestet als die des Enterprise-Repositorys, und es gibt keinen Herstellersupport. Für produktive HA-Cluster wird eine Subscription empfohlen.',
  },
  'operations.gpu-ha': {
    label: 'Passthrough-Gäste und HA',
    title: 'Gäste mit GPU-Passthrough lassen sich normalerweise nicht live migrieren',
    detail:
      'Eine VM mit einem physischen PCIe-Gerät muss zum Verschieben heruntergefahren werden (Ausnahme, noch experimentell: manche NVIDIA-GPUs, deren Mapping als live-migration-capable markiert ist). Mit einer PCI-Ressourcenzuordnung (Resource Mapping) kann sie auf jedem Server mit gleichwertigem Gerät starten, auch durch HA – die Zuordnung für jeden infrage kommenden Server definieren.',
  },
  'operations.gpu-iommu': {
    label: 'Voraussetzungen für Passthrough',
    title: 'Passthrough benötigt IOMMU und vfio',
    detail:
      'VT-d / AMD-Vi im BIOS aktivieren, IOMMU-Gruppen prüfen (`pvesh get /nodes/<node>/hardware/pci --pci-class-blacklist ""`), die vfio-Module laden und Host-Treiber von der GPU fernhalten.',
  },
  'operations.nested-virt': {
    label: 'Verschachtelte Virtualisierung und Migration',
    title: 'Verschachtelte Virtualisierung erfordert CPU-Typ host',
    detail:
      'Verschachtelte Gäste benötigen den CPU-Typ `host`, der die exakte Host-CPU durchreicht. Live-Migration funktioniert dann nur zwischen Servern mit identischen CPUs.',
  },
  'operations.only-root': {
    label: 'Persönliche Admin-Konten',
    title: 'Nur root ist geplant',
    detail:
      'Wer sich als root@pam anmeldet, teilt ein Passwort, und das Protokoll der Aufgaben kann nicht sagen, wer was geändert hat. Ein Admin-Konto pro Person planen, jedes mit zweitem Faktor, und root für die Konsole behalten.',
  },
  'backup.short-retention': {
    label: 'Aufbewahrung reicht weit genug zurück',
    title: 'Backups werden weniger als einen Monat aufbewahrt',
    detail: (days) =>
      `Das älteste Backup kann nur ${days} Tage alt sein. Ransomware, gelöschte Dateien und stille Datenfehler fallen oft erst nach Wochen auf; auch wöchentliche und monatliche Backups aufbewahren.`,
    keepAllTitle: 'Es wird nie etwas gelöscht',
    keepAllDetail:
      'Stehen alle Aufbewahrungswerte auf 0, behält der PBS jedes Backup, und der Datastore wächst, bis er voll ist. Eine Aufbewahrung festlegen.',
  },
  'backup.datastore-size': {
    label: 'Datastore-Grösse reicht für die Backups',
    title: 'Der Datastore ist knapp',
    fullTitle: 'Die Backups passen nicht auf den Datastore',
    maybeTitle: 'Der Datastore könnte knapp werden',
    detail: (disk, usual, most) =>
      `Der Datastore hat ${disk} TB. Die aufbewahrten Backups brauchen gewöhnlich etwa ${usual} TB; mit ${most} TB bist du auf der sicheren Seite. Beides lässt 20 % für die Garbage Collection frei. Platz ergänzen, die Aufbewahrung kürzen oder die Änderungsrate prüfen.`,
  },
  'backup.storage-size': {
    label: 'Backups passen auf den Speicher und in die Kopie',
    title: (ids) => `Die Backups haben keinen Platz: ${ids}`,
    offsite: 'externe Kopie',
    needs: (id, has, usual) =>
      `${id}: ${has} TB für Backups, gewöhnlich braucht es etwa ${usual} TB.`,
    full: 'Direkt auf einem Speicher ist jedes Backup eine volle Kopie, nur komprimiert.',
    what: 'Mehr Platz vorsehen, weniger Backups behalten oder dort weniger Gäste sichern. 20 % sollen frei bleiben.',
  },
  'backup.night': {
    label: 'Die Arbeiten der Nacht sind in guter Reihenfolge',
    title: {
      order: 'Die Nacht läuft in der falschen Reihenfolge',
      close: 'Zwei Arbeiten der Nacht laufen gleichzeitig',
    },
    detail: {
      order: (first, at, second, then) =>
        `So arbeitet ${first} (${at}) mit dem Stand vom Vortag: ${second} kommt erst um ${then}. Die Reihenfolge ist: sichern, alte löschen, ihren Platz freigeben, kopieren.`,
      close: (first, at, second, then) =>
        `Weniger als eine Stunde auseinander: ${first} (${at}) und ${second} (${then}). Sie bremsen sich gegenseitig, und das spätere verpasst vielleicht, was das erste noch nicht fertig hat.`,
    },
    steps: {
      backup: 'das Backup',
      prune: 'das Löschen der alten',
      gc: 'das Freigeben des Platzes',
      sync: 'die externe Kopie',
    },
  },
  'operations.no-alerts': {
    label: 'Ausfälle werden gemeldet',
    title: 'Niemand erfährt von einem fehlgeschlagenen Backup',
    detail:
      'Ohne Benachrichtigungsziel geht ein fehlgeschlagenes Backup oder ein Server, den der Cluster zwangsweise neu gestartet hat, nur per Mail des Servers selbst an root, die die meisten Mailserver ablehnen. Ausfälle bleiben dann unbemerkt, bis etwas fehlt. Mail, Gotify oder einen Webhook wählen.',
  },
  'operations.ceph-alerts': {
    label: 'Cephs Zustand wird gemeldet',
    title: 'Cephs Zustandswarnungen werden nicht verschickt',
    detail:
      'Die Proxmox-VE-Benachrichtigungen decken Cephs Zustand nicht ab, und Cephs Alerts-Modul kann nur mailen. Mit Gotify oder einem Webhook Ceph wöchentlich prüfen (Seite „Betrieb“) oder Ceph zusätzlich einen SMTP-Server geben.',
  },
  'backup.unencrypted': {
    label: 'Backups sind verschlüsselt',
    title: 'Die Backups sind nicht verschlüsselt',
    detail:
      'Wer an den Backup-Server oder seine Disks kommt, kann die Daten jedes Gastes lesen. Verschlüsselt wird auf den Servern, das kostet wenig; der Schlüssel gehört in den Tresor.',
    detailOffsite:
      'Die Backups verlassen auch das Gebäude unverschlüsselt. Wer an eine der Kopien kommt, kann die Daten jedes Gastes lesen. Verschlüsselt wird auf den Servern, das kostet wenig; der Schlüssel gehört in den Tresor.',
  },
  'security.wide-sources': {
    label: 'Wenige Netze erreichen Weboberfläche und SSH',
    title: (nets) => `Sehr weite Admin-Quellen: ${nets}`,
    detail:
      'Die Firewall lässt über 65 000 Adressen an Weboberfläche und SSH, sie schützt sie also kaum. Das Management-Netz, ein VPN oder einzelne Admin-Computer angeben.',
  },
  'security.acme-domain': {
    label: 'Let’s Encrypt kann die Domain prüfen',
    title: (domain) => `Kein Let’s-Encrypt-Zertifikat für ${domain}`,
    detail:
      'Let’s Encrypt stellt nur Zertifikate für öffentliche Domains aus, die es prüfen kann. Für die Servernamen eine eigene Domain verwenden (Server → Namen) oder ein Zertifikat der eigenen CA.',
  },
  'migration.vsan': {
    label: 'Der Import kann die VMware-Disks lesen',
    title: 'VMs auf vSAN lassen sich nicht direkt importieren',
    detail:
      'Der Import von Proxmox VE kann vSAN nicht lesen. Die Disks müssen zuerst auf einen anderen Datastore (NFS oder lokales VMFS), und das braucht Platz und Zeit. Akzeptiere das, sobald dieser Platz vorhanden ist.',
  },
  'rooms.rack-full': {
    label: 'Jedes Gerät hat einen Platz in einem Rack',
    title: 'Nicht alles passt in die Racks',
    detail:
      'Für diese Geräte ist in den Racks ihres Raums kein Platz frei, der hoch genug ist. Füge ein Rack hinzu, wähl ein höheres, oder rücke die anderen zusammen.',
    units: (n) => `${n} ${n === 1 ? 'Höheneinheit' : 'Höheneinheiten'}`,
  },
  'power.no-ups': {
    label: 'Eine USV ist geplant',
    title: 'Keine USV geplant',
    detail:
      'Bei einem Stromausfall stoppen alle Server im selben Moment hart; da hilft keine Redundanz im Cluster. Zuletzt geschriebene Daten können verloren gehen. Eine USV gibt ihnen Zeit zum Herunterfahren.',
  },
  'power.ups-small': {
    label: 'Die USV ist gross genug',
    title: 'Die USV ist zu klein',
    tight: 'Die USV hat keine Reserve',
    needs: (ups, va, watts, need) =>
      `${ups}: ${watts} W hängen an ${va} VA; richtig sind etwa ${need} VA.`,
    what: 'Eine überlastete USV schaltet ab, wenn der Strom ausfällt, und alles daran stoppt hart. Plane eine grössere oder nimm Geräte weg.',
  },
  'power.room-without-ups': {
    label: 'Jeder Raum hat eine USV',
    title: (room) => `${/^[AB]$/.test(room) ? `Raum ${room}` : room} hat keine USV`,
    detail:
      'Der andere Raum hat eine. Fällt der Strom aus, stoppen diese Geräte sofort hart, und den Servern auf Batterie fehlt, was sie von hier brauchen:',
  },
  'power.ups-idle': {
    label: 'An jeder USV hängt etwas',
    title: (room) => `In ${/^[AB]$/.test(room) ? `Raum ${room}` : room} steht nur noch die USV`,
    detail:
      'Sie bleibt in der Planung, bis du sagst, wohin sie kommt: Stell sie in den anderen Raum oder entfern sie. Solange sie hier ist, steht sie auf der Bestellliste und in den Dokumenten.',
  },
  'power.short-runtime': {
    label: 'Die Batterie hält lange genug',
    title: (minutes) => `Eine Batterie für ${minutes} Minuten ist knapp`,
    detail: (needed) =>
      `Die Server beginnen mit dem Herunterfahren, wenn noch ${needed} Minuten übrig sind. Mit dieser Batterie ist das sofort oder zu spät, auch bei einem kurzen Stromausfall. Plane mindestens ${needed + 5} Minuten.`,
  },
  'security.ssh-passwords': {
    label: 'SSH nur mit Schlüsseln',
    title: 'SSH nimmt Passwörter an',
    detail:
      'Bei Proxmox VE kann sich root per SSH mit Passwort anmelden, und das lässt sich erraten oder stehlen. Nur mit Schlüsseln geht das nicht mehr; der Cluster funktioniert weiter.',
  },
};
