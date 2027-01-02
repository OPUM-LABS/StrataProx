// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { guests as en } from '../en/guests.ts';
import type { Translation } from '../types.ts';

export const guests: Translation<typeof en> = {
  title: 'VMs & Container',
  duringChange: (name) =>
    `„${name}“ ist offen: RAM, Kerne, Disks und Netze sind die, die sie will. Was wo läuft, wie voll es ist und die Backups sind wie zuletzt gelesen.`,
  intro:
    'Die VMs und Container dieses Projekts: Wähl einen Gast oder plane einen neuen. Die Anleitung dazu hilft bei den Einstellungen.',
  way: {
    title: 'Hier zuerst planen, dann auf die Server bringen',
    later:
      'Ein neuer Gast steht zuerst nur in diesem Projekt. Er zählt für die Grösse des Clusters und steht in der Dokumentation. Anlegen lässt er sich, sobald die Server eingerichtet sind.',
    app: 'Ein neuer Gast steht zuerst nur in diesem Projekt. Auf seiner Seite legt StrataProx ihn dann auf einem Server an: Es zeigt jeden Befehl, und du stimmst zu. An Gästen, die schon da sind, ändert es nur etwas, wenn du einen Knopf dafür drückst, etwa ihre Startreihenfolge.',
    commands:
      'Ein neuer Gast steht zuerst nur in diesem Projekt. Auf seiner Seite stehen die fertigen Befehle, die ihn anlegen; du führst sie auf einem Server aus. Von hier aus ändert sich auf den Servern nichts.',
    allow:
      'StrataProx kann Gäste auch selbst anlegen, sobald es Server einrichten darf: Schalte dort, wo es installiert ist, seinen Deploy-Modus ein.',
  },
  withoutVnet: 'ohne VNet',
  rail: {
    below: (n) => (n === 1 ? '1 weiterer unten' : `${n} weitere unten`),
    guests: 'Gäste',
    all: 'Alle Gäste',
    search: 'Gast suchen …',
    clear: 'Suche leeren',
    found: (n, all) => `${n} von ${all} Gästen`,
    nothing: 'Kein Gast passt.',
    drafts: 'Entwürfe',
    warning: 'Warnung',
    note: 'Hinweis',
    guide: 'Anleitung',
    state: {
      running: (node) => `Läuft auf ${node}`,
      stopped: (node) => `Aus, auf ${node}`,
      different: 'Weicht vom Projekt ab',
    },
  },
  docs: 'Doku',
  decide: {
    title: 'VM oder Container?',
    question: 'Was braucht der neue Gast? Kreuze alles an, was zutrifft.',
    needs: {
      windows: {
        label: 'Windows, BSD oder eine Appliance',
        why: 'In Containern läuft nur Linux, auf dem Kernel des Hosts.',
      },
      docker: {
        label: 'Docker, Podman oder Kubernetes',
        why: 'Proxmox empfiehlt dafür eine VM: bessere Trennung und keine Überraschungen bei Updates des Hosts.',
      },
      liveMigration: {
        label: 'Wechselt ohne Unterbruch auf einen anderen Server',
        why: 'Ein laufender Container lässt sich nicht live verschieben; er startet auf dem anderen Server neu.',
      },
      untrusted: {
        label: 'Von Fremden genutzt oder aus dem Internet erreichbar',
        why: 'Eine VM hat einen eigenen Kernel, ein Einbruch bleibt also in ihr.',
      },
      kernel: {
        label: 'Kernel-Module oder ein eigener Kernel',
        why: 'Ein Container teilt den Kernel des Hosts und kann keine Module laden.',
      },
      light: {
        label: 'Ein kleiner Linux-Dienst',
        why: 'Ein Container startet in Sekunden und braucht wenig RAM und Disk.',
      },
      shareGpu: {
        label: 'Teilt sich eine Grafikkarte mit anderen Gästen',
        why: 'Mehrere Container können dieselbe Karte gleichzeitig nutzen. Eine VM nimmt die ganze Karte für sich (ausser Karten, die sich aufteilen lassen, etwa mit vGPU oder SR-IOV).',
      },
    },
    vm: 'Nimm eine VM',
    container: 'Nimm einen Container',
    noNeed:
      'Nichts angekreuzt: Eine VM ist die sichere Wahl. Sie kann alles; ein Container spart RAM bei kleinen Linux-Diensten.',
    against:
      'Diese Anforderungen passen nicht zusammen. Mach besser zwei Gäste daraus: den Teil mit der Grafikkarte in einen Container, den Rest in eine VM.',
  },
  guide: {
    vm: {
      title: 'Virtuelle Maschinen',
      intro:
        'Diese Einstellungen zählen bei jeder VM. Die Befehle auf der Seite eines Gastes enthalten sie schon.',
      agent: {
        title: 'Den QEMU Guest Agent installieren',
        text: 'Schalte ihn in den Optionen der VM ein und installiere `qemu-guest-agent` in der VM. Proxmox VE zeigt dann die IP-Adresse, fährt die VM sauber herunter und hält für ein konsistentes Backup kurz das Dateisystem an.',
      },
      virtio: {
        title: 'VirtIO für Disks und Netzwerk',
        text: 'Disk an `SCSI` mit dem Controller `VirtIO SCSI single` und `IO thread`, Netzwerkkarte `VirtIO`. Linux bringt die Treiber mit. Lass den Disk-Cache auf der Vorgabe „No cache“.',
      },
      cpu: {
        title: (type) => `CPU-Typ: ${type}`,
        reason: {
          single:
            'Mit einem Server gibt es keine Live-Migration, die VM kann also alle Funktionen der CPU nutzen.',
          nested:
            'Dein Plan nutzt verschachtelte Virtualisierung, und die braucht die echte CPU. Live-Migration geht dann nur zwischen Servern mit gleicher CPU.',
          same: (model) =>
            `Alle Server haben dieselbe CPU (${model}), Live-Migration geht also auch damit. Kommt ein Server mit anderer CPU dazu, stell den Typ vorher auf x86-64-v2-AES oder x86-64-v3 um.`,
          cluster:
            'Live-Migration braucht einen CPU-Typ, den jeder Server beherrscht. Sind alle Server Intel Haswell, AMD EPYC oder neuer, ist x86-64-v3 schneller. Nimm „host“ nur, wenn alle Server die gleiche CPU haben.',
        },
      },
      memory: {
        title: 'RAM: so viel, wie der Gast braucht',
        text: 'Gib einer VM, was sie braucht, nicht was sie irgendwann brauchen könnte. Lass Ballooning an: Es zeigt auch, wie viel die VM wirklich nutzt. Setz bei Datenbanken Minimum und Maximum auf denselben Wert.',
      },
      discard: {
        title: 'Gelöschten Platz zurückgeben (Discard)',
        thin: (storage) =>
          `${storage} speichert nur, was belegt ist. Mit „Discard“ wird in der VM gelöschter Platz auch auf dem Speicher wieder frei. Linux erledigt das wöchentlich mit fstrim.timer.`,
        thick: (storage) =>
          `${storage} reserviert jede Disk in voller Grösse, „Discard“ bringt hier nichts. Lege Disks so gross an, wie du sie brauchst: Vergrössern ist später einfach, verkleinern nicht.`,
      },
      cloudInit: {
        title: 'Vorlagen statt Neuinstallation',
        text: 'Nimm für Linux das fertige Cloud-Image der Distribution mit Cloud-Init: Benutzer, SSH-Schlüssel und IP-Adresse setzt du beim Klonen. Eine neue VM dauert dann eine Minute.',
      },
      backup: {
        title: 'Backups',
        pbs: 'Ein Job über alle Gäste nimmt auch einen neuen ab der ersten Nacht mit. Schau in Rechenzentrum → Backup, ob deiner das tut. Soll eine einzelne Disk nicht dabei sein, entferne bei ihr das Häkchen „Backup“. Teste ab und zu eine Wiederherstellung.',
        other:
          'Achte darauf, dass der neue Gast in einem Backup-Job ist. Ein Snapshot ersetzt kein Backup.',
      },
      start: {
        title: 'Beim Booten starten, in der richtigen Reihenfolge',
        text: 'Schalte „Beim Booten starten“ ein und gib DNS, Domänencontrollern und Datenbanken eine kleinere Nummer als den Diensten, die sie brauchen. Für VMs unter HA gilt die Reihenfolge nicht: HA startet sie.',
      },
    },
    windows: {
      title: 'Windows-VMs',
      intro: 'Windows bringt keine VirtIO-Treiber mit und stellt eigene Anforderungen.',
      firmware: {
        title: 'UEFI und Maschinentyp q35',
        text: 'Wähl `OVMF (UEFI)` und eine EFI-Disk mit vorinstallierten Schlüsseln. Windows 11 verlangt das, und für Windows Server ist es ebenso richtig.',
      },
      tpm: {
        title: 'TPM 2.0',
        text: 'Füge eine TPM-Disk mit Version 2.0 hinzu. Windows 11 verlangt sie. Bewahre bei BitLocker den Wiederherstellungsschlüssel ausserhalb der VM auf.',
      },
      drivers: {
        title: 'Treiber bei der Installation',
        text: 'Binde das ISO `virtio-win` als zweites CD-Laufwerk ein. Der Installer zeigt zuerst keine Disk: Wähl „Treiber laden“ und den Ordner `vioscsi`, dann `NetKVM` für die Netzwerkkarte.',
      },
      tools: {
        title: 'Danach die Gast-Werkzeuge',
        text: 'Führ `virtio-win-guest-tools.exe` von derselben CD aus. Es installiert die übrigen Treiber und den QEMU Guest Agent.',
      },
      secureBoot: {
        title: 'Zertifikate für Secure Boot',
        text: 'Die Microsoft-Zertifikate von 2011 sind im Juni 2026 abgelaufen. Neue EFI-Disks auf einem aktuellen Proxmox VE enthalten die neuen. Bei älteren VMs: Hardware → EFI-Disk → Disk Action → Enroll Updated Certificates. Halte bei BitLocker vorher den Schutz an.',
      },
    },
    container: {
      title: 'Container (LXC)',
      intro: 'Ein Container ist ein kleines Linux-System, das den Kernel des Hosts mitnutzt.',
      unprivileged: {
        title: 'Immer unprivilegiert',
        text: 'Das ist die Vorgabe: root im Container ist auf dem Host ein gewöhnlicher Benutzer. Später ändern heisst sichern und wiederherstellen, also gleich richtig anfangen. Lass „Nesting“ an; aktuelle Distributionen brauchen es für systemd.',
      },
      docker: {
        title: 'Docker gehört in eine VM',
        text: 'Oft läuft es auch im Container, aber ein Update des Hosts kann es kaputt machen. Nimm stattdessen eine VM für alle deine Docker-Dienste.',
      },
      limits: {
        title: 'Grenzen setzen',
        text: 'Ein Container nutzt RAM und Kerne des Hosts direkt. Das RAM ist eine harte Grenze: Darüber werden Prozesse beendet. Kerne und RAM kannst du im laufenden Betrieb ändern.',
      },
      swap: {
        title: 'Der Swap gehört dem Server',
        text: 'Ein Container hat keinen eigenen Swap: Der Wert sagt, wie viel vom Swap des Servers er nutzen darf. Zusammen sollten die Container nicht mehr dürfen, als da ist, sonst nimmt ihn einer allen anderen weg. Mit 0 bleibt ein Container davon weg: Geht sein RAM aus, wird etwas in ihm beendet und nichts anderswo.',
      },
      media: {
        title: 'Plex, Jellyfin und andere Medienserver',
        text: 'Leg den Ordner für die Transkodierung auf eine eigene Disk; in `/tmp` oder `/dev/shm` können die Dateien den RAM des Containers belegen. Grosse Dateien, die gelesen und geschrieben werden, füllen den RAM auch als Zwischenspeicher, und Linux lagert dafür manchmal Programme in den Swap aus. Genug RAM und Swap 0 verhindern das.',
      },
      mounts: {
        title: 'Daten: Mountpoint oder Ordner des Hosts',
        text: 'Ein Mountpoint auf einem Speicher ist der normale Weg: Er kann ins Backup und zieht mit dem Container um. Ein Bind-Mount zeigt einen Ordner des Hosts im Container: gut für Daten, die mehrere Container teilen, aber nie im Backup des Containers, und der Container kann keine Snapshots haben.',
      },
      permissions: {
        title: '„Permission denied“ bei einem geteilten Ordner',
        text: 'Benutzer 1000 in einem unprivilegierten Container ist auf dem Host Benutzer 101000. Gib ihm den Ordner: `chown -R 101000:101000 /mnt/bindmounts/media`. Mach den Container deswegen nicht privilegiert.',
      },
      nas: {
        title: 'Eine NAS-Freigabe im Container',
        text: 'Ein unprivilegierter Container kann NFS oder SMB nicht selbst einhängen. Hänge die Freigabe auf dem Host ein und reiche den Ordner mit einem Bind-Mount weiter: `pct set 200 --mp0 /mnt/bindmounts/media,mp=/mnt/media,shared=1,replicate=0`. Im Cluster erlaubt `shared=1` das Verschieben des Containers, und mit `replicate=0` schlägt ein Replikationsjob nicht fehl. Jeder Server, auf dem der Container laufen darf, braucht denselben Ordner.',
      },
      nested: {
        title: 'Datasets der Freigabe sind im Container leer',
        text: 'Ein Mountpoint reicht nur ein Dateisystem weiter. Enthält die Freigabe weitere, etwa die untergeordneten Datasets einer TrueNAS-Freigabe, gibt es zwei Wege. Wenige feste Datasets: je ein Mountpoint (`mp0`, `mp1`, …), dann zeigt und prüft Proxmox VE sie weiterhin. Viele oder wechselnde: ein einziger `lxc.mount.entry` mit `rbind` in der Konfiguration des Containers. Die Befehle jedes Gastes nehmen den passenden.',
      },
      migration: {
        title: 'Verschieben heisst neu starten',
        text: 'Ein Container wird heruntergefahren, verschoben und wieder gestartet, das dauert Sekunden. Darf ein Dienst nicht unterbrochen werden, gehört er in eine VM.',
      },
      updates: {
        title: 'Um Updates kümmerst du dich',
        text: 'Die Vorlage ist nur der Anfang. Aktualisiere jeden Container wie jedes Linux: `pct exec <CTID> -- apt-get update`, dann `apt-get full-upgrade`.',
      },
    },
    mistakes: {
      title: 'Typische Fehler',
      intro: 'Was am häufigsten Ärger macht.',
      snapshot: {
        title: 'Snapshots als Backup behalten',
        text: 'Ein Snapshot liegt auf demselben Speicher wie die Disk. Ist der Speicher weg, ist beides weg. Lösch Snapshots ein paar Tage nach einem Update; alte bremsen manche Speicher.',
      },
      privileged: {
        title: 'Privilegierte Container, „weil es dann geht“',
        text: 'Wer daraus ausbricht, ist root auf dem Host. Löse Berechtigungen über den richtigen Besitzer des Ordners und Geräte über die Geräte-Weitergabe.',
      },
      emulated: {
        title: 'IDE-Disks und E1000-Netzwerkkarten',
        text: 'Sie werden nachgebildet, sind langsam und kosten CPU-Zeit. Oft ein Überbleibsel einer importierten VM: zuerst die VirtIO-Treiber installieren, dann umstellen.',
      },
      agentOff: {
        title: 'Agent eingeschaltet, aber nicht installiert',
        text: 'Proxmox VE wartet dann bei jedem Herunterfahren und Backup auf eine Antwort. Installiere ihn in der VM oder schalte die Option aus.',
      },
      hostApps: {
        title: 'Dienste direkt auf dem Host installieren',
        text: 'Sie stören bei Updates, sind in keinem Backup und ziehen nicht auf einen anderen Server um. Nimm einen kleinen Container.',
      },
      bindBackup: {
        title: 'Die Daten neben dem Container vergessen',
        text: 'Bind-Mounts und Mountpoints ohne „Backup“ fehlen im Backup. Prüf jeden Mountpoint und sichere geteilte Ordner separat.',
      },
    },
  },
  devices: {
    title: 'Geräte des Hosts',
    question: 'Welcher Gast bekommt die Grafikkarte, den USB-Stick oder einen Ordner?',
    intro:
      'Eine Karte teilt der Host entweder mit mehreren Containern, oder eine VM bekommt sie ganz. Beides zugleich geht nicht.',
    effect: 'Was das bedeutet',
    commands: 'Befehle',
    kinds: {
      igpu: {
        title: 'Intel- oder AMD-Grafik, mit Containern geteilt',
        text: 'Für die Umwandlung von Videos (Jellyfin, Plex, Frigate). Der Treiber bleibt auf dem Host, und beliebig viele Container können die Karte gleichzeitig nutzen. Installiere im Container nur den VA-API-Treiber und prüf mit `vainfo`: Unter Debian und Ubuntu ist das `intel-media-va-driver` für Intel und `mesa-va-drivers` für AMD. Die Datei `renderD128` ist zum Rechnen und für Videos da und reicht den meisten Programmen. `card1` ist dieselbe Karte für die Bildausgabe; nur manche Programme verlangen sie.',
        effect:
          'Der Container läuft auf jedem Server, der so eine Karte unter demselben Namen hat. Verschoben wird er wie immer mit einem Neustart.',
      },
      nvidia: {
        title: 'NVIDIA-Karte, mit Containern geteilt',
        text: 'Für KI-Modelle und Videos. Installiere den NVIDIA-Treiber auf dem Host und dieselbe Version im Container ohne Kernel-Modul (`--no-kernel-module`).',
        effect:
          'Nach jedem Treiber-Update auf dem Host brauchen die Container dieselbe Version. Die Gerätedateien müssen da sein, bevor der Container startet.',
      },
      pci: {
        title: 'Die ganze Karte für eine VM',
        text: 'Für Windows mit 3D, Spiele oder volle Trennung. Der Host und alle anderen Gäste verlieren die Karte. Braucht IOMMU im BIOS, den Maschinentyp q35 und UEFI.',
        effect:
          'Mit einem Mapping kann die VM auf einem anderen Server mit einer gleichen Karte starten, auch durch HA. Im laufenden Betrieb wechselt sie nicht. Die Ausnahme: manche NVIDIA-Karten mit aktuellem Treiber, wenn das Mapping als `live-migration-capable` markiert ist. Proxmox nennt das experimentell.',
      },
      usb: {
        title: 'USB-Stick, etwa Zigbee oder Z-Wave',
        text: 'Gib ihn einer VM über seine ID weiter, im Cluster über ein Mapping. Einem Container gibst du die Gerätedatei; ihr Name kann sich beim Umstecken ändern. Ein Coral-USB-Stick wechselt beim Start seine ID, nimm dafür den USB-Anschluss.',
        effect:
          'Keine Live-Migration. Mit einem Mapping kann eine VM auf einem anderen Server mit einem gleichen Stick starten. Ein Zigbee-Netz bleibt aber bei seinem eigenen Stick: Nimm für HA besser einen Koordinator im Netzwerk.',
      },
    },
    mapping: {
      title: 'Resource Mappings: ein Name auf jedem Server',
      text: 'Ein Mapping gibt einem Gerät oder Ordner einen Namen im ganzen Cluster und hält fest, was das auf jedem Server ist. Die VM nutzt den Namen, du kannst sie also herunterfahren und auf einem anderen Server starten, und HA nimmt dort das richtige Gerät. Du findest sie unter Rechenzentrum → Resource Mappings. Sie gelten für VMs, nicht für Container.',
      live: 'Ein Mapping allein macht keine Live-Migration möglich: Eine laufende VM mit einem Gerät oder Ordner des Hosts bleibt auf ihrem Server.',
    },
    vmFolder: {
      title: 'Geteilter Ordner für eine VM (virtiofs)',
      text: 'Zeigt einen Ordner des Hosts in einer VM, ohne Netzwerkfreigabe. Ab Proxmox VE 8.4, immer über ein Directory Mapping. Unter Linux hängst du ihn mit `mount -t virtiofs media /mnt/media` ein. Windows braucht WinFsp und den VirtIO-FS-Dienst aus den Gast-Werkzeugen.',
      effect:
        'Keine Live-Migration, keine Snapshots und kein Ruhezustand, solange der Ordner verbunden ist. Die VM kann auf einem anderen Server starten, aber das Mapping kopiert keine Dateien: Der Ordner muss dort denselben Inhalt haben, etwa von einem NAS. Seine Dateien sind nicht im Backup der VM. Muss die VM im laufenden Betrieb wechseln, hänge stattdessen in ihr eine NFS- oder SMB-Freigabe ein.',
    },
    containerFolder: {
      title: 'Geteilter Ordner für einen Container (Bind-Mount)',
      text: 'Zeigt einen Ordner des Hosts in einem oder mehreren Containern, etwa eine auf dem Host eingehängte NAS-Freigabe. Der normale Weg ist ein Mountpoint: Die Weboberfläche zeigt ihn, und `shared=1` sagt Proxmox VE, dass es den Ordner auf jedem Server gibt.',
      effect:
        'Der Container kann auf jeden Server wechseln, auf dem der Ordner eingehängt ist. `shared=1` hängt ihn dort nicht ein. Die Dateien sind nicht im Backup des Containers.',
      nested:
        'Sind unter dem Ordner weitere Dateisysteme eingehängt, etwa die Datasets einer TrueNAS-Freigabe, bleiben sie mit einem Mountpoint leer. Dieser Eintrag in der Konfiguration des Containers nimmt sie mit. Proxmox VE zeigt und prüft ihn nicht:',
    },
    examples:
      'Die Befehle nehmen VM 100 und Container 200 als Beispiel. Die Seite jedes Gastes hat ihre eigenen Befehle.',
  },
  builder: {
    ownTemplate:
      'Melde dich so an, wie es deine Vorlage vorsieht, und setz Name und Adresse in der VM.',
    image: {
      title: 'Grundlage',
      template: (id, name, node) => `Vorlage ${id} · ${name} (${node})`,
      there: (id, node) =>
        `Die Vorlage gibt es schon: ${id} auf ${node}. Die VM ist eine vollständige Kopie davon.`,
      first: (id) =>
        `Die Befehle erstellen zuerst Vorlage ${id} aus dem Cloud-Image des Herstellers und prüfen dessen Prüfsumme. Weitere VMs verwenden sie wieder.`,
      unknown: 'Lies die Server, dann lassen die Befehle die Vorlage weg, wenn es sie schon gibt.',
      noCloudInit:
        'Diese Vorlage hat kein Cloud-Init-Laufwerk: Setz Benutzer, Schlüssel und Adresse in der VM.',
      gone: 'Beim letzten Lesen hatte kein Server diese Vorlage mehr.',
    },
    system: {
      title: 'Betriebssystem',
      newest: (name) => `${name} (neuste Version)`,
      offered: 'Vorlagen von Proxmox VE',
      own: 'Vorlagen auf deinen Servern',
      file: (name, storage) => `${name} (${storage})`,
      download: 'Die neuste Vorlage wird beim Anlegen des Containers von Proxmox heruntergeladen.',
      there: (nodes) => `Seine Vorlage liegt auf ${nodes}.`,
      gone: 'Beim letzten Lesen hatte kein Server diese Vorlage mehr.',
      until: (month) => `Kostenlose Sicherheitsupdates bis ${month}.`,
    },
    which: {
      title: 'Welches',
      byHand: 'Von Hand nachsehen',
      mapping: 'Mapping',
      nodes: (nodes) => `auf ${nodes}`,
      hint: 'Ein Mapping wird verwendet, wie es ist. Für ein anderes Gerät legen die Befehle eines an, damit die VM es auf jedem Server findet, der es hat.',
      hintContainer: 'Ein Container bekommt die Gerätedatei direkt.',
      none: 'Beim letzten Lesen hatte kein Server so ein Gerät.',
      unread:
        'Lies die Server mit dem aktuellen Sammelskript neu, dann kannst du hier aus ihren Geräten wählen.',
    },
    share: {
      card: 'Auch die card-Datei durchreichen',
      cardHint:
        '`renderD128` reicht für Videos und zum Rechnen. `card1` ist dieselbe Karte für die Bildausgabe; schalte das ein, wenn ein Programm sie verlangt.',
      access: 'Wer sie im Container nutzen darf',
      group: 'Nur ihre Gruppe',
      groupText:
        'Als `gid=…` der Gruppe `render`. Der Benutzer des Programms muss in dieser Gruppe sein.',
      all: 'Alle',
      allText:
        'Als `mode=0666`. Geht für jeden Benutzer, aber auch für jedes Programm im Container.',
    },
    real: {
      title: 'So steht es in Proxmox VE',
      line: 'Gerät',
      path: 'Pfad oder Mapping',
      permission: 'Berechtigung',
      everyone: 'alle im Container',
      group: (gid) => `nur Gruppe ${gid} im Container`,
      user: (uid) => `nur Benutzer ${uid} im Container`,
      root: 'nur root im Container',
      readOnly: 'nur lesen',
      again: 'Lies die Server neu, dann siehst du auch die Berechtigungen.',
    },
    graphicsDriver: {
      intel:
        'Installiere für Videos den Treiber und teste ihn: unter Debian und Ubuntu apt install intel-media-va-driver vainfo, danach vainfo.',
      amd: 'Installiere für Videos den Treiber und teste ihn: unter Debian und Ubuntu apt install mesa-va-drivers vainfo, danach vainfo.',
      igpu: 'Installiere für Videos den Treiber der Karte (unter Debian und Ubuntu intel-media-va-driver oder mesa-va-drivers) und teste ihn mit vainfo.',
    },
    settings: 'Einstellungen',
    extras: 'Geräte und geteilte Ordner',
    kind: 'Art des Gastes',
    intro:
      'Führ die Befehle auf einem der Server aus, um den Gast anzulegen. Lies danach unter „Alle Gäste“ die Server, dann zeigt die App hier, was nach einer Änderung auszuführen ist.',
    notYet:
      'Die Server sind noch nicht eingerichtet. Plane den Gast jetzt und lege ihn an, sobald sie laufen.',
    toPlan: 'Zum Bereitstellungsplan',
    showAnyway: 'Trotzdem zeigen',
    onlyHere: 'vorerst nur in diesem Browser gespeichert',
    autosave: 'alle Änderungen gespeichert',
    discard: 'Änderungen verwerfen',
    discardHint: 'Zurück zum Stand, als du den Gast geöffnet hast',
    copy: 'Kopieren',
    remove: 'Entfernen',
    notKnown: 'Nicht bekannt',
    adoptedText:
      'Wähl Art, Speicher und Netzwerk und ergänze den Rest. Bis dahin stehen diese Angaben in der Dokumentation als nicht bekannt.',
    adoptedDone: 'Angaben sind vollständig',
    draftLive:
      'Auf den Servern gibt es einen Gast mit der ID dieses Entwurfs. Ist es dieser, ist er kein Entwurf mehr.',
    draftDone: 'Kein Entwurf mehr',
    idFixed: 'Proxmox VE kann die ID eines bestehenden Gastes nicht ändern.',
    idInvalid: 'Eine Zahl von 100 bis 999999999 eingeben',
    idTaken: (id, name) => `${name} hat schon die ID ${id}`,
    kinds: {
      linux: { label: 'Linux-VM', description: 'Von einem Installations-ISO.' },
      cloud: {
        label: 'Linux-VM aus einer Vorlage',
        description: 'Debian, Ubuntu oder deine eigene Vorlage, in einer Minute bereit.',
      },
      windows: { label: 'Windows-VM', description: 'Windows 11 oder Server 2022 und neuer.' },
      container: {
        label: 'Container',
        description: 'Kleines Linux-System, etwa Debian oder Alpine.',
      },
    },
    fields: {
      id: 'Nummer (ID)',
      name: 'Name',
      purpose: 'Zweck',
      pool: 'Pool',
      poolHint: 'Optional: für Berechtigungen oder Backup-Jobs einer Gruppe.',
      cores: 'Kerne',
      memory: 'RAM (GB)',
      swap: 'Swap (MB)',
      swapHint:
        'Wie viel vom Swap des Servers er nutzen darf. 0 = keinen: Dann braucht er genug RAM.',
      disk: 'Disk (GB)',
      storage: 'Speicher',
      network: 'Netzwerk',
      address: 'IP-Adresse',
      addressHint: 'Mit Präfix, z. B. 10.10.100.20/24. Leer = DHCP.',
      addressNote:
        'Mit Präfix, z. B. 10.10.100.20/24. Für die Liste und die Dokumentation: Du stellst sie im Gast selbst ein.',
      gateway: 'Gateway',
      device: 'Gerät des Hosts',
      folderHost: 'Ordner auf dem Host',
      folderGuest: 'Ordner im Gast',
      folderNested: 'Darunter sind weitere Dateisysteme eingehängt (z. B. TrueNAS-Datasets)',
      draft: 'Entwurf',
      draftHint:
        'Nur eine Idee oder für später geplant: weder in der Summe noch in der Dokumentation oder im Vergleich. ID, Name und IP-Adresse bleiben reserviert.',
      networkPlanned: 'geplant, noch nicht auf den Servern',
      networkFirst: 'Das Netz dieses Gastes ist noch nicht auf den Servern',
      networkFirstText:
        'Es gehört zu einer Änderung, die noch offen ist. Schliess sie zuerst ab, oder wähl ein anderes Netz.',
      networkFirstGo: 'Zur Änderung',
      untold: 'Der Server hat nicht gesagt, wie es dort eingestellt ist.',
      onboot: 'Beim Booten starten',
      ha: 'Bei einem Ausfall auf einem anderen Server neu starten (HA)',
    },
    disks: {
      title: 'Weitere Disks',
      add: 'Disk hinzufügen',
      name: (n) => `Disk ${n}`,
      remove: (n) => `Disk ${n} entfernen`,
      path: 'Ordner im Container',
      backup: 'In Backups einschliessen',
    },
    nets: {
      title: 'Weitere Netzwerkkarten',
      hint: 'Nur die erste Karte hat ein Gateway.',
      add: 'Netzwerkkarte hinzufügen',
      name: (n) => `Netzwerkkarte ${n}`,
      remove: (n) => `Netzwerkkarte ${n} entfernen`,
    },
    folders: {
      mapped: 'Mappings auf den Servern:',
      title: 'Geteilte Ordner',
      hint: 'Ordner des Hosts, die auch der Gast sieht, etwa eine eingehängte NAS-Freigabe.',
      add: 'Ordner hinzufügen',
      remove: (path) => `${path} entfernen`,
    },
    device: {
      none: 'Keines',
      intel: 'Intel-Grafik',
      amd: 'AMD-Grafik',
      igpu: 'Intel-/AMD-Grafik',
      nvidia: 'NVIDIA',
      pci: 'Karte, z. B. GPU',
      usb: 'USB-Gerät',
    },
    mountLinux: (tag, path) =>
      `Den Ordner einhängen: mkdir -p ${path} && mount -t virtiofs ${tag} ${path}. Damit er nach einem Neustart bleibt, diese Zeile in /etc/fstab eintragen: ${tag} ${path} virtiofs rw,relatime 0 0`,
    checkFolder: (paths) =>
      `Prüfen, ob alles da ist: ls ${paths}. Wird der Zugriff verweigert, hilft „Permission denied“ unter Container.`,
    mountWindows:
      'Für den Ordner WinFsp installieren und den Dienst „VirtIO-FS Service“ starten. Der Ordner erscheint dann als Laufwerk.',
    severalWindows: (tags) =>
      `Für mehrere Ordner WinFsp installieren und den Dienst „VirtIO-FS Service“ gestoppt lassen: Er zeigt nur einen. Stattdessen mit dem WinFsp-Launcher je Ordner eine Instanz starten, wie es die Dokumentation von virtio-win beschreibt. Die Mount-Tags sind: ${tags}.`,
    formatDisks: (count) =>
      `${count === 1 ? 'Die weitere Disk' : `Die ${count} weiteren Disks`} einrichten: Partition und Dateisystem anlegen, dann einhängen.`,
    setNets: 'Die Adressen der weiteren Netzwerkkarten einstellen, ohne ein zweites Gateway.',
    commands: 'Befehle',
    afterTitle: 'Danach, im Gast',
    afterContainer: {
      update: (command) => `Das System aktualisieren: ${command}.`,
      updateOther: 'Das System mit seiner Paketverwaltung aktualisieren.',
      key: 'Per SSH kannst du dich als root mit deinem Schlüssel anmelden. Lege für den Alltag einen eigenen Benutzer an.',
      noKey:
        'Einen eigenen Benutzer anlegen und deinen SSH-Schlüssel eintragen; root hat kein Passwort.',
      noSsh: (enter) =>
        `Dieses System kommt meist ohne SSH-Server. Öffne auf seinem Server mit ${enter} eine Shell und installiere einen, falls du ihn brauchst.`,
    },
    after: {
      linux: [
        'Das System über die Konsole in der Weboberfläche installieren.',
        'apt install qemu-guest-agent ausführen (oder dasselbe Paket deiner Distribution), dann die VM herunterfahren und wieder starten.',
        'Das ISO aus dem CD-Laufwerk entfernen.',
      ],
      cloud: [
        'Per SSH als Benutzer admin mit deinem Schlüssel anmelden.',
        'sudo apt install qemu-guest-agent ausführen, dann die VM herunterfahren und wieder starten.',
      ],
      windows: [
        'Im Installer „Treiber laden“ wählen: vioscsi für die Disk, NetKVM für die Netzwerkkarte.',
        'Danach virtio-win-guest-tools.exe von der Treiber-CD ausführen.',
        'Beide ISOs entfernen, Updates installieren und Windows aktivieren.',
      ],
    },
    warnings: {
      iommuOff: (nodes) =>
        `Auf ${nodes} ist die IOMMU aus, darum lässt sich dort keine Karte durchreichen. Schalte sie im BIOS ein (VT-d oder AMD-Vi) und starte den Server neu.`,
      deviceGone: 'Beim letzten Lesen hatte kein Server dieses Gerät mehr. Wähl ein anderes.',
      deviceFew: (nodes) =>
        `Dieses Gerät gibt es nur in: ${nodes}. Lege den Gast dort an; auf den anderen Servern kann er nicht starten.`,
      deviceHa: (nodes) =>
        `Dieses Gerät gibt es nur in: ${nodes}. Auf den anderen Servern kann HA den Gast nicht starten: Beschränke ihn mit einer Node-Affinity-Regel auf diese (Rechenzentrum → HA) oder schalte HA hier aus.`,
      templateSize: (gb) =>
        `Die Disk der Vorlage hat ${gb} GB; kleiner geht nicht. Gib mindestens diese Grösse ein.`,
      mountPoint:
        'Die Dateien in geteilten Ordnern sind nicht im Backup des Containers, und der Container kann keine Snapshots haben.',
      entry:
        'Proxmox VE kennt einen Mount mit weiteren Dateisystemen darunter nicht: Die Weboberfläche zeigt ihn nicht, vor einem Umzug prüft ihn nichts, und seine Dateien sind nicht im Backup. Was erst nach dem Start des Containers eingehängt wird, kann darin fehlen; starte den Container dann neu.',
      mountEverywhere:
        'Hänge die Ordner auf jedem Server, auf dem der Container laufen darf, unter denselben Pfaden ein. Proxmox VE macht das nicht für dich.',
      noGateway: 'Ohne Gateway erreicht der Gast nur sein eigenes Netz, nicht das Internet.',
      pciVm:
        'Keine Live-Migration: Fahr die VM herunter, um sie zu verschieben. Über das Mapping kann sie auf jedem Server mit so einer Karte starten, auch durch HA. Nur manche NVIDIA-Karten können im laufenden Betrieb wechseln (experimentell).',
      usbVm:
        'Keine Live-Migration: Fahr die VM herunter, um sie zu verschieben. Über das Mapping kann sie auf jedem Server mit so einem Stick starten, auch durch HA.',
      folderCluster:
        'Keine Live-Migration und keine Snapshots, solange ein Ordner verbunden ist. Die VM kann auf einem anderen Server starten, wenn ihre Ordner dort denselben Inhalt haben, etwa von einem NAS.',
      folderSingle: 'Keine Snapshots und kein Ruhezustand, solange ein Ordner verbunden ist.',
      deviceContainer:
        'Der Container startet nur auf Servern, die dieses Gerät unter demselben Namen haben.',
      haLocal: (storage) =>
        `${storage} gibt es auf jedem Server einzeln. Fällt ein Server aus, ist die Disk des Gastes mit weg, HA kann ihn also nicht anderswo starten. Nimm einen gemeinsamen Speicher.`,
      haReplication:
        'Mit ZFS-Replikation startet HA den Gast mit der letzten Kopie. Richte einen Replikationsjob für ihn ein, sonst kann er auf keinem anderen Server starten.',
      windowsSize: 'Windows 11 verlangt mindestens 4 GB RAM und eine Disk mit 64 GB.',
      iommu:
        'Passthrough ist in diesem Plan nicht eingeschaltet. Schalte es unter „Hardware & Lizenzen“ ein, dann bereitet das Server-Skript die Server vor.',
    },
  },
  create: {
    title: 'Den Gast anlegen',
    intro:
      'StrataProx prüft den Server, zeigt, was es ausführen würde, und legt den Gast an, sobald du zustimmst. Bestehende Gäste werden dabei weder geändert noch entfernt.',
    byHand: 'Oder von Hand: die Befehle',
    missing: 'Fehlt noch',
    server: 'Auf welchem Server',
    lacks: {
      template: 'hat die Vorlage nicht',
      iso: 'hat das ISO nicht',
      device: 'hat das Gerät nicht',
    },
    address: 'Seine Adresse',
    password: 'Root-Passwort',
    passwordHint:
      'Dient jetzt zum Anmelden und wird nirgends gespeichert: weder hier noch auf dem Server.',
    keysOnly:
      'Beim letzten Lesen nahm dieser Server über SSH keine Passwörter an. Führ stattdessen die Befehle weiter unten darauf aus.',
    check: 'Prüfen und anzeigen',
    changedKey: 'Der Server zeigt einen anderen Fingerabdruck als bisher',
    changedText:
      'Mach nur weiter, wenn er inzwischen neu installiert wurde. Sonst könnte jemand dazwischen sein.',
    compare: 'Vergleiche ihn mit dem, was die Konsole des Servers selbst zeigt:',
    trust: 'Er ist gleich: weiter',
    cancel: 'Abbrechen',
    other: (name) => `StrataProx arbeitet gerade an ${name}. Es geht nur einer nach dem anderen.`,
    running: {
      preview: (host) => `${host} wird geprüft …`,
      create: (name, host) =>
        `${name} wird auf ${host} angelegt. Du kannst die Seite verlassen: Es läuft weiter.`,
      read: 'Angelegt. Jetzt werden die Server gelesen, damit das Projekt ihn kennt …',
    },
    ready: 'Alles ist bereit. Bisher wurde nichts geändert.',
    now: (host) => `Jetzt auf ${host} anlegen`,
    again: 'Nochmals prüfen',
    changed: 'Der Gast oder der Server wurde nach der Vorschau geändert. Prüf nochmals.',
    result: {
      blocked: 'So lässt er sich nicht anlegen. Behebe, was markiert ist, und prüf dann nochmals.',
      failed:
        'Es hat bei einem Fehler angehalten. Hier steht, was erledigt und was noch offen ist.',
      lost: 'Die Verbindung ist abgebrochen, aber der Server macht selbst weiter. Lies die Server in ein paar Minuten, um den Gast zu sehen.',
      password:
        'Der Server liess root mit diesem Passwort nicht hinein. Vielleicht ist es falsch, oder er nimmt nur Schlüssel an; dann verwende die Befehle weiter unten.',
      noAnswer: 'Der Server antwortet nicht, oder er zeigt jetzt einen anderen Host-Schlüssel.',
    },
    output: 'Ganze Ausgabe',
    done: (name, host) => `${name} wurde auf ${host} angelegt`,
    unread: 'Danach liessen sich die Server nicht lesen. Hol es unter „Alle Gäste“ nach.',
    iso: {
      title: 'Installations-ISO',
      drivers: 'CD mit den VirtIO-Treibern',
      none: 'Noch nicht gewählt',
      on: (nodes) => `auf ${nodes}`,
      hint: 'Fehlt es? In Proxmox VE: Speicher → ISO-Images → Von URL herunterladen, dann die Server neu lesen.',
      noServers: 'Das ISO wählst du, sobald die Server laufen und gelesen sind.',
      driversByHand:
        'Die Datei virtio-win.iso vom Fedora-Projekt, da wo sie liegt: z. B. local:iso/virtio-win.iso',
      byHand: 'Oder schreib, wo sie liegt',
      byHandHint:
        'Speicher, `:iso/` und der Name der Datei, z. B. local:iso/windows-server-2025.iso',
      driversHint:
        'Die Datei virtio-win.iso vom Fedora-Projekt: https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso',
      unread:
        'Noch kein Server hat gesagt, welche ISO-Dateien es gibt. Leg die Datei auf einen: Klick in Proxmox VE auf einen Server, dann auf seinen Speicher „local“ → ISO-Images → Hochladen oder Von URL herunterladen. Dann lies die Server neu und wähl sie hier.',
    },
    key: {
      title: 'Dein öffentlicher SSH-Schlüssel',
      hint: 'Damit meldest du dich an neuen VMs aus einer Vorlage und an Containern an. Er gilt für alle Gäste des Projekts. Der Kommentar hinter dem Schlüssel wird nicht gespeichert.',
    },
  },
  status: {
    name: {
      gone: 'Dort gelöscht?',
      different: 'Weicht ab',
      incomplete: 'Angaben fehlen',
      unread: 'Nicht gelesen',
      planned: 'Geplant',
      draft: 'Entwurf',
      matches: 'Stimmt überein',
    },
    next: {
      gone: 'Entscheiden',
      different: 'Vergleichen',
      incomplete: 'Ergänzen',
      unread: 'Server lesen',
      planned: 'Anlegen',
      draft: 'Einplanen',
    },
    onOldDisks: (host) =>
      `Zurzeit auf keinem Server. Was es von ihm gibt, liegt auf den alten Disks von ${host}: Behalte sie. Ein Schritt der offenen Änderung holt ihn zurück. Leg ihn nicht neu an.`,
    onNoServer: (host) =>
      `Zurzeit auf keinem Server: Er wurde von ${host} weggenommen. Seine Disks liegen auf einem Speicher, den es noch gibt. Ein Schritt der offenen Änderung holt ihn zurück. Leg ihn nicht neu an.`,
    onOldDisksGo: 'Zur Änderung',
    onNoServerName: 'Jetzt auf keinem Server',
    text: {
      different: 'Projekt und Server sagen nicht dasselbe. Was stimmt?',
      unread: 'Er sollte auf den Servern sein, aber seither wurden nicht alle gelesen.',
      draft: 'Nur eine Idee: Er zählt erst, wenn du ihn einplanst.',
      matches: 'Beim letzten Lesen entsprach der Server dem Projekt.',
      matchesNoNet:
        'Beim letzten Lesen entsprach der Server dem Projekt. Welches Netzwerk er nutzt, wurde nicht gelesen.',
    },
    planned: {
      later:
        'Steht erst in diesem Projekt. Anlegen lässt er sich, sobald die Server eingerichtet sind.',
      app: 'Steht erst in diesem Projekt. StrataProx legt ihn auf einem Server an, wenn du seinen Befehlen zustimmst.',
      commands:
        'Steht erst in diesem Projekt. Führ die Befehle weiter unten auf einem Server aus, um ihn anzulegen.',
    },
    create: { app: 'Jetzt anlegen', commands: 'Befehle zeigen' },
    on: (node, running) => `${node}, ${running ? 'läuft' : 'aus'}`,
    changeServer: (host) => `Den Befehl zeigen (auf ${host})`,
    diskMoved: 'Die Disk ist verschoben',
    takeValues: 'Werte übernehmen',
    inChange: (name) =>
      `Geändert in „${name}“: Der Server hat es noch nicht. Die Befehle dafür stehen unten.`,
    goneTitle: (n) =>
      n === 1
        ? 'Dieser Gast ist nicht mehr auf den Servern'
        : `${n} Gäste sind nicht mehr auf den Servern`,
    goneText:
      'Bei einem früheren Lesen gefunden, beim letzten nicht mehr. Dort gelöscht, oder neu anzulegen? Zählt erst wieder, wenn du entscheidest.',
    removeGone: 'Aus dem Projekt entfernen',
    planAgain: 'Wieder einplanen',
    removeAll: 'Alle aus dem Projekt entfernen',
    planAllAgain: 'Alle wieder einplanen',
    removeAllConfirm: (n) => `Diese ${n} Gäste aus dem Projekt entfernen?`,
  },
  tips: {
    title: (n) => `Tipps für diesen Gast (${n})`,
    intro: 'Nur, was für diese Art von Gast und seine Einstellungen zählt.',
    all: 'Ganze Anleitung',
    guideIntro:
      'VM oder Container, die richtigen Einstellungen, Geräte des Hosts und typische Fehler.',
  },
  hardware: {
    title: 'Geräte der Server',
    intro:
      'Karten, USB-Geräte und geteilte Ordner, die Gäste nutzen können, Stand letztes Lesen. Ein Mapping gibt einem Gerät im ganzen Cluster einen Namen.',
    name: 'Gerät',
    nodes: 'Server',
    mapping: 'Mapping',
    guests: 'Genutzt von',
    none: 'Kein Server hat ein Gerät für Gäste.',
    kind: {
      gpu: 'Grafikkarte',
      accelerator: 'Beschleuniger',
      media: 'Audio oder Video',
      network: 'Netzwerkkarte',
      storage: 'Disk-Controller',
      usb: 'USB-Controller',
      console: 'Bildschirm des Servers',
      other: 'Karte',
      usbDevice: 'USB-Gerät',
      folder: 'Ordner',
    },
  },
  usage: {
    sizing: {
      title: 'Was sie wirklich nutzen',
      text: 'Aus den Werten, die Proxmox VE im letzten Monat aufgezeichnet hat, mit Luft über dem höchsten.',
      fits: (n) => `Alle ${n} Gäste haben etwa, was sie brauchen.`,
      free: (gb, cores) =>
        `${[gb === '0' ? '' : `${gb} GB RAM`, cores === 0 ? '' : `${cores} Kerne`].filter(Boolean).join(' und ')} könnten für andere frei werden.`,
      large: (n) =>
        n === 1 ? '1 Gast hat mehr, als er nutzt' : `${n} Gäste haben mehr, als sie nutzen`,
      small: (n) => (n === 1 ? '1 Gast braucht mehr' : `${n} Gäste brauchen mehr`),
      ram: (has, enough) => `${has} → ${enough} GB`,
      cpu: (has, enough) => `${has} → ${enough} Kerne`,
      note: 'Ein Monatsende oder ein jährlicher Lauf ist vielleicht nicht dabei. Ändere einen Gast nach dem anderen; die meisten brauchen dafür einen Neustart.',
      more: (n) => `und ${n} weitere`,
    },
    title: 'Passen die Gäste?',
    planning:
      'Die Server sind noch geplant, darum zählt hier jeder Gast der Liste. Entwürfe zählen nicht.',
    running: (date) =>
      `Gäste, die auf den Servern laufen, Stand ${date}, und solche, die du noch planst.`,
    unread:
      'Die Gäste auf den Servern sind noch nicht gelesen, darum zählt hier jeder Gast der Liste.',
    ram: 'RAM',
    cpu: 'CPU',
    disk: 'Speicher der VMs',
    of: (used, total) => `${used} von ${total}`,
    oneDown: 'mit einem ausgefallenen Server',
    downNow: (hosts) => `ohne ${hosts}, zurzeit aus`,
    diskFree: (tb) => `${tb} frei`,
    diskOf: (tb) => `${tb} insgesamt; der Rest ist die Reserve für Ausfälle und Wachstum`,
    realComes: (tb, now) =>
      `${tb} mehr geplant; die Disks derer, die da sind, können bis ${now} wachsen`,
    noRoom: (names) =>
      `Haben so, wie es jetzt ist, nirgends Platz: ${names}. Die Seite jeder VM sagt, was fehlt.`,
    realFull: (id, percent) => `${id} ist laut letztem Lesen zu ${percent} % voll`,
    realLimit: (percent) =>
      `bis ${percent} % passen die Daten einer ausgefallenen Disk noch hinein`,
    vcpus: (n) => `${n} ${n === 1 ? 'vCPU' : 'vCPUs'}`,
    good: 'Passt',
    tight: 'Knapp',
    full: 'Passt nicht',
    tooFull: 'Zu voll für einen Ausfall',
    overloaded: 'Überlastet',
    perCore: (n) => `bei ${n} pro Kern`,
    notCounted: 'Die Planung rechnet noch nicht mit diesen Gästen.',
    noHardware: 'Gib CPU und RAM der Server ein, um zu sehen, ob die Gäste passen.',
    toHardware: 'Hardware eingeben',
    off: (count, cores, ram) =>
      `${count} ${count === 1 ? 'Gast ist' : 'Gäste sind'} ausgeschaltet und nicht mitgezählt: ${cores} vCPUs und ${ram} RAM mehr, wenn du ${count === 1 ? 'ihn' : 'sie'} startest.`,
    own: (cores, ram) =>
      `Die Planung rechnet mit deiner eigenen Zahl: ${cores} vCPUs und ${ram} RAM.`,
    useGuests: 'Gäste übernehmen',
  },
  os: {
    title: 'Betriebssystem',
    unknown: 'Nicht bekannt',
    from: {
      guest: 'Wie es der Gast beim letzten Lesen selbst angab.',
      project:
        'Wie in diesem Projekt gewählt. Beim letzten Lesen war der Gast aus oder gab keine Antwort.',
      type: 'Bekannt ist nur die Art, die in Proxmox VE eingestellt ist.',
    },
    howContainer:
      'Das genaue System sieht StrataProx, wenn der Container beim nächsten Lesen läuft.',
    howVm:
      'Das genaue System sieht StrataProx, wenn die VM beim nächsten Lesen läuft und der Guest Agent darin installiert ist.',
    old: 'Lies die Server mit dem aktuellen Sammelskript neu, um das genaue System zu sehen.',
    until: (month) => `Kostenlose Sicherheitsupdates bis ${month}.`,
    linked: (id, name) =>
      `Verknüpfter Klon der Vorlage ${id}${name ? ` (${name})` : ''}: Er braucht diese Vorlage, lösch sie also nicht.`,
  },
  memory: {
    title: 'Warum sein Speicher ausging',
    top: 'Wer in dem Moment am meisten brauchte',
    help: 'Was hilft',
    used: (process, used, limit) => `${process} brauchte ${used} der erlaubten ${limit} GB.`,
    filledPrograms: (programs, files) =>
      `Der Speicher war voll mit Programmen (${programs} GB), nicht mit Dateien im RAM (${files} GB).`,
    filledFiles: (programs, files) =>
      `Dateien im RAM belegten viel davon: ${files} GB, neben ${programs} GB von Programmen.`,
    pattern: (from, to) =>
      `Knapp wurde es immer zwischen ${from} und ${to}, an verschiedenen Tagen.`,
    tips: {
      server:
        'Der ganze Server war voll, dieser Gast kann also unschuldig sein. Gib den Gästen zusammen weniger RAM oder verschiebe einen auf einen anderen Server.',
      inside:
        'Etwas darin hat eine eigene Grenze, etwa ein Docker-Container. `docker stats --no-stream` zeigt diese Grenzen; erhöhe diese, nicht den RAM des ganzen Gastes.',
      files:
        'Dateien in `/tmp` und `/dev/shm` liegen im RAM. `df -h /tmp /dev/shm` im Gast zeigt, wie viel; lass das Programm sie stattdessen auf eine Disk legen.',
      alone: (process) =>
        `${process} brauchte allein einen grossen Teil. Mehr RAM verzögert das vielleicht nur: Finde heraus, woran er arbeitete, und sieh nach, ob es ein Update gibt.`,
      sum: 'Kein einzelnes Programm war schuld, sondern alle zusammen. Gib ihm mehr RAM oder lege einen der Dienste in einen eigenen Gast.',
      job: 'Wahrscheinlich läuft dann ein Job, etwa ein Backup, ein Scan oder eine Wartung. Verschiebe ihn oder verteile mehrere Jobs über die Nacht.',
      plex: 'Plex braucht seinen Transcoder auch für Arbeiten im Hintergrund. Sieh dir in seinen Einstellungen unter den geplanten Aufgaben die Zeiten und die ausführliche Medienanalyse an, und bei der Mediathek die Vorschaubilder für Videos. Schalte eines nach dem anderen aus, um die Ursache zu finden.',
      jellyfin:
        'Jellyfin braucht ffmpeg auch für Arbeiten im Hintergrund. Sieh dir in seinem Dashboard unter den geplanten Aufgaben die Trickplay-Bilder, die Kapitelbilder und den Scan nach Mediensegmenten an. Schalte eines nach dem anderen aus, um die Ursache zu finden.',
      ffmpeg:
        'ffmpeg wird von einem anderen Programm gestartet, etwa Jellyfin, Emby oder Frigate. Sieh dort nach, welcher Job dann lief.',
      noSwap:
        'Lass seinen Swap auf 0: So wurde nur etwas in diesem Gast beendet, und der Swap des Servers blieb frei.',
    },
  },
  now: {
    title: 'Wie es ihm jetzt geht',
    runsOn: 'Läuft auf',
    was: { running: 'war an', off: 'war aus' },
    readAt: (at) => `Gelesen am ${at}`,
    doubt: (at) =>
      `So war es am ${at}. Wie es jetzt ist, ist nicht bekannt: Die Server wurden seither nicht gelesen.`,
    running: 'ist an',
    off: 'ist aus',
    cpu: 'CPU',
    cores: (n) => (n === 1 ? '1 Kern' : `${n} Kerne`),
    ram: 'RAM',
    gb: (n) => `${n} GB`,
    peak: (percent) => `höchstens ${percent} % in einem Monat`,
    peakUnknown: 'Last nicht gelesen',
    backup: 'Letztes Backup',
    sound: 'geprüft, in Ordnung',
    unchecked: 'noch nicht geprüft',
    damaged: 'beschädigt',
    none: 'Es gibt kein Backup',
    toBackup: 'Backups, und jetzt eines machen',
    tested: 'Wiederherstellung getestet',
    inJob: 'in einem Job; seine Backups wurden nicht gelesen',
    onboot: 'Startet beim Booten',
    ha: 'Startet anderswo neu (HA)',
    yes: 'ja',
    no: 'nein',
    unknown: 'nicht bekannt',
  },
  table: {
    emptyWhy: (columns, read, connected) =>
      read
        ? `Leer, weil die Server es nicht gesagt haben: ${columns}. ${connected ? 'Die Verbindung liest noch mit einem älteren Skript.' : 'Lies sie mit dem aktuellen Skript neu.'}`
        : `Leer, weil die Server noch nicht gelesen wurden: ${columns}.`,
    emptyPlanned: (columns) =>
      `Leer, weil diese Gäste erst geplant und noch auf keinem Server sind: ${columns}.`,
    emptyRenew: 'Die Verbindung neu einrichten',
    emptyRead: 'Die Server lesen',
    open: 'Gäste vergleichen',
    title: 'Gäste vergleichen',
    intro:
      'Alles, was über jeden Gast bekannt ist, nebeneinander. Klick auf eine Spalte, um danach zu sortieren, und auf einen Namen, um den Gast zu öffnen: Dort änderst du ihn und siehst, was das für den Server heisst.',
    show: 'Spalten',
    views: {
      overview: 'Überblick',
      resources: 'Ressourcen',
      network: 'Netzwerk',
      protection: 'Schutz',
      all: 'Alles',
    },
    power: {
      label: 'An oder aus',
      all: 'An und aus',
      on: 'Nur laufende',
      off: 'Nur ausgeschaltete',
    },
    csv: 'Als CSV speichern',
    legend: 'Gelb: einen Blick wert. Gepunktet: mehr beim Daraufzeigen oder Antippen.',
    col: {
      id: 'ID',
      name: 'Name',
      status: 'Stand',
      kind: 'Art',
      system: 'System',
      updates: 'Updates bis',
      node: 'Server',
      power: 'An',
      cores: 'Kerne',
      cpuPeak: 'CPU-Spitze',
      memory: 'RAM (GB)',
      ramPeak: 'RAM-Spitze',
      swap: 'Swap (MB)',
      swapUsed: 'Swap benutzt (GB)',
      killed: 'Beendet',
      disk: 'Disk (GB)',
      storage: 'Speicher',
      network: 'Netzwerk',
      address: 'IP-Adresse',
      gateway: 'Gateway',
      backup: 'Backup-Job',
      lastBackup: 'Neustes Backup',
      backups: 'Backups',
      backupSize: 'Backup-Grösse (GB)',
      snapshots: 'Snapshots',
      onboot: 'Startet beim Booten',
      ha: 'HA',
      agent: 'Guest Agent',
      cpuType: 'CPU-Typ',
      device: 'Gerät',
      folders: 'Geteilte Ordner',
      pool: 'Pool',
      tags: 'Tags',
      purpose: 'Zweck',
      notes: 'Warnungen',
    },
    cell: {
      beforeDedup: 'Grösse des neusten Backups, vor der Deduplizierung',
      yes: 'ja',
      no: 'nein',
      none: 'keines',
      partly: 'teilweise',
      running: 'läuft',
      off: 'aus',
      on: 'ein',
      answers: 'antwortet',
      silent: 'keine Antwort',
      cores: 'Kernen',
      onServer: (value) => `Auf dem Server: ${value}`,
      ofHas: (peak, has) => `Höchstens ${peak} von ${has} im letzten Monat`,
      inStorage: (storage) => `In ${storage}`,
      damaged: (storage) => `Beschädigt, in ${storage}`,
      oldest: (date) => `Der älteste vom ${date}`,
    },
  },
  list: {
    title: 'Gäste dieses Projekts',
    createVm: 'VM planen',
    createContainer: 'Container planen',
    intro: (tag) =>
      `Alle VMs und Container, die im Projekt gespeichert sind. Die Befehle geben jedem Gast den Tag „${tag}“, so findest du ihn auch in der Oberfläche von Proxmox VE.`,
    col: {
      id: 'ID',
      name: 'Name',
      status: 'Stand',
      cores: 'Kerne',
      memory: 'RAM (GB)',
      disk: 'Disk (GB)',
      next: 'Nächster Schritt, Kopieren, Löschen',
    },
    search: 'Name, ID, System, Adresse, Zweck suchen …',
    filterStatus: 'Stand',
    filterKind: 'Art',
    allStates: 'Jeder Stand',
    allKinds: 'VMs und Container',
    onlyVms: 'Nur VMs',
    onlyContainers: 'Nur Container',
    shown: (n, all) => `${n} von ${all} Gästen.`,
    showAll: 'Alle zeigen',
    removed: (name) => `${name} wurde aus dem Projekt entfernt.`,
    bringBack: 'Zurückholen',
    coming: (n) =>
      `${n} weitere ${n === 1 ? 'VM steht' : 'VMs stehen'} auf der Liste derer, die noch hierher umziehen. In den Summen zählen sie mit.`,
    toMoves: 'Zur Liste',
    empty: 'Noch keine Gäste. Plane oben den ersten oder übernimm weiter unten bestehende.',
    system: {
      linux: 'Linux-VM',
      cloud: 'Linux-VM',
      windows: 'Windows-VM',
      container: 'Container',
      vm: 'VM',
    },
    size: (cores, memory, disk) =>
      `${cores} ${cores === 1 ? 'Kern' : 'Kerne'} · ${memory} GB RAM · ${disk} GB Disk`,
    total: (count) => `${count} ${count === 1 ? 'Gast' : 'Gäste'}`,
    copy: (name) => `${name} kopieren`,
    remove: (name) => `${name} entfernen`,
    removeConfirm: (name) =>
      `„${name}“ aus dem Projekt entfernen? Der Gast auf den Servern bleibt, wie er ist.`,
    removePlanned: (name) =>
      `„${name}“ aus dem Projekt entfernen? Er war nur geplant: Auf den Servern ist nichts davon.`,
    draft: 'Entwurf',
    draftsHint: 'Entwürfe sind nicht in der Summe und nicht in der Dokumentation.',
    adopted: 'Von einem Server übernommen: Einige Angaben fehlen.',
    gaps: {
      noBackup: 'Kein Backup-Job schliesst diesen Gast ein.',
      haCard: (address) =>
        `Unter Hochverfügbarkeit, nutzt aber die Karte ${address} genau dieses Servers: Auf einem anderen kann er nicht starten. Leg unter Rechenzentrum → Resource Mappings ein Mapping an, oder nimm ihn aus der HA.`,
      disks: (disks) => `Nicht im Backup: ${disks}.`,
      snapshots: (n, date) =>
        n === 1 ? `Alter Snapshot vom ${date}.` : `${n} Snapshots, der älteste vom ${date}.`,
      agent: 'Der Guest Agent ist aus.',
      agentSilent:
        'Der Guest Agent ist eingeschaltet, antwortet aber nicht: Installiere ihn in der VM.',
      unsupported: (system, month) =>
        `${system} bekommt seit ${month} keine kostenlosen Sicherheitsupdates mehr.`,
      autostart: 'Startet nicht mit dem Server.',
      ramLarge: (peak, has, enough) =>
        `Nutzte in einem Monat nie mehr als ${peak} seiner ${has} GB: ${enough} GB würden genügen.`,
      cpuLarge: (peak, has, enough) =>
        `Nutzte in einem Monat nie mehr als ${peak} seiner ${has} Kerne: ${enough} würden genügen.`,
      cpuSmall: 'Braucht oft alle seine Kerne: Gib ihm mehr.',
      ramFullOnce: (time) => `Sein RAM war einmal fast voll, etwa am ${time}.`,
      ramFullDays: (days, time) =>
        `Sein RAM war im letzten Monat an ${days} Tagen fast voll, zuletzt etwa am ${time}.`,
      ramSince: (used, has) => `Seither brauchte er höchstens ${used} von ${has} GB.`,
      ramMore: 'Gib ihm mehr oder suche, was ihn füllt.',
      ramOnceUndated: 'Sein RAM war irgendwann im letzten Monat fast voll.',
      killedLast: (n, process, time) =>
        n === 1
          ? `Am ${time} ging ihm der Speicher aus: Linux hat ${process} beendet.`
          : `Ihm ging der Speicher aus, und Linux hat seit seinem Start ${n} Prozesse beendet, zuletzt ${process} am ${time}.`,
      killedNoLog: 'Welcher und wann, weiss das Protokoll des Servers nicht mehr.',
      killedBy: {
        inside:
          'Das war nicht seine eigene Grenze, sondern eine in ihm, etwa die eines Docker-Containers.',
        server: 'Der ganze Server hatte da keinen Speicher mehr.',
      },
      killed: (n) =>
        `Sein Speicher war voll: Seit seinem Start ${n === 1 ? 'wurde 1 Prozess' : `wurden ${n} Prozesse`} beendet.`,
      swap: (gb) => `Nutzt ${gb} GB vom Swap des Servers.`,
      cpu: (type) => `Sehr alter CPU-Typ: ${type}.`,
    },
    problems: {
      storageElsewhere: (storage, host, on) =>
        `Den Speicher ${storage} gibt es nur auf ${on}, und dieser läuft auf ${host}: Verschieb ihn zuerst dorthin, oder wähle einen Speicher, den ${host} hat.`,
      name: (id) => `Gast ${id} hat denselben Namen.`,
      address: (ip, name) => `${name} nutzt die Adresse ${ip} schon.`,
      storage: (id) => `Den Speicher ${id} gibt es im Plan nicht.`,
      network: (id) => `Das Netzwerk ${id} gibt es im Plan nicht.`,
      noMemory: (need, host, free) =>
        `Kein Server hat ${need} GB Arbeitsspeicher frei: Am meisten hat ${host}, ${free} GB.`,
      noSpace: (id, need, free) =>
        `${id} hat ${free} GB Platz dafür, die geplanten Disks brauchen ${need} GB.`,
    },
  },
  check: {
    title: 'Server lesen',
    intro:
      'Zeigt, welche Gäste auf den Servern sind, was von deinen Angaben abweicht und was das Projekt noch nicht kennt. Verglichen werden Name, Kerne, RAM, Boot-Disk, Netzwerk, Pool, Starten beim Booten, Hochverfügbarkeit und der Swap von Containern.',
    readAt: (date) => `Stand: ${date}`,
    none: 'Alle Gäste auf den Servern sind im Projekt.',
    template: (host) => `Vorlage auf ${host}`,
    templates: (names) => `Vorlagen sind keine Gäste und nicht mitgezählt: ${names}.`,
    partial: 'Noch nicht alle geplanten Server wurden gelesen.',
    unknownTitle: 'Auf den Servern, aber nicht im Projekt',
    adopt: 'Übernehmen',
    adoptOne: (name) => `${name} übernehmen`,
    adoptAll: 'Alle übernehmen',
    running: 'läuft',
    stopped: 'gestoppt',
    state: {
      created: (node, status) => `Auf ${node}, ${status}`,
      different: (node, status) => `Auf ${node}, ${status}, mit Abweichungen`,
      missing: 'Auf den Servern nicht gefunden',
      unread: 'Auf den bisher gelesenen Servern nicht gefunden',
    },
    differences: {
      storage: (plan, was) =>
        `Speicher: ${plan || 'der erste'} im Projekt, bisher ${was || 'der erste'} auf dem Server. Die Disk zu verschieben ist ein eigener Schritt, und kein Lesen sagt, wo sie liegt.`,
      other: (name) => `Diese ID gehört auf den Servern einem anderen Gast: ${name}.`,
      name: (real) => `Dort heisst er ${real}.`,
      cores: (plan, real) => `Kerne: ${plan} im Projekt, ${real} auf dem Server.`,
      memory: (plan, real) => `RAM: ${plan} GB im Projekt, ${real} GB auf dem Server.`,
      disk: (plan, real) => `Disk: ${plan} GB im Projekt, ${real} GB auf dem Server.`,
      swap: (plan, real) => `Swap: ${plan} MB im Projekt, ${real} MB auf dem Server.`,
      onboot: (plan) =>
        `„Beim Booten starten“: im Projekt ${plan ? 'eingeschaltet' : 'ausgeschaltet'}, auf dem Server ${plan ? 'ausgeschaltet' : 'eingeschaltet'}.`,
      ha: (plan) =>
        `Hochverfügbarkeit: ${plan ? 'ein' : 'aus'} im Projekt, ${plan ? 'aus' : 'ein'} auf dem Server.`,
      pool: (plan, real) =>
        `Pool: ${plan || 'keiner'} im Projekt, ${real || 'keiner'} auf dem Server.`,
      network: (plan, real) => `Netz: ${plan} im Projekt, ${real} auf dem Server.`,
    },
    tag: 'Sein Tag „strataprox“ fehlt. Der Befehl dafür steht unter „Befehle“.',
  },
  change: {
    title: 'Auf den Servern ändern',
    intro:
      'Diesen Gast gibt es schon. Diese Befehle bringen ihn auf den Stand des Projekts, ausgehend vom letzten Lesen: Führ sie auf dem Server aus. StrataProx selbst ändert hier nichts.',
    nothing: 'Nichts auszuführen: Beim letzten Lesen entsprach der Gast dem Projekt.',
    notCompared:
      'Diese Befehle lassen weg: Speicher, Netzwerk, IP-Adresse, weitere Disks und Netzwerkkarten, Geräte und geteilte Ordner. Änderst du hier etwas davon, ändere es auch auf dem Server.',
    all: 'Alle Befehle, wie für einen neuen Gast',
    restart: 'wirkt nach dem Herunterfahren und Starten der VM',
    whichDisk: 'die Boot-Disk; ist es nicht scsi0, die nächste Zeile anpassen',
    partition:
      'Ist die Disk grösser, vergrössere auch Partition und Dateisystem in der VM. Cloud-Images machen das beim nächsten Start selbst.',
    noShrink:
      'Die Disk auf dem Server ist grösser als im Projekt. Verkleinern würde Daten zerstören, deshalb gibt es dafür keinen Befehl. Trag hier die echte Grösse ein.',
    otherGuest: (name) =>
      `Auf den Servern gehört diese ID zu „${name}“. Die Befehle benennen diesen Gast um. Ist es ein anderer, wähl hier stattdessen eine andere ID.`,
  },
  comments: {
    newMapping: 'einmal: das Mapping, mit dem Gerät jedes Servers',
    onlyOn: (nodes) => `nur auf: ${nodes}`,
    cloneOn: (node) => `die Vorlage gibt es schon; auf ${node} ausführen`,
    onHost: 'auf dem Host',
    folderThere: 'der Ordner muss eingehängt sein',
    allMounts: 'muss jedes Dataset auflisten',
    entryFirst:
      'der Eintrag kommt an den Anfang: am Ende könnte er in einem Snapshot-Abschnitt landen',
    isoList: 'Namen der ISO-Dateien',
    templateOnce: 'einmal: die Vorlage',
    perVm: 'für jede VM',
    poolOnce: 'der Pool, falls es ihn noch nicht gibt',
    template: (system) => `neuste Vorlage von ${system}`,
    enter: 'eine root-Shell im Container',
    ha: 'ab jetzt überwacht HA den Gast',
    renderNode: 'die Karte ist renderD128; eine zweite ist renderD129',
    containerRuns: 'der Container muss laufen',
    cardFile: 'ihre Nummer kann sich ändern, darum wird sie nachgesehen',
    otherRender: (host, file) => `auf ${host} ist dieselbe Karte ${file}`,
    nvidiaHost: 'der Treiber auf dem Host läuft',
    nvidiaNodes: 'legt die Gerätedateien an; auch nach jedem Start des Hosts nötig',
    nvidiaGuest: 'im Container: dieselbe Treiberversion, mit --no-kernel-module',
    findCard: 'Adresse und ID der Karte',
    mapCard:
      'Rechenzentrum → Resource Mappings → PCI: eine Zuordnung „gpu“ mit der Karte jedes Servers anlegen',
    pciExample: 'z. B. 0000:01:00 für alle Funktionen der Karte',
    usbSerial: 'welcher Stick welche Gerätedatei ist',
    dialout: 'Gruppe 20 ist dialout',
    usbFind: 'die ID sieht aus wie 10c4:ea60',
    mapUsb: 'einmal: das Mapping; Server ohne so einen Stick weglassen',
    mapFolder: 'einmal: das Mapping, der Name des Ordners im Cluster; der Ordner muss existieren',
    everyServer: 'auf jedem Server',
    virtiofsd: 'der Dienst hinter geteilten Ordnern',
  },
};
