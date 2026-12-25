import type { Translation } from '../types.ts';
import type { moves as en } from '../en/moves.ts';

export const moves: Translation<typeof en> = {
  title: 'VMs hierher umziehen',
  rail: 'VMs umziehen',
  intro:
    'Von VMware oder Hyper-V, eine nach der anderen: welche VM wann, mit ihren eigenen Befehlen, was an ihr besonders ist und was geschafft ist.',
  from: 'Woher kommen sie?',
  sources: { vmware: 'VMware', hyperv: 'Hyper-V' },
  progress: (over, all, confirmed) =>
    `${over} von ${all} sind umgezogen, ${confirmed} davon bestätigt`,
  back: (n) => (n === 1 ? '1 ging zurück' : `${n} gingen zurück`),
  list: {
    title: 'Welche VMs?',
    text: 'Hol die Liste von der alten Plattform, dann tippst du nichts ab. Sie bleibt in diesem Projekt und ist nie in einem geteilten Link.',
    where: {
      vmware:
        'In PowerCLI, verbunden mit deinem vCenter (Connect-VIServer). Der Befehl liest nur und schreibt vms.csv. Das Blatt „vInfo“ von RVTools, als CSV gespeichert, geht auch.',
      hyperv:
        'In der PowerShell als Administrator, auf einem Hyper-V-Host; bei einem Failover-Cluster fragt der Befehl alle. Er liest nur und schreibt vms.csv.',
    },
    load: 'Liste laden (CSV)',
    drop: 'vms.csv hierher ziehen oder auswählen',
    again: 'Neuere Liste laden',
    againText: 'Was du für eine VM festgelegt hast, bleibt, nach ihrem Namen.',
    empty: 'Von Hand ausfüllen',
    emptyText: 'Eine leere Tabelle für Excel; lade sie danach hier.',
    add: 'Eine VM hinzufügen',
    bad: 'In dieser Datei gibt es keine Spalte mit Namen. Die erste Zeile muss sagen, was die Spalten sind, zum Beispiel „Name“.',
    read: (n, skipped) =>
      `${n} ${n === 1 ? 'VM' : 'VMs'} gelesen${skipped ? `, ${skipped} ${skipped === 1 ? 'Zeile' : 'Zeilen'} ohne Namen ausgelassen` : ''}.`,
    save: 'Als Tabelle speichern',
  },
  evenings: {
    title: 'Welche wann?',
    text: 'Zuerst eine kleine VM, die niemand vermisst. Dann von klein nach gross, zusammen, was voneinander abhängt. Domänencontroller am Schluss.',
    hours: 'Stunden pro Abend',
    suggest: 'Abende vorschlagen',
    suggestAgain: 'Neu vorschlagen',
    none: 'Noch nicht geplant',
    n: (n) => `Abend ${n}`,
    test: 'der Test',
    sum: (time) => `insgesamt ${time}`,
    tooLong: 'Das ist mehr, als du hast. Verschieb etwas auf einen anderen Abend.',
  },
  down: (time) => `steht etwa ${time} still`,
  range: (from, to) => `${from} bis ${to}`,
  networks: {
    title: 'Welches Netz ist welches?',
    text: 'Links, wie es auf der alten Plattform heisst, rechts das aus dieser Planung. Es gilt für jede VM darin.',
    open: 'wählen …',
    vms: (n) => (n === 1 ? '1 VM' : `${n} VMs`),
  },
  min: (n) => `${n} Min.`,
  h: (n) => `${n} Std.`,
  state: 'Stand',
  day: 'Tag',
  who: 'Bestätigt von',
  note: 'Notiz',
  states: {
    planned: 'noch zu tun',
    moved: 'umgezogen, nicht bestätigt',
    confirmed: 'bestätigt',
    back: 'zurück auf der alten Plattform',
  },
  actions: {
    open: 'So zieht sie um',
    close: 'Schliessen',
    moved: 'Sie ist umgezogen',
    confirmed: 'Sie funktioniert',
    back: 'Sie muss zurück',
    again: 'Noch einmal versuchen',
    remove: 'Gehört nicht zum Umzug',
    removeConfirm: (name) => `${name} von der Liste nehmen? Mit der VM passiert nichts.`,
  },
  confirmText: 'Wer arbeitet damit und sagt, dass es geht?',
  fields: {
    name: 'Name',
    evening: 'Abend',
    network: 'Netz hier',
    os: 'System',
    osHint: 'Zum Beispiel „Windows Server 2022“ oder „Debian 12“.',
    disksHint: 'Eine Zahl pro Disk, zum Beispiel „80 500“.',
    numbers: 'Nur Zahlen, mit einem Leerschlag dazwischen.',
    networkHint: (old) => (old ? `Sie war in „${old}“.` : 'Wie eine Portgruppe.'),
    networkFirst: 'das erste',
    keepMac: 'MAC-Adresse behalten',
    usb: 'Ein USB-Gerät hängt daran',
    dc: 'Ein Domänencontroller',
    dependsOn: 'Hängt ab von',
    vmid: 'Nummer in Proxmox VE',
    edit: 'Angaben',
    firmware: 'Firmware',
    firmwares: { none: 'nicht bekannt', bios: 'BIOS (Generation 1)', uefi: 'UEFI (Generation 2)' },
    disks: 'Disks (GB)',
  },
  hints: {
    dc: {
      short: 'Domänencontroller',
      text: 'Zieh ihn nicht um: Microsoft rät davon ab, einen Domänencontroller zu exportieren oder zu kopieren, und zwei Kopien beschädigen das Verzeichnis. Bau hier einen neuen, lass ihn beitreten, prüfe mit `dcdiag` und `repadmin /replsummary`, gib ihm die Rollen und stufe dann den alten herunter. Behalte einen, der nicht auf diesem Cluster läuft, und trag ihn als DNS-Server der Proxmox-VE-Server ein.',
    },
    tpm: {
      short: 'virtuelles TPM',
      text: 'Der Inhalt des TPM kommt nicht mit. Halte den BitLocker-Wiederherstellungsschlüssel bereit und pausiere vorher die Verschlüsselung: `Suspend-BitLocker -MountPoint C: -RebootCount 0`. Hier bekommt sie ein neues, leeres TPM.',
    },
    usb: {
      short: 'USB-Gerät',
      text: 'Ein Dongle in einem Server bindet die VM an diesen Server: Sie kann nicht wandern, und HA muss aus bleiben. Ein USB-Geräteserver im Netz oder eine Lizenz ohne Dongle vermeidet das. Eingebunden wird er unter Hardware → Hinzufügen → USB-Gerät.',
    },
    oldWindows: {
      short: 'altes Windows',
      text: 'Vor Server 2016 läuft das Installationsprogramm der neuesten Treiber-CD vielleicht nicht. Die Treiber sind noch darauf: Installiere sie von Hand im Geräte-Manager, oder nimm eine ältere CD. Ohne Treiber läuft es mit IDE und der Netzwerkkarte „Intel E1000“, nur langsamer. Es bekommt keine Sicherheitsupdates mehr: Gib ihm ein eigenes Netz.',
    },
    mac: { short: 'feste MAC-Adresse', text: 'Sie bleibt: Der Befehl unten enthält sie.' },
    snapshots: {
      short: 'Snapshots',
      text: 'Lösche sie (bei Hyper-V: Prüfpunkte) zuerst auf der alten Plattform und warte, bis sie zusammengeführt sind. Sonst ist der Import sehr langsam, oder der Disk fehlen die neuesten Daten.',
    },
    large: {
      short: 'gross',
      text: 'Sie steht lange still. Nimm ein Wochenende, oder kopiere die Daten vorher: hier eine neue VM, die Dateien mit `robocopy /MIR` oder `rsync`, während die alte läuft, und am Abend nur noch, was sich geändert hat.',
    },
    exchange: {
      short: 'Exchange',
      text: 'Beende die Dienste sauber, bevor du sie herunterfährst, und starte sie nur noch hier: Mails, die auf der einen Seite ankamen, fehlen auf der anderen. Ein neuer Server mit verschobenen Postfächern ist der ruhigere Weg.',
    },
    sql: {
      short: 'Datenbank',
      text: 'Fahr sie sauber herunter, ohne dass jemand damit arbeitet. Mach direkt davor auch ein Backup der Datenbank selbst: Das ist der schnellste Weg zurück.',
    },
    network: {
      short: 'Netz offen',
      text: 'Wähle oben unter „Welches Netz ist welches?“ oder unten nur für diese VM.',
    },
    system: {
      short: 'System offen',
      text: 'Trag unten ein, welches System darin läuft: Windows braucht mehr Schritte als Linux.',
    },
    size: { short: 'Grösse offen', text: 'Ohne ihre Grösse gibt es keine Zeit.' },
  },
  how: {
    where: 'Wo tippe ich das ein?',
    whereText: (host) =>
      `Auf einem der Proxmox-VE-Server, als root: Öffne die Weboberfläche${host ? ` (https://${host}:8006)` : ''}, melde dich als root an, klicke links einen Server an und dann „Shell“. Oder mit SSH. Es kann jeder Server des Clusters sein; mach alles auf demselben.`,
    prepare: 'Vorbereiten',
    prepareText: {
      vmware:
        'Mach ein letztes Backup: Zusammen mit der ausgeschalteten VM ist es dein Weg zurück. Schreib ihre Adressen auf, aber lass sie darin. Entferne dann die VMware Tools, was später schwierig ist.',
      hyperv:
        'Mach ein letztes Backup: Zusammen mit der ausgeschalteten VM ist es dein Weg zurück. Schreib ihre Adressen auf, aber lass sie darin.',
    },
    windows:
      'Installiere auf Windows jetzt die Treiber, solange sie noch läuft: `virtio-win-guest-tools.exe` von der CD „virtio-win“. Auf der alten Plattform schaden sie nicht.',
    off: {
      vmware: 'Fahr sie in VMware herunter.',
      hyperv: 'Herunterfahren und exportieren, auf dem Hyper-V-Host',
    },
    create: 'Hier anlegen',
    createText: {
      vmware: 'Such den Pfad mit der ersten Zeile und setz ihn in die zweite ein.',
      hyperv:
        'Setz die Namen der Disks ein, wie die erste Zeile sie zeigt; zuerst die mit dem System.',
    },
    gui: 'Oder von Hand: Klicke unter einem Server den Speicher „esxi1“ an, dann die VM, dann Importieren. Wähle diesen Speicher und dieses Netz:',
    guiWindows:
      'Nimm mit Windows diesen Weg: Hake im Importfenster im Reiter „Erweitert“ „Für VirtIO-SCSI vorbereiten“ an. Dann startet es von einer SATA-Disk, für die jedes Windows den Treiber hat.',
    look: 'Schau, ob es ihr gut geht',
    looks: [
      'Sie startet, und ihre Konsole zeigt die Anmeldung.',
      'Gib ihr ihre Adresse wieder. Wenn Windows sagt, ein anderer Adapter habe sie, der nicht mehr da ist, antworte mit Ja.',
      'Wer sie braucht, kann damit arbeiten.',
      'Sie ist im nächsten Backup.',
    ],
    finish: 'Wenn es ihr gut geht',
    finishText:
      'Sie startet ab jetzt von selbst, meldet Proxmox VE ihren Zustand und wechselt den Server, wenn einer ausfällt.',
    virtio: 'Windows schneller machen',
    virtioText:
      'Es läuft von einer langsamen Disk, damit es sicher startet. Gib ihm zuerst eine kleine zweite Disk, damit Windows den schnellen Treiber lädt.',
    virtioThen:
      'Schau im Geräte-Manager von Windows: Ist dort eine neue Disk, ohne Warnzeichen? Erst dann stell um. Startet Windows danach nicht, zeigt „Nach dem Umzug geht etwas nicht“ den Weg zurück.',
    goBack: 'Der Weg zurück',
    goBackText: {
      vmware:
        'Schalte sie zuerst hier aus. **Lass sie nie auf beiden Seiten laufen.** Starte dann die alte in VMware. Hat sie kein Netz, fehlen die VMware Tools: Installiere sie über ihr Menü neu, das braucht kein Netz. Startet sie gar nicht, hol das letzte Backup zurück. Was hier seit dem Umzug geändert wurde, geht verloren: Kopiere es vorher hinüber.',
      hyperv:
        'Schalte sie zuerst hier aus. **Lass sie nie auf beiden Seiten laufen.** Starte dann die alte in Hyper-V; sie hat ihre Adresse noch. Was hier seit dem Umzug geändert wurde, geht verloren: Kopiere es vorher hinüber.',
    },
  },
  help: {
    title: 'Nach dem Umzug geht etwas nicht',
    text: 'Was am häufigsten vorkommt und was hilft.',
    items: {
      boot: {
        title: 'Bluescreen INACCESSIBLE_BOOT_DEVICE, oder sie findet ihre Disk nicht',
        steps: [
          'Windows fehlt der Treiber für die neue Art von Disk. Fahr die VM herunter.',
          'Hardware: Klicke die Systemdisk an, Trennen. Doppelklicke dann „Unbenutzte Disk“ und füge sie als SATA hinzu; geht auch das nicht, als IDE.',
          'Optionen → Boot-Reihenfolge: diese Disk zuerst. Starte sie: Jetzt läuft sie.',
          'Für den schnellen Weg: Füge eine zweite Disk mit 1 GB als SCSI hinzu, mit dem Controller „VirtIO SCSI single“. Windows findet sie; installiere den Treiber von der CD „virtio-win“ (vioscsi).',
          'Herunterfahren, die kleine Disk entfernen, die Systemdisk trennen und als SCSI hinzufügen. Prüfe die Boot-Reihenfolge noch einmal.',
        ],
      },
      network: {
        title: 'Sie läuft, hat aber kein Netz',
        steps: [
          'Hardware → Netzwerkkarte: Stimmen Bridge oder VNet und das VLAN? Vergleiche es mit ihrer Zeile auf dieser Seite.',
          'Windows zeigt gar keine Netzwerkkarte: Der Treiber fehlt. Installiere `virtio-win-guest-tools.exe` von der CD „virtio-win“.',
          'Die Karte ist neu, also sind ihre Einstellungen leer: Gib Adresse, Gateway und DNS wieder ein. Wenn Windows sagt, ein fehlender Adapter habe die Adresse, antworte mit Ja.',
          'Linux: Die Karte heisst jetzt anders. Schau mit `ip a` nach und ändere den Namen in `/etc/netplan` oder `/etc/network/interfaces`.',
          'Immer noch nichts: Kennt der DHCP-Server oder eine Firewall die alte MAC-Adresse? Dann trag die alte bei der Netzwerkkarte ein.',
        ],
      },
      uefi: {
        title: 'Sie endet in der „UEFI Shell“ oder findet nichts zum Starten',
        steps: [
          'Die VM wurde mit der anderen Firmware angelegt: Generation 1 und BIOS brauchen SeaBIOS, Generation 2 und UEFI brauchen OVMF. Optionen → BIOS.',
          'Mit OVMF: beim Start Esc drücken → Boot Maintenance Manager → Boot Options → Add → die Disk → EFI → ihre Datei wählen, zum Beispiel `EFI\\Microsoft\\Boot\\bootmgfw.efi`.',
        ],
      },
      slow: {
        title: 'Sie ist langsam',
        steps: [
          'Ihre Disk hängt noch an IDE oder SATA: „Windows schneller machen“ bei der VM zeigt den Weg zu VirtIO.',
          'Wird sie noch kopiert (Live-Import)? Die Aufgabe ganz unten zeigt, wie weit es ist.',
          'Hardware → Prozessoren → Typ: der, den StrataProx unter VMs & Container nennt.',
        ],
      },
      activation: {
        title: 'Windows will aktiviert werden',
        steps: [
          'Die Hardware ist neu für Windows. Mit einem Schlüssel für Volumenlizenzen: `slmgr /ato`. Lizenzen vom Hersteller des alten Servers (OEM) dürfen nicht mit umziehen.',
        ],
      },
      time: {
        title: 'Die Uhr geht falsch, oder niemand kann sich an der Domäne anmelden',
        steps: [
          'Mitglieder einer Domäne holen die Zeit von ihr: `w32tm /resync`. Ein Domänencontroller braucht eine eigene Zeitquelle, nicht den Server, auf dem er läuft.',
        ],
      },
    },
  },
  first: 'Einmal, vor der ersten',
  last: 'Wenn alle umgezogen sind',
  lastOpen: (n) =>
    n === 1
      ? '1 VM ist noch zu tun oder nicht bestätigt.'
      : `${n} VMs sind noch zu tun oder nicht bestätigt.`,
  none: 'Noch keine VMs auf der Liste.',
  movedHere: (from) =>
    `Diese VM kam von ${from}. Solange die alte ausgeschaltet noch da ist, kann sie zurück.`,
  toPage: 'Den Umzug VM für VM planen',
  card: {
    title: 'VMs von VMware oder Hyper-V umziehen',
    text: 'Welche wann, mit ihren eigenen Befehlen, und was geschafft ist.',
  },
  left: (n) => (n === 1 ? '1 VM muss noch umziehen' : `${n} VMs müssen noch umziehen`),
};
