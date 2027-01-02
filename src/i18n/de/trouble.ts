// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { trouble as en } from '../en/trouble.ts';
import type { Translation } from '../types.ts';

/** Deutsche Texte — Namensraum "trouble" (components/operation/TroubleView.tsx, BringBackView.tsx). */
export const trouble: Translation<typeof en> = {
  rail: 'Notfall',
  title: 'Notfall: Etwas funktioniert nicht',
  intro: 'Wonach du zuerst schaust, Schritt für Schritt, für genau diesen Cluster.',
  offNow: (hosts) => `Beim letzten Lesen war dieser Server aus: ${hosts}`,
  offNowText: 'Was aus seinen Gästen wird, und wie er ersetzt wird, wenn er nicht zurückkommt:',
  offNowGo: (host) => `${host}: was zu tun ist`,
  notLive: {
    title: 'StrataProx überwacht nicht laufend',
    read: (at) =>
      `Es kennt den Cluster, wie er am ${at} war. Wie es ihm jetzt geht, sagen die Server selbst:`,
    never: 'Es hat die Server noch nicht gelesen. Wie es ihnen geht, sagen sie selbst:',
    any: 'Antwortet einer nicht, nimm den nächsten: Jeder Server zeigt den ganzen Cluster.',
    open: (host) => `${host} öffnen`,
  },
  live: {
    title: 'Wie geht es den Servern gerade?',
    text: 'StrataProx fragt alle Server gleichzeitig und sagt, was nicht stimmt. Es ändert nichts.',
    look: 'Jetzt bei den Servern nachschauen',
    again: 'Nochmals nachschauen',
    asks: 'Die Server werden gefragt. Das dauert etwa 10 Sekunden …',
    at: (time) => `Stand ${time}`,
    found: (n) => (n === 1 ? '1 Sache stimmt nicht' : `${n} Sachen stimmen nicht`),
    nothing: 'StrataProx hat nichts gefunden, das nicht stimmt.',
    good: (n) => (n === 1 ? '1 Sache ist in Ordnung' : `${n} Sachen sind in Ordnung`),
    states: {
      bad: 'Stimmt nicht',
      unknown: 'Keine Antwort',
      now: 'Läuft gerade',
      good: 'In Ordnung',
    },
    notConnected:
      'StrataProx ist mit keinem Server dieses Clusters verbunden und kann darum nicht selbst nachschauen:',
    outdated:
      'Das Skript von StrataProx auf dem Server ist älter und kann das noch nicht. Richte die Verbindung einmal neu ein:',
    empty: 'Der Server gab keine Antwort, die StrataProx versteht.',
    unreachable: (address) =>
      `${address} antwortet nicht. Vielleicht ist genau dieser Server ausgefallen, frag darum einen anderen:`,
    oneWay: (address) =>
      `StrataProx ist nur mit einem Server verbunden, ${address}. Fällt genau der aus, sieht es nichts. Verbinde vorher einen zweiten:`,
    over: 'Mit dem Root-Passwort irgendeines Servers nachschauen',
    overKeys:
      'Laut letztem Lesen nimmt kein Server ein Passwort über SSH an, nur einen Schlüssel. Melde dich mit deinem von deinem Computer aus an und nimm die Befehle auf dieser Seite. Oder melde dich an der Weboberfläche eines Servers an, der noch läuft.',
    overText:
      'Jeder Server, der noch antwortet, weiss über den ganzen Cluster Bescheid. StrataProx braucht das Passwort nur dieses eine Mal und bewahrt es nirgends auf.',
    address: 'Ein Server, der antwortet',
    openThem: 'Oder öffne die Weboberfläche eines Servers selbst:',
    byHand: 'Dasselbe von Hand, mit Befehlen',
  },
  sheet: 'Das Notfallblatt auf Papier',
  toSheet: 'Zum Notfallblatt',
  sheetText:
    'All das auf Papier, für den Tag, an dem StrataProx selbst nicht erreichbar ist. Häng es neben die Server.',
  what: 'Was stimmt nicht?',
  guest: {
    serverOff: (guest, host) => `${guest} kann nicht starten: Sein Server ${host} ist aus`,
    serverOffText: (host) =>
      `Was man auf ${host} mit ihm tun will, geht jetzt nicht. Bring ${host} zurück, oder den Gast aus seinem Backup auf einem anderen Server.`,
    serverOffGo: 'Auf einem anderen Server zurückholen',
    title: 'Eine VM oder ein Container funktioniert nicht',
    which: 'Welcher Gast?',
    none: 'eine beliebige VM',
    theOne: 'den Gast, der nicht funktioniert',
    steps: {
      look: (guest, host) =>
        `Öffne die Weboberfläche${host && ` von ${host}`} und klick auf ${guest}. Läuft der Gast? Wenn nicht: Start. Startet er nicht, sagt die Liste der Aufgaben (Tasks) unten warum.`,
      console:
        'Er läuft, aber niemand erreicht ihn: Öffne dort seine Konsole (Console). Zeigt sie sein Login, lebt der Gast, und das Netzwerk ist das Problem. Schau dann, ob auch andere weg sind.',
      others: (host) =>
        `Sind auch andere Gäste${host && ` auf ${host}`} weg? Dann ist es der Server. Fehlen Gäste auf allen Servern, aber nur die eines Netzes? Dann ist es das Netzwerk oder sein Switch.`,
      hangs:
        'Die Konsole zeigt einen Fehler oder reagiert nicht: Reboot. Hilft das nicht: Stop, dann Start. Was darin nicht gespeichert war, ist weg.',
      again:
        'Er stoppt immer wieder: Oft ist sein RAM zu knapp. Seine Seite hier zeigt, wie viel er braucht und was Linux beendet hat.',
      data: 'Er startet, aber seine Daten sind kaputt oder gelöscht: Hol ihn aus einem Backup zurück, wenn es eines von ihm gibt. Ob es eines gibt, steht auf seiner Seite und unter Betrieb → Backup & Verlust.',
    },
    commandsOn: (host) =>
      `Die Befehle gelten für die Shell von ${host}, wo er beim letzten Lesen war.`,
    commandsAnywhere: 'Die Befehle gelten für die Shell des Servers, auf dem er ist.',
    chooseForCommands: 'Wähl den Gast, dann stehen hier die Befehle für ihn.',
    justNow: (running, node, percent) =>
      running
        ? `Gerade läuft der Gast auf ${node} und braucht ${percent} % seiner CPU.`
        : `Gerade ist der Gast aus, auf ${node}.`,
    forceConfirm: (name) =>
      `${name} hart ausschalten? Was darin nicht gespeichert ist, geht verloren, wie wenn der Strom ausfällt.`,
    toPage: 'Zu seiner Seite',
    toBack: 'Etwas zurückholen',
  },
  slowHere: {
    title: 'Was über diesen Cluster bekannt ist',
    lastRead: 'Beim letzten Lesen nicht in Ordnung:',
    none: 'Die Prüfung der Planung kennt keine Schwachstelle, die es erklären würde.',
    busy: 'Diese brauchten im letzten Monat am meisten CPU:',
    cores: (used, all) => `${used} von ${all} Kernen`,
  },
  first: 'Zuerst nachschauen',
  addresses: 'Wo du dich anmeldest',
  offOn: 'Alles aus- und einschalten',
  replace: 'Es ist endgültig kaputt: ersetzen',
  back: {
    title: 'Etwas zurückholen',
    intro:
      'Ein gelöschter Ordner, ein missglücktes Update oder ein ganzer Gast: wo du in Proxmox VE klickst. Nichts wird überschrieben, ausser es steht da.',
    link: 'Zu den Backups',
    which: 'Von welchem Gast?',
    choose: 'Einen Gast wählen …',
    goneGuest: (id) => `${id} · nur noch im Backup`,
    noBackup: 'Kein Speicher hat ein Backup dieses Gastes, soweit er gelesen wurde.',
    nothing: 'Es gibt nichts, woraus etwas zurückkäme',
    nothingText:
      'Was noch helfen kann: ein Snapshot in Proxmox VE, eine Kopie in ihm selbst (in einer VM mit Windows: Schattenkopien) oder der Speicher, falls er Snapshots behält. Solange niemand dort schreibt, lässt sich eine gelöschte Datei manchmal retten: Lass ihn also in Ruhe, bis jemand nachgesehen hat.',
    unread:
      'Welche Backups es gibt, wurde nicht gelesen. Die Schritte sind dieselben; die Liste siehst du in Proxmox VE.',
    there: (n, newest, storage) =>
      `${n === 1 ? '1 Backup ist' : `${n} Backups sind`} in ${storage}, das neuste vom ${newest}.`,
    damaged: 'Das neuste ist beschädigt. Nimm ein älteres.',
    snapshots: (n) =>
      `Es gibt auch ${n === 1 ? '1 Snapshot' : `${n} Snapshots`}. Dorthin zurück geht schnell, aber alles seither ist weg.`,
    what: 'Was brauchst du?',
    kinds: {
      dead: {
        label: 'Ein Gast, dessen Server aus ist',
        description:
          'Er kommt auf einem anderen Server zurück, aus seinem Backup, unter einer anderen Nummer.',
      },
      files: { label: 'Einzelne Dateien oder einen Ordner', description: 'Der Gast läuft weiter.' },
      copy: {
        label: 'Den Gast von damals, neben dem heutigen',
        description: 'Um etwas nachzuschauen oder zu vergleichen. Nichts geht verloren.',
      },
      whole: {
        label: 'Den ganzen Gast, anstelle des heutigen',
        description: 'Was er jetzt enthält, wird ersetzt.',
      },
      gone: {
        label: 'Einen Gast, den es nicht mehr gibt',
        description: 'Er wurde gelöscht. Er kommt mit seiner alten ID zurück.',
      },
    },
    steps: {
      deadWait: (host) =>
        `Läuft ${host} bald wieder? Dann warte: Der Gast kommt mit ihm zurück, wie er war. Was seit dem Backup geschrieben wurde, ist verloren, wenn du ihn wiederherstellst.`,
      deadOn: (host, storage) =>
        `Öffne die Weboberfläche von ${host}, nicht die des Servers, der aus ist. Klick links in der Liste unter ${host} den Speicher ${storage} an, dann Backups.`,
      deadPlace: (storage, needs) =>
        `Wähle als Speicher dafür ${storage}: Dort ist Platz für seine Disks (${needs}).`,
      deadTight: (storage, needs, free) =>
        `Sieh zuerst nach dem Speicher: Die Disks sind ${needs} gross, und ${storage}, der am meisten Platz hat, hat ${free} frei. Es muss nur passen, was darauf geschrieben ist, aber ein voller Speicher hält auch die anderen Gäste an.`,
      deadAnywhere: 'Wähle einen Speicher, den dieser Server hat, mit genug Platz für seine Disks.',
      deadId: (id) =>
        `Gib ihm eine freie VM-ID, denn ${id} gehört noch dem Server, der aus ist. Lass „Unique“ aus, damit er seine Netzwerkadresse behält, und „Start after restore“ auch.`,
      deadBack: (host, guest) =>
        `Bevor ${host} wieder eingeschaltet wird: Zieh seine Netzwerkkabel, sonst startet ${guest} auch dort, und zwei haben dieselbe Adresse. Entfern danach den, den du nicht brauchst.`,
      open: (guest, host) =>
        `Öffne die Weboberfläche${host && ` von ${host}`}, klick auf ${guest} und dann in der Liste daneben auf Backup.`,
      storage: (storage) =>
        `Wähl oben rechts den Speicher ${storage}. Die Liste zeigt alle Backups mit ihrem Datum.`,
      pick: 'Klick auf das Backup von vor dem Missgeschick. Weisst du nicht, wann das war, beginn mit einem, das einen Tag älter ist.',
      fileRestore:
        'Klick auf File Restore. Nach einem Moment erscheinen die Disks des Gastes als Ordner; öffne sie bis zu dem, was du brauchst. Bei Windows ist das Laufwerk die grösste Partition.',
      download:
        'Klick auf die Datei oder den Ordner und wähl Download. Ein Ordner kommt als ZIP-Datei. Kopier das dann in den Gast zurück, über seine Freigabe oder mit scp.',
      cli: 'Für sehr grosse Ordner, auf einem Server: `proxmox-file-restore list` und `proxmox-file-restore extract` machen dasselbe ohne Browser.',
      noFiles: (storage) =>
        `Einzelne Dateien lassen sich in ${storage} nicht mit einem Klick öffnen: Das kann nur ein Proxmox Backup Server.`,
      tar: (id) =>
        `Das Backup eines Containers ist ein Archiv. Auf einem Server findest du es mit \`pvesm list <STORAGE> --vmid ${id}\` und seinen Pfad mit \`pvesm path <VOLUME>\`. Dann \`mkdir /tmp/back\` und \`tar --zstd -xf <PATH> -C /tmp/back ./etc/hosts\`, am Ende mit dem Pfad, den du brauchst.`,
      vmFiles:
        'Hol eine VM neben die heutige zurück (die zweite Wahl oben), starte sie ohne Netzwerk und kopier die Dateien heraus.',
      newId: (storage) => `Klick in der Liste links auf den Speicher ${storage}, dann auf Backups.`,
      open2: 'Ist dieses Backup ausgewählt, klick auf Wiederherstellen (Restore).',
      theGuest: 'den Gast',
      free: 'Gib ihm eine freie VM ID, setz das Häkchen bei „Unique“ und lass „Start after restore“ aus.',
      network:
        'Vor dem ersten Start: Hardware → Netzwerkkarte (Network Device) → Bearbeiten (Edit) → „Trennen“ (Disconnect) ankreuzen (bei einem Container: Netzwerk → Bearbeiten → „Trennen“). Zwei Maschinen mit demselben Namen und derselben Adresse würden sich stören.',
      after: 'Hast du, was du brauchst, stopp die Kopie und entfern sie: More → Remove.',
      saveFirst:
        'Mach zuerst ein Backup vom jetzigen Stand („Backup jetzt erstellen (Backup now)“ unter Backup): Was im Moment darin ist, ist danach weg.',
      stop: 'Fahr den Gast herunter. Reagiert er nicht: Stop.',
      restore:
        'Klick auf „Wiederherstellen (Restore)“. Es fragt nach, bevor es den Gast ersetzt. Starte ihn dann und schau, ob er funktioniert.',
      reallyGone:
        'Schau nach, ob er wirklich weg ist: Links in der Liste steht er unter keinem Server, auch nicht unter einem, der aus ist. Ist sein Server nur aus, stell ihn nicht wieder her: Er kommt mit dem Server zurück, und zweimal würde er seine Daten zerstören. Ist sein Server für immer tot und steht noch in der Liste, lass seine Dateien dort: Die Nummer bleibt vergeben, bis der Server ersetzt ist.',
      oldId: (id) =>
        `Gib seine alte VM ID ein: ${id}. Solange sein toter Server noch in der Liste steht, ist sie vergeben: Gib dann eine freie ein und schreib die alte in seine Notizen. Lass „Unique“ aus, damit er seine Netzwerkadresse behält, und wähl den Speicher, auf dem seine Disks waren. Lag er nur im toten Server, nimm einen anderen, der genug Platz hat.`,
      startGone:
        'Klick auf „Wiederherstellen (Restore)“, warte auf TASK OK, starte dann den Gast und schau, ob er funktioniert.',
      jobsGone:
        'Schau, ob er wieder in seinem Backup-Job und unter HA ist: Wer einen Gast löscht, kann ihn dabei aus beidem herausnehmen.',
    },
    otherwise: 'Stattdessen eine Wiederherstellung ohne Risiko testen',
  },
  server: {
    which: 'Welcher Server ist es?',
    choose: 'Einen Server wählen …',
    unread: 'Welche Gäste darauf laufen, wurde nicht gelesen.',
    nothing: (host) => `Beim letzten Lesen lief auf ${host} kein Gast.`,
    fate: {
      stuck: 'Kommen ohne ihn nicht zurück: Ihre Disks oder Geräte sind in diesem Server',
      byHand: 'Stehen still, bis sie jemand auf einem anderen Server startet',
      again: 'Starten nach etwa zwei Minuten von selbst auf einem anderen Server (HA)',
      unclear: 'Nicht bekannt, denn StrataProx weiss nicht, wo ihre Disks sind',
      off: 'Waren schon ausgeschaltet',
    },
    pools: 'Ebenfalls auf seinen eigenen Disks, ohne VM: weg, solange er weg ist',
    startThem: (host, to) =>
      `Nur wenn ${host} aus und ausgesteckt ist, sonst läuft ein Gast doppelt und zerstört seine Disk. In der Shell von ${to}:`,
    stuckBare: (guests) =>
      `Von ${guests} gibt es kein Backup: Die Disks in diesem Server sind alles, was es gibt. Behalte sie, was auch mit ihm geschieht.`,
    stuckText: (host) =>
      `Die, die nicht zurückkommen: Reparier ${host}. Falls du nicht warten kannst, stell sie aus einem Backup auf einem anderen Server wieder her, unter einer neuen VM ID und mit der alten in den Notizen. Lass ihre Dateien von ${host}, wo sie sind: Mit ihnen bringt das Ersetzen von ${host} die Disks zurück, die noch gut sind.`,
    noRoom: (guests, most) =>
      `Kein Platz auf den anderen Servern für: ${guests}. Am meisten frei ist dort ${most}.`,
    page: (host) => `Zur Seite von ${host}`,
    replaced: (host) =>
      `${host} wird von der offenen Änderung ersetzt: Lass ihn aus und ausgesteckt. Mit seiner alten Konfiguration kann er den Cluster beschädigen.`,
    toChange: 'Zu den Schritten der Änderung',
    replace: (host) => `${host} ist endgültig kaputt: ersetzen`,
  },
  slow: 'Stoppt er immer wieder, oder ist er langsam?',
  help: 'Etwas stimmt nicht damit',
};
