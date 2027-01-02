// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { leave as en } from '../en/leave.ts';

export const leave: Translation<typeof en> = {
  button: 'In einen anderen Cluster verschieben',
  title: (guest) => `${guest} in einen anderen Cluster umziehen`,
  back: (guest) => `Zurück zu ${guest}`,
  paper: 'Beide Cluster sind erst geplant',
  paperText: 'Es gibt noch nichts zu kopieren: Die VM kommt einfach in die andere Planung.',
  paperGo: (name) => `In ${name} übernehmen`,
  trust:
    'Es wird kopiert. Das Alte bleibt ausgeschaltet hier, bis du es selbst löschst: Zurück geht es also immer.',
  none: 'Dieser Kunde hat noch keinen anderen Cluster.',
  gone: (name) =>
    `Das Projekt ${name} gibt es nicht mehr, oder du darfst es nicht sehen. Wähl einen anderen Cluster.`,
  on: (name, step, of) => `Zieht um nach ${name}: Schritt ${step} von ${of}`,
  goOn: 'Weiter',
  cancel: 'Doch nicht verschieben',
  where: 'Wohin',
  to: 'Cluster',
  way: 'Wie',
  ways: { direct: 'Von Server zu Server', backup: 'Über ein Backup' },
  wayHint: {
    direct:
      'Die Server kopieren selbst. Dafür muss ein Server hier einen dort auf Port 8006 erreichen. Proxmox nennt das noch experimentell.',
    backup:
      'Ausschalten, hier sichern, dort wiederherstellen. Das dauert länger, geht aber ohne Verbindung zwischen den Clustern.',
  },
  online: 'Läuft weiter, während kopiert wird',
  onlineHint:
    'Nur wenn sich am Netzwerk nichts ändert. Der CPU-Typ muss auch zu den Servern dort passen: Mit „host“ kann die VM abstürzen.',
  notConnected:
    'Auf der Seite des Kunden steht, dass diese Cluster nicht verbunden sind. Darum geht nur ein Backup.',
  gets: 'Was dort gilt',
  id: 'ID',
  idHint: 'Der Vorschlag ist dort frei und liegt im Bereich jenes Clusters.',
  storage: 'Speicher',
  net: (old) => `Netz, hier ${old}`,
  address: 'Neue Adresse',
  addressHint: (old) => `${old} ist keine Adresse des Netzes dort.`,
  choose: 'Wählen …',
  before: 'Vor dem Umzug',
  notes: {
    tooSmall:
      'Die Disks sind grösser als der ganze Speicher dort. Wähl einen anderen Speicher oder plane in jenem Cluster mehr Platz.',
    noStorage: 'Der andere Cluster hat keinen passenden Speicher. Plane dort zuerst einen.',
    openNet: 'Wähl für jede Netzwerkkarte ein Netz.',
    idTaken: 'Diese ID ist dort vergeben. Wähl eine andere.',
    older:
      'Der andere Cluster hat ein älteres Proxmox VE. Aktualisiere ihn zuerst: Umziehen geht nur auf dieselbe oder eine neuere Version.',
    device:
      'Eine Karte oder ein USB-Gerät des Servers ist im Einsatz. Nimm sie zuerst aus den Einstellungen; dort braucht es eine eigene.',
    folders:
      'Ordner des Servers sind im Einsatz. Sie kommen nicht mit: Kopier den Inhalt und nimm sie zuerst aus den Einstellungen.',
    ha: 'HA wacht darüber. Nimm es zuerst heraus, sonst startet HA es hier wieder.',
    snapshots:
      'Es gibt Snapshots. Sie kommen nicht mit, und für den Weg von Server zu Server müssen sie vorher gelöscht sein.',
    replication: 'Es wird hier auf andere Server repliziert. Beende das zuerst.',
    address:
      'Dort braucht es eine andere Adresse. Ändere gleichzeitig DNS und alles, was die alte Adresse kennt.',
    memory:
      'Es hat mehr Arbeitsspeicher als ein Server dort. Verkleinere ihn zuerst, sonst startet es nicht.',
    key: 'Die Backups hier sind verschlüsselt. Der andere Cluster braucht den Schlüssel einmal, um dieses zu lesen.',
    container: 'Ein Container wird dafür immer ausgeschaltet.',
    offline:
      'Während des Kopierens ist es ausgeschaltet. Wähl eine Zeit, in der es niemand braucht.',
    experimental:
      'Proxmox nennt diesen Weg experimentell. Halte ein Backup von heute bereit und beginne mit einer VM, die niemand vermisst.',
    backups:
      'Die Backups bleiben bei diesem Cluster. Dort braucht es ein neues: Prüf, ob ein Backup-Job es einschliesst.',
    size: (gb, storage) =>
      `${gb} GB müssen auf ${storage} frei sein. Wie voll er ist, weiss StrataProx nicht.`,
  },
  stop: 'Das muss zuerst gelöst werden',
  toDo: 'Zuerst erledigen',
  toKnow: 'Gut zu wissen',
  steps: {
    ready: 'Vorbereiten',
    open: 'Dem anderen Cluster Zugang geben',
    openDirect: 'Dort einen Token anlegen',
    copy: 'Kopieren',
    look: 'Dort starten und prüfen',
    finish: 'Aufräumen',
  },
  next: (step) => `Erledigt, weiter: ${step}`,
  undo: 'Diesen Schritt nochmals machen',
  end: (name) => `Erledigt: in ${name} übernehmen`,
  endText: (name) =>
    `StrataProx nimmt es hier von der Liste und trägt es in ${name} ein, mit neuer ID, Speicher und Netzen. Danach öffnet sich jenes Projekt.`,
  endOnly: 'Erledigt: hier von der Liste nehmen',
  endOnlyText: (name) =>
    `Du darfst ${name} nicht ändern. Wer es darf, trägt es dort ein; es erscheint auch, wenn jener Cluster gelesen wird.`,
  readyText: 'Geh die Liste oben durch. Was dafür einzugeben ist, steht hier.',
  readyNone: 'Einzugeben ist nichts. Geh die Liste oben durch und mach weiter.',
  openFile: 'Das Backup kommt als Datei hinüber, hier ist also nichts zu tun.',
  openNone:
    'Beide Cluster nutzen denselben Ort auf dem Backup-Server, hier ist also nichts zu tun.',
  lookText:
    'Schau in der Weboberfläche dort nach: Startet es, erreicht es das Netz, funktioniert der Dienst? Sag es erst dann den anderen. Stimmt etwas nicht, schalte es dort aus und starte das alte hier wieder.',
  finishText:
    'Warte mit dem Löschen, bis das neue ein paar Tage gelaufen ist und ein eigenes Backup hat.',
  manager: (address) =>
    `Mit dem Datacenter Manager${address ? ` auf ${address}` : ''} kannst du diesen Schritt auch klicken: dort den Gast wählen und in den anderen Cluster migrieren.`,
  sides: {
    here: (name) => `Auf einem Server von ${name}`,
    there: (name) => `Auf einem Server von ${name}`,
    node: (host, name) => `Auf ${host} (${name})`,
  },
  parts: {
    ha: 'Aus HA herausnehmen.',
    replication: 'Die Replikation beenden. Die erste Zeile zeigt, welche Jobs es gibt.',
    token:
      'Ein Token nur für diesen Umzug. Er darf alles und läuft nach zwei Tagen ab. Das Secret wird einmal gezeigt: Kopier es.',
    print:
      'Der Fingerabdruck (Fingerprint) dieses Servers, damit der alte weiss, mit wem er spricht. Kopier, was hinter dem „=“ steht.',
    storage:
      'Die Backups des alten Clusters dort sichtbar machen. Gefragt wird nach dem Secret des Backup-Tokens des alten Clusters.',
    key: 'Den Schlüssel der alten Backups ausleihen. Ohne Verbindung trägst du die Datei von Hand hinüber.',
    stop: 'Hier nie mehr von selbst starten, und ausschalten.',
    stopOnline: 'Hier nie mehr von selbst starten.',
    send: 'Hinüberkopieren. Zuerst wird nach dem Secret und dem Fingerabdruck (Fingerprint) gefragt.',
    backup: 'Ein letztes Mal sichern.',
    file: 'Die Datei hinübertragen. Ohne Verbindung nimmst du eine Disk.',
    restore: 'Das neuste Backup dort wiederherstellen.',
    nets: 'In die richtigen Netze setzen.',
    cloud: 'Die neue Adresse geben.',
    start: 'Starten.',
    again: 'Was hier vorher eingestellt war.',
    dropToken: 'Den Token löschen.',
    dropStorage: 'Den Weg zu den alten Backups wieder entfernen. Die Backups selbst bleiben.',
    delete: 'Später: das alte löschen. Das lässt sich nicht rückgängig machen.',
  },
};
