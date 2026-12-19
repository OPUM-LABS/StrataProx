import type { live as en } from '../../en/rules/live.ts';
import type { Translation } from '../../types.ts';

const guests = (n: number) => (n === 1 ? '1 Gast' : `${n} Gäste`);

export const live: Translation<typeof en> = {
  names: (names, more) => `${names}${more > 0 ? ` und ${more} weitere` : ''}.`,
  off: 'aus',
  'live.guest-backup': {
    label: 'Jeder Gast ist in einem Backup-Job',
    title: (n) => `${guests(n)} ohne Backup-Job`,
    detail:
      'Kein aktiver Backup-Job von Proxmox VE schliesst sie ein. Wird einer gelöscht, verschlüsselt oder beschädigt, ist er weg. In einen Job aufnehmen oder akzeptieren, falls sie entbehrlich sind.',
  },
  'live.guest-disks': {
    label: 'Backups enthalten alle Disks',
    title: (n) => `Backups ohne alle Disks: ${guests(n)}`,
    detail:
      'Die Disks in Klammern sind nicht im Backup: Bei einer VM ist die Backup-Option der Disk aus, und zusätzliche Mount Points eines Containers fehlen, solange sie dort nicht eingeschaltet ist. Einschalten oder akzeptieren, falls die Daten anderswo liegen.',
  },
  'live.snapshots': {
    label: 'Keine vergessenen Snapshots',
    title: (n) => `Alte Snapshots: ${guests(n)}`,
    detail:
      'Hier gibt es Snapshots, die älter als 30 Tage sind. Ein Snapshot ist kein Backup: Er liegt auf demselben Storage, wächst mit jeder Änderung und kann ihn füllen oder den Gast bremsen. Nicht mehr benötigte löschen.',
  },
  'live.corosync-link': {
    label: 'Corosync hat einen zweiten Link',
    title: 'Corosync hat nur einen Link',
    detail:
      'Fällt dieses Netz aus oder ist es überlastet, verlieren sich die Server: Am Cluster lässt sich nichts mehr ändern, und mit HA starten die Server neu. Einen zweiten Link in einem anderen Netz ergänzen, am besten mit eigenen Ports und Switches.',
  },
  'live.single-port': {
    label: 'Die Server haben mehr als einen Netzwerkweg',
    title: (n) => `Alle Netze auf einem Port (${n === 1 ? '1 Server' : `${n} Server`})`,
    detail: (ports) =>
      `${ports}. Management, Cluster und Gäste teilen sich diesen Port. Fallen der Port, sein Kabel oder der Switch aus, ist der Server samt Gästen abgeschnitten; viel Verkehr stört auch Corosync. Einen zweiten Port bündeln oder wenigstens Corosync einen eigenen geben.`,
  },
  'live.ram': {
    label: 'Die laufenden Gäste passen in den RAM',
    server: (host, used, has) => `${host}: ${used} von ${has} GB`,
    title: (n) => `Wenig RAM frei auf ${n === 1 ? '1 Server' : `${n} Servern`}`,
    detail: (list) =>
      `${list}. So viel dürfen die laufenden Gäste nutzen; auch Proxmox VE und der ZFS-Cache brauchen etwas. Geht der RAM aus, beendet der Server einen Gast. Gästen weniger geben oder einen auf einen anderen Server verschieben.`,
  },
  'live.versions': {
    label: 'Alle Server haben dieselbe Version',
    title: 'Die Server haben verschiedene Versionen',
    detail: (list) =>
      `${list}. Während eines Updates ist das in Ordnung, aber nicht auf Dauer: Einen Gast auf eine ältere Version zu verschieben kann scheitern. Alle Server auf denselben Stand bringen.`,
  },
  'live.ceph-health': {
    label: 'Ceph ist gesund',
    title: (status) => `Ceph meldet ${status}`,
    detail:
      'Ceph war beim Einlesen der Server nicht gesund. `ceph health detail` auf einem Server nennt den Grund.',
  },
  'live.agent': {
    label: 'VMs nutzen den Guest Agent',
    title: (n) => `Guest Agent aus: ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'Mit dem Agent erfassen Backups die Dateisysteme in sauberem Zustand, die VM fährt richtig herunter, und Proxmox VE zeigt ihre Adressen. In der VM installieren und in ihren Optionen einschalten.',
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
