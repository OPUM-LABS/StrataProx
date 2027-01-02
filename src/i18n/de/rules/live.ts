// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { live as en } from '../../en/rules/live.ts';
import type { Translation } from '../../types.ts';

const guests = (n: number) => (n === 1 ? '1 Gast' : `${n} Gäste`);

export const live: Translation<typeof en> = {
  off: 'aus',
  'live.guest-backup': {
    label: 'Jeder Gast ist in einem Backup-Job',
    title: (n) => `${guests(n)} ohne Backup-Job`,
    detail:
      'Kein aktiver Backup-Job von Proxmox VE schliesst sie ein. Wird einer gelöscht, verschlüsselt oder beschädigt, holt ihn nur ein von Hand gemachtes Backup zurück, falls es eines gibt. In einen Job aufnehmen oder akzeptieren, falls sie entbehrlich sind.',
  },
  'live.guest-disks': {
    label: 'Backups enthalten alle Disks',
    title: (n) => `Backups ohne alle Disks: ${guests(n)}`,
    detail:
      'Die hier genannten Disks sind nicht im Backup: Bei einer VM ist die Backup-Option der Disk aus, und zusätzliche Mount Points eines Containers fehlen, solange sie dort nicht eingeschaltet ist. Einschalten oder akzeptieren, falls die Daten anderswo liegen.',
  },
  'live.backup-copy': {
    label: 'Backups kopieren nicht zuerst ganze Container',
    title: (n) => `Backup kopiert zuerst alles: ${guests(n)}`,
    detail:
      'Diese Container liegen auf einem Storage ohne Container-Snapshots, etwa einem Verzeichnis, einer Freigabe oder normalem LVM. Jedes Backup kopiert darum zuerst den ganzen Container nach /var/tmp auf dem Server (falls kein anderer Ordner eingestellt ist). Das braucht Zeit und Platz und nutzt die SSDs ab. Die Container auf ZFS, LVM-thin oder Ceph verschieben oder in einen eigenen Backup-Job mit dem Modus „Stop“ aufnehmen: Er macht keine Kopie, aber sie sind während ihres Backups aus.',
  },
  'live.folder-optional': {
    label: 'Container starten nicht ohne ihre Ordner',
    title: (n) => `Start auch ohne die eingebundenen Ordner: ${guests(n)}`,
    detail:
      'Diese Ordner des Servers sind mit der Option „optional“ eingebunden. Fehlt einer beim Start, etwa weil ein Pool oder eine Freigabe nicht eingehängt ist, startet der Container trotzdem und schreibt auf die eigene Disk. Die Daten liegen dann an zwei Orten, und die Disk kann volllaufen. „optional“ aus der Zeile in der Konfiguration des Containers entfernen, damit er stattdessen aus bleibt.',
  },
  'live.folder-pool': {
    label: 'Kein Container sieht einen ganzen ZFS-Pool',
    title: (n) => `Ganzer ZFS-Pool eingebunden: ${guests(n)}`,
    detail:
      'Ein Fehler oder Einbruch im Container erreicht alles auf dem Pool, was sein Benutzer lesen oder ändern darf, auch die Daten anderer Gäste. Nur die Ordner einbinden, die er braucht.',
  },
  'live.folder-backup': {
    label: 'Keine Daten ausserhalb der Backups von Proxmox VE',
    title: 'Daten ohne bekanntes Backup',
    folder: 'in einen Container eingebundener Ordner',
    poolWorn: (disks) =>
      `ZFS-Pool, der in Proxmox VE kein Speicher ist, auf Disks, die ausfallen oder fast abgenutzt sind (${disks}): Sichere diese Daten zuerst`,
    pool: 'ZFS-Pool, der kein Speicher in Proxmox VE ist',
    detail:
      'Die Backup-Jobs lassen sie aus. Eine Kopie auf einem anderen Server schützt vor dessen Ausfall, aber eine gelöschte oder verschlüsselte Datei ist auch dort weg, sofern keine älteren Snapshots aufbewahrt werden. Separat sichern: „zfs list -r“ mit dem Namen des Pools nennt, was darin ist, und „rsync -a“ kopiert einen Ordner auf einen anderen Server oder ein NAS. Geschieht das schon, akzeptieren.',
  },
  'live.raid': {
    label: 'ZFS und Ceph bekommen jede Disk einzeln',
    title: (n) =>
      n === 1
        ? 'Ein RAID-Controller steht zwischen den Disks und ZFS oder Ceph'
        : `Auf ${n} Servern stehen RAID-Controller zwischen den Disks und ZFS oder Ceph`,
    detail:
      'Diese Disks sind Verbünde, die ein RAID-Controller aus echten Disks gemacht hat. ZFS und Ceph brauchen jede Disk einzeln: Sonst sehen sie nicht, wenn eine ausfällt, und können ihre Fehler nicht reparieren. Stell den Controller im Setup des Servers in den HBA-Modus um (F2, F9 oder Ctrl+R beim Start; auch IT-Modus, JBOD oder Non-RAID genannt). Das löscht diese Disks. Lies den Server danach noch einmal. Hat der Controller keinen solchen Modus, braucht es eine andere Karte.',
  },
  'live.raidz1-large': {
    label: 'ZFS-Pools mit grossen Disks überstehen einen zweiten Ausfall',
    title: 'RAIDZ1 mit sehr grossen Disks',
    detail:
      'Eine Disk darf ausfallen. Eine neue dieser Grösse ist erst nach einem Tag oder mehr gefüllt, und alle anderen werden dafür von vorne bis hinten gelesen. Fällt in dieser Zeit eine zweite aus, ist der ganze Pool verloren. Halt eine Kopie auf einem anderen Server und eine Ersatzdisk bereit; RAIDZ2 ist die bessere Wahl, wenn du den Pool neu anlegst. Ein bestehender Pool lässt sich nicht umstellen.',
  },
  'live.backup-server': {
    label: 'Der Backup-Server ist keiner der Gäste',
    title: 'Der Backup-Server läuft im Cluster, den er sichert',
    maybe: 'Läuft der Backup-Server im Cluster, den er sichert?',
    is: (name) => `Es ist der Gast ${name}.`,
    mayBe: (name) => `Der Name von ${name} deutet darauf hin.`,
    detail:
      'Gehen der Cluster oder sein Speicher verloren, können die Backups ebenfalls weg sein, und ohne den Backup-Server lässt sich nichts wiederherstellen. Auf separater Hardware betreiben oder die Backups auf einen zweiten an einem anderen Ort kopieren. Wo er läuft, lässt sich im Schritt Backup eintragen.',
    itself:
      'Ein Backup-Job schliesst ihn ein: Er sichert sich selbst, was bei seinem Verlust nichts nützt.',
  },
  'live.old-copy': {
    label: 'Keine alten Kopien laufender Gäste',
    title: (n) => `Vermutlich alte Kopien: ${guests(n)}`,
    note: (id, starts) => `wie ${id}${starts ? ', startet von selbst' : ''}`,
    detail:
      'Sie sind aus, haben aber denselben Namen oder dieselbe IP-Adresse wie ein laufender Gast. Laufen beide, stören sie sich im Netzwerk, und mit geteilten Ordnern schreiben beide in dieselben Dateien. „Beim Booten starten“ bei ihnen ausschalten und sie löschen, sobald sie entbehrlich sind.',
  },
  'live.snapshots': {
    label: 'Keine vergessenen Snapshots',
    title: (n) => `Alte Snapshots: ${guests(n)}`,
    detail:
      'Hier gibt es Snapshots, die älter als 30 Tage sind. Ein Snapshot ist kein Backup: Er liegt auf demselben Storage, wächst mit jeder Änderung und kann ihn füllen oder den Gast bremsen. Nicht mehr benötigte löschen.',
  },
  'live.corosync-link': {
    label: 'Beide Corosync-Links sind auf den Servern eingerichtet',
    title: 'Corosync hat nur einen Link',
    detail:
      'Fällt dieses Netz aus oder ist es überlastet, verlieren sich die Server: Am Cluster lässt sich nichts mehr ändern, und mit HA starten die Server neu. Einen zweiten Link in einem anderen Netz ergänzen, am besten mit eigenen Ports und Switches.',
  },
  'live.single-port': {
    label: 'Die Server haben mehr als einen Netzwerkweg',
    title: (n) => `Alle Netze auf einem Port (${n === 1 ? '1 Server' : `${n} Server`})`,
    detail:
      'Management, Cluster und Gäste teilen sich einen Port. Fallen der Port, sein Kabel oder der Switch aus, ist der Server samt Gästen abgeschnitten; viel Verkehr stört auch Corosync. Einen zweiten Port bündeln oder wenigstens Corosync einen eigenen geben.',
  },
  'live.ram': {
    label: 'Die laufenden Gäste passen in den RAM',
    used: (used, has) => `${used} von ${has} GB`,
    title: (n) => `Wenig RAM frei auf ${n === 1 ? '1 Server' : `${n} Servern`}`,
    detail:
      'Die Liste zeigt, wie viel RAM die laufenden Gäste nutzen dürfen. Auch Proxmox VE und der ZFS-Cache brauchen etwas. Geht der RAM aus, beendet der Server einen Gast. Gästen weniger geben oder einen auf einen anderen Server verschieben.',
  },
  'live.killed': {
    label: 'Kein Prozess wurde wegen Speichermangel beendet',
    title: (n) =>
      n === 0
        ? 'Prozesse wurden beendet, weil der Speicher voll war'
        : `Speicher voll, Prozesse beendet: ${guests(n)}`,
    times: (n) => (n === 1 ? '1 Prozess seit seinem Start' : `${n} Prozesse seit seinem Start`),
    last: (process, time) => `zuletzt ${process} am ${time}`,
    inside: 'an einer Grenze in ihm, etwa der eines Docker-Containers',
    elsewhere: (n) =>
      `${n === 1 ? '1 Prozess' : `${n} Prozesse`} auf dem Server selbst oder in Gästen, die seither neu gestartet wurden`,
    detail:
      'Geht der Speicher aus, beendet Linux sofort einen Prozess, oft einen Dienst, der dann einfach weg ist. In einem Container ist es seine eigene Grenze: Gib ihm mehr RAM oder suche, was ihn füllt. Auf dem Server selbst waren RAM und Swap voll: Gib Gästen weniger oder verschiebe einen. Die Zahl eines Containers beginnt nach seinem Neustart wieder bei null, die eines Servers nach dem des Servers.',
  },
  'live.swap': {
    label: 'Der Swap der Server hat Platz',
    title: (n) => `Swap fast voll auf ${n === 1 ? '1 Server' : `${n} Servern`}`,
    wasTitle: (n) => `Swap war fast voll auf ${n === 1 ? '1 Server' : `${n} Servern`}`,
    mixedTitle: (n) => `Swap ist oder war fast voll auf ${n} Servern`,
    was: (percent, time) => `${percent} % voll am ${time}`,
    now: (used, total) => `${used} von ${total} GB beim Lesen`,
    used: (used, total) => `${used} von ${total} GB`,
    by: (name, used) => `${name} ${used} GB`,
    detail:
      'Die Liste zeigt, wer am meisten davon nutzt; Container und VMs teilen sich den Swap ihres Servers. Solange RAM frei ist, kostet das nur Tempo. Wird auch der RAM knapp, beendet Linux Prozesse, auch in Gästen, die nichts dafür können. Ein Container bleibt mit Swap 0 auf seiner Seite davon weg, sofern er genug RAM hat. Was einmal im Swap liegt, bleibt dort, bis es wieder gebraucht wird; ein voller Swap kann also auch von einer früheren Spitze kommen. Die Zeiten stammen aus dem, was Proxmox VE in den letzten 30 Tagen aufgezeichnet hat: Sieh in seinem Protokoll und seinen Diagrammen nach, was dann lief.',
    eager: (good) =>
      `Diese Server lagern ausserdem früh aus: Linux schafft so Platz für zwischengespeicherte Dateien. Proxmox empfiehlt für Server eine Swappiness von ${good}: \`sysctl -w vm.swappiness=${good}\`; mit der Zeile \`vm.swappiness = ${good}\` in \`/etc/sysctl.d/99-swappiness.conf\` bleibt es nach einem Neustart so.`,
  },
  'live.nic-names': {
    label: 'Die Netzwerkkarten haben feste Namen',
    title: (n) =>
      `Die Namen der Netzwerkkarten können sich auf ${n === 1 ? '1 Server' : `${n} Servern`} ändern`,
    detail:
      'Solche Namen kommen vom Platz der Karte im Server. Nach einem Update des Kernels oder mit einer neuen Karte in einem anderen Slot können sie anders sein, und dann hat der Server kein Netz. Proxmox VE 9 bindet Namen wie nic0 an die Karte selbst.',
  },
  'live.swap-limits': {
    label: 'Die Container können den Swap nicht füllen',
    title: (n) =>
      `Die Container dürfen mehr Swap nutzen, als da ist: ${n === 1 ? '1 Server' : `${n} Server`}`,
    limits: (limits, total) => `Grenzen von ${limits} GB, Swap von ${total} GB`,
    noLimit: (total) => `einer hat keine Grenze, Swap von ${total} GB`,
    detail:
      'Der Swap eines Containers ist kein eigener Speicher, sondern ein Anteil am Swap des Servers. Zusammen sind die Grenzen der laufenden Container grösser als dieser, und auch VMs und der Server brauchen etwas. Senke den Swap der Container, die am meisten nutzen, oder setz ihn bei denen mit genug RAM auf 0.',
  },
  'live.swap-zfs': {
    label: 'Der Swap liegt nicht auf ZFS',
    title: (n) => `Swap auf ZFS: ${n === 1 ? '1 Server' : `${n} Server`}`,
    detail:
      'ZFS braucht zum Schreiben selbst Speicher. Wird der Speicher knapp und liegt der Swap auf einem ZFS-Volume, kann der Server blockieren. Proxmox rät davon ab. Besser ist eine eigene Partition auf einer Disk, oder kein Swap und genug RAM.',
  },
  'live.ssd-wear': {
    label: 'Die Disks sind gesund',
    title: (n) => `Abgenutzt oder mit Problem: ${n === 1 ? '1 Disk' : `${n} Disks`}`,
    failing: 'meldet ein Problem',
    used: (percent) => `${percent} % der Lebensdauer verbraucht`,
    errors: (n) => `${n} Lesefehler`,
    pending: (n) => (n === 1 ? '1 Sektor nicht lesbar' : `${n} Sektoren nicht lesbar`),
    moved: (n) => (n === 1 ? '1 defekter Sektor ersetzt' : `${n} defekte Sektoren ersetzt`),
    spinsDetail:
      'Eine Festplatte mit immer mehr defekten Sektoren fällt oft bald aus. Halte eine gleich grosse bereit.',
    errorsDetail:
      'Eine SSD mit Lesefehlern konnte gespeicherte Daten nicht zurückgeben. Prüf die Backups, aktualisier ihre Firmware und ersetz sie, wenn die Zahl steigt.',
    writers: (list) => `am meisten schreibt: ${list}`,
    left: (years, gbPerDay) =>
      `noch etwa ${years} ${years === '1' ? 'Jahr' : 'Jahre'}${gbPerDay ? ` mit ${gbPerDay} GB pro Tag wie zurzeit` : ', wenn es so weitergeht'}`,
    detail:
      'Bestell rechtzeitig Ersatz, und ersetz die Disks eines Spiegels eine nach der anderen. StrataProx zeigt unter Speicher bei jeder SSD, wie viel geschrieben wird und, wo es gelesen wurde, wer am meisten schreibt.',
  },
  'live.services': {
    label: 'Kein Dienst schlägt dauernd fehl',
    title: (n) =>
      n === 1 ? '1 Dienst schlägt dauernd fehl' : `${n} Dienste schlagen dauernd fehl`,
    failed: 'fehlgeschlagen',
    driver: (ups) => `Treiber der USV „${ups}“`,
    restarts: (n) => `${n === 1 ? 'einmal' : `${n}-mal`} neu gestartet`,
    detail:
      'Was ein solcher Dienst tun soll, geschieht nicht, oft ohne dass es jemand merkt. Startet einer immer wieder neu, füllt er auch das Log und nutzt die SSD ab. `systemctl status <Name>` und `journalctl -u <Name> -n 30` auf dem Server nennen den Grund. Was nicht gebraucht wird, mit `systemctl disable --now <Name>` abschalten; `systemctl reset-failed` löscht alte Fehler. Danach die Server neu lesen.',
  },
  'live.ups': {
    label: 'Die Server hören auf ihre USV',
    title: (n) => `USV-Problem auf ${n === 1 ? '1 Server' : `${n} Servern`}`,
    unwatched: (ups) =>
      `${ups} ist per USB angeschlossen, aber weder NUT noch apcupsd überwacht sie`,
    off: (ups) =>
      `NUT ist für ${ups} eingerichtet, aber der Dienst, der den Server herunterfährt, ist aus`,
    silent: (ups) => `wartet auf ${ups}, bekommt aber keine Antwort`,
    battery: (ups) => `${ups} verlangt eine neue Batterie`,
    batteryDetail:
      'Mit einer alten Batterie kann die USV ausgehen, bevor die Server heruntergefahren sind. Die Batterie ersetzen und danach das Herunterfahren testen.',
    detail:
      'Bei einem langen Stromausfall läuft ein solcher Server, bis die Batterie leer ist, und geht dann hart aus, mit allen Gästen. `upsc <Name>` zeigt, was NUT von einer USV weiss; „OL“ heisst, dass sie funktioniert und Netzstrom hat. Nach der Reparatur das Herunterfahren testen. Akzeptieren, falls eine VM oder ein anderes Programm die USV überwacht oder sie nicht mehr in Gebrauch ist.',
  },
  'live.ups-others': {
    label: 'Alle Server kennen die USV',
    title: (n) => (n === 1 ? '1 Server kennt keine USV' : `${n} Server kennen keine USV`),
    detail: (some) =>
      `Eine USV gibt es auf ${some}, aber auf diesen Servern ist keine eingerichtet. Hängen sie an derselben, gehen sie hart aus, sobald die Batterie leer ist: NUT auch dort installieren und den Server mit der USV abfragen lassen. Akzeptieren, falls sie keine USV haben.`,
  },
  'live.pve-eol': {
    label: 'Proxmox VE wird noch unterstützt',
    title: (n) =>
      n === 1
        ? '1 Server läuft mit Proxmox VE 8, das nicht mehr unterstützt wird'
        : `${n} Server laufen mit Proxmox VE 8, das nicht mehr unterstützt wird`,
    detail:
      'Proxmox VE 8 bekommt seit August 2026 keine Updates mehr, auch keine Sicherheitskorrekturen. Auf Proxmox VE 9 aktualisieren: zuerst auf das neueste 8.4, dann nach der Upgrade-Anleitung, mit `pve8to9 --full` auf jedem Server.',
  },
  'live.unknown-disks': {
    label: 'Jede Disk in Gebrauch hat einen bekannten Zweck',
    title: (n) =>
      n === 1 ? 'Niemand weiss, was auf 1 Disk liegt' : `Niemand weiss, was auf ${n} Disks liegt`,
    detail:
      'Die Server sagen, dass diese Disks in Gebrauch sind, aber nicht wofür. Was darauf liegt, gibt es vielleicht nur einmal, und beim Reparieren oder Ersetzen eines Servers ist es schnell gelöscht. Schau auf dem Server mit `lsblk -f` nach, für Ceph mit `ceph-volume lvm list`. Mach jene frei, die niemand braucht; für die anderen akzeptier das hier mit einer Notiz, wofür sie sind.',
    one: (host) => `Eine Ceph-Disk von ${host}`,
    otherCeph: (disks) =>
      `trägt etwas von einem anderen Ceph; es ist eine von diesen: ${disks}. „ceph device ls-by-host“ mit seinem Namen, auf einem beliebigen Server, listet die auf, die dieses Ceph benutzt: Die dort fehlt, ist es`,
    holds: (what) => `von nichts benutzt, was dieser Cluster kennt; darauf liegt ${what}`,
    systems: {
      ntfs: 'eine Windows-Disk (NTFS)',
      zfs_member: 'ein Teil eines ZFS-Pools',
      LVM2_member: 'eine Volume Group (LVM)',
      ceph_bluestore: 'eine Disk eines Ceph',
      linux_raid_member: 'ein Teil eines Linux-RAID',
      crypto_LUKS: 'eine verschlüsselte Disk (LUKS)',
      VMFS_volume_member: 'ein Datenspeicher von VMware (VMFS)',
    },
    unknown: 'in Gebrauch, wofür wurde nicht gelesen',
  },
  'live.versions': {
    label: 'Alle Server haben dieselbe Version',
    title: 'Die Server haben verschiedene Versionen',
    detail:
      'Während eines Updates ist das in Ordnung, aber nicht auf Dauer: Einen Gast auf eine ältere Version zu verschieben kann scheitern. Alle Server auf denselben Stand bringen.',
  },
  'live.ceph-copies': {
    label: 'Ceph hält genug Kopien',
    titleSingle: 'Ein Ceph-Pool hält nur eine Kopie',
    detailSingle:
      'Fällt eine Disk aus, sind ihre Daten verloren und die Gäste mit ihnen. Erhöhe den Pool auf drei Kopien: Ceph schreibt die weiteren im laufenden Betrieb, wenn der Platz reicht (Rechenzentrum → Ceph → Pools).',
    titleMin: 'Ein Ceph-Pool schreibt auch mit nur einer Kopie weiter',
    detailMin:
      'Mit min_size 1 nimmt Ceph Schreibzugriffe noch an, wenn nur eine Kopie übrig ist. Fällt auch diese Disk aus, sind die neusten Daten weg. Setz min_size auf 2.',
  },
  'live.ceph-monitors': {
    label: 'Ceph hat drei Monitore',
    title: (n) => `Ceph hat nur ${n === 1 ? 'einen Monitor' : `${n} Monitore`}`,
    detail: (n) =>
      n === 1
        ? 'Ist sein Server aus, steht ganz Ceph still, egal was die Disks tun. Erstelle Monitore auf zwei weiteren Servern: pveceph mon create.'
        : 'Für eine Mehrheit braucht es beide, der Ausfall eines einzigen stoppt also ganz Ceph. Erstelle einen auf einem dritten Server: pveceph mon create.',
  },
  'live.replication': {
    label: 'Gäste unter HA werden auf einen anderen Server kopiert',
    title: (n) =>
      n === 1
        ? '1 Gast unter HA wird nicht repliziert'
        : `${n} Gäste unter HA werden nicht repliziert`,
    detail:
      'Seine Disks liegen nur auf dem Server, auf dem er läuft. Fällt der aus, kann HA anderswo nichts starten. Erstelle einen Replikationsjob für ihn (beim Gast → Replication).',
  },
  'live.ceph-health': {
    label: 'Ceph ist gesund',
    title: (status) => `Ceph meldet ${status}`,
    detail:
      'Ceph war beim Lesen der Server nicht gesund. `ceph health detail` auf einem Server nennt den Grund.',
  },
  'live.agent': {
    label: 'VMs nutzen den Guest Agent',
    title: (n) => `Guest Agent aus: ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'Mit dem Agent erfassen Backups die Dateisysteme in sauberem Zustand, die VM fährt richtig herunter, und Proxmox VE zeigt ihre Adressen. In der VM installieren und in ihren Optionen einschalten.',
  },
  'live.agent-silent': {
    label: 'Die Guest Agents antworten',
    title: (n) => `Guest Agent antwortet nicht: ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'Der Agent ist in Proxmox VE eingeschaltet, gab aber keine Antwort, während die VM lief. Backups frieren ihre Dateisysteme deshalb nicht ein, und das Herunterfahren kann länger dauern. Installiere ihn in der VM: `apt install qemu-guest-agent` auf Debian, Ubuntu und Proxmox Backup Server, `virtio-win-guest-tools.exe` auf Windows. Antwortet er dann noch nicht, fahre die VM ganz herunter und starte sie wieder. Brauchst du den Agent nicht, schalte die Option aus.',
  },
  'live.guest-eol': {
    label: 'Die Systeme in den Gästen bekommen Sicherheitsupdates',
    title: (n) => `Keine kostenlosen Sicherheitsupdates mehr: ${guests(n)}`,
    detail:
      'Die Hersteller dieser Systeme liefern keine kostenlosen Sicherheitsupdates mehr, neue Lücken bleiben also offen. Bring sie auf eine aktuelle Version, am besten als neuen Gast neben dem alten, und probiere es zuerst an einer Kopie. Akzeptiere das, wenn du für längere Unterstützung bezahlst, etwa mit Ubuntu Pro. Geprüft werden nur Gäste, die beim letzten Lesen liefen, und VMs nur mit Guest Agent.',
  },
  'live.firewall-together': {
    label: 'Die beiden Firewalls laufen auf verschiedenen Servern',
    title: (host) => `Beide Firewalls laufen auf ${host}`,
    detail:
      'Fällt dieser Server aus, sind beide weg, und mit ihnen das Internet und der Weg zwischen den Netzen. Verschiebe eine auf einen anderen Server und lass eine HA-Regel sie getrennt halten (Rechenzentrum → HA → Affinitätsregeln).',
    detailAlone:
      'Mit einem Server hilft die zweite Firewall nicht, wenn er ausfällt: Dann sind beide weg. Ein kleines eigenes Gerät neben dem Server hilft.',
  },
  'live.firewall-start': {
    label: 'Die Firewall startet mit ihrem Server',
    title: 'Die Firewall bleibt nach einem Neustart aus',
    detail:
      '„Beim Booten starten“ ist bei ihr aus, und HA überwacht sie nicht. Nach einem Stromausfall gibt es kein Internet und keinen Weg zwischen den Netzen, bis jemand sie von Hand startet. Schalte es ein, mit Startreihenfolge 1, damit sie vor den anderen Gästen kommt.',
  },
  'live.autostart': {
    label: 'Laufende Gäste starten mit dem Server',
    title: (n) => `Nach einem Neustart aus: ${guests(n)}`,
    detail:
      'Jetzt laufen sie, aber „Beim Booten starten“ ist aus, und HA überwacht sie nicht. Nach einem Stromausfall muss sie jemand von Hand starten.',
  },
  'live.cpu-type': {
    label: 'VMs haben einen aktuellen CPU-Typ',
    title: (n) => `Sehr alter CPU-Typ: ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'Die VM sieht so eine CPU ohne neuere Befehle wie AES: Verschlüsselung ist langsam, und manche aktuellen Systeme starten nicht. x86-64-v2-AES läuft auf fast jedem Server; es gilt, sobald die VM gestoppt und wieder gestartet wurde.',
  },
};
