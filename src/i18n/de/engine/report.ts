// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { report as en } from '../../en/engine/report.ts';
import type { Translation } from '../../types.ts';

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Like the English texts: for customers, so neutral wording instead of the app's “du”. */
export const report: Translation<typeof en> = {
  levels: {
    page: 'Zusammenfassung auf einer Seite',
    overview: 'Übersicht',
    design: 'Technisches Konzept',
    full: 'Vollständiger Plan',
    emergency: 'Notfallblatt',
  },
  chapters: {
    pageWhat: 'Was es ist',
    pageBrings: 'Wenn etwas ausfällt',
    pageMove: 'Was der Umzug bedeutet',
    pageCost: 'Was es kostet',
    pageNext: 'Wie es weitergeht',
    summary: 'Die Lösung auf einen Blick',
    diagram: 'Aufbau',
    failures: 'Wenn etwas ausfällt',
    capacity: 'Leistung und Speicherplatz',
    backup: 'Backup und Wiederherstellung',
    security: 'Sicherheitskonzept',
    migration: 'Umzug der bestehenden VMs',
    windows: 'Windows-Server-Lizenzen',
    guests: 'Virtuelle Maschinen und Container',
    services: 'Dienste',
    facts: 'Technische Daten',
    inventory: 'Inventar',
    network: 'Netzwerk',
    addresses: 'IP-Adressen',
    switchPorts: 'Switch-Ports',
    racks: 'Racks',
    review: 'Prüfung des Konzepts',
    risks: 'Akzeptierte Risiken',
    parts: 'Was benötigt wird',
    costs: 'Lizenzkosten',
    qdevice: 'QDevice-Anleitung',
    setup: 'Einrichtung',
    operate: 'Betrieb',
    history: 'Änderungen',
    taskLog: 'Wartungsprotokoll',
    handover: 'Übergabeprotokoll',
    files: 'Dateien und Skripte',
    emFirst: 'Zuerst: Überblick verschaffen',
    emContacts: 'Wer hilft',
    emServices: 'Dienste und wen man anruft',
    emAddresses: 'Wo anmelden',
    emCases: 'Was tun, wenn …',
    emOff: 'Alles ausschalten',
    emOn: 'Alles einschalten',
  },
  customer: 'Für',
  company: 'Erstellt von',
  date: 'Datum',
  createdWith: (app) => `Erstellt mit ${app} von`,
  disclaimer: 'Dieser Plan ist ohne Gewähr.',
  approved: {
    without: (change) => `(der Cluster, wie er läuft, ohne die offene Änderung „${change}“)`,
    label: 'Geprüft und freigegeben',
    not: 'noch nicht',
    unbuilt: 'Noch nicht gebaut',
    unbuiltText: 'Nur geplant: Davon läuft noch nichts.',
    by: (who, on) => `Geprüft und freigegeben von ${who}, am ${on}.`,
  },
  yes: 'Ja',
  no: 'Nein',

  state: {
    title: 'Wie es heute steht',
    asRead: (day) => `Stand beim Lesen am ${day}`,
    fewerRead: 'laut Planung; auf den Servern wurden weniger gelesen',
    without: (names) => `ohne ${names}, ausgeschaltet`,
    withComing: (n) =>
      n === 1 ? 'mit 1 Gast, der noch kommt' : `mit ${n} Gästen, die noch kommen`,
    anAddress: 'eine der geplanten Adressen',
    dnsOther: 'DNS-Server: ein anderer als geplant',
    broken: 'Defekt, oder bald anzuschauen',
    critical: 'Kritisch nach der Planung: berechnet, nicht auf den Servern gesehen',
    missing: 'In diesem Dokument, aber nicht auf den Servern',
    missingText:
      'Das Dokument beschreibt die Installation, wie sie geplant wurde. Das letzte Lesen der Server fand diese Unterschiede:',
    more: (n) => `… und ${n} weitere, genannt in der vollständigen Dokumentation`,
    open: (change, day) =>
      `Seit ${day} läuft eine Änderung: **${change}**. Dieses Dokument zeigt die Installation, wie sie davor war; Teile davon können inzwischen anders sein.`,
    waits: (change, day) =>
      `Eine weitere Änderung, begonnen am ${day}, wartet so lange: **${change}**. Einiges davon kann schon auf den Servern sein.`,
    readBefore: (change, day) =>
      `Die Server wurden am ${day} gelesen, bevor die Änderung **${change}** abgeschlossen wurde. Was dieses Dokument vom Gelesenen sagt, ist von davor.`,
    kept: (day) =>
      `Das ist ein älterer Stand, aufbewahrt am ${day} vor einer Änderung. Er zeigt den Cluster nicht, wie er heute ist: nicht unterschreiben und nicht danach arbeiten.`,
    leftOpen: (change, n, steps) =>
      `Die Änderung **${change}** wurde abgeschlossen, obwohl ${n === 1 ? '1 Schritt' : `${n} Schritte`} nicht abgehakt ${n === 1 ? 'war' : 'waren'}${steps ? `: ${steps}` : ''}.`,
    nobodyHears: 'Es ist niemand eingetragen, der die Meldungen über Ausfälle bekommt.',
  },
  taskLog: {
    intro: 'Was zur Pflege des Clusters getan wurde, wie in StrataProx festgehalten.',
    head: ['Tag', 'Aufgabe', 'Erledigt von', 'Ergebnis'],
    more: (n) => `Die ${n} älteren Einträge stehen nur in StrataProx.`,
  },
  history: {
    intro: 'Was am Cluster geändert wurde, wie in StrataProx festgehalten.',
    joined: 'Von StrataProx in den Backup-Job aufgenommen',
    half: (name) => `${name} (erste von zwei Änderungen: Der alte Server musste noch gehen)`,
    head: ['Beendet', 'Änderung', 'Was'],
  },

  services: {
    intro:
      'Was zusammengehört und nacheinander startet, von oben nach unten. Innerhalb eines Dienstes starten die VMs von links nach rechts.',
    head: ['', 'Dienst', 'VMs in der Reihenfolge, in der sie starten', 'Braucht zuerst'],
    headPeople: [
      '',
      'Dienst',
      'VMs in der Reihenfolge, in der sie starten',
      'Braucht zuerst',
      'Wen anrufen',
    ],
  },
  emergency: {
    first: {
      intro:
        'An der Weboberfläche eines Servers anmelden, der antwortet. Die Liste links zeigt, was aus ist. Auf diesem Server sagen unter „Shell“ diese Befehle mehr:',
      introSingle: 'An der Weboberfläche anmelden. Unter „Shell“ sagen diese Befehle mehr:',
      head: ['Befehl', 'Gut ist'],
      quorate: '„Quorate: Yes“: Der Cluster hat eine Mehrheit',
      ha: 'keine Zeile mit „error“ oder „fence“',
      ceph: 'HEALTH_OK',
      zfs: '„all pools are healthy“',
      zfsSick: (pools) => `nur, was vorher schon bekannt war: ${pools}`,
      storages: '„active“ hinter jedem Speicher',
      from: (nets) =>
        `Die Firewall lässt nur von dort an die Weboberfläche und an SSH: ${nets}. Von anderswo sieht es aus, als antworte der Server nicht.`,
      dontTitle: 'Vorsicht',
      servers: (n) =>
        n === 0
          ? 'Keinen Server ausschalten: Der Cluster braucht alle.'
          : `Keinen weiteren Server ausschalten oder neu starten, solange ${n === 1 ? 'einer aus ist' : `${n} aus sind`}: Mehr verträgt der Cluster nicht.`,
      disks: 'Keine Disk ziehen, bevor ihre Seriennummer klar ist.',
      disksCeph:
        'Keine Disk ziehen, bevor ihre Seriennummer klar ist, und nie eine zweite, solange Ceph noch repariert.',
      noBackups:
        'Es gibt noch keine Backups: Der geplante Backup-Server ist nicht eingerichtet. Was gelöscht oder überschrieben wird, ist weg.',
      restore:
        'Keine Backups löschen und nicht über einen Gast wiederherstellen, der noch da ist: Dafür eine neue ID nehmen.',
    },
    contacts: {
      head: ['Wer', 'Name', 'Telefon'],
      people: {
        responsible: 'Verantwortlich',
        deputy: 'Stellvertretung',
        partner: 'Dienstleister',
        maker: 'Support des Server-Herstellers',
      },
      placesHead: ['Was', 'Wo es liegt'],
      places: {
        passwords: 'Passwörter (root, Fernwartung)',
        backupKey:
          'Schlüssel der verschlüsselten Backups: Ohne ihn lässt sich kein Backup wiederherstellen',
        spare: 'Ersatzdisks und Ersatzteile',
        strataprox: 'StrataProx: seine Adresse, sein Backup und dessen Passphrase',
      },
      strataproxLost:
        'Ist StrataProx selbst verloren? Der Cluster läuft ohne es weiter. Installier ein leeres, richte seine Anmeldung ein und wähl auf der ersten Seite „Ein Backup zurückspielen“.',
    },
    addresses: {
      head: ['Server', 'Weboberfläche', 'Fernwartung', 'Seriennummer'],
      othersHead: ['Weiteres Gerät', 'Adresse'],
      login: 'Anmelden als `root` mit dem Realm „Linux PAM“; über SSH mit `ssh root@<Adresse>`.',
      loginKeys:
        'Melde dich als `root` mit dem Realm „Linux PAM“ an. SSH nimmt kein Passwort, nur einen Schlüssel, der auf den Servern liegt: Ohne einen nimm „Shell“ in der Weboberfläche, oder Bildschirm und Tastatur des Servers.',
    },
    cases: {
      smoke:
        'Rauch oder ein Geruch nach Verbranntem: Zieh alle Stromkabel und schalte ihn nicht wieder ein. Sonst:',
      lookScreen:
        'Schau auf seinen Bildschirm. Eine Fernwartung ist für ihn nicht eingetragen: Probier, ob er eine hat (iDRAC, iLO, IPMI), sonst muss jemand davor stehen. Hängt er, schalt ihn einmal aus und wieder ein.',
      look: 'Seinen Bildschirm oder die Fernwartung ansehen. Hängt er, einmal aus- und wieder einschalten.',
      container: 'Container',
      haMoves:
        'Warten: Gäste mit Hochverfügbarkeit starten nach etwa zwei Minuten auf einem anderen Server. `ha-manager status` zeigt, wo. Sie nicht von Hand verschieben.',
      byHand: {
        shared:
          'Bleibt er aus, die übrigen Gäste anderswo starten. Zuerst seinen Stecker ziehen: Ein Gast, der doppelt läuft, zerstört seine Disk. Dann auf einem anderen Server für jeden Gast: `mv /etc/pve/nodes/<ALT>/qemu-server/<ID>.conf /etc/pve/nodes/<NEU>/qemu-server/` (Container: `lxc` statt `qemu-server`) und ihn starten (`qm start <ID>`, ein Container: `pct start <ID>`).',
        replica:
          'Bleibt er aus, die übrigen Gäste aus ihrer letzten Kopie starten. Zuerst seinen Stecker ziehen: Ein Gast darf nie doppelt laufen. Dann auf dem Server mit der Kopie für jeden Gast: `mv /etc/pve/nodes/<ALT>/qemu-server/<ID>.conf /etc/pve/nodes/<NEU>/qemu-server/` (Container: `lxc` statt `qemu-server`) und ihn starten (`qm start <ID>`, ein Container: `pct start <ID>`). Änderungen seit der letzten Kopie sind verloren.',
        local:
          'Bleibt er aus, seine Gäste auf einem anderen Server aus dem Backup wiederherstellen.',
        some: 'Bleibt er aus, die Gäste, an deren Disks ein anderer Server herankommt, dort starten. Zuerst seinen Stecker ziehen: Ein Gast, der doppelt läuft, zerstört seine Disk. Dann auf dem anderen Server für jeden: `mv /etc/pve/nodes/<ALT>/qemu-server/<ID>.conf /etc/pve/nodes/<NEU>/qemu-server/` (Container: `lxc` statt `qemu-server`) und ihn starten (`qm start <ID>`, ein Container: `pct start <ID>`). Die mit Disks nur in diesem Server kommen mit ihm zurück oder aus dem Backup.',
        unknown:
          'Bleibt er aus: Ob seine Gäste auf einen anderen Server kopiert werden, ist nicht bekannt. `pvesr list` auf einem laufenden Server zeigt es. Zuerst seinen Stecker ziehen: Ein Gast darf nie doppelt laufen. Mit einer Kopie, auf dem Server, der sie hat: `mv /etc/pve/nodes/<ALT>/qemu-server/<ID>.conf /etc/pve/nodes/<NEU>/qemu-server/` (Container: `lxc` statt `qemu-server`) und den Gast starten (`qm start <ID>`, ein Container: `pct start <ID>`). Ohne Kopie ihn aus dem Backup wiederherstellen.',
      },
      unreadOne: (host) =>
        `${host}: Welche Gäste darauf laufen, ist nicht bekannt, denn seit seinem Beitritt wurden die Server nicht gelesen. Lies sie in StrataProx und druck dieses Blatt neu.`,
      replaced: (host) =>
        `${host} wird von der offenen Änderung ersetzt: Lass ihn aus und ausgesteckt, was auch immer sein Bildschirm zeigt. Mit seiner alten Konfiguration kann er den Cluster beschädigen. Mach mit den Schritten in StrataProx unter „Änderung“ weiter.`,
      spent: (hosts) =>
        `${hosts} ${hosts.includes(',') ? 'sind' : 'ist'} aus: Fällt jetzt noch ein Server aus, hat der Cluster keine Mehrheit mehr. Dann startet nichts mehr von selbst, auch nicht mit Hochverfügbarkeit. Starte keinen anderen Server neu.`,
      another: (look) => `Antwortet ein anderer Server nicht: ${look}`,
      runElsewhere: (host, guests) =>
        `${host} ist aus, und diese laufen laut letztem Lesen schon wieder: ${guests}.`,
      cephBack: 'Ist er zurück, zuerst warten, bis `ceph -s` HEALTH_OK meldet.',
      broken: (ceph) =>
        `Ist er endgültig defekt, ausgeschaltet und ohne Strom lassen und mit den Schritten in StrataProx unter „Änderung“ ersetzen. Ohne StrataProx, auf einem laufenden Server: ${ceph ? '`ceph osd ls-tree <ALT>` zeigt die Nummern seiner Disks, `ceph osd purge <ID> --yes-i-really-mean-it` für jede davon, `ceph mon remove <ALT>`, dann ' : ''}\`pvecm delnode <ALT>\`. Auf dem neuen, mit der gleichen Version: \`pvecm add <ADRESSE EINES LAUFENDEN SERVERS>\`${ceph ? ', `pveceph install`, dann `pveceph osd create /dev/<DISK>` für jede seiner Disks für Ceph' : ''}.`,
      reinstall: 'Ist er endgültig defekt: reparieren oder Proxmox VE neu installieren.',
      restoreAll: 'Den Backup-Speicher wieder hinzufügen und die Gäste daraus wiederherstellen.',
      osdFind:
        'Die Disk finden: `ceph osd tree down` zeigt ihr OSD und den Server, `ceph osd metadata <ID>` die Seriennummer (device_ids). Ohne Antwort: die Etikette mit der technischen Dokumentation vergleichen, „Inventar“.',
      osdWait: 'Warten, bis `ceph -s` HEALTH_OK meldet: Dann sind alle Kopien wieder vollständig.',
      oneOsd:
        'Eine nach der anderen, mit den Schritten in StrataProx unter „Änderung“. Ohne StrataProx: `ceph osd out <ID>`, auf HEALTH_OK warten, dann auf seinem Server `ceph osd safe-to-destroy <ID> && pveceph stop --service osd.<ID> && pveceph osd destroy <ID> --cleanup`, die Disk tauschen und `pveceph osd create /dev/<NEUE-DISK>`.',
      restoreHow: (storage) =>
        `Wiederherstellen: links ${storage ? `der Speicher ${storage}` : 'der Speicher mit den Backups'} → Backups → Wiederherstellen (Restore), mit freier VM ID.`,
      oneDisk:
        'Eine Disk nach der anderen ersetzen, mit den Schritten in StrataProx unter „Änderung“.',
      poolBeside: (pools) =>
        `Ist es eine Disk eines ZFS-Pools (${pools})? \`zpool status -v\` nennt sie. Tausch sie, dann kopiert ZFS die Daten von selbst darauf: \`zpool replace <POOL> <ALTE-DISK> <NEUE-DISK>\`. Die Schritte mit allen Namen stehen in StrataProx unter „Änderung“.`,
      zfsFind:
        'Die Disk finden: `zpool status` nennt sie, `ls -l /dev/disk/by-id/` zeigt ihre Seriennummer.',
      zfsReplace:
        'Sie tauschen, dann kopiert ZFS die Daten von selbst darauf: `zpool replace <POOL> <ALTE-DISK> <NEUE-DISK>`. Warten, bis `zpool status` kein „resilver“ mehr zeigt.',
      bootFind:
        'Die Disk finden: `zpool status rpool` nennt sie, `ls -l /dev/disk/by-id/` zeigt ihre Seriennummer.',
      bootReplace:
        'Sie mit den Schritten in StrataProx unter „Änderung“ ersetzen: Die neue Disk muss auch bootfähig werden. Ohne StrataProx, mit den Namen aus /dev/disk/by-id/: `sgdisk <GUTE-DISK> -R <NEUE-DISK>`, `sgdisk -G <NEUE-DISK>`, `zpool replace -f rpool <ALTE-PARTITION> <NEUE-DISK>-part3` (die alte ist nie ONLINE). Sagt `zpool status rpool`, dass es fertig ist: `proxmox-boot-tool format <NEUE-DISK>-part2`, `proxmox-boot-tool init <NEUE-DISK>-part2`.',
      peerFind:
        'Nichts meldet es. Einige Server oder der Speicher antworten nicht, obwohl jeder Switch und jeder Server läuft: Schau, ob der Port zwischen den Switches an beiden Enden leuchtet.',
      peerSwap: 'Ein anderes Kabel in dieselben Ports stecken.',
      routerLook:
        'Netzteil und Lichter prüfen und ihn einmal neu starten. Beim Anbieter fragen, ob die Leitung gestört ist.',
      routerSwap:
        'Ist er defekt, ersetzen und die gesicherte Konfiguration laden. Die VMs laufen so lange weiter.',
      storageController:
        'Er hat zwei Controller: Ist nur einer ausgefallen, übernimmt der andere nach einigen Sekunden, und die Reparatur hat Zeit bis zum Abend.',
      switchPower: 'Stromversorgung und Lämpchen prüfen, einmal aus- und wieder einschalten.',
      switchCables: 'Die Kabel zwischen den Switches und zu den Servern prüfen.',
      switchSwap: 'Ist er defekt, ersetzen und seine gesicherte Konfiguration laden.',
      storageLook:
        'Stromversorgung, Netzwerkports und die eigene Weboberfläche des Speichers prüfen.',
      storageGuests:
        'Ist er zurück, jeden Gast ansehen: Manche brauchen einen Neustart, weil ihre Disk weg war.',
      slow: 'Alles ist langsam',
      slowWho:
        'Ist es nur ein Gast? Dann diesen ansehen. Sind es alle auf einem Server oder auf jedem? Das sagt, wo man sucht.',
      slowTasks: (cluster) =>
        `Läuft gerade etwas Grosses: ein Backup, eine Wiederherstellung, ein Umzug? \`pvenode task list --source active\`${cluster ? ' auf jedem Server' : ''} zeigt es. Es hört von selbst auf.`,
      slowBackups: (times) => `Die Backups beginnen um ${times}.`,
      slowServer: (cluster) =>
        `Fehlt ${cluster ? 'einem' : 'dem'} Server CPU oder RAM? \`vmstat 2 5\`; die erste Zeile zählt nicht. Gut ist: \`id\` (untätig) über 20, \`si\` und \`so\` (Swap) bei 0. \`wa\` nicht beachten: Proxmox VE kann es viel zu hoch anzeigen, während die Disks nichts tun.`,
      slowCeph:
        'Ceph ansehen: `ceph -s` meldet HEALTH_OK, ohne „recovery“ oder „slow ops“. Solange es repariert, ist alles langsamer. In `ceph osd perf` sind alle etwa gleich: Ein OSD mit einem Vielfachen der Millisekunden der anderen ist oft eine sterbende Disk.',
      slowZfs:
        'ZFS ansehen: `zpool status` zeigt keine Fehler und weder „scrub“ noch „resilver“ in Arbeit.',
      slowCentral:
        'Den zentralen Speicher in seiner eigenen Weboberfläche ansehen: eine defekte Disk, ein voller Pool, ein Pfad statt zwei.',
      slowFull: 'Ist ein Speicher fast voll? `pvesm status`: Gut ist unter 85 %.',
      slowHangs:
        "Wartet etwas auf eine Disk? `ps -eo state,pid,comm | grep '^D'`, ein paar Mal. Gut ist: nichts, oder jedes Mal etwas anderes. Was dort stehen bleibt, hängt an seinem Speicher.",
      slowLog:
        'Hat eine Disk oder eine Netzwerkkarte Fehler gemeldet? `journalctl -k -p warning --since "2 hours ago"`. Gut ist: nichts über Disks und kein „Link is Down“.',
      slowGuest:
        'Nimmt ein Gast alles für sich? `pvesh get /cluster/resources --type vm` zeigt die CPU von jedem. Vor dem Stoppen fragen, wer für ihn zuständig ist.',
      stuckReplaced: (host, guests) =>
        `${host} wird gerade ersetzt, und die Disks oder Geräte von diesen waren darin: ${guests}. Sie kommen mit den Schritten der Änderung zurück, oder aus einem Backup auf einem anderen Server, unter einer neuen VM-ID.`,
      stuckWith: (host, guests) =>
        `Ohne ${host} kommen diese nicht zurück, weil ihre Disks oder Geräte darin sind: ${guests}. Bring ${host} zurück; falls niemand warten kann, stell sie auf einem anderen Server aus einem Backup wieder her, unter einer neuen VM ID.`,
      noRoom: (guests, most) =>
        `Die anderen Server haben keinen Platz für: ${guests}. Am meisten frei ist dort ${most}.`,
      stuckBare: (host, guests) =>
        `Ohne ${host} kommen diese nicht zurück, und es gibt kein Backup von ihnen: ${guests}. Die Disks in ${host} sind alles, was es gibt: behalte sie.`,
      movedSince: (names) =>
        `Seit dem Lesen der Server hierher umgezogen und unten nicht genannt: ${names}.`,
      againWith: (host, guests) => `Ohne ${host} startet HA diese auf den anderen: ${guests}.`,
      poolWith: (host, pools) => `Weg, solange ${host} aus ist: der Pool ${pools}.`,
      offWith: (host, guests) => `Auf ${host}, und beim Lesen ausgeschaltet: ${guests}.`,
      startWithout: (host, guests) =>
        `Ohne ${host} muss jemand diese auf einem anderen Server starten: ${guests}.`,
      slowNot: (ceph) =>
        `Keine Server neu starten in der Hoffnung, dass es hilft${ceph ? ': Ceph müsste danach reparieren, und alles wird noch langsamer' : ': Zuerst herausfinden, was es ist'}.`,
      slowWeak: (names) => `Bekannte Schwachstellen dieses Clusters: ${names}.`,
      majority: 'Der Cluster hat keine Mehrheit',
      majorityText: (need, all) =>
        `Weniger als ${need} von ${all} Stimmen sind da. Nichts lässt sich starten oder ändern, bis die Mehrheit zurück ist.`,
      majorityBack: 'Die fehlenden Server zurückbringen: Damit löst es sich von selbst.',
      majorityNetwork: 'Laufen sie, liegt es am Netzwerk zwischen ihnen: die Switches prüfen.',
      majorityForce:
        'Keine Mehrheit erzwingen, solange ein fehlender Server noch laufen könnte: Beide Hälften würden auf dieselben Disks schreiben.',
      powerUps: 'Die Server fahren von selbst herunter, bevor die Batterie leer ist. Sie lassen.',
      powerUnsure:
        'Eine Batterie (USV) ist da, doch kein bestandener Test zeigt, dass die Server von selbst herunterfahren. Fahr von Hand zuerst die Gäste und dann die Server herunter, solange sie reicht.',
      powerOff:
        'Ohne USV gehen alle Server sofort aus. Sie aus lassen, bis der Strom stabil ist, notfalls an der Steckdosenleiste ausschalten.',
      powerBack: (title) => `Danach weiter mit „${title}“.`,
      isolate:
        'Betroffene Gäste vom Netzwerk trennen: Hardware → Netzwerkkarte (Network Device) → Bearbeiten (Edit) → „Trennen“ (Disconnect) ankreuzen.',
      keepBackups:
        'Die Backups behalten: die Backup-Jobs ausschalten (Rechenzentrum → Backup), damit kein gutes Backup einem schlechten Platz macht.',
      restoreNew:
        'Ein Backup von vorher unter einer neuen ID wiederherstellen, ohne Netzwerk, und es prüfen.',
      passwords:
        'Nach einem Angriff alle Passwörter ändern, bevor die Gäste wieder ins Netzwerk gehen.',
    },
    off: {
      services: (names) =>
        `Fahre zuerst die Dienste herunter, einen nach dem anderen, jeden von seiner letzten VM bis zur ersten: ${names}. Die VMs stehen in der Tabelle der Dienste.`,
      intro:
        'Für Arbeiten an der Stromversorgung oder einen Umzug. Genug Zeit nehmen: 20 bis 30 Minuten.',
      guests: (ha, backup) =>
        `Alle Gäste herunterfahren: bei jedem Server im Menü „Massenaktionen (Bulk Actions)“ → „Herunterfahren (Bulk Shutdown)“.${backup ? ' Den Backup-Server zuletzt, denn er ist einer davon.' : ''}${ha ? ' Die Hochverfügbarkeit lässt sie dann aus.' : ''}`,
      check: 'Warten, bis kein Gast mehr läuft: `qm list` und `pct list` auf jedem Server.',
      cephFlag:
        'Ceph sagen, dass die Server absichtlich ausgehen: `ceph osd set noout`. Es beginnt dann nicht zu reparieren.',
      server: 'Den Server herunterfahren: `shutdown -h now`.',
      servers: 'Die Server nacheinander herunterfahren: `shutdown -h now`.',
      serversMonitor:
        'Die Server herunterfahren: zuerst die ohne Ceph-Monitor (sichtbar unter Ceph → Monitor), dann die anderen: `shutdown -h now`.',
      serversLast: (names) =>
        `Die Server herunterfahren: zuerst die ohne Ceph-Monitor (${names}), dann die anderen: \`shutdown -h now\`.`,
      storage: 'Dann den zentralen Speicher, in seiner eigenen Weboberfläche.',
      rest: (devices, ups) =>
        `Zuletzt ${devices && `${devices}, `}die Switches${ups ? ' und die USV' : ''} ausschalten.`,
    },
    on: {
      services: (names) =>
        `Dann die Dienste, einer nach dem anderen: ${names}. Die Tabelle der Dienste hat die VMs in ihrer Reihenfolge. Geh weiter, sobald die Anmeldung erscheint; was schon läuft, braucht nichts.`,
      title: 'Alles einschalten',
      network: (ups) =>
        `Die ${ups ? 'USV und die ' : ''}Switches einschalten und ein paar Minuten warten.`,
      networkStorage: (ups) =>
        `Die ${ups ? 'USV, die ' : ''}Switches und den zentralen Speicher einschalten und warten, bis der Speicher antwortet.`,
      router: {
        router: 'Den Internet-Router einschalten.',
        firewall: 'Die Firewall einschalten und warten, bis sie antwortet.',
      },
      firewallVm:
        'Die VM der Firewall vor allen anderen starten: Bis sie läuft, gibt es kein Internet und keinen Weg zwischen den Netzen. Dafür im Netz der Server sitzen.',
      others: (devices) => `Einschalten: ${devices}.`,
      server: 'Den Server einschalten.',
      servers: 'Alle Server einschalten.',
      serversMonitor: 'Die Server einschalten: zuerst die mit Ceph-Monitor, dann die anderen.',
      majority: (need, all) =>
        `Auf die Mehrheit warten: \`pvecm status\` meldet „Quorate: Yes“, sobald ${need} von ${all} Stimmen da sind.`,
      ceph: 'Auf Ceph warten: `ceph -s` darf nur noch die Markierung „noout“ melden.',
      cephFlag: 'Falls sie gesetzt ist, die Markierung entfernen: `ceph osd unset noout`.',
      guests:
        'Gäste mit „Beim Booten starten“ (Start at boot) kommen von selbst. Die anderen von Hand starten, nach einem geplanten Ausschalten auch die mit Hochverfügbarkeit.',
      auto: (names) => `Diese kommen von selbst: ${names}.`,
      hand: (names) => `Diese von Hand starten: ${names}.`,
      ha: (names) =>
        `Mit Hochverfügbarkeit: ${names}. Nach einem Stromausfall starten sie von selbst; wurden sie vorher heruntergefahren, von Hand starten.`,
      check: (backups) =>
        `Prüfen, ob ${backups ? 'die Backups und ' : ''}die wichtigsten Dienste wieder laufen.`,
    },
  },

  inventory: {
    intro:
      'Was auf den Servern gelesen wurde: um ein Teil zu finden, zu bestellen oder für den Support des Herstellers.',
    missing: (hosts) => `Nicht gelesen: ${hosts}.`,
    servers: 'Server',
    serversHead: [
      'Server',
      'Modell',
      'Seriennummer',
      'CPU',
      'RAM',
      'BIOS',
      'Proxmox VE',
      'Gelesen',
    ],
    disks: 'Disks',
    disksHead: ['Server', 'Disk', 'Modell', 'Seriennummer', 'Grösse', 'Art', 'Wofür'],
    worn: 'Abgenutzt',
    health: 'Zustand',
    nvme: 'NVMe-SSD',
    hdd: 'Festplatte',
    inUse: 'in Gebrauch, wofür wurde nicht gelesen',
    cephLike: 'Ceph (an der Grösse erkannt)',
    cephOdd: 'Ceph; eine von diesen gehört zu einem anderen Ceph',
    free: 'frei',
    ports: 'Netzwerkports',
    portsHead: ['Server', 'Port', 'MAC-Adresse', 'Geschwindigkeit', 'Treiber, Firmware'],
    cards: 'Karten',
    cardsHead: ['Server', 'Karte', 'Steckplatz'],
  },

  picture: {
    title: 'Übersicht',
    network: 'Netzwerk',
    switches: 'Zwei Switches: Fällt einer aus, übernimmt der andere',
    switchesPart: 'Zwei Switches, aber ohne einen davon läuft nicht alles weiter',
    oneSwitch: 'Ein Switch verbindet alles',
    switchesUnknown: 'Ob ein zweiter Switch übernimmt, ist nicht bestätigt',
    room: (letter) => `Raum ${letter}`,
    servers: (n) => `${n} Server`,
    guests: (n) =>
      n === 1 ? 'Betreibt die virtuellen Maschinen' : 'Betreiben die virtuellen Maschinen',
    cephTitle: 'Gemeinsamer Speicher über alle Server',
    ceph: (copies) => `Alles wird ${copies}-mal gespeichert, auf verschiedenen Servern`,
    exceptOnOne: (n) =>
      n === 1
        ? 'Ausser 1, die nur auf einem Server liegt'
        : `Ausser ${n}, die nur auf einem Server liegen`,
    ownTitle: 'Speicher in jedem Server',
    replication: 'Jeder Server kopiert seine Daten regelmässig auf einen anderen',
    own: 'Jeder Server hält die Daten seiner eigenen virtuellen Maschinen',
    singleTitle: 'Speicher im Server',
    single: 'Alle Daten liegen auf seinen eigenen Disks',
    central: 'Zentraler Speicher',
    nas: 'Zentraler Dateispeicher (NAS)',
    centralText: 'Alle Server nutzen ihn gemeinsam',
    centralFirst: 'Zentraler Speicher 1',
    centralSecond: 'Zentraler Speicher 2',
    mirror: 'gespiegelt',
    backup: 'Backups',
    placeOwn: 'Auf einem eigenen Gerät',
    placeStorage: (ids) => `Auf dem Speicher ${ids}`,
    placeVm: 'Auf denselben Servern',
    placeRemote: 'An einem anderen Ort',
    placeUnknown: 'Ort nicht bestätigt',
    placeOther: (name) => (name ? `Mit ${name}` : 'Mit einer eigenen Backup-Lösung'),
    reach: (span) => `Reichen ${span} zurück`,
    offsite: 'Zweite Kopie',
    offsiteText: { external: 'In einem anderen Gebäude', building: 'Im selben Gebäude' },
    offsiteUnknown: 'Nicht bestätigt, ob es eine gibt',
    noBackup: 'Keine Backups',
    noBackupText: 'Verlorene Daten sind nicht wiederherstellbar',
    ups: 'Batterie (USV)',
    upsText: 'Bei Stromausfall fahren die Server sauber herunter',
  },

  running: {
    chapters: {
      summary: 'Die Installation auf einen Blick',
      parts: 'Hardware und Subscriptions',
      review: 'Prüfung',
    },
    levels: { design: 'Technische Dokumentation', full: 'Vollständige Dokumentation' },
    disclaimer: 'Dieses Dokument ist ohne Gewähr.',
    readAt: 'Server gelesen am',
    notRead: (date, hosts) => `${date} (nicht gelesen: ${hosts})`,
    noBackup: 'Auf den Servern wurden keine Backups gefunden.',
    noBackupText:
      'Auf den Servern wurden keine Backups gefunden. Gelöschte oder beschädigte Daten lassen sich nicht wiederherstellen.',
    dataNotYet:
      'Die Daten sind heute verloren: Die Backups sind geplant, aber beim letzten Lesen hatte kein Server den Speicher dafür.',
    dataLost: 'Die Daten sind verloren, weil keine Backups gefunden wurden.',
    haSome: (on, all) =>
      `Fällt ein Server aus, starten seine virtuellen Maschinen und Container mit Hochverfügbarkeit (${on} von ${all}) von selbst auf den anderen Servern neu. Die anderen stehen still, bis jemand eingreift.`,
    failures: 'Was bei den häufigsten Ausfällen passiert, berechnet aus der Planung:',
    switchUnknown: 'Es ist nicht bestätigt, dass ein zweiter Switch übernimmt.',
    bootDiskUnknown: 'Es ist nicht bestätigt, ob eine zweite, gespiegelte Disk übernimmt.',
    upsUnknown: 'Es ist nicht bestätigt, dass die Server dank einer USV sauber herunterfahren.',
    /** Die Grösse der Disks, nicht was darauf geschrieben ist. */
    stored: 'Grösse der Disks der Gäste',
    load: 'Gäste',
    diagram: (what) => `Angenommen gezeichnet, aber nicht bestätigt: ${what}.`,
    switchPorts:
      'Berechnet aus den Netzwerkkarten der Server, nicht von den Switches gelesen. Vor der Verwendung dort zu prüfen.',
    parts:
      'Gezählt nach der Planung, die von den Servern übernommen wurde. Was zuletzt auf ihnen gelesen wurde, steht im Inventar. Switches, Kabel und weitere Geräte sind Annahmen.',
    setup:
      'Um einen Server neu zu installieren oder einen hinzuzufügen. Die Server dieses Clusters sind schon eingerichtet.',
    security: (date) =>
      `Dieses Kapitel fasst zusammen, was die Installation für die Informationssicherheit tut. Es enthält, was${date && ` am ${date}`} auf den Servern gelesen und was von Hand bestätigt wurde. Was niemand bestätigt hat, steht in einer eigenen Spalte.`,
    securityBuilt:
      'Dieses Kapitel fasst zusammen, was die Installation für die Informationssicherheit tut und welche Punkte noch offen sind. Sie wurde nach ihrer Planung eingerichtet; dass sie funktioniert, zeigen die Prüfungen im Übergabeprotokoll.',
    securityTitle: 'In dieser Installation',
    securityHead: ['Thema', 'Vorhanden', 'Noch offen', 'Nicht bestätigt'],
    handover:
      'Dieses Protokoll wird bei der Übergabe der Installation ausgefüllt und unterschrieben. Die Prüfungen passen zu dieser Installation.',
    noOpen: 'Es gibt keine offenen Warnungen und keine akzeptierten Risiken.',
    docs: 'Dokumentation: technische und vollständige Dokumentation',
    guestTag: (tag) =>
      `Gäste, die mit StrataProx angelegt wurden, tragen in Proxmox VE den Tag \`${tag}\`.`,
  },

  summary: {
    cluster: (servers) =>
      `${servers} Server arbeiten als ein System zusammen (ein Cluster) und betreiben alle virtuellen Maschinen.`,
    single: 'Ein Server betreibt alle virtuellen Maschinen.',
    platform: (version) =>
      `Auf ihnen läuft Proxmox VE ${version}, eine Open-Source-Plattform für virtuelle Maschinen und Container.`,
    platformSingle: (version) =>
      `Auf ihm läuft Proxmox VE ${version}, eine Open-Source-Plattform für virtuelle Maschinen und Container.`,
    rooms: (a, b) => `Die Server stehen in zwei getrennten Räumen: ${a} und ${b}.`,
    ha: 'Fällt ein Server aus, starten seine virtuellen Maschinen von selbst auf den anderen Servern neu.',
    noHa: 'Fällt ein Server aus, werden seine virtuellen Maschinen von Hand auf einem anderen Server gestartet.',
    apart: (names) =>
      `Die Netze sind voneinander getrennt, und nur die Firewall verbindet sie: ${names}.`,
    onOne: (guests) =>
      `Nicht so bei diesen: Sie liegen nur auf den Disks eines einzigen Servers und stehen still oder sind verloren, wenn er ausfällt: ${guests}.`,
    reached: (ids) => `Nicht so bei denen auf ${ids}: Dort kommt jeder Server an sie heran.`,
    storage: {
      zfsUnknown:
        'Jeder Server speichert die Daten auf eigenen Disks. Ob sie auf einen anderen Server kopiert werden, ist nicht bekannt.',
      ceph: (copies) =>
        `Die Daten werden ${copies}-mal auf verschiedenen Servern gespeichert, ohne separates Speichersystem.`,
      zfsCluster:
        'Jeder Server speichert die Daten auf eigenen Disks und kopiert sie regelmässig auf einen anderen Server.',
      localCluster:
        'Jeder Server speichert die Daten seiner virtuellen Maschinen nur auf den eigenen Disks.',
      zfsSingle: 'Die Daten liegen auf den eigenen Disks des Servers.',
      san: 'Die Daten liegen auf einem zentralen Speichersystem (SAN), das alle Server nutzen.',
      nas: 'Die Daten liegen auf einem zentralen Dateispeicher (NAS), den alle Server nutzen.',
      metro:
        'Die Daten liegen auf zwei zentralen Speichersystemen, die sich ständig gegenseitig spiegeln.',
    },
    cephLess: (hosts) =>
      `Im Moment ist es eine Kopie weniger, weil ${hosts} weg ist: Bis er zurück ist, darf kein weiterer Server ausfallen.`,
    backup: 'Backups sind so eingerichtet, dass sie regelmässig laufen.',
    backups: {
      planned: 'Backups sind geplant und laufen dann regelmässig.',
      notYet:
        'Backups sind geplant, und noch werden keine gemacht: Beim letzten Lesen hatte kein Server den Speicher dafür.',
      unknown: 'Es gibt Backup-Jobs. Wie es den Backups geht, sagt kein Lesen.',
      read: (well, all) =>
        well === all
          ? `Jede VM und jeder Container hat ein aktuelles Backup (${all}).`
          : `${well} von ${all} VMs und Containern haben ein aktuelles Backup, von dem kein Schaden bekannt ist.`,
    },
    restore: {
      tested: (day, note) =>
        note
          ? `Ein Backup wurde zuletzt am ${day} zur Probe zurückgeholt. Notiert dazu: „${note}“.`
          : `Zuletzt wurde am ${day} zum Test ein Backup wiederhergestellt, und es funktionierte.`,
      testedByHand: (note) =>
        `Ob sich Daten daraus zurückholen lassen: Jemand hat es versucht und sagt, dass es geht${note ? ` (${note})` : ''}.`,
      untested:
        'Ob sich Daten daraus wiederherstellen lassen: Dazu ist noch kein Test festgehalten.',
      planned: {
        month: 'Jeden Monat zeigt ein Test, dass sich Daten daraus wiederherstellen lassen.',
        quarter: 'Jedes Quartal zeigt ein Test, dass sich Daten daraus wiederherstellen lassen.',
        year: 'Einmal im Jahr zeigt ein Test, dass sich Daten daraus wiederherstellen lassen.',
      },
    },
    noBackup: 'Backups sind nicht Teil dieses Plans.',
  },

  page: {
    brings: 'Fällt etwas davon aus, geschieht das:',
    groups: {
      servers: 'Server und ihre Disks',
      network: 'Netzwerk und Kabel',
      rack: 'Rack und Strom',
      other: 'Backup, Speicher und weitere Geräte',
      own: 'Eigene Zeilen, etwa Garantie oder Installation',
      licences: 'Einmalige Lizenzen',
    },
    ofChange: (name) =>
      `Für die Änderung „${name}“, nach den Preisen auf der Bestellliste. Der laufende Cluster ist nicht darin.`,
    once: 'Einmalig',
    soFar: 'Einmalig, soweit bekannt',
    perYear: 'Pro Jahr: Subscriptions',
    perYearList: 'Pro Jahr: Subscriptions, Listenpreis',
    noPrices:
      'Was die Anschaffung kostet, ist noch nicht bekannt: Auf der Bestellliste sind keine Preise eingetragen.',
    missing: (n, all) =>
      `${n} von ${all} Posten haben noch keinen Preis, die Summe wird also höher.`,
    vat: {
      without: 'Alle Preise sind ohne MwSt.',
      with: 'Alle Preise sind mit MwSt.',
      open: 'Ob die MwSt. in diesen Preisen steckt, hat niemand gesagt.',
    },
    netList: 'Die Subscriptions stehen mit dem Listenpreis von Proxmox darin, ohne MwSt.',
    whole: 'Der Preis eines Servers gilt für alles, was darin ist.',
    double:
      'Die Server haben einen Preis und einige ihrer Teile auch. Gilt der erste für den ganzen Server, sind die Teile doppelt in dieser Summe.',
    notIncluded: (windows, offsite, rack, ups, installation) =>
      `Nicht enthalten: Strom${rack ? ', Schienen, Stromkabel und Steckdosenleisten (ob es ein Rack gibt, hat niemand gesagt)' : ''}${ups ? ', eine USV (keine ist geplant)' : ''}${installation ? ', Installation durch andere' : ''}${windows ? ', Windows-Lizenzen ohne Preis' : ''}${offsite ? ', die Subscription des zweiten Backup-Servers' : ''} und die Software, die darauf läuft.`,
    today: (from) => `Zum Vergleich, heute pro Jahr: ${from}`,
    moving: {
      so: (over, all) =>
        `${over} von ${all} ${all === 1 ? 'VM ist' : 'VMs sind'} von der alten Plattform hierher umgezogen.`,
      stands: (names) =>
        `Steht im Moment still, dort aus und hier noch nicht in Betrieb: ${names}.`,
      back1: (n) => `${n === 1 ? 'Eine ging' : `${n} gingen`} auf die alte Plattform zurück.`,
      time: (from, to, line) =>
        `Das Kopieren dauert insgesamt etwa ${from} bis ${to} Stunden, verteilt auf mehrere Abende. Gerechnet mit einer Leitung von ${line} zu den alten Servern.`,
      timeOpen: 'Wie lange es dauert, ist bekannt, sobald die Datenmenge feststeht.',
      down: 'Jedes System steht still, während es umzieht, zu einer vereinbarten Zeit. Zuerst kommt eines, das niemand vermisst, als Test.',
      back: 'Bis die alte Umgebung abgebaut ist, kann jedes System zurück. Was seither geändert wurde, wäre dann verloren.',
      risk: 'Was schiefgehen kann: Ein System startet nicht sofort, eine Lizenz hängt an der alten Hardware, oder wer es kennt, ist nicht da. Darum bestätigt jemand jedes einzelne.',
    },
    accepted: (titles) => `Bekannt und in Kauf genommen: ${titles}.`,
    onePlace:
      'Entscheiden, ob eine zweite Kopie der Backups an einen anderen Ort kommt. Bis dahin sind alle dort, wo der Cluster ist: Ein Brand, ein Diebstahl oder Schadsoftware mit den Rechten eines Administrators kann beides nehmen.',
    untried: (n, all) =>
      `${n} von ${all} Tests wurden nicht gemacht: Was dann geschieht, ist aus der Planung bekannt, nicht aus einem Versuch. Das Übergabeprotokoll nennt sie.`,
    findings: (n) =>
      n === 1
        ? 'Über einen offenen Punkt der Planung entscheiden.'
        : `${n} offene Punkte der Planung entscheiden.`,
    open: (n) =>
      n === 1
        ? '1 offenen Posten der Bestellung klären.'
        : `${n} offene Posten der Bestellung klären.`,
    order: 'Die Teile bestellen.',
    orderBy: (day) => `Die Teile bestellen, Lieferung bis ${day}.`,
    build: 'Aufbauen, jeden oben genannten Ausfall testen und ein Backup zurückholen.',
    licencesLater: (what) =>
      `Diese Lizenzen noch nicht kaufen, die Planung ändert sich noch: ${what}.`,
    licencesCheaper:
      'Windows Server Datacenter wäre für so viele VMs günstiger: Entscheidet das zuerst.',
    licences: (what) =>
      `Diese Lizenzen kaufen, oder im Projekt sagen, dass ihr sie besitzt: ${what}.`,
    move: (vms, from) =>
      `${vms > 1 ? `Die ${vms} VMs` : vms === 1 ? 'Die VM' : 'Die VMs'} von ${from} umziehen, immer einige zusammen. Das alte System bleibt, bis alles läuft.`,
    handOver: 'Mit der Dokumentation übergeben.',
  },

  failures: {
    power: 'Der Strom fällt länger aus',
    powerHard: (hosts) => `Diese hängen an keiner Batterie und gehen sofort hart aus: ${hosts}.`,
    powerUntested:
      'Eine Batterie (USV) ist da. Ob die Server sauber herunterfahren, bevor sie leer ist, hat niemand getestet. Alle Systeme stehen, bis der Strom zurück ist.',
    powerFailed:
      'Eine Batterie (USV) ist da, doch beim letzten Test fuhren die Server nicht herunter, wie sie sollten: Sie können hart ausgehen, wenn sie leer ist, und Daten können Schaden nehmen. Alle Systeme stehen, bis der Strom zurück ist.',
    powerText:
      'Dank der Batterie (USV) fahren die Server sauber herunter, und es werden keine Daten beschädigt. Alle Systeme stehen still, bis der Strom zurück ist.',
    intro: 'So verhält sich der geplante Aufbau bei den häufigsten Ausfällen:',
    head: ['Was ausfällt', 'Auswirkung', 'Was passiert'],
    effect: {
      none: 'Läuft weiter',
      short: 'Kurzer Unterbruch',
      part: 'Teilweise nicht erreichbar',
      some: 'Ein Teil seiner Gäste steht still',
      its: 'Seine Gäste stehen still',
      stop: 'Ausfall',
      unknown: 'Nicht bestätigt',
      restore: 'Aus dem Backup',
    },
    server: 'Ein Server',
    theServer: 'Der Server',
    serverSingle: 'Alle Systeme stehen still, bis der Server repariert oder ersetzt ist.',
    serverHa:
      'Die virtuellen Maschinen dieses Servers starten auf den anderen Servern neu, meist innerhalb weniger Minuten.',
    roomUnknown: 'Dafür muss auf den anderen Servern genug Arbeitsspeicher frei sein.',
    serverManual:
      'Die virtuellen Maschinen dieses Servers stehen still. Sie werden von Hand auf einem anderen Server gestartet.',
    serverLocal:
      'Die virtuellen Maschinen dieses Servers stehen still, bis er repariert ist, oder werden auf einem anderen Server aus dem Backup wiederhergestellt.',
    serverUnknown:
      'Die virtuellen Maschinen dieses Servers stehen still. Ob ein anderer Server eine Kopie von ihnen hat, ist nicht bekannt: Ohne Kopie bleiben sie aus, bis er repariert ist, oder werden aus dem Backup wiederhergestellt.',
    serverStop:
      'Die Systeme auf diesem Server stehen still, bis er repariert ist oder jemand sie anderswo startet.',
    planned: (what) =>
      `Das ist aus der Planung berechnet. Das letzte Lesen fand Unterschiede: ${what}. Was es nicht gibt, kann auch nicht ausfallen.`,
    replicaLoss: 'Änderungen seit der letzten Kopie, meist wenige Minuten, gehen verloren.',
    ifAsOne: 'angenommen, dass die beiden Switches als einer arbeiten, was niemand bestätigt hat',
    switchAsOne:
      'Dazu müssen die beiden Switches als einer arbeiten können (Stacking oder MLAG): Ob diese das tun, hat noch niemand gesagt.',
    localDisks: (names) =>
      `Virtuelle Maschinen auf dem eigenen Zusatzspeicher des Servers (${names}) bleiben aus, bis er zurück ist.`,
    failedOne: 'dem ausgefallenen Server',
    inWords: (text) => text.replaceAll('von dem ausgefallenen Server', 'des ausgefallenen Servers'),
    dataDisk: 'Eine Daten-Disk',
    dataDiskLocal:
      'Die virtuellen Maschinen auf dieser Disk stehen still. Die Disk wird ersetzt und sie werden aus dem Backup wiederhergestellt; Änderungen seither gehen verloren. Ein Hardware-RAID vermeidet das.',
    dataDiskPool:
      'Es gehen keine Daten verloren, weil die anderen Disks des Servers sie ebenfalls enthalten. Die Disk wird im laufenden Betrieb ersetzt.',
    dataDiskCeph: (pools) =>
      `Eine Disk von Ceph: Es gehen keine Daten verloren, weil es weitere Kopien gibt, und sie wird im laufenden Betrieb ersetzt. Die Pools daneben (${pools}) haben nur, was auf ihrem eigenen Server liegt.`,
    dataDiskSick: (pool, spare) =>
      `Beim letzten Lesen fehlte schon eine Disk in ${pool} oder hatte Fehler: ${spare > 0 ? `${spare === 1 ? 'Noch eine darf dort ausfallen; fallen noch zwei aus,' : `${spare} weitere dürfen dort ausfallen; mit der nächsten`} ist alles darauf verloren` : 'Eine weitere kann dort alles kosten, was darauf liegt'}.`,
    dataDiskText:
      'Es gehen keine Daten verloren, weil es weitere Kopien gibt. Die Disk wird im laufenden Betrieb ersetzt.',
    systemDisk: 'Eine Boot-Disk',
    systemDiskMirror: 'Die zweite, gespiegelte Disk übernimmt. Die defekte wird ersetzt.',
    systemDiskSingle: 'Der ganze Server fällt aus, mit den oben beschriebenen Folgen.',
    peer: 'Das Kabel zwischen den beiden Switches',
    switch: 'Ein Netzwerk-Switch',
    onlySwitch: 'Der Netzwerk-Switch',
    switchPart:
      'Die virtuellen Maschinen laufen über den zweiten Switch weiter. Was sonst bis zur Reparatur fehlt, hängt davon ab, welcher ausfällt.',
    switchNone:
      'Der zweite Switch übernimmt. Bis zur Reparatur sind Geschwindigkeit und Ausfallschutz geringer.',
    switchOwn: (names) =>
      `Nur an einem Switch angeschlossen, also ohne Netz, wenn dieser ausfällt: ${names}.`,
    wayOut: { router: 'Der Internet-Router', firewall: 'Die Firewall' },
    wayOutText:
      'Es gibt kein Internet, und von einem Netz ins andere kommt nichts, bis sie ersetzt ist. Die virtuellen Maschinen selbst laufen weiter.',
    wayOutPair: 'Die zweite übernimmt.',
    wayOutDevices: (names) =>
      `Auch nicht erreichbar, weil ihr Weg darüber geht: ${names}. Was sie braucht, etwa Backups dorthin, steht so lange still.`,
    wayOutOpen: 'Der Weg ins Internet',
    wayOutOpenText:
      'Noch hat niemand gesagt, was ins Internet und von einem Netz ins andere führt. Fällt es aus, laufen die virtuellen Maschinen weiter, aber von aussen erreicht sie niemand.',
    switchIf: (name, what) => `${name}: ${what}`,
    switchNothing: 'sonst nichts.',
    switchWorkedOut:
      'Welches Kabel zu welchem Switch geht, ist aus der Planung berechnet und nicht gelesen: Vergleich es mit den Kabeln.',
    switchNowhere: (bridge, names) =>
      `Welcher es auch ist, für ${names} kann es niemand sagen: Die Bridge, die für sie geplant ist (${bridge}), gibt es auf keinem Server. Schau dort nach, welche Bridge sie nutzen.`,
    switchVms: (bridge, names) =>
      `An ${bridge}, also ohne Netzwerk, wenn dessen Switch ausfällt: ${names}.`,
    switchStop:
      'Verbindungen gehen verloren: Einige oder alle Systeme sind nicht erreichbar, bis er ersetzt ist.',
    storage: 'Der zentrale Speicher',
    storageStop:
      'Alle virtuellen Maschinen darauf stehen still, bis er repariert oder anderswo wiederhergestellt ist.',
    storageMetro: 'Das zweite, gespiegelte Speichersystem übernimmt.',
    storageMetroManual:
      'Die gespiegelten Daten sind sicher, aber das zweite Speichersystem übernimmt nicht von selbst.',
    room: 'Ein ganzer Raum',
    roomHa: 'Die virtuellen Maschinen dieses Raums starten im anderen Raum neu.',
    roomManual:
      'Die Systeme im anderen Raum laufen weiter. Die des ausgefallenen Raums werden dort von Hand gestartet.',
    roomStop: 'Einige oder alle Systeme stehen still, bis der Raum wieder verfügbar ist.',
    data: 'Daten werden gelöscht oder von Schadsoftware verschlüsselt',
    dataRestore: 'Die betroffenen Systeme werden aus einem Backup wiederhergestellt.',
    dataExcept: (names) =>
      `Diese nicht: Sie haben kein Backup, das sich wiederherstellen liesse, und wären verloren: ${names}.`,
    dataReach: (span) =>
      `Nach den Regeln der Aufbewahrung reichen die ältesten Backups ${span} zurück.`,
    dataLost: 'Die Daten sind verloren, weil Backups nicht Teil dieses Plans sind.',
  },

  capacity: {
    disksIn: (id) => `Disks in ${id}`,
    servers: 'Server',
    perServer: 'Jeder Server',
    hardware: (cores, ram) =>
      [
        cores ? n(cores, 'Prozessorkern', 'Prozessorkerne') : '',
        ram ? `${ram} Arbeitsspeicher` : '',
      ]
        .filter(Boolean)
        .join(', '),
    network: 'Netzwerkports pro Server',
    room: 'Platz für virtuelle Maschinen',
    roomText: (ram, vcpus) =>
      [
        ram ? `${ram} Arbeitsspeicher` : '',
        vcpus ? n(vcpus, 'virtueller Prozessor', 'virtuelle Prozessoren') : '',
      ]
        .filter(Boolean)
        .join(', '),
    roomHa: 'Der Ausfall eines Servers ist schon eingerechnet.',
    storage: 'Nutzbarer Speicherplatz',
    storageText: (tb) => `höchstens ${tb} empfohlen, damit ein Ausfall aufgefangen werden kann`,
    storageReserve: (tb) => `höchstens ${tb} empfohlen, damit Platz für Wachstum bleibt`,
    planned: 'Geplante Daten',
  },

  backup: {
    none: 'Backups sind nicht Teil dieses Plans. Gelöschte oder beschädigte Daten lassen sich nicht wiederherstellen.',
    software: 'Software',
    schedule: 'Wann',
    jobs: 'Backup-Jobs',
    jobsHead: ['Wann', 'Was', 'Wohin', 'Vom Job aufbewahrt'],
    apart: (what) => `Die Server machen es anders, als hier steht. ${what}.`,
    daily: (time) => `Jeden Tag um ${time}`,
    keep: 'Aufbewahrt werden',
    last: (c) => `die letzten ${c}`,
    levels: {
      daily: (c) => n(c, 'tägliches', 'tägliche'),
      weekly: (c) => n(c, 'wöchentliches', 'wöchentliche'),
      monthly: (c) => n(c, 'monatliches', 'monatliche'),
      yearly: (c) => n(c, 'jährliches', 'jährliche'),
    },
    keepAll: 'Alle Backups',
    reach: 'Reicht zurück',
    days: (d) => `mindestens ${n(d, 'Tag', 'Tage')}`,
    months: (m) => `mindestens ${n(m, 'Monat', 'Monate')}`,
    years: (y) => `mindestens ${n(y, 'Jahr', 'Jahre')}`,
    young: (names, day) => `${names}: bisher nur ein Backup, vom ${day}`,
    place: 'Gespeichert auf',
    places: {
      dedicated: 'Einem eigenen Backup-Server',
      vm: 'Einer virtuellen Maschine auf denselben Servern',
      remote: 'Einem Backup-Server an einem anderen Standort',
    },
    offsite: 'Zweite Kopie',
    onlyAway: 'Keine: Die einzigen Backups sind in einem anderen Gebäude',
    offsitePlace: { external: 'In einem anderen Gebäude', building: 'Im selben Gebäude' },
    encrypted: 'Verschlüsselt',
    direct: 'Direkt auf einen Speicher',
    offsiteSize: 'Grösse der zweiten Kopie',
    space: 'Platz auf dem Backup-Server',
    inUse: (used, all, at) => `${used} von ${all} belegt am ${at}`,
    dedup: (factor) => `Deduplizierung ${factor} ×`,
    test: 'Wiederherstellung wird getestet',
    testedOn: (day, guest, note) =>
      `Zuletzt am ${day}${guest ? `, mit ${guest}` : ''}; ${note ? `notiert: „${note}“` : 'es hat funktioniert'}`,
    every: { month: 'Jeden Monat', quarter: 'Jedes Quartal', year: 'Jedes Jahr' },
  },

  security: {
    intro:
      'Dieses Kapitel fasst zusammen, was der Plan für die Informationssicherheit vorsieht und welche Punkte noch offen sind. Es beschreibt den Plan, nicht die fertige Installation.',
    frameworkIntro: {
      iso27001:
        'Die Verweise beziehen sich auf ISO/IEC 27001:2022: Nummern mit A auf den Anhang A, die übrigen auf die Kapitel der Norm.',
      grundschutz:
        'Die Verweise beziehen sich auf die Bausteine des BSI-IT-Grundschutz-Kompendiums, Edition 2023, und auf die BSI-Standards 200-2 und 200-3.',
      nis2: 'Die Verweise beziehen sich auf die NIS-2-Richtlinie (EU) 2022/2555. Ob sie gilt, hängt von Land, Branche und Grösse der Organisation ab.',
      dsv: 'Die Verweise beziehen sich auf die Artikel des Schweizer Datenschutzgesetzes (DSG, SR 235.1) und der Datenschutzverordnung (DSV, SR 235.11, Stand 1. Dezember 2025). Sie betreffen Personendaten.',
    },
    reference: 'Verweis',
    nothing: '—',
    accepted: (title) => `${title} (akzeptiertes Risiko).`,
    planTitle: 'Im Plan',
    planHead: ['Thema', 'Vorgesehen', 'Noch offen'],
    topics: {
      access: 'Zugriff',
      network: 'Schutz des Netzwerks',
      encryption: 'Verschlüsselung',
      backup: 'Backups',
      availability: 'Verfügbarkeit',
      logging: 'Protokolle und Meldungen',
      updates: 'Updates',
    },
    every: {
      week: 'jede Woche',
      month: 'jeden Monat',
      quarter: 'jedes Quartal',
      year: 'jedes Jahr',
    },
    planned: {
      admins: 'Jede Person in der Administration hat ein eigenes Konto.',
      fewerRights: 'Wer nur VMs betreut oder nur schaut, hat auch nicht mehr Rechte.',
      adminsDirectory:
        'Jede Person in der Administration hat ein eigenes Konto aus dem Verzeichnis der Organisation.',
      secondFactor: 'Die Anmeldung zur Administration braucht einen zweiten Faktor.',
      sshKeys:
        'Der Fernzugriff auf die Server (SSH) geht nur mit Schlüsseln, nicht mit Passwörtern.',
      vlans: 'Die Arten von Netzwerkverkehr sind voneinander getrennt.',
      firewall: (from) => `Eine Firewall lässt nur diese Adressen an die Administration: ${from}.`,
      firewallOn: 'Eine Firewall begrenzt, wer die Administration erreicht.',
      oob: 'Die Fernwartung der Server hat ein eigenes Netz.',
      backupsEncrypted: 'Backups werden verschlüsselt, bevor sie die Server verlassen.',
      disksEncrypted: 'Die Daten-Disks von Ceph sind verschlüsselt.',
      dataDisksEncrypted: 'Die Daten-Disks in den Servern sind verschlüsselt.',
      certificate: 'Die Weboberfläche hat ein vertrauenswürdiges Zertifikat.',
      backup: 'Backups sind so eingerichtet, dass sie regelmässig laufen.',
      backupSome: (without) =>
        `Backups sind so eingerichtet, dass sie regelmässig laufen, aber nicht für alle. Ohne Backup, das sie zurückbringt: ${without}.`,
      offsite: 'Eine zweite Kopie liegt in einem anderen Gebäude.',
      remote: 'Die Backups liegen an einem anderen Ort.',
      backupRights: 'Die Server können Backups schreiben, aber nicht löschen.',
      backupVerified: 'Gespeicherte Backups werden auf Schäden geprüft.',
      restoreTest: (every) => `Die Wiederherstellung soll ${every} getestet werden.`,
      restoreTestedOnly: (last) => `Das Zurückholen wurde getestet (${last}).`,
      updated: (day) => `Updates wurden zuletzt am ${day} installiert.`,
      restoreTested: (last, every) =>
        `Die Wiederherstellung wurde getestet (${last}) und soll ${every} getestet werden.`,
      serverHa: 'Fällt ein Server aus, starten seine virtuellen Maschinen auf den anderen neu.',
      serverHaSome:
        'Fällt ein Server aus, starten seine virtuellen Maschinen mit Hochverfügbarkeit auf den anderen neu. Die übrigen werden von Hand gestartet.',
      serverManual:
        'Fällt ein Server aus, werden seine virtuellen Maschinen von Hand auf einem anderen gestartet.',
      switches: 'Ein Netzwerk-Switch darf ausfallen.',
      switchesPart: 'Ein Netzwerk-Switch darf ausfallen, die virtuellen Maschinen laufen weiter.',
      bootDisks: 'Die Systemdisks der Server sind gespiegelt.',
      copies: 'Ceph speichert die Daten mehrfach, auf verschiedenen Servern.',
      mirrored: 'Zwei zentrale Speichersysteme spiegeln sich gegenseitig.',
      rooms: (a, b) => `Einer der beiden Räume (${a}, ${b}) darf ausfallen.`,
      ups: 'Bei Stromausfall fahren die Server dank einer USV sauber herunter.',
      monitoring: 'Ein Monitoring-System zeichnet die Werte der Server auf und überwacht sie.',
      taskLog: 'Änderungen an der Plattform werden mit dem Namen der Person protokolliert.',
      syslog: (server) =>
        `Die Protokolle liegen zusätzlich auf einem separaten Server (${server}).`,
      alerts: 'Ausfälle werden automatisch gemeldet.',
      updates: (every, cluster) =>
        `Updates werden ${every} installiert${cluster ? ', ein Server nach dem anderen' : ''}.`,
      enterpriseOnly: 'Updates kommen aus der geprüften Enterprise-Quelle, mit Subscription.',
      enterprise: 'Sie kommen aus der geprüften Enterprise-Quelle, mit Subscription.',
      lifecycle: 'Das Support-Ende der Plattform wird regelmässig geprüft.',
    },
    open: {
      centralEncryption:
        'Die Verschlüsselung des zentralen Speichers wird am Speicher selbst eingestellt.',
      disksPlain: 'Die Daten-Disks in den Servern sind nicht verschlüsselt.',
      disksPartly: 'Nur die Daten-Disks von Ceph sind verschlüsselt, die übrigen nicht.',
      ownCertificate: 'Die Weboberfläche verwendet ihr eigenes Zertifikat, vor dem Browser warnen.',
      veeamEncryption: 'Die Verschlüsselung der Veeam-Backups wird in Veeam eingestellt.',
      storageBackupsPlain: (ids) =>
        `Die Backups auf ${ids} sind nicht verschlüsselt: Wer an diesen Speicher kommt, kann sie lesen.`,
      otherEncryption: (name) =>
        `Die Verschlüsselung der Backups wird in ${name || 'der Backup-Lösung'} eingestellt.`,
      server: 'Fällt ein Server aus, stehen einige oder alle Systeme still.',
      single: 'Es gibt nur einen Server: Fällt er aus, stehen alle Systeme still.',
      switch: 'Fällt ein Netzwerk-Switch aus, gehen Verbindungen verloren.',
      switchPart:
        'Fällt ein Netzwerk-Switch aus, ist neben den virtuellen Maschinen etwas nicht erreichbar, bis er ersetzt ist, etwa die Weboberfläche oder die Backups.',
      centralStorage:
        'Fällt der zentrale Speicher ganz aus, stehen die virtuellen Maschinen darauf still.',
      bootDisk: 'Die Systemdisk jedes Servers ist nicht gespiegelt.',
      room: 'Fällt einer der beiden Räume aus, stehen einige oder alle Systeme still.',
      noUps: 'Es ist keine USV geplant: Ein Stromausfall stoppt alle Server hart.',
      noSecondFactor: 'Nicht jede Anmeldung zur Administration braucht einen zweiten Faktor.',
      noFirewall: 'Keine Firewall begrenzt, wer die Administration erreicht.',
      backupRights:
        'Die Server können Backups auch löschen, und Schadsoftware auf ihnen damit auch.',
      backupUnchecked: 'Gespeicherte Backups werden nicht auf Schäden geprüft.',
      noRestoreTest: 'Die Wiederherstellung wird nicht regelmässig getestet.',
      withoutUps: 'Es gibt keine USV: Ein Stromausfall stoppt alle Server hart.',
      noUpdates: 'Updates werden nicht regelmässig installiert.',
      alertsToNobody:
        'Meldungen über Ausfälle sind eingerichtet, aber niemand ist eingetragen, der sie bekommt.',
      noSyslog: 'Die Protokolle liegen nur auf den Servern selbst.',
    },
    people: {
      title: 'Wer Zugang hat',
      head: ['Name', 'Darf', 'Meldet sich an mit'],
      roles: {
        all: 'alles',
        vms: 'VMs und Container',
        look: 'nur schauen',
      },
      own: 'einem Passwort von Proxmox VE',
      directory: (realm) => `dem Verzeichnis (${realm})`,
      from: (list) => `Weboberfläche und SSH sind erreichbar von: ${list}.`,
    },
    orgTitle: 'Von der Organisation zu regeln',
    orgIntro:
      'Diese Punkte kann kein technischer Plan abdecken. Sie sind aufgeführt, damit keiner vergessen geht.',
    orgHead: ['Thema', 'Zu regeln'],
    org: {
      responsibility: {
        title: 'Verantwortung',
        text: 'Wer ist für die Informationssicherheit verantwortlich, wer für den Betrieb der Plattform?',
      },
      risk: {
        title: 'Risiken und Schutzbedarf',
        text: 'Welche Daten und Systeme gibt es, und wie gut müssen sie geschützt sein? Regelmässig überprüfen.',
      },
      incident: {
        title: 'Sicherheitsvorfälle',
        text: 'Wer entscheidet bei einem Vorfall, wer wird informiert, und welche Meldungen an Behörden sind Pflicht?',
      },
      physical: {
        title: 'Zugang zu den Räumen',
        text: 'Wer darf in die Serverräume? Strom, Kühlung, Brand- und Wasserschutz.',
      },
      guests: {
        title: 'Virtuelle Maschinen',
        text: 'Updates, Schutz vor Schadsoftware, Konten und Protokolle in den virtuellen Maschinen und Anwendungen.',
      },
      training: {
        title: 'Schulung',
        text: 'Mitarbeitende und Administration kennen die Regeln und typische Angriffe.',
      },
      suppliers: {
        title: 'Dienstleister',
        text: 'Verträge mit allen, die Zugriff auf die Systeme haben oder Backups aufbewahren.',
      },
      disposal: {
        title: 'Löschen und Entsorgen',
        text: 'Wie lange Daten aufbewahrt und wie Disks gelöscht oder zerstört werden.',
      },
    },
    dsvLogs:
      'Wo Artikel 4 DSV eine Protokollierung verlangt, werden die Protokolle der Bearbeitung mindestens ein Jahr lang getrennt vom System aufbewahrt. Das betrifft die Anwendungen; die Aufbewahrungsdauer wird am Log-Server eingestellt.',
    noCompliance:
      'Dieses Kapitel ist weder ein Zertifikat noch eine Rechtsberatung. Es bestätigt nicht, dass eine Norm oder ein Gesetz erfüllt ist.',
  },

  migration: {
    intro: (from) =>
      `Die virtuellen Maschinen ziehen Gruppe für Gruppe von ${from} auf die neuen Server um, nicht alle auf einmal.`,
    vms: 'Virtuelle Maschinen',
    data: 'Daten',
    time: 'Zeit, um alle Daten zu kopieren',
    evenings: 'Zeit für alles',
    eveningsText: (vms, from, to) =>
      `${from === to ? `Etwa ${from}` : `${from} bis ${to}`} Stunden über alle Abende: ${vms === 1 ? 'Die VM wird' : `Jede der ${vms} VMs wird`} ausgeschaltet, kopiert, eingerichtet und geprüft`,
    timeText: (from, to, line) =>
      `insgesamt etwa ${from} bis ${to} Stunden mit einer Leitung von ${line} zu den alten Servern, verteilt auf mehrere Abende; die erste virtuelle Maschine zeigt, wie schnell es wirklich geht`,
    open: 'noch offen',
    stepsTitle: 'So läuft es ab',
    steps: [
      'Alle virtuellen Maschinen werden aufgelistet, mit ihren Abhängigkeiten und dem erlaubten Unterbruch.',
      'Zuerst zieht eine unwichtige Maschine als Test um. Sie zeigt, wie lange die anderen brauchen.',
      'Die anderen folgen Gruppe für Gruppe zu vereinbarten Zeiten. Jede wird ausgeschaltet, kopiert und auf den neuen Servern gestartet.',
      'Jemand, der mit dem System arbeitet, bestätigt, dass es läuft.',
      'Die alte Umgebung bleibt mindestens zwei Wochen ausgeschaltet, aber verfügbar.',
    ],
    downtime:
      'Jede virtuelle Maschine steht still, während sie umzieht. Wie lange, hängt von ihrer Grösse ab; der Test zeigt es.',
    back: 'Bis die alte Umgebung abgebaut ist, gibt es für jede Maschine einen Weg zurück. Was sich inzwischen auf den neuen Servern geändert hat, wäre dann verloren.',
    vsan: 'Die Daten liegen auf VMware vSAN und müssen zuerst auf einen anderen Speicher kopiert werden. Das braucht zusätzlich Platz und Zeit.',
  },

  guests: {
    coresOf: (n) => (n === 1 ? '1 Kern' : `${n} Kerne`),
    diskOf: (size) => `Disk ${size}`,
    otherSize: (list) =>
      `Die Tabelle zeigt, was heute läuft. Eine andere Grösse ist geplant: ${list}.`,
    sinceRead: (change) =>
      `Seit die Änderung **${change}** abgeschlossen ist, wurden die Server nicht gelesen: Die Grössen sind jene der Planung.`,
    plannedName: (name) => `${name} (geplant)`,
    aheadText: (n) =>
      n === 1
        ? 'Eine davon ist erst geplant und auf den Servern noch nicht vorhanden.'
        : `${n} davon sind erst geplant und auf den Servern noch nicht vorhanden.`,
    intro: (count, cores, memory, disk) =>
      `${count === 1 ? 'Eine virtuelle Maschine oder ein Container ist' : `${count} virtuelle Maschinen und Container sind`} erfasst, zusammen mit ${cores} virtuellen Kernen, ${memory} RAM und ${disk} Speicherplatz.`,
    id: 'ID',
    name: 'Name',
    purpose: 'Zweck',
    system: 'Art',
    cores: 'Kerne',
    memory: 'RAM',
    disk: 'Disk',
    storage: 'Speicher',
    movesTitle: 'Von der alten Plattform',
    movesText: (n, cores, memory, disk, here, anew) =>
      `${n === 1 ? 'Eine VM zieht' : `${n} VMs ziehen`} hierher um, mit ${cores} virtuellen Kernen, ${memory} RAM und ${disk} Speicherplatz. Die Summe oben ist ohne sie; die Prüfung der Planung zählt sie mit.${here > 0 ? ` ${here === 1 ? 'Eine davon ist' : `${here} davon sind`} seit dem letzten Lesen schon hier.` : ''}${anew ? ` Nicht umgezogen, sondern neu gebaut: ${anew}.` : ''}`,
    evening: 'Abend',
    state: 'Stand',
    special: 'Daran denken bei diesen',
    eveningOn: (n, day) => `${n} (${day})`,
    moveState: {
      halfway: 'dort ausgeschaltet, läuft hier noch nicht',
      planned: 'geplant',
      moved: 'umgezogen',
      confirmed: 'umgezogen und bestätigt',
      back: 'zurück',
    },
    networkTitle: 'Netzwerk und Betrieb',
    network: 'Netzwerk',
    address: 'IP-Adresse',
    gateway: 'Gateway',
    pool: 'Pool',
    onboot: 'Startet beim Booten',
    ha: 'Hochverfügbarkeit',
    disksTitle: 'Weitere Disks',
    path: 'Ordner im Gast',
    backup: 'In Backups',
    extrasTitle: 'Geräte und geteilte Ordner',
    device: 'Gerät des Hosts',
    files: 'Pfad und Berechtigung',
    folders: 'Geteilte Ordner (Host → Gast)',
    tag: (tag) =>
      `Gäste, die mit den Befehlen dieses Plans angelegt wurden, tragen in Proxmox VE den Tag \`${tag}\`.`,
    foldersNote: (names) =>
      `Geteilte Ordner sind nicht im Backup dieser Gäste und brauchen ein eigenes: ${names}.`,
    unknown: (names) =>
      `Von einem Server übernommen, deshalb ist ein Teil der Angaben nicht erfasst (–): ${names}.`,
  },

  windows: {
    intro:
      'Die virtuellen Maschinen mit Windows Server brauchen Lizenzen von Microsoft. Sie sind nicht Teil der Proxmox-Subscription.',
    vms: 'Virtuelle Maschinen mit Windows Server',
    edition: 'Edition',
    channel: 'Art der Lizenz',
    channels: {
      oem: 'OEM oder ROK, mit den Servern gekauft',
      volume: 'Volumenlizenz',
      subscription: 'Abonnement oder mit Software Assurance',
    },
    licences: 'Core-Lizenzen',
    counted: 'Gezählt als',
    byCore: (servers, cores, sets) =>
      `${servers} × ${cores} Kerne${sets > 1 ? ` × ${sets} (einmal pro zwei virtuelle Maschinen)` : ''}`,
    byVm: (vms, cores) => `${vms} virtuelle Maschinen × ${cores} virtuelle Kerne`,
    activation: 'Aktivierung',
    activations: {
      oem: 'Schlüssel auf dem Aufkleber jedes Servers',
      ad: 'Über Active Directory',
      kms: 'Eigener KMS-Host',
      mak: 'Mehrfachaktivierungsschlüssel (MAK)',
    },
    cals: 'Zugriffslizenzen (CAL)',
    rds: 'Remotedesktop-CALs',
    calTypes: { user: 'pro Benutzer', device: 'pro Gerät' },
    open: 'noch offen',
    moves: (vms) =>
      `Virtuelle Maschinen können auf jeden Server umziehen, eine Lizenz darf den Server aber nur alle 90 Tage wechseln. Deshalb muss jeder Server lizenziert sein${vms === null ? ', für beliebig viele virtuelle Maschinen' : ` für ${vms} virtuelle Maschinen mit Windows Server gleichzeitig`}.`,
    movesByVm:
      'Nach virtueller Maschine gezählt dürfen die Lizenzen mit ihr innerhalb des Clusters umziehen, solange das Abonnement oder die Software Assurance läuft.',
    oem: 'OEM- und ROK-Lizenzen gehören zu dem Server, mit dem sie gekauft wurden, und ziehen nicht auf einen Ersatz um.',
    disclaimer:
      'Diese Zählung hilft beim Planen. Verbindlich sind der Vertrag mit Microsoft und die Bestätigung des Händlers.',
  },

  handover: {
    intro:
      'Dieses Protokoll wird bei der Übergabe der Installation ausgefüllt und unterschrieben. Die Prüfungen sind die des Plans.',
    checksTitle: 'Prüfungen',
    checksHead: ['Prüfung', 'Bestanden', 'Datum', 'Bemerkungen'],
    passed: 'ja',
    failed: 'nein',
    skipped: 'nicht gemacht',
    notYet: 'noch nicht gemacht',
    messagesTo: (who) => `Meldungen über Ausfälle gehen an: ${who}.`,
    over: (server) => `über ${server}`,
    untested:
      'Nicht getestet, denn jedes davon endet in einem Ausfall: Die Planung hat dort nichts, was übernimmt.',
    openTitle: 'Offene Punkte',
    noOpen: 'Der Plan hat keine offenen Warnungen und keine akzeptierten Risiken.',
    openHead: ['Offener Punkt', 'Stand', 'Wer', 'Bis wann'],
    kinds: {
      change: 'offen',
      broken: 'offen',
      own: 'offen',
      missing: 'offen',
      nobody: 'offen',
      test: 'offen',
      warning: 'offen',
      accepted: 'akzeptiertes Risiko',
      step: 'noch zu tun',
      unchecked: 'noch nicht geprüft',
    },
    changeLeft: (name, day, n, steps) =>
      `Die Änderung „${name}“ wurde am ${day} abgebrochen; ${n === 0 ? 'eine Ceph-Disk ist noch draussen' : `${n === 1 ? '1 Schritt davon ist' : `${n} Schritte davon sind`} auf den Servern noch gemacht`}${steps ? `: ${steps}` : ''}`,
    router: 'Noch niemand hat gesagt, was ins Internet und von einem Netz ins andere führt',
    changeUndone: (name, day, steps) =>
      `Die Änderung „${name}“ wurde am ${day} ohne diese Schritte abgeschlossen: ${steps}`,
    testSkipped: (title) => `Test nicht gemacht: ${title}`,
    took: (minutes) => `wiederhergestellt in ${minutes === 1 ? '1 Minute' : `${minutes} Minuten`}`,
    testFailed: (title) => `Test nicht bestanden: ${title}`,
    elsewhere: (tips, open) =>
      `Nicht in dieser Liste: ${[tips > 0 && (tips === 1 ? '1 Empfehlung' : `${tips} Empfehlungen`), open > 0 && (open === 1 ? '1 Punkt, den niemand bestätigt hat' : `${open} Punkte, die niemand bestätigt hat`)].filter(Boolean).join(' und ')}. Die vollständige Dokumentation nennt sie.`,
    leaves: (host) =>
      `Der neue Server ist da, und ${host}, den er ersetzt, muss den Cluster noch verlassen`,
    oldFile:
      'Die Rettungsdatei ist von vor der letzten Änderung an der Planung: Es braucht eine neue',
    away: {
      sheet: 'das Notfallblatt auf Papier',
      file: 'die Rettungsdatei',
      notes: 'die Passwörter und Notizen',
      key: 'der Schlüssel der Backups',
    },
    self: 'StrataProx selbst hat noch kein Backup auf einem anderen Computer: Ohne eines gehen seine Projekte mit ihm verloren.',
    rehearsal:
      'Noch niemand hat geübt, wie die Gäste nach einem Verlust aus ihren Backups zurückkommen.',
    notAway: (what) =>
      `Noch nicht bestätigt, dass es ausserhalb des Clusters aufbewahrt ist: ${what}.`,
    neverDone: (what) => `Diese Routine hat noch niemand gemacht: ${what}.`,
    signedBefore: (day) =>
      `Am ${day} wurde ein Protokoll unterschrieben. Dies ist nicht jenes: Es sagt, wie es heute ist, und niemand hat es unterschrieben.`,
    ownPoints: 'Weitere offene Punkte, wer sie erledigt und bis wann:',
    ownHead: ['Punkt', 'Wer', 'Bis wann'],
    saidAbove: (n) =>
      `${n === 1 ? '1 Warnung der Prüfung der Planung ist' : `${n} Warnungen der Prüfung der Planung sind`} nicht nochmals aufgeführt: Das Lesen fand dasselbe, und es steht oben mit den Namen.`,
    givenTitle: 'Übergeben',
    givenHead: ['Was', 'Erhalten'],
    given: {
      sheet: 'Notfallblatt auf Papier und Rettungsdatei, beide ausserhalb des Clusters aufbewahrt',
      docs: 'Dokumentation: technisches Konzept und vollständiger Plan',
      project: 'Projektdatei und Konfigurationsdateien',
      projectOnly: 'Projektdatei',
      passwordsRoot: 'Passwörter der Server (root)',
      passwords: 'Passwörter der Server (root) und ihrer Fernwartung',
      accounts: 'Administratorkonten mit zweitem Faktor',
      accountsPlain: 'Administratorkonten (ein zweiter Faktor ist nicht bestätigt)',
      accountsNo: 'Administratorkonten (nicht alle mit zweitem Faktor)',
      backupKey: 'Schlüssel der verschlüsselten Backups, ausserhalb der Installation aufbewahrt',
      licences: 'Subscription-Schlüssel und ihre Ablaufdaten',
      windows: 'Nachweis der Windows-Server-Lizenzen und CALs, mit ihren Schlüsseln',
      routines:
        'Routinen für den Betrieb (Updates, Kontrollen, Tests der Wiederherstellung) erklärt',
      routinesOnly: 'Routinen für den Betrieb (Updates, Kontrollen) erklärt',
      contacts: 'Ansprechpersonen für Support und Notfälle',
    },
    signTitle: 'Unterschriften',
    signHead: ['', 'Name', 'Datum', 'Unterschrift'],
    customer: 'Auftraggeber',
    contractor: 'Auftragnehmer',
  },

  addressesHead: ['IP-Adresse', 'Gerät', 'Port', 'Netz', 'VLAN', 'Subnetz'],
  suggested: (address) => `${address} (Vorschlag)`,
  risksIntro: 'Diese Punkte weichen von bewährter Praxis ab und wurden bewusst akzeptiert.',
  noReview: 'Alle Prüfungen bestanden.',
  costsHead: ['Produkt', 'Stufe', 'Menge', 'Pro Jahr'],
  costsTotal: 'Summe',
  costsOffer: (sum) =>
    `Das sind Listenpreise. Nach den Preisen auf der Bestellliste sind es ${sum} pro Jahr.`,
  costsNote: (date) =>
    `Listenpreise ohne Mehrwertsteuer, Stand ${date}. Hardware, Installation und weitere Software sind nicht enthalten.`,
  perCpu: (cpus) => `${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'}`,
  perServer: (servers) => `${servers} Server`,
  seeNetwork: 'Siehe die Kapitel Switch-Ports und Netzwerk.',
  seeGuide: 'Siehe das Kapitel QDevice-Anleitung.',
  filesLeftOut: 'Der Inhalt von Dateien und Skripten ist in diesem Dokument weggelassen.',
};
