import type { Translation } from '../types.ts';
import type { moves as en } from '../en/moves.ts';

export const moves: Translation<typeof en> = {
  title: 'VMs hierher umziehen',
  rail: 'VMs umziehen',
  intro:
    'Von VMware oder Hyper-V, eine nach der anderen: welche VM wann, mit ihren eigenen Befehlen, was an ihr besonders ist und was geschafft ist.',
  from: 'Woher kommen sie?',
  sources: { vmware: 'VMware', hyperv: 'Hyper-V' },
  guide: {
    title: 'Dein Weg, Schritt für Schritt',
    trust: `- **Auf der alten Plattform geht nichts verloren.** Es wird kopiert, nicht verschoben: Jede alte VM bleibt dort, ausgeschaltet, bis du sie selbst löschst.
- **Du kannst jederzeit zurück,** für jede VM einzeln. Die Befehle dafür stehen bei der VM.
- **Du beginnst mit einer VM, die niemand vermisst.** Erst wenn sie gut läuft, kommen die anderen.`,
    trustTitle: 'Worauf du dich verlassen kannst',
    stages: {
      list: 'Liste holen',
      connect: 'Weg öffnen',
      networks: 'Netze zuordnen',
      evenings: 'Abende planen',
      test: 'Eine zum Test',
      rest: 'Die anderen',
      last: 'Altes abschalten',
    },
    now: {
      list: [
        'Als Nächstes: die Liste deiner VMs holen',
        'Dann kennt StrataProx Namen, Grössen und Netze, und du tippst nichts.',
      ],
      connect: [
        'Als Nächstes: Proxmox VE die alte Plattform erreichen lassen',
        'Das machst du einmal. Für die Benutzer ändert sich nichts.',
      ],
      networks: [
        'Als Nächstes: sagen, welches alte Netz welches neue ist',
        'Einmal für alle VMs darin.',
      ],
      evenings: [
        'Als Nächstes: wählen, wer wann umzieht',
        'StrataProx schlägt es vor: zuerst die kleinen, und was zusammengehört am selben Abend.',
      ],
      test: [
        'Als Nächstes: die erste VM umziehen, als Test',
        'Nimm dir Zeit dafür. Danach kennst du jeden Schritt und weisst, wie lange es dauert.',
      ],
      rest: [
        'Als Nächstes: die anderen umziehen, Abend für Abend',
        'Jede VM hat dieselben Schritte wie der Test.',
      ],
      last: [
        'Als Nächstes: die alte Plattform abschalten',
        'Alle VMs sind umgezogen, und jemand hat gesagt, dass sie funktionieren. Lass die alten noch zwei Wochen stehen.',
      ],
    },
    over: ['Geschafft: Alles ist umgezogen', 'Die alte Plattform ist abgeschaltet. Gut gemacht.'],
    connected: 'Erledigt, der Weg ist offen',
    switchedOff: 'Erledigt, sie ist abgeschaltet',
    undo: 'Doch noch nicht erledigt',
  },
  fetch: {
    title: 'StrataProx holt sie',
    byHand: 'Von Hand',
    how: 'Wie möchtest du sie holen?',
    intro: {
      vmware:
        'Gib dein vCenter oder einen ESXi-Host ein. Ein Benutzer, der nur lesen darf, genügt. StrataProx fragt nach der Liste, ändert nichts und vergisst das Passwort gleich danach.',
      hyperv:
        'Gib einen Hyper-V-Host ein; bei einem Failover-Cluster fragt er alle Hosts. Dort muss der SSH-Server von Windows laufen. StrataProx liest nur und vergisst das Passwort gleich danach.',
    },
    ssh: 'Der SSH-Server von Windows ist aus, solange ihn niemand eingeschaltet hat. Auf dem Hyper-V-Host, in der PowerShell als Administrator:',
    sshTitle: 'Ist der SSH-Server von Windows an?',
    sshAfter:
      'Möchtest du das nicht? Dann nimm den Weg „Von Hand“: Er braucht nichts auf dem Host.',
    address: { vmware: 'vCenter oder ESXi-Host', hyperv: 'Hyper-V-Host' },
    look: 'Verbinden',
    looking: 'Verbinde …',
    compare: {
      vmware:
        'Dieses Zertifikat hat der Server selbst gemacht, darum bürgt sonst niemand dafür. Vergleiche den Fingerabdruck (SHA-256) einmal: Dein Browser zeigt ihn, wenn du dieselbe Adresse öffnest und auf die Warnung daneben klickst, bei den Details des Zertifikats.',
      hyperv: 'Vergleiche diesen Fingerabdruck einmal. Auf dem Hyper-V-Host zeigt ihn das:',
    },
    trusted: 'Das Zertifikat ist gültig.',
    user: {
      vmware: 'Benutzer, zum Beispiel reader@vsphere.local',
      hyperv: 'Benutzer mit Administratorrechten auf dem Host',
    },
    password: 'Passwort',
    read: 'Er stimmt überein: Liste lesen',
    readTrusted: 'Liste lesen',
    reading: 'Liest die Liste …',
    failed: 'Der Host war erreichbar, aber statt einer Liste kam das:',
    noAnswer: {
      vmware:
        'Dort antwortet nichts. Stimmt die Adresse, und erreicht StrataProx sie auf Port 443?',
      hyperv:
        'Dort antwortet kein SSH-Server. Schalte ihn ein, wie oben gezeigt, oder nimm den Weg „Von Hand“.',
    },
    wrong: 'Benutzer oder Passwort stimmen nicht, oder dieser Benutzer darf nicht lesen.',
    onlyAdmin: 'Wer StrataProx verwaltet, kann sie auch direkt holen lassen.',
  },
  progress: (over, all, confirmed) =>
    `${over} von ${all} sind umgezogen, ${confirmed} davon bestätigt`,
  back: (n) => (n === 1 ? '1 ging zurück' : `${n} gingen zurück`),
  list: {
    title: 'Welche VMs?',
    text: 'Hol die Liste von der alten Plattform, dann tippst du nichts ab. Sie bleibt in diesem Projekt und ist nie in einem geteilten Link.',
    steps: {
      vmware: `1. Öffne auf deinem Computer die PowerShell. Fehlt PowerCLI: \`Install-Module VMware.PowerCLI -Scope CurrentUser\`
2. Verbinde dich mit deinem vCenter: \`Connect-VIServer vcenter.example.lan\`
3. Kopiere den Befehl unten, füge ihn ein und drücke Enter. Er liest nur.
4. Lade hier die Datei \`vms.csv\`. Sie liegt im Ordner, in dem die PowerShell steht; \`explorer .\` öffnet ihn.`,
      hyperv: `1. Klicke auf einem Hyper-V-Host mit rechts auf Start und öffne „Terminal (Administrator)“ oder „PowerShell (Administrator)“.
2. Kopiere den Befehl unten, füge ihn ein und drücke Enter. Er liest nur; bei einem Failover-Cluster fragt er alle Hosts.
3. Lade hier die Datei \`vms.csv\`. Sie liegt im Ordner, in dem die PowerShell steht; \`explorer .\` öffnet ihn.`,
    },
    rvtools: 'Hast du RVTools? Die Tabelle „vInfo“, als CSV gespeichert, geht auch.',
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
    open: 'Beginnen',
    goOn: (n, all) => `Weiter (${n} von ${all} erledigt)`,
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
      text: `**Zieh ihn nicht um.** Microsoft rät davon ab, einen Domänencontroller zu kopieren, und zwei Kopien beschädigen das Verzeichnis. Bau stattdessen einen neuen:
1. Erstelle hier eine neue VM mit Windows Server und nimm sie als Domänencontroller in die Domäne auf.
2. Prüfe, ob beide sich einig sind: \`dcdiag\` und \`repadmin /replsummary\` zeigen keine Fehler.
3. Übertrag dem neuen die Rollen (FSMO), dann stuf den alten herunter.
4. Behalte einen Domänencontroller, der nicht auf diesem Cluster läuft, und trag ihn als DNS-Server der Proxmox-VE-Server ein.`,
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
      `1. Öffne die Weboberfläche eines Proxmox-VE-Servers${host ? `: https://${host}:8006` : ''}
2. Melde dich als \`root\` an.
3. Klicke links einen Server an, dann „Shell“ (oder nimm SSH).
4. Füge den Befehl ein, drücke Enter und warte, bis die Zeile mit \`root@…\` wieder da ist.
Es geht auf jedem Server des Clusters. Mach alles für eine VM auf demselben Server.`,
    places: {
      vmware: 'in der Oberfläche von VMware',
      hyperv: 'auf dem Hyper-V-Host, in der PowerShell als Administrator',
      vm: 'in der VM selbst',
      web: 'in der Weboberfläche von Proxmox VE',
      shell: 'auf einem Proxmox-VE-Server, in seiner Shell',
    },
    see: 'Das solltest du sehen:',
    next: (step) => `Erledigt. Weiter mit: ${step}`,
    end: 'Erledigt, diese VM ist fertig',
    undo: 'Diesen Schritt noch einmal machen',
    steps: {
      prepare: 'Vorbereiten',
      off: { vmware: 'Die alte herunterfahren', hyperv: 'Die alte herunterfahren und exportieren' },
      make: 'Hierher holen und starten',
      look: 'Schauen, ob es ihr gut geht',
      finish: 'Fertigstellen',
      virtio: 'Windows schneller machen',
    },
    details: 'Angaben zu dieser VM',
    detailsText: 'Aus der Liste. Ändere, was nicht stimmt: Die Befehle unten richten sich danach.',
    prepare: {
      vmware: (windows) => `Am besten am Tag davor. Die VM läuft weiter.
- **Backup:** Mach ein letztes. Zusammen mit der alten VM ist es dein Weg zurück.
- **Snapshots:** Lösche sie in VMware und warte, bis das vorbei ist.
- **Adressen:** Schreib IP-Adresse, Maske, Gateway und DNS auf. Lass sie in der VM, wie sie sind.
${windows ? '- **Treiber:** Installiere jetzt `virtio-win-guest-tools.exe` von der CD „virtio-win“, solange Windows noch läuft. Auf der alten Plattform schaden sie nicht.\n' : ''}- **VMware Tools:** Entferne sie ganz am Schluss, direkt bevor du die VM herunterfährst. Später ist es schwierig, und ohne sie kann sie ihr Netz verlieren.`,
      hyperv: (windows) => `Am besten am Tag davor. Die VM läuft weiter.
- **Backup:** Mach ein letztes. Zusammen mit der alten VM ist es dein Weg zurück.
- **Prüfpunkte:** Lösche sie in Hyper-V und warte, bis sie zusammengeführt sind.
- **Adressen:** Schreib IP-Adresse, Maske, Gateway und DNS auf. Lass sie in der VM, wie sie sind.
- **Replikat:** Kopiert Hyper-V diese VM auf einen anderen Host, beende das zuerst.${windows ? '\n- **Treiber:** Installiere jetzt `virtio-win-guest-tools.exe` von der CD „virtio-win“, solange Windows noch läuft. Auf der alten Plattform schaden sie nicht.' : ''}`,
    },
    off: {
      vmware: `Ab jetzt steht die VM still.
1. Sorge dafür, dass niemand mehr daran arbeitet.
2. Fahr sie **von innen** herunter: in Windows über Start, in Linux mit \`poweroff\`. Nimm nicht „Power off“ in VMware.
3. Warte, bis VMware sie als „Powered off“ zeigt. „Suspended“ genügt nicht.`,
      hyperv: `Ab jetzt steht die VM still.
1. Sorge dafür, dass niemand mehr daran arbeitet.
2. Bei einem Failover-Cluster: Entferne zuerst ihre Rolle im Failovercluster-Manager, damit kein anderer Host sie startet. Die VM selbst bleibt.
3. Führe diese drei Befehle aus, einen nach dem anderen.`,
    },
    ways: {
      label: 'Wie möchtest du es machen?',
      web: 'Mit Klicken',
      shell: 'Mit Befehlen',
      windows:
        'Nimm mit Windows „Mit Klicken“: Dort kannst du anhaken, was dafür sorgt, dass es sicher startet. Mit den Befehlen kann es mit einem blauen Bildschirm stehen bleiben.',
    },
    clicks: (o) =>
      `1. Klicke links unter einem Server den Speicher \`esxi1\` an. Seine VMs erscheinen.
2. Klicke \`${o.name}\` an, dann oben „Import“.
3. Trage im Reiter „Allgemein“ (General) ein: VM \`${o.id}\`, Standard-Speicher (Default Storage) \`${o.storage}\`, Standard-Bridge (Default Bridge) \`${o.bridge}\`. Lass „Live Import“ aus.
${o.vlan ? `4. Trage im Reiter „Erweitert“ (Advanced) bei den Netzwerkkarten \`${o.vlan}\` als „VLAN Tag“ ein.\n` : ''}${o.windows ? '5. Hake im Reiter „Erweitert“ (Advanced) „Prepare for VirtIO-SCSI“ an. Dann startet Windows sicher.\n' : ''}${o.mac ? '6. Im Reiter „Erweitert“ (Advanced) darf „Unique MAC addresses“ nicht angehakt sein: Diese VM behält ihre eigene.\n' : ''}7. Warnt das Fenster, dass die VM läuft? Dann brich ab und fahr sie zuerst herunter.
8. Klicke auf „Import“ und warte im Fenster, das aufgeht, auf „TASK OK“.
9. Klicke links die neue VM \`${o.id}\` an, dann „Start“.`,
    paste: {
      vmware: 'Füge hier die Zeile ein, die du bekommen hast',
      vmwareHint: 'Dann ist der nächste Befehl vollständig.',
      vmwareBad: 'In dieser Zeile steht kein Pfad, der mit .vmx endet.',
      hyperv: (n, all) =>
        all === 1 ? 'Name der Disk' : n === 1 ? 'Disk 1, die mit dem System' : `Disk ${n}`,
      hypervHint: 'Kopiere ihn aus der Zeile oben. Dann sind die Befehle unten vollständig.',
      hypervBad: 'Der Name muss mit .vhdx oder .vhd enden.',
      open: 'Fülle zuerst das Feld oben aus: Dieser Befehl hat noch eine Lücke (<…>).',
    },
    parts: {
      stop: [
        'Fährt die VM herunter, als würde es jemand in ihr tun.',
        'Nichts. Die Zeile kommt wieder, wenn sie aus ist.',
      ],
      export: [
        'Kopiert die VM nach `D:\\export`. Das Original bleibt, wo es ist.',
        'Einen Balken, der bis zum Ende läuft. Grosse Disks dauern lange.',
      ],
      files: [
        'Zeigt ihre Disks in der Kopie.',
        'Eine Datei `.vhdx` für jede Disk. Steht dort eine `.avhdx`? Dann ist ein Prüfpunkt übrig: Lösche ihn in Hyper-V, warte, lösche die Kopie und exportiere noch einmal.',
      ],
      find: [
        'Findet die VM auf der alten Plattform.',
        'Eine Zeile, die mit `esxi1:` beginnt und `.vmx` enthält. Gar nichts? Dann ist die VM auf einem anderen ESXi-Host oder heisst dort anders.',
      ],
      import: [
        'Kopiert die VM hierher. Das Original bleibt, wie es ist.',
        'Eine Zahl, die bis 100 % steigt, und kein „error“.',
      ],
      see: [
        'Zeigt die Disks, wie Proxmox VE sie sieht.',
        'Dieselben Namen wie auf dem Hyper-V-Host.',
      ],
      create: ['Legt eine leere VM mit derselben Firmware und deinem Netz an.', 'Kein „error“.'],
      disks: [
        'Kopiert jede Disk hinein. Der Export bleibt, wie er ist.',
        '„successfully imported disk“, einmal für jede Disk.',
      ],
      start: ['Startet sie.', 'Kein „error“. Links bekommt die VM ein grünes Zeichen.'],
    },
    look: (
      address,
    ) => `1. Klicke links die VM an, dann „Konsole“. Nach einer Weile zeigt sie die Anmeldung.
2. Melde dich an und gib ihr die Netzwerkeinstellungen wieder${address ? `: \`${address}\`` : ''}, mit Maske, Gateway und DNS. Die Netzwerkkarte ist eine neue, darum sind sie leer. Sagt Windows, ein fehlender Adapter habe diese Adresse noch, antworte mit „Ja“.
3. Lass jemanden, der sie braucht, einen Moment damit arbeiten.
4. Schau, ob sie in einem Backup-Job ist: Rechenzentrum → Backup.`,
    lookWrong: 'Etwas stimmt nicht? Das hilft',
    finishText:
      'Sie startet ab jetzt nach einem Neustart des Servers von selbst und meldet Proxmox VE ihren Zustand. Mit Hochverfügbarkeit wechselt sie den Server, wenn einer ausfällt.',
    finishAgent: (windows) =>
      windows
        ? 'Der Gast-Agent, den es dafür braucht, kam mit den Treibern.'
        : 'Installiere in der VM auch den Gast-Agenten: `apt install qemu-guest-agent`, oder mit der Paketverwaltung deines Linux.',
    virtioText:
      'Windows läuft jetzt von einer langsamen Art Disk, damit es sicher startet. Gib ihm zuerst eine kleine zweite Disk, damit Windows den schnellen Treiber lädt.',
    virtioThen: `Schau jetzt **in Windows** im Geräte-Manager: Ist dort eine neue Disk, ohne gelbes Zeichen?
- **Ja:** Mach mit den Befehlen unten weiter. Sie starten Windows neu.
- **Nein:** Installiere \`virtio-win-guest-tools.exe\` von der CD „virtio-win“ und schau noch einmal.`,
    virtioAfter:
      'Startet Windows danach nicht? „Nach dem Umzug geht etwas nicht“ ganz unten zeigt, wie es wieder geht.',
    goBack: 'Der Weg zurück',
    goBackIntro:
      'Du kannst immer zurück. Was hier seit dem Umzug geändert wurde, geht nicht mit: Kopiere es vorher hinüber.',
    goBackText: {
      vmware: `1. Schalte die VM hier aus, mit den Befehlen unten.
2. **Lass sie nie auf beiden Seiten laufen:** Warte, bis sie hier aus ist.
3. Starte die alte in VMware.
4. Kein Netz dort? Dann fehlen die VMware Tools: Installiere sie über ihr Menü neu, das braucht kein Netz.
5. Startet sie gar nicht, hol das letzte Backup zurück.`,
      hyperv: `1. Schalte die VM hier aus, mit den Befehlen unten.
2. **Lass sie nie auf beiden Seiten laufen:** Warte, bis sie hier aus ist.
3. Starte die alte in Hyper-V. Sie hat ihre Adresse noch.
4. Startet sie gar nicht, hol das letzte Backup zurück.`,
    },
    dc: 'Dieser wird neu gebaut, darum gibt es keine Befehle zum Kopieren.',
  },
  help: {
    title: 'Nach dem Umzug geht etwas nicht',
    text: 'Was am häufigsten passiert, und was hilft. Die alte VM ist noch da, also nimm dir Zeit.',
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
