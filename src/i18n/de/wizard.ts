// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { wizard as en } from '../en/wizard.ts';
import type { Translation } from '../types.ts';

export const wizard: Translation<typeof en> = {
  uplinks: {
    ways: (letters, n) => (n === 1 ? `Switch ${letters}` : `Switches ${letters}`),
    option: (sw, room) => `Switch ${sw} · ${room}`,
  },
  inactive: {
    noStorageTraffic: 'Hier ohne Wirkung: In diesem Plan läuft kein Speicherverkehr über das Netz.',
    hbaOnly:
      'Hier ohne Wirkung: Das SAN wird über FC- oder SAS-Karten erreicht, nicht über das Ethernet-Netz.',
    fullMesh: 'Hier ohne Wirkung: Der Full Mesh ist bereits ein eigenes Speichernetz.',
    meshNeedsCephOrZfs:
      'Hier ohne Wirkung: Ein Full Mesh trägt Ceph oder ZFS-Replikation zwischen den Servern; ein SAN oder NAS braucht geswitchte Pfade.',
    standalone: 'Hier ohne Wirkung: Ein einzelner Server hat keinen anderen Server zum Verbinden.',
    sasOneArray:
      'Hier ohne Wirkung: Ein gespiegeltes Paar (z. B. HyperMetro) braucht die Server über FC oder Ethernet, über zwei Switches zu beiden Arrays; SAS verbindet einen Server direkt mit einem Array.',
  },
  cluster: {
    nodeCount: 'Anzahl Server',
    nodeCountHintLarge:
      'Grosser Cluster: Corosync braucht eigene, redundante Links und sorgfältiges Tuning.',
    suggested: {
      one: 'Für einen Server schlägt StrataProx ZFS auf eigenen Disks vor, ohne HA.',
      two: 'Für zwei Server schlägt StrataProx ZFS vor, das die Gäste auf den anderen Server kopiert, und ein QDevice für die entscheidende Stimme.',
      more: 'Ab drei Servern schlägt StrataProx Ceph mit HA vor.',
      follows: 'Das folgt der Anzahl Server, bis du etwas anderes wählst.',
    },
    clusterName: 'Clustername',
    clusterNameHint: 'Max. 15 Zeichen; nach dem Erstellen nicht mehr änderbar.',
    haRequired: 'Hochverfügbarkeit (HA) erforderlich',
    qdeviceHintEven:
      'Bei einer geraden Serverzahl bleiben nach einer Teilung beide Hälften ohne Mehrheit. Ein kleiner externer Host mit corosync-qnetd (VM an anderer Stelle, Raspberry Pi, PBS-Host) liefert die entscheidende Stimme.',
    qdeviceHintOdd: (votes) =>
      `Optional bei ungerader Anzahl: Das QDevice hält dann ${votes} Stimmen (Proxmox' Last-Man-Standing-Modus). Es hilft einem gestreckten Cluster mit ungleichen Räumen, z. B. 2 + 1 Server, den Verlust jedes Raums zu überstehen; sonst bringt es wenig und wird zu einem Ausfallpunkt für das Quorum.`,
    qdeviceGuide: 'Wann ein QDevice hilft, und was zwei Server für HA brauchen',
    qdeviceGuideText: 'Zum Lesen; die Befehle stehen im Bereitstellungsplan',
    qdeviceDualLabel: 'QDevice angeschlossen an',
    qdeviceDualDescription:
      'Beide gewählt: eine zweite NIC am anderen Switch, so bleibt seine Stimme bei einem Switch-Ausfall erhalten.',
    sites: {
      title: 'Räume',
      description:
        'Ein Raum hat eigene Stromversorgung und eigenen Brandschutz: ein Serverraum, ein Rack-Raum oder ein Gebäude. Was in einem Raum steht, fällt mit ihm aus. Stehen Server in Raum A und B, übersteht der Cluster den Verlust eines Raums; das QDevice gehört dann in Raum C.',
      name: (letter) => `Raum ${letter}`,
      namePlaceholder: (letter) =>
        `z. B. ${({ A: 'RZ Nord', B: 'RZ Süd', C: 'Technikraum', D: 'Aussenstelle' } as Record<string, string>)[letter] ?? ''}`,
      /** The place of the copy, while nobody has given it a name. */
      elsewhere: 'Anderer Ort',
      roomOption: (name) => (name.length === 1 ? `Raum ${name}` : name),
      howMany: 'In wie vielen Räumen stehen die Server?',
      howManyHint:
        'Zwei auch dann, wenn es zwei Gebäude sind. Die Switches, die Kabel, das QDevice und der Backup-Server richten sich danach. Welches Gerät wo steht, sagst du unter Räume & Strom.',
      howManyOf: { one: 'In einem', two: 'In zwei' },
      placeTitle: 'Was steht wo?',
      parts: {
        switch: 'Switch',
        switchOf: (letter) => `Switch ${letter}`,
        backup: 'Backup-Server',
        qdevice: 'QDevice',
        pdm: 'Datacenter Manager',
        router: 'Firewall oder Router',
        offsite: (room) => `Offsite-Kopie (${room})`,
      },
      between: {
        title: 'Was verbindet die beiden Räume?',
        text: (fibres, other) =>
          `Der Plan hat ${[fibres ? `${fibres} einzelne Fasern` : '', other ? `${other} ${other === 1 ? 'Kupfer- oder fertiges Kabel' : 'Kupfer- oder fertige Kabel'}` : ''].filter(Boolean).join(' und ')} zwischen Raum A und B:`,
        none: 'Kein Kabel des Plans geht von einem Raum in den anderen.',
        line: (n, what, kind) => `${n} × ${what} (${kind})`,
        servers: 'Server zum Switch',
        mesh: 'zwischen den Servern',
        ways: {
          direct: {
            label: 'Kabel direkt durchgezogen',
            text: 'Die Räume liegen nah beieinander im selben Gebäude, und die Kabel des Plans reichen.',
          },
          fibre: {
            label: 'Glasfasern des Gebäudes',
            text: 'Eine Leitung mit Patchfeldern an beiden Enden, wie zwischen zwei Gebäuden.',
          },
          none: { label: 'Noch nichts', text: 'Sie muss erst verlegt oder gemietet werden.' },
        },
        fibres: 'Freie einzelne Fasern',
        fibresHint: 'Wie es die Person sagt, die die Leitung betreut; leer = nicht bekannt.',
        less: 'Jeder Server hat ein Kabel zu beiden Switches, darum gehen diese hinüber. Zwei Switches in jedem Raum, verbunden mit zwei oder vier Fasern, brauchen viel weniger Leitungen; StrataProx plant insgesamt zwei Switches, sprich darum mit deinem Netzwerk-Lieferanten.',
      },
    },
  },
  serverMark: {
    assumed: 'angenommen',
    assumedTitle:
      'Kein Server sagt das. StrataProx nimmt es an, bis du es bestätigst oder änderst.',
    right: 'Es stimmt',
    from: 'vom Server',
    fromTitle: (hosts) => `Gelesen von ${hosts}`,
    differs: (hosts, count, value) => `${hosts} ${count === 1 ? 'meldet' : 'melden'} ${value}`,
  },
  purpose: {
    question: 'Wofür ist es?',
    production: 'Produktion',
    productionDescription:
      'Andere verlassen sich darauf. Ein einzelnes Kabel oder ein einzelner Switch, der alles stoppen kann, gilt als kritisch oder als Warnung.',
    homelab: 'Homelab oder Test',
    homelabDescription:
      'Ein Ausfall ist verkraftbar. Ein Port, ein Switch oder eine Boot-Disk ist in Ordnung und wird nur vermerkt. Backups und Quorum werden so streng geprüft wie in der Produktion.',
    onePort: 'Ein Port pro Server ist im Homelab üblich, in der Produktion aber kritisch.',
    itIsHomelab: 'Das ist ein Homelab',
  },
  mode: {
    question: 'Wie weit sind die Server?',
    bareReadLine: 'Vom USB-Stick gelesen oder von Hand eingetragen',
    bareRead:
      'StrataProx liest ihre Hardware über einen USB-Stick, oder du trägst sie von Hand ein. Mit demselben Stick wird später Proxmox VE installiert.',
    states: {
      planned: {
        label: 'Noch nicht gekauft',
        description:
          'Du planst alles und gibst die Hardware von Hand ein. Die Server stehen auf der Bestellliste; sind einige schon da, hak sie dort an.',
        line: 'Sie kommen auf die Bestellliste',
      },
      bare: {
        label: 'Da, ohne Proxmox VE',
        description:
          'Nichts vorzubereiten: Gib ein, was du von ihrer Hardware weisst. Der Bereitstellungsplan installiert Proxmox VE, danach vergleicht StrataProx die echte Hardware mit deiner Planung.',
        line: 'Du trägst ihre Hardware ein',
      },
      installed: {
        label: 'Proxmox VE ist installiert',
        description:
          'StrataProx liest die Hardware von den Servern. Die Installation entfällt im Bereitstellungsplan.',
        line: 'StrataProx liest ihre Hardware',
      },
    },
  },
  inventory: {
    stepTitle: 'Deine Server lesen',
    railRead: (read, planned) => `${read} von ${planned} gelesen`,
    open: 'Von Servern lesen …',
    title: 'Von Servern lesen',
    intro:
      'Lies die Server, die schon da sind. Pro Server siehst du, was vom Plan abweicht, bevor du es übernimmst: Hostnamen und Adressen, CPU und RAM, Ports und ihre Namen, Boot- und Ceph-Disks.',
    collected: 'Bereits gelesen',
    forget: (host) => `Gelesene Daten von ${host} vergessen`,
    script: 'Sammelskript',
    steps: {
      run: '1. Das Sammelskript auf einem Server ausführen, als root',
      cluster: '# Ein Server eines Clusters liest alle:',
      hosts: '# Solange es keinen Cluster gibt, die anderen Server nennen:',
      scriptHint:
        'Kopier es auf den Server oder lade es herunter. Ist deines älter als diese Version, nimm dieses: Es liest mehr.',
      privacy:
        'Es liest nur und ändert nichts. Es schreibt eine Datei nach /root und zeigt ihren Namen: Kopier diese Datei auf deinen Computer. Sie enthält Namen, Adressen, MAC-Adressen und Seriennummern, die Namen der Konten und was sie dürfen, die Firewall-Regeln und wer die Benachrichtigungen bekommt, aber keine Passwörter oder Schlüssel. Auf der Website liest sie dein Browser und schickt sie nirgendwohin; ein eigenes StrataProx behält das Gelesene auf seiner Maschine.',
      load: '2. Seine Datei laden',
    },
    drop: 'Dateien des Sammelskripts hier ablegen (mehrere auf einmal)',
    choose: 'Dateien wählen',
    paste: 'Oder die Ausgabe von bash strataprox-collect.sh --stdout einfügen',
    pasted: 'Eingefügte Ausgabe',
    read: 'Lesen',
    moreServers: (read, planned) => `Du hast ${read} Server gelesen, der Plan hat ${planned}.`,
    planServers: (n) => `${n} Server planen`,
    loadAs: 'Laden als',
    remove: (name) => `${name} entfernen`,
    kind: { change: 'Änderung', same: 'Passt', note: 'Hinweis' },
    errors: {
      empty: 'Die Datei ist leer.',
      notJson:
        'Das ist kein JSON. Die Datei des Sammelskripts laden oder alles einfügen, was er mit --stdout ausgegeben hat.',
      project:
        'Das ist ein gespeichertes Projekt und keine Datei, die von Servern gelesen wurde. Öffne es unter Projekte → Neues Projekt → Eine Projektdatei.',
      notCollector: 'Dieses JSON stammt nicht vom Sammelskript von StrataProx.',
      version:
        'Diese Datei stammt von einer anderen Version des Sammelskripts. Das Skript oben erneut herunterladen und ausführen.',
      backupServer: 'Das ist ein Backup-Server, kein Server des Clusters.',
      noNics:
        'Die Datei enthält keine Netzwerkports. Lief das Sammelskript auf dem Proxmox-Server?',
      unreachable: (detail) =>
        `Das Sammelskript konnte diesen Server nicht lesen${detail ? `: ${detail}` : ''}. Prüfen, ob er läuft und per SSH als root erreichbar ist, dann erneut ausführen oder das Sammelskript direkt auf diesem Server laufen lassen.`,
    },
    apply: (n) => `${n} ${n === 1 ? 'Änderung' : 'Änderungen'} übernehmen`,
    applyAll: (n) => `Alle ${n} Server übernehmen`,
    readAt: (time) => `Gelesen am ${time}`,
    kept: 'Der Plan sagt dasselbe. Das Projekt verwendet jetzt diesen Stand.',
    useRead: 'Diesen Stand verwenden',
    olderLeftOut:
      'Ein älterer Stand dieses Servers wurde auch geladen. Dieser neuere bleibt bestehen.',
    newerThere: 'Das Projekt hat schon einen neueren Stand dieses Servers.',
    applied: (host) => `Als ${host} übernommen.`,
    close: 'Schliessen',
  },

  compute: {
    model: 'Servermodell',
    modelHint: 'Für die Bestellliste. StrataProx prüft nicht, was hineinpasst.',
    description:
      'Lass leer, was du noch nicht weisst: Es bleibt ein offener Punkt, bis du es angibst.',
    loadFrom: 'Woher kommt die Last?',
    fromGuests: 'Summe der Gäste',
    fromOwn: 'Eigene Zahl',
    noGuests: 'Noch keine Gäste',
    guestSum: (count, cores, ram) =>
      `${count} ${count === 1 ? 'Gast' : 'Gäste'}: ${cores} vCPUs, ${ram} RAM`,
    guestSumNote:
      'Folgt den VMs und Containern dieses Projekts: laufende und geplante, ohne Entwürfe und ohne ausgeschaltete. Für eine Reserve wähl „Eigene Zahl“.',
    cores: 'Kerne pro CPU',
    coresHint: 'Physische Kerne laut Datenblatt, keine Threads (Hyper-Threading/SMT).',
    sockets: 'CPUs pro Server',
    ram: 'RAM pro Server (GB)',
    vcpu: 'vCPUs aller Gäste',
    vcpuHint: 'VMs und Container zusammen.',
    count: 'Wie viele VMs werden es?',
    countOwn: 'Die Summen darunter sind deine eigenen; diese Zahl ändert sie nicht.',
    countHint: (ram, vcpus) =>
      `Nur wenn du die Summen noch nicht kennst: StrataProx trägt dann für jede ${ram} GB RAM und ${vcpus} vCPUs ein, wie sie ein Büro-Server meist hat. Korrigiere danach die beiden Summen.`,
    guestRam: 'RAM aller Gäste (GB)',
    guestRamHint: 'Konfigurierter Speicher, VMs und Container zusammen.',
    unit: 'GB',
  },
  hardware: {
    every: 'In jedem Server',
    one: 'Im Server',
    offer: (cores, ram) =>
      `Für das, was laufen soll, reichen ${cores} Kerne und ${ram} GB RAM in jedem Server, auch wenn einer ausfällt.`,
    takeOffer: 'Diese nehmen',
    everyHint: 'Was hier steht, gilt für alle Server. Weicht einer ab, sag es bei diesem Server.',
    perServer: 'Server für Server',
    coresEach: 'Kerne je CPU',
    model: 'Modell, z. B. Hersteller und Typ',
    card: 'Karte für Passthrough',
    other: 'Ein Server ist anders …',
    edit: 'Seine Hardware ändern',
    otherOn: (host) => `Die Hardware von ${host} weicht von den anderen ab`,
    otherIn: 'Ein Server weicht ab …',
    ports: 'Seine Netzwerkports weichen ab …',
    differs: 'weicht von den anderen ab',
    cpu: (cpus, cores) => `${cpus} × ${cores} Kerne`,
    cpuOpen: 'Kerne offen',
    ramOpen: 'RAM offen',
    forGuests: (gb) => `${gb} für VMs`,
    found: (names) => `Darin gefunden: ${names}`,
    parts: { pve: 'Proxmox VE', zfs: 'ZFS', ceph: 'Ceph', guests: 'für VMs und Container' },
    partsHint:
      'Gerechnet wird mit 4 GB für Proxmox VE, 10 % des RAM für ZFS (höchstens 16 GB), 4 GB für jede Ceph-Disk und 2 GB für einen Monitor.',
  },
  load: {
    noHardware: 'Gib oben Kerne und RAM der Server ein, dann siehst du, was darauf passt.',
    of: (used, all) => `${used} von ${all} geplant`,
    room: (all) => `Platz für ${all}`,
    less: (n) => `${n}, wenn ein Server fehlt`,
    perCore: (n) => `${n} vCPUs pro Kern`,
    ha: 'VMs auf einem anderen Server neu starten, wenn einer ausfällt (HA)',
    haHint:
      'Dafür muss der Platz eines Servers frei bleiben: Die Balken oben zeigen, bis wohin. Ohne HA startest du die VMs selbst wieder. HA überwacht die, die du unten auswählst, und hilft nur, wenn ihre Disks auf einem Speicher liegen, den die anderen Server erreichen.',
    watchLabel: 'Welche Gäste die Hochverfügbarkeit überwacht',
    watch: {
      title: (on, all) => `Wen überwacht sie? ${on} von ${all}, die wechseln können`,
      all: (n) => `Auch die anderen ${n} überwachen`,
      bound: (names) =>
        `Diese kann sie anderswo nicht starten, weil kein anderer Server ihre Disks erreicht: ${names}`,
    },
    vmIds: 'Nummernbereich der VMs (optional)',
    vmIdsHint:
      'Proxmox VE gibt jeder VM und jedem Container eine Nummer, ab 100. Einen eigenen Bereich brauchst du nur bei mehreren Clustern: Dann gibt es keine Nummer doppelt, eine VM kann in einen anderen Cluster umziehen, und Backups kommen sich nie in die Quere. Vorhandene Gäste behalten ihre Nummer.',
    vmIdsExample: 'z. B. 2000-2999',
    from: 'Woher kommen die VMs?',
    sources: { none: 'Neue VMs', vmware: 'VMware', hyperv: 'Hyper-V' },
  },
  licensing: {
    choose: 'Auswählen …',
    cpus: (n) => `für ${n} ${n === 1 ? 'CPU' : 'CPUs'}`,
    oneServer: 'für 1 Server',
    pricesOf: (name) => `Preise von ${name}`,
    description:
      'Jede Subscription schaltet das Enterprise-Repository frei: gründlicher getestete Updates. Alle Server eines Clusters brauchen dieselbe Stufe.',
    pve: (cpus) => `Proxmox VE (für ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    pbs: 'Proxmox Backup Server (für 1 Server)',
    none: 'Keine',
    noneDetail: 'No-Subscription-Repository, kein Support. Gut für Labore und Homelabs.',
    noTickets: 'Enterprise-Repository, kein Support',
    tickets: (n) => (n === null ? 'Unbegrenzt viele Tickets' : `${n} Tickets pro Jahr`),
    response: {
      '1d': 'Antwort in 1 Arbeitstag',
      '4h': 'bei kritischen Fällen Antwort in 4 Std.',
      '2h': 'bei kritischen Fällen Antwort in 2 Std.',
    },
    perYear: (price) => `${price} / Jahr`,
    free: 'Kostenlos',
    ask: 'Wähl eine für die Server. „Keine“ ist auch eine Antwort: Dann nutzen sie das freie Repository.',
    pveLine: (servers, cpus, sockets, price) =>
      cpus === null
        ? `${sockets} CPUs in ${servers} Servern × ${price}`
        : `${servers} Server × ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} × ${price}`,
    pbsLine: (price) => `1 Backup-Server × ${price}`,
    total: 'Proxmox pro Jahr',
    asOf: (date) =>
      `Listenpreise von proxmox.com, Stand ${date}, netto ohne MwSt. Aktuelle Preise:`,
    excluded:
      'Nicht enthalten: Veeam oder ein anderes Backup-Produkt, Windows Server, dessen Preis von deinem Händler abhängt, und ein zweiter PBS für die Offsite-Kopie.',
  },
  windows: {
    none: 'keine VMs damit',
    details: 'Details',
    coresOpen: 'Kerne offen',
    onList: (n) => `Auf deiner Liste sind ${n} mit Windows: übernehmen`,
    vms: 'Windows-Server-VMs',
    maxPerServer: 'Höchstens gleichzeitig auf einem Server',
    vcpusPerVm: 'vCPUs pro VM',
    cals: 'CALs',
    rdsCals: 'RDS-CALs',
    hints: {
      vms: '0 = keine. Nur Windows Server, nicht Windows 11.',
      maxPerServer:
        '0 = alle. Eine Grenze spart Lizenzen, du musst sie aber einhalten, z. B. mit HA-Regeln (Node Affinity).',
      vcpusPerVm: 'Im Durchschnitt. Pro VM zählen mindestens 8.',
      cals: 'Eine pro Benutzer oder Gerät. 0 = offen.',
      rdsCals: 'Für Remotedesktops, zusätzlich.',
    },
    channel: 'Art der Lizenz',
    channels: {
      oem: {
        label: 'OEM / ROK',
        description: 'Mit dem Server gekauft und an ihn gebunden. Schlüssel auf einem Aufkleber.',
      },
      volume: { label: 'Volumenlizenz', description: 'Einmal gekauft, ohne Software Assurance.' },
      subscription: { label: 'Abo oder SA', description: 'Erlaubt auch das Zählen nach VM.' },
    },
    licences: 'Core-Lizenzen',
    basis: 'Gezählt nach',
    bases: { cores: 'Physischen Kernen', vms: 'VM' },
    basisNote: 'Nach VM gezählt dürfen die Lizenzen innerhalb des Clusters mit der VM umziehen.',
    edition: 'Edition',
    cheaper: (from) =>
      `Nach dem US-Listenpreis von Microsoft ist Datacenter ab ${from} Windows-VMs pro Server günstiger. Es deckt beliebig viele ab.`,
    noCores: 'Gib oben die Kerne pro CPU ein, um die Anzahl Lizenzen zu erhalten.',
    total: (n) => `${n} Core-Lizenzen`,
    byStandard: (servers, cores, sets, vms) =>
      `${servers} Server × ${cores} Kerne × ${sets}: Standard deckt zwei VMs ab, sooft alle Kerne lizenziert sind, und ${servers === 1 ? `hier laufen ${vms}` : `auf jedem Server können bis zu ${vms} laufen`}.`,
    byDatacenter: (servers, cores) => `${servers} Server × ${cores} Kerne, für beliebig viele VMs.`,
    byVm: (vms, cores) => `${vms === 1 ? '1 VM' : `${vms} VMs`} × ${cores} virtuelle Kerne.`,
    activation: 'Aktivierung',
    activations: {
      ad: {
        label: 'Active Directory',
        description: 'Server in der Domäne aktivieren sich selbst.',
      },
      kms: { label: 'KMS-Host', description: 'Auch ohne Domäne. Braucht mindestens 5 Server.' },
      mak: { label: 'MAK', description: 'Jede VM einmal bei Microsoft. Gut für wenige.' },
    },
    access: 'Zugriffslizenzen (CAL)',
    calType: 'CALs pro',
    calTypes: { user: 'Benutzer', device: 'Gerät' },
    disclaimer:
      'Eine Planungshilfe: Es gilt dein Vertrag mit Microsoft. Lass dir die Zahlen vom Händler bestätigen.',
    guide: 'Windows Server 2025',
    virtualGuide: 'Virtuelle Umgebungen',
  },
  names: {
    title: 'Namen',
    question: 'Wie heissen die Server und die anderen Geräte?',
    patternLabel: 'Namensmuster',
    legend:
      '# ist die Nummer, ein # pro Stelle: ### ergibt 001. {room} ist der Name des Raums. Server werden über alle Räume durchnummeriert.',
    start: 'Nummer des ersten Servers',
    startHint: 'Zum Beispiel 5, wenn 1 bis 4 anderswo schon vergeben sind.',
    examples: 'Beispiele:',
    servers: 'Server',
    ownNote: 'Einen anderen Namen bekommt ein einzelner Server in der Liste oben, mit dem Stift.',
    server: (n) => `Server ${n}`,
    ownAria: (n) => `Eigener Name von Server ${n}`,
    devices: 'Namen der anderen Geräte',
    devicesHow:
      'Tipp für jedes einen Namen ein. Manche kommen erst später in der Planung dazu, zum Beispiel ein NAS. Leer = der graue aus dem Muster, oder keiner. Auch im Diagramm und in den Racks geht es: Klick dort ein Gerät an.',
    noName: 'kein Name',
    nameOf: (device) => `Name von ${device}`,
    name: 'Name',
    count: 'Alle nach einem Muster benennen',
    noPattern: 'keine Namen',
    ownPattern: 'Anderes Muster und Kürzel',
    devicePatternLabel: 'Muster für Geräte',
    devicePatternHint:
      '{type} ist das Kürzel der Geräteart aus der Liste darunter, # die Nummer, {room} der Raum.',
    typesNote: 'Das Kürzel steht für {type}.',
    colType: 'Gerät',
    colShort: 'Kürzel',
    colNames: 'Namen',
    shortAria: (device) => `Kürzel für ${device}`,
    card: {
      names: 'Alle Namen und Muster',
      setting: 'Zur Einstellung',
      close: 'Schliessen',
    },
    types: {
      pve: 'Server',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam-Server',
      nas: 'NAS',
      san: 'SAN',
      sw: 'Switches',
      qdevice: 'QDevice',
      pdm: 'Datacenter Manager',
      oob: 'Switch für die Fernwartung',
      fc: 'Fibre-Channel-Switches',
      ups: 'USV',
      fw: 'Firewalls und Router',
      offsite: 'Externe Kopie',
      witness: 'Witness des gespiegelten SAN',
    },
  },
  ownServers: {
    reset: 'Wie die anderen',
    resetAria: (host) => `${host}: wie die anderen`,
    resetOne: (host) => `${host} wie die anderen`,
    otherIn: 'Ein Server weicht ab …',
    hasOther: 'hat andere Ports',
    haveOther: 'haben andere Ports',
    portsOf: (hosts) => `Ports von ${hosts}`,
    also: 'Dieselben Ports in …',
    alsoIn: (hosts) => `Dieselben Ports wie ${hosts} in`,
  },
  addressTable: {
    table: 'Alle Adressen',
    groups: { servers: 'Server', devices: 'Andere Geräte', oob: 'Fernwartung' },
    each: 'Jeder Server',
    eachAria: 'Adresse jedes Servers',
    eachOob: (n) => (n === 1 ? '1 Port' : `${n} Ports`),
    swap: (device) => `Die beiden tauschen: ${device} bekommt die andere`,
    noOwnPort: 'Kein eigener Port',
    ownPort: 'Ein eigener Port',
    overOwn: 'über seine anderen Ports',
    oobAria: 'Jede Adresse der Fernwartung',
    oobPorts: 'Management-Controller und -Ports',
    serverRange: (from, to) => `Gib eine Adresse von ${from} bis ${to} ein`,
    inUse: (who) => `${who} hat diese Adresse schon`,
    like: 'Wieder ab der ersten zählen',
    likeAria: (host) => `${host}: die Adresse wieder ab der ersten zählen`,
    ownNote: 'Ein Server mit eigener Adresse behält diese Nummer auch in jedem anderen Netz.',
    none: 'Noch kein anderes Gerät hat eine Adresse.',
    open: 'noch keine Adresse',
    add: 'Gerät hinzufügen',
    addTitle: 'Ein Gerät mit Adresse',
    which: 'Welches Gerät?',
    another: 'Ein anderes Gerät',
    ofDesign: 'In deiner Planung',
    name: 'Name',
    namePlaceholder: 'z. B. Drucker, Access Point',
    nameNeeded: 'Gib einen Namen ein',
    nameAria: (device) => `Name von ${device}`,
    inNetwork: 'In welchem Netz?',
    otherNetwork: 'In einem anderen Netz',
    free: 'Die nächste Adresse, die in diesem Plan frei ist. In deinem Netz ist sie nicht geprüft.',
    save: 'Hinzufügen',
    cancel: 'Abbrechen',
    removeAria: (device) => `${device} entfernen`,
  },
  ipPlan: {
    networks: 'Alle Netze',
    networksSearch: 'Alle Netze: VLAN, Subnetz, Bridge',
    table: {
      groups: {
        servers: 'Netze der Server',
        vms: 'VLANs für VMs',
        vnets: 'VNets',
        bridges: 'Bridges',
        oob: 'Fernwartung',
      },
      about: {
        servers:
          'In jedem dieser Netze haben die Server eine eigene Adresse. „Auf den Servern“ nennt die Schnittstelle, die sie hat: die Bridge selbst oder ein Linux VLAN wie vmbr0.30, also ein VLAN nur für den Server. VMs nutzen es nicht.',
        vnets:
          'Ein VNet ist ein Netz für VMs, einmal für den ganzen Cluster angelegt (SDN). In einer VM wählst du es mit seinem Namen, und Proxmox VE setzt das VLAN. Die Server brauchen darin keine Adresse.',
        vms: 'Netze für VMs auf der Bridge: Jede VM bekommt das VLAN als Tag an ihrer Netzwerkkarte. Die Server brauchen darin keine Adresse.',
      },
      kinds: { bridge: 'Bridge', vlan: 'Linux VLAN', bond: 'Bond', port: 'Port' },
      onServers: 'Auf den Servern',
      stackSdn: (zone) => `SDN, Zone ${zone}`,
      stackLinux: 'Linux-Bridges',
      details: (network) => `Einstellungen von ${network}`,
      usesLabel: 'Nutzt das Netz von',
      vlanOrTag: 'VLAN / Tag',
      remove: (network) => `Das Netz ${network} entfernen`,
      usesOf: 'nutzt das Netz von',
      usesAria: (traffic) => `Netz, das ${traffic} nutzt`,
      noSecondLink: 'kein zweiter Link',
      stays: 'Jeder Server braucht es, darum kann es nicht weg.',
      own: 'Eigenes Netz',
      because: {
        noVlans: (other) =>
          `Im Netz von ${other}: Ohne VLANs können die Switches zwei Netze auf einem Port nicht auseinanderhalten.`,
        mesh: (other) => `Im Netz von ${other}, über die Kabel zwischen den Servern.`,
        noPort: (other) => `Im Netz von ${other}: Es ist kein weiterer schneller Port frei.`,
      },
      sameWire: (other) =>
        `${other} ist ungetaggt auf demselben Port. Ein Port trägt nur ein ungetaggtes Netz, darum würden diese Adressen weggelassen.`,
      sameVlan: (other, vlan) =>
        `${other} ist auch im VLAN ${vlan}. Zwei Netze brauchen zwei VLANs.`,
      useVlan: (vlan) => `VLAN ${vlan} nehmen`,
      share: (other) => `Das Netz von ${other} nutzen`,
    },
    servers: 'Server',
    devices: 'Adressen anderer Geräte',
    suggestionNote:
      'Ein Vorschlag ist im Plan frei, aber nicht in deinem Netz geprüft. Bis du ihn übernimmst, behalten die Befehle einen Platzhalter.',
    devicesNote: 'Später geplante Geräte erscheinen hier von selbst.',
    colDevice: 'Gerät',
    colNetwork: 'Netz',
    colAddress: 'IP-Adresse',
    suggestion: (ip) => `z. B. ${ip}`,
    addressAria: (device) => `IP-Adresse von ${device}`,
    useSuggestions: (n) => (n === 1 ? 'Vorschlag übernehmen' : `${n} Vorschläge übernehmen`),
  },
  network: {
    bridge: 'Name der Bridge',
    bridgeHint: 'Üblich ist vmbr0. Ändere ihn nur, wenn sie auf deinen Servern anders heisst.',
    portsTitle: 'Ports der Server',
    rdmaHint: 'RDMA (RoCE v2): nur für NVMe/RoCE-Speicher nötig.',
    nicsPerNode: (n) => `${n} ${n === 1 ? 'Port' : 'Ports'} pro Server`,
    lldpLabel: 'Server und Switches sagen, wer sie sind (LLDP)',
    lldpDescription:
      'Dann sieht StrataProx nach dem Einrichten, ob jedes Kabel wie geplant steckt. Es installiert auf den Servern ein kleines Programm, das den Switches ihre Namen und Versionen nennt. Aus, wenn das nicht in deinem Netz stehen soll.',
    vlanLabel: 'VLAN',
    vlanDescription:
      'Mehrere Netze teilen sich dann einen Port. Jeder verwaltbare Switch kann das. Ohne das braucht jedes Netz einen eigenen Port.',
    lacpLabel: 'LACP',
    lacpDescription:
      'Zwei Ports übertragen dann gemeinsam. Ohne das springt der zweite nur ein, wenn der erste ausfällt.',
    portsPerSwitch: 'Ports eines Switches',
    oobTitle: 'Fernwartung',
    oobDescription:
      'Die Management-Ports der Server (iDRAC, iLO, IPMI), der Speichersysteme und der Switches. Proxmox VE läuft auch ohne sie, aber über sie kommst du hinein, wenn das Netzwerk eines Servers weg ist.',
    oobSeparate: 'Alle an einem Switch',
    oobAlone: (name) => `${name} (kein anderes Netz der Server)`,
    oobElse: 'Sonst',
    oobHint:
      'Am besten alle an einem Switch, der sonst nichts für die Server trägt: Er bleibt erreichbar, wenn ein anderer ausfällt. Verteilt nimmt ein Switch, der ausfällt, die Konsole seiner Server mit.',
    oobShared: 'Verteilt auf die Switches der Server',
    oobNone: 'Nicht geplant',
    oobPlan: 'Planen',
    oobNetwork: 'Fernwartung',
    oobSubnet: 'Subnetz',
    oobSubnetHint:
      'Jeder endet auf dieselbe Nummer wie sein Server; andere Geräte nehmen freie Nummern ab .2.',
    oobRealHint: 'Trag die Adressen ein, die sie haben. Was offen bleibt, erfindet kein Dokument.',
    oobUsesLabel: 'Welches Netz',
    oobUses: 'im Netz von Management',
    oobUseManagement: 'Das Netz von Management nutzen',
    oobSame:
      'Das sind die Adressen des Netzes Management, in einem anderen VLAN: Die Geräte würden einander nicht erreichen.',
    oobBesideHint:
      'Im Netz von Management liegt jede 100 oder 50 über ihrem Server (.11 → .111), wo das frei ist; andere Geräte bekommen freie Nummern ab .2. Trag die echten ein, wo sie anders sind.',
    oobVlan: 'VLAN-ID',
    switchCount: 'Anzahl Switches',
    switchCountHint:
      'Die Server gehen an die ersten zwei, damit einer ausfallen darf. Was an einen anderen geht, wählst du unter Server-Ports.',
    stackLabel: 'Wie erreichen VMs ihre Netze?',
    blocks: {
      plan: { title: 'Plan', text: 'Netze und Adressen, bevor etwas eingerichtet wird' },
      switches: { title: 'Switches', text: 'Bereit, bevor ein Server eingesteckt wird' },
      servers: { title: 'Server', text: 'Ihre Ports, Bonds und VLANs' },
    },
    linuxLabel: 'Auf jedem Server (Linux-Bridges)',
    linuxDescription: 'Einfach, und genug für einen einzelnen Server.',
    sdnLabel: 'Einmal für den Cluster (Proxmox SDN)',
    recommendedCluster: 'Empfohlen für einen Cluster',
    recommendedSingle: 'Empfohlen für einen Server',
    sdnDescription: 'Jeder Server hat dann dieselben Netze, also kann eine VM auf jeden umziehen.',
    jumboLabel: 'Grosse Pakete für den Speicher (Jumbo Frames, MTU 9000)',
    jumboDescription: 'Weniger Arbeit für die CPU. Jeder Switch-Port auf dem Weg muss es erlauben.',
    gateway: 'Standard-Gateway',
    dnsServer: 'DNS-Server',
    timeServers: 'Zeitserver (NTP)',
    timeServersHint:
      'Cluster und Ceph brauchen auf jedem Server dieselbe Zeit. Leer: Die Server holen sie aus dem Internet. Ohne Internet trägst du eigene ein, etwa die Domänencontroller oder die Firewall. Mehrere trennst du mit Kommas.',
    timeServersEmpty: 'aus dem Internet',
    dnsDomain: 'DNS-Domain',
    dnsDomainHint: 'home.arpa ist für Heimnetze reserviert (RFC 8375).',
    firstHost: 'Erste Adresse',
    firstHostWrong: (from, to) =>
      `Gib eine Adresse aus dem Management-Netz ein, von ${from} bis ${to}`,
    firstHostHint: (range) =>
      `Von dort wird hochgezählt: Die Server enden in jedem Netz auf ${range}.`,
    colTraffic: 'Netz',
    colVlanId: 'VLAN-ID',
    oneCorosync: 'Corosync läuft nur über einen Link.',
    addCorosync: 'Zweiten Link planen',
    colSubnet: 'Subnetz',
    untagged: 'ungetaggt',
    tagBy: {
      label: 'VLAN-Tag kommt',
      hint: 'Der Server: Seine Schnittstelle ist ein Linux VLAN wie nic1.10, und der Switch-Port lässt das VLAN getaggt durch. Der Switch: Der Server sendet ohne Tag, und der Switch-Port legt es in dieses VLAN (Access- oder Native-VLAN).',
      server: 'vom Server (getaggt)',
      switch: 'vom Switch (ungetaggt)',
      number:
        'Das VLAN, in dem dieses Netz ist. Solange der Switch das Tag setzt, ändert die Nummer nichts auf den Servern: Sie steht dann für die Switch-Ports und die Dokumente da. Lass sie leer, wenn du sie nicht kennst.',
      gives: (other) =>
        `Nur ein Netz eines Ports kann ungetaggt sein: ${other} bekommt dann ein Tag.`,
      stays: (other) =>
        `${other} ist auf diesem Port ungetaggt und ohne Nummer. Gib ihm zuerst eine, dann kann es ein Tag bekommen.`,
    },
    vlanTableNote:
      'Nur die Netze, die diese Planung braucht. Ein Netz ohne VLAN-ID ist ungetaggt, und seine Nummer hat noch niemand gesagt. Entfernst du eines, nutzt sein Verkehr ein anderes. Backups nutzen das Management-Netz.',
  },
  guide: {
    intro: {
      servers:
        'Wofür es ist, welche Server es gibt, wie sie heissen und wie viele Stimmen der Cluster braucht.',
      cluster: 'Was in den Servern steckt, ob alles darauf passt und welche Lizenzen es braucht.',
      network:
        'Zuerst der Plan mit Netzen und Adressen, dann die Switches, dann die Ports der Server.',
      storage: 'Welche Speicher es gibt und welche Disks in den Servern stecken.',
      backup: 'Wie du Daten nach einem Fehler oder Ausfall zurückbekommst.',
      rooms: 'Wo alles steht, in welchem Rack, und was ohne Strom passiert.',
      operations: 'Wer sich darum kümmert und wer von Ausfällen erfährt.',
    },
    outcome: {
      survivesCephNot: 'Ein Serverausfall stoppt einen Teil der Daten in Ceph',
      haLocal: 'HA kann nichts starten: Die Disks liegen nur auf einem Server',
      haNoMajority: 'HA kann nicht handeln: Ohne einen Server fehlt die Mehrheit',
      switchStops: 'Ein Switch-Ausfall stoppt Dienste',
      offsiteBuilding: 'Eine zweite Kopie, aber im selben Gebäude',
      offsiteRemote: 'Die Backups liegen an einem anderen Standort',
      roomUnknown: 'RAM und Kerne eintragen, um den Platz für Gäste zu sehen',
      roomRam: (gb, ha) =>
        `Platz für Gäste: ${gb} RAM${ha ? ', auch mit 1 ausgefallenen Server' : ''}`,
      roomVcpu: (n, perCore, ha) =>
        `Bis ${n} vCPUs (${perCore} pro Kern)${ha ? ', auch mit 1 ausgefallenen Server' : ''}`,
      ramFits: (use) => `RAM zu ${use} belegt`,
      ramNoFit: (use) => `RAM reicht nicht (${use})`,
      fitsAfterFailure: (use) => `Passt auch mit 1 ausgefallenen Server (RAM ${use})`,
      noFitAfterFailure: (use) => `Passt nicht mit 1 ausgefallenen Server (RAM ${use})`,
      vcpu: (ratio) => `vCPU ${ratio}`,
      reserved: (gb) => `${gb} pro Server bleiben für den Host`,
      singleServer: 'Einzelner Server: kein Cluster',
      survives: (n) =>
        n === 0
          ? 'Ein Serverausfall stoppt den Cluster'
          : n === 1
            ? 'Übersteht 1 Serverausfall'
            : `Übersteht ${n} Serverausfälle`,
      quorum: (q, v) => `Quorum ${q} von ${v} Stimmen`,
      needsQdevice: 'Braucht ein QDevice',
      haNeedsCluster: 'HA braucht mindestens 2 Server',
      haRestart: 'VMs mit HA starten innert ~2 Min. auf einem anderen Server neu',
      haNobody: 'HA ist ein, und noch kein Gast ist dafür gewählt',
      noHa: 'Ein ausgefallener Server stoppt seine VMs, bis du handelst',
      bonds: (n) => (n === 1 ? '1 Bond' : `${n} Bonds`),
      corosyncOwn: 'Corosync bekommt einen eigenen Port',
      corosyncShared: 'Corosync teilt sich einen Link',
      storageOwn: 'Speicherverkehr auf eigenem Link',
      storageBeside: (others) => `Speicher teilt sich den Link mit ${others}`,
      storageShared: 'Speicher teilt sich den VM-Link',
      fullMesh: 'Full Mesh für den Speicher',
      switchRedundant: 'Übersteht einen Switch-Ausfall',
      switchPartly: 'Die VMs überstehen einen Switch-Ausfall, der Rest nur teilweise',
      oobPorts: (ports) => `${ports} ${ports === 1 ? 'Port' : 'Ports'} für die Fernwartung`,
      oobSeparate: 'Konsole und Strom bleiben erreichbar, wenn ein Cluster-Switch ausfällt',
      oobShared: 'Ein Switch-Ausfall nimmt auch die Konsole der Server daran mit',
      oobNone: 'Ein Server ohne Netzwerk lässt sich nur vor Ort reparieren',
      switchPorts: (ports, switches) =>
        `${switches === 1 ? '' : 'Bis zu '}${ports} Port${ports === 1 ? '' : 's'} an ${switches === 1 ? 'dem Switch' : 'einem Switch'} belegt`,
      switchPortsShort: (needed, free) => `Braucht ${needed} Ports, nur ${free} frei`,
      switchSingle: 'Ein Switch: alle Server hängen davon ab',
      assumed: (text) => `${text} (angenommen)`,
      noLacp: 'Bonds als Active-Backup (kein LACP)',
      space: (plan, all) => `${plan} planbar (von ${all})`,
      cephCopies: (n) => `${n} Kopien jedes Blocks`,
      replicationLoss: 'Fällt ein Server aus, können die letzten Minuten an Änderungen fehlen',
      replicationCopies: 'Kopiert alle paar Minuten auf einen anderen Server',
      localDown: 'VMs eines ausgefallenen Servers stehen, bis er zurück ist',
      copiesUnknown: 'Ob sie auf einen anderen Server kopiert werden, ist nicht bekannt',
      sharedSpof: 'Braucht ein SAN/NAS mit redundanten Controllern',
      bootSurvives: 'Übersteht einen Boot-Disk-Ausfall',
      bootMonitor: 'RAID-Controller überwachen',
      bootSingle: 'Ein Boot-Disk-Ausfall stoppt den Server',
      noBackup: 'Kein Weg zurück nach Löschung oder Ransomware',
      pbsDedup: 'Deduplizierte, prüfbare Backups',
      otherBackup: 'Backups laufen ausserhalb von StrataProx',
      offsite: '3-2-1: eine Kopie ausser Haus',
      noOffsite: 'Alle Kopien in einem Gebäude',
      fullCopies: 'Jedes Backup ist eine volle Kopie',
    },
    status: {
      open: (n) =>
        n === 1 ? '1 Punkt offen in diesem Schritt' : `${n} Punkte offen in diesem Schritt`,
      also: 'Ausserdem offen',
      troubles: (n) =>
        `Einzutragen ist hier nichts, aber die Server melden ${n === 1 ? 'ein Problem' : `${n} Probleme`}`,
      clear: 'In diesem Schritt ist nichts offen.',
      later:
        'Mach weiter: Was du noch nicht weisst, wird noch einmal gefragt, bevor etwas eingerichtet wird.',
      complete: 'Die Planung ist vollständig: Nichts ist offen.',
      goOn: (step, n) => `Weiter: ${step} (${n} offen)`,
      missing: {
        inventory: {
          title: 'Lies die Server',
          text: 'Die anderen Schritte gehen von dem aus, was in ihnen steckt.',
        },
        hardware: {
          title: 'Gib CPU und RAM der Server an',
          text: 'Dann siehst du, wie viel darauf passt, auch nach einem Ausfall.',
        },
        subscription: {
          title: 'Entscheide dich für eine Proxmox-Subscription',
          text: 'Sie bringt die getesteten Pakete und Support. „Keine“ ist auch eine Antwort.',
        },
        backupAddress: {
          title: 'Trag die Adresse des Backup-Servers ein',
          text: 'Dann richtet StrataProx ihn zusammen mit dem Cluster ein. Ohne sie werden die Backups nachher von Hand verbunden.',
        },
        vmGateway: {
          title: 'Welche Adresse hat die Firewall im Netz der VMs?',
          text: 'Sie ist das Gateway der VMs. Bis dahin fehlt sie in der Liste der Adressen. Öffne dort das Netz und trag sie unter „Gateway“ ein.',
        },
        ssdClass: {
          title: 'Welche Klasse haben die SSDs der VMs?',
          text: 'Ceph und ZFS brauchen Enterprise-SSDs mit Schutz bei Stromausfall. Ohne die Klasse bietet ein Lieferant irgendwelche an.',
        },
        bootClass: {
          title: 'Welche Klasse sind die SSDs, von denen die Server starten?',
          text: 'Proxmox VE schreibt den ganzen Tag darauf. Ohne die Klasse bietet ein Lieferant irgendeine an.',
        },
        roomDistance: {
          title: 'Wie weit sind die Räume auseinander?',
          text: 'Die Kabel vom einen zum anderen haben noch keine Länge, so kann sie niemand bestellen.',
        },
        roomLink: {
          title: 'Sag, was die beiden Räume verbindet',
          text: 'Der Plan hat Kabel dazwischen. Zwischen zwei Gebäuden muss sie erst jemand verlegen oder mieten.',
        },
        mailto: {
          title: 'Gib an, wer die Meldungen bekommt',
          text: 'Ohne Adresse erfährt niemand von einem Ausfall.',
        },
        gotify: {
          title: 'Gib die Adresse des Gotify-Servers an',
          text: 'Ohne sie erfährt niemand von einem Ausfall.',
        },
      },
      confirm: {
        jacks: {
          title: 'RJ45 oder SFP+: Welche Buchsen haben die 10-GbE-Ports?',
          text: 'Bis es jemand sagt, ist mit SFP+ geplant. Ein Kabel für die eine passt nicht in die andere.',
        },
        asOne: {
          title: 'Können deine Switches als einer arbeiten?',
          text: 'Geplant ist, als könnten sie es. Schau im Datenblatt nach MLAG, MC-LAG oder Stacking; „Nein“ geht mit jedem Paar von Switches.',
        },
        addresses: {
          title: 'Welche Adressen hat dein Netzwerk?',
          text: 'Die Server haben noch die des Beispiels, 10.10.10.0/24. Trag die Adresse deines Routers ein: Dann bekommen sie ihre daneben.',
          right: 'Das Beispiel nehmen',
        },
        dns: {
          title: 'Prüf den DNS-Server',
          text: 'Es ist noch das Beispiel 10.10.10.1, obwohl deine Netze andere Adressen haben. Ohne DNS-Server, der antwortet, bekommen die Server keine Updates.',
          right: 'Er stimmt',
        },
        disks: {
          title: 'Prüf die Disks für die VMs',
          text: 'Es sind noch die Beispiele einer neuen Planung. Der Platz, die Bestellung und der Preis kommen von ihnen.',
          right: 'Sie stimmen',
        },
        vms: {
          title: 'Welche VMs sollen laufen?',
          text: 'Das hat noch niemand gesagt, also weiss niemand, ob die Server gross genug sind. Trag die VMs ein, oder was sie zusammen brauchen.',
          right: 'Weiss ich noch nicht',
        },
        rack: {
          title: 'Gibt es ein Rack?',
          text: 'Schienen, Stromkabel und Steckdosenleisten kommen erst auf die Bestellliste, wenn das gesagt ist.',
          right: 'Es gibt keines',
        },
        ports: {
          title: 'Prüf die Netzwerkports der Server',
          text: 'Es sind noch die Beispiele einer neuen Planung. Kabel, Switches und die Nutzung jedes Ports kommen von ihnen.',
          right: 'Sie stimmen',
        },
      },
    },
    drift: {
      toEnd: 'Zu „Bereitstellung beenden“',
      look: 'Probelauf jetzt machen',
      none: 'keiner',
      wrongTitle: 'Die offene Bereitstellung passt nicht mehr zu dieser Planung',
      count: (was, now) => `Server: ${was}, jetzt ${now}`,
      cluster: (was, now) => `Clustername: ${was}, jetzt ${now}`,
      name: (was, now) => `Server ${was} heisst jetzt ${now}`,
      address: (host, was, now) => `Adresse von ${host}: ${was}, jetzt ${now}`,
      backup: (was, now) => `Backup-Server: ${was}, jetzt ${now}`,
      wrongText:
        'So verweigern ihre Skripte die Ausführung. Stell es wieder so ein, wie es war, oder beende die Bereitstellung und starte eine neue.',
      againTitle: (scripts) => `Seit dem letzten Mal geändert: ${scripts}`,
      againText:
        'Die Planung wurde geändert, oder StrataProx wurde aktualisiert. Ein Probelauf zeigt, ob auf dem Server etwas anders ist; er ändert nichts.',
      script: {
        setup: (host) => `das Einrichtungsskript von ${host}`,
        cluster: () => 'das Cluster-Skript',
        backup: () => 'das Skript des Backup-Servers',
      },
      handText: (file) =>
        `Die Planung wurde geändert, oder StrataProx wurde aktualisiert. Lade das Skript noch einmal herunter und lass es noch einmal laufen: \`bash ${file}\` zeigt, was anders ist, und ändert nichts, mit \`--apply\` ändert es das.`,
      leaves:
        'Das Cluster-Skript fügt hinzu, was neu ist. Was die Planung nicht mehr hat, lässt es stehen: Entferne das von Hand.',
      download: 'Skript herunterladen',
      ranAgain: 'Es lief noch einmal',
    },
    overview: {
      title: 'Deine Planung',
      complete: 'Nichts ist offen. Daraus entsteht der Bereitstellungsplan.',
      open: (n) => (n === 1 ? '1 Punkt ist noch offen.' : `${n} Punkte sind noch offen.`),
      capacity: 'Platz für VMs',
      rest: 'Alles, was hier nicht steht, ist so, wie StrataProx es vorschlägt.',
    },
    summary: {
      networks: (n) => (n === 1 ? '1 Netz' : `${n} Netze`),
      none: 'keine',
      notGiven: 'noch nicht angegeben',
      oneRoom: 'alles in einem Raum',
      twoRooms: (a, b) => `in zwei Räumen: ${a} und ${b}`,
      rooms: (n) => `in ${n} Räumen`,
      compute: (sockets, cores, ram) =>
        `${sockets === 1 ? '' : `${sockets}× `}${cores} Kerne · ${ram} GB RAM pro Server`,
      noSub: 'ohne Subscription',
      enterprise: (tier) => `Enterprise-Repository, ${tier}`,
      vms: (n) => (n === 1 ? '1 VM' : `${n} VMs`),
      switches: (n) => (n === 1 ? '1 Switch' : `${n} Switches`),
      otherPorts: (n) => (n === 1 ? '1 Server hat andere Ports' : `${n} Server haben andere Ports`),
      bonds: (n) => (n === 0 ? '' : n === 1 ? '1 Bond' : `${n} Bonds`),
      asOne: 'arbeiten als einer (MLAG oder Stacking)',
      namesAuto: 'nic0, nic1 … vom Skript gesetzt',
      namesGiven: (n) => (n === 1 ? '1 Name eingetragen' : `${n} Namen eingetragen`),
      jumbo: 'grosse Pakete (MTU 9000)',
      addresses: (subnet, gateway) => `${subnet} · Gateway ${gateway}`,
      ownNetwork: 'hat eigene Ports',
      besideNetwork: (others) => `teilt seine Ports mit ${others}`,
      sharedNetwork: 'teilt die Ports der VMs',
      jobs: (n) => (n === 1 ? '1 Job' : `${n} Jobs`),
      keeps: (n) => `behält ${n} Backups`,
      encrypted: 'verschlüsselt',
      data: (tb) => `${tb} zu sichern`,
      upkeep: (updates, restore) =>
        `Updates ${updates}${restore && ` · Test der Wiederherstellung ${restore}`}`,
      noAddress: 'noch keine Adresse',
      ups: (n) => (n === 1 ? '1 USV' : `${n} USVs`),
      onlyRoot: 'nur root',
      sshPassword: 'SSH mit Passwort',
      certificate: (name) => `Zertifikat: ${name}`,
    },
    rail: {
      servers: (n) => (n === 1 ? '1 Server' : `${n} Server`),
      ha: 'HA',
      noHa: 'ohne HA',
      hardwareOpen: 'CPU und RAM offen',
      survives: (n) => `übersteht ${n}`,
      ports: (n) => (n === 1 ? '1 Port' : `${n} Ports`),
      vlans: 'VLANs',
      bootMirror: 'gespiegelter Boot',
      bootHwRaid: 'RAID-Boot',
      bootSingle: 'einzelne Boot-Disk',
      noBackup: 'Kein Backup',
      offsite: 'externe Kopie',
      oneRoom: 'ein Raum',
      twoRooms: 'zwei Räume',
      rooms: (n) => `${n} Räume`,
      racks: (n) => (n === 1 ? '1 Rack' : `${n} Racks`),
      noUps: 'keine USV',
      ups: 'USV',
      admins: (n) => (n === 0 ? 'nur root' : n === 1 ? '1 Admin' : `${n} Admins`),
    },
    /** Section titles; the question of the same name stands under each. */
    titles: {
      networks: 'Netze',
      addresses: 'Adressen',
      purpose: 'Grundlagen',
      servers: 'Server',
      quorum: 'Stimmen',
      compute: 'Hardware der Server',
      load: 'Was darauf läuft',
      licensing: 'Lizenzen',
      ports: 'Server-Ports',
      storage: 'Speicher',
      disks: 'Wo die Speicher sind',
      backup: 'Wohin die Backups gehen',
      retention: 'Was wann gesichert wird',
      operate: 'Wartung',
      alerts: 'Wer was erfährt',
      admins: 'Wer Zugang hat',
      security: 'Schutz',
      monitoring: 'Monitoring',
      manager: 'Datacenter Manager',
      switchPorts: 'Switches & Kabel',
    },
    questions: {
      networks:
        'Welche Netze gibt es, mit welchem VLAN und Subnetz, und wer routet zwischen ihnen?',
      addresses: 'Welche Adresse bekommt jeder Server und jedes Gerät?',
      servers: 'Wie viele Proxmox-Server?',
      ports: 'Welche Ports haben die Server, und was trägt jeder?',
      switchPorts: 'Welche Switches gibt es, und was steckt wo?',
    },
  },
  cable: {
    title: 'Kabel von',
    open: 'Länge offen',
    kinds: {
      copper: 'Kupfer (RJ45)',
      dac: 'DAC (Kupfer, feste Stecker)',
      aoc: 'AOC (Glasfaser, feste Stecker)',
      multimode: 'Glasfaser Multimode + Transceiver',
      singlemode: 'Glasfaser Singlemode + Transceiver',
    },
    short: {
      copper: 'RJ45',
      dac: 'DAC',
      aoc: 'AOC',
      multimode: 'Glasfaser Multimode',
      singlemode: 'Glasfaser Singlemode',
    },
    withModule: 'RJ45-Kabel mit Modul (10GBASE-T)',
    row: {
      copper: 'Kupferkabel',
      dac: 'DAC',
      aoc: 'AOC',
      multimode: 'Glasfaser Multimode',
      singlemode: 'Glasfaser Singlemode',
    },
    copperCat: (cat) => `Kupferkabel, Cat ${cat}`,
    kindAria: (name) => `Art des Kabels: ${name}`,
    lengthAria: (name) => `Länge in Metern: ${name}`,
    tooFar: (m) => `Bei dieser Geschwindigkeit reicht es meist ${m} m weit.`,
  },
  faces: {
    orderRack: 'Von oben nach unten, wie sie im Rack stehen.',
    orderHere: 'Von oben nach unten, wie du sie hinstellst.',
    inRack: (rack, unit) => `${rack}, Einheit ${unit}`,
    notInRack: 'Hat noch keinen Platz in einem Rack',
    toRack: 'Im Rack zeigen',
    higher: (name) => `${name} nach oben`,
    lower: (name) => `${name} nach unten`,
    rename: (name) => `${name} anders nennen`,
    nameDone: 'Fertig',
    guessed: 'Ports angenommen',
    guessedText:
      'StrataProx hat Ports genommen, die für diese Planung reichen. Trag oben ein, wie viele dein Switch hat, oder sag, dass er diese hat.',
    guessedRight: 'Er hat diese Ports',
    maintained: 'Hier steckt die Fernwartung',
    modules: 'Management-Ports brauchen hier Module',
    portsOf: (name) => `${name}: Anzahl Ports`,
    countAria: (name, row) => `${name}: Anzahl Ports, Block ${row}`,
    speeds: 'Ports nach Geschwindigkeit',
    selectSpeed: 'Diese Ports auswählen',
    speedHow:
      'Die Geschwindigkeit stellst du im Bild ein: Zieh einen Rahmen um mehrere Ports, oder klick einen einzelnen an.',
    speedTouch: (button) =>
      `Die Geschwindigkeit stellst du im Bild ein: Klick auf einen Port, oder unten auf „${button}“ für mehrere.`,
    asOne: 'Arbeitet als ein Switch mit',
    asOneNone: 'keinem',
    asOneMore: (names) => `Auch mit ${names}.`,
    asOneHint:
      'MLAG oder Stacking. Die zwei Ports eines Bonds können dann an beide gehen und gleichzeitig arbeiten. Sonst springt der zweite ein, wenn der erste ausfällt; das geht mit zwei beliebigen Switches.',
    going: {
      which: (n) => (n === 1 ? 'Welcher Switch fällt weg?' : `Welche ${n} Switches fallen weg?`),
      one: (name) => `${name} entfernen?`,
      inUse: (ports) =>
        ports === 0
          ? 'Nichts ist eingesteckt.'
          : ports === 1
            ? '1 Port belegt.'
            : `${ports} Ports belegt.`,
      lost: (list) => `Eingestellt hast du: ${list}.`,
      nothing: 'Daran wurde nichts eingestellt.',
      maintenance: 'Die Fernwartung läuft über ihn.',
      needed: 'Ohne diesen geht es in der Planung nicht.',
      parts: {
        name: 'seinen Namen',
        ports: 'seine Ports',
        cables: 'wo die Kabel stecken',
        devices: 'Geräte, die du hinzugefügt hast',
        uplinks: 'Kabel, die an diesen gehören',
        abilities: 'was er kann',
        rack: 'seinen Platz im Rack',
        room: 'seinen Raum',
        watts: 'seine Watt',
      },
      after:
        'All das geht mit ihm, und was in ihm steckte, wird auf die anderen verteilt. „Rückgängig“ holt es zurück.',
      remove: (names) => (names ? `${names} entfernen` : 'Entfernen'),
      keep: 'Alle behalten',
    },
    how: 'Zieh ein Kabel an einen anderen Port, auch an einem anderen Switch, oder klick einen Port an. Auf einem belegten Port tauschen die beiden den Platz; an einem anderen Switch bekommt, was dort war, einen freien Port. Mit der Tastatur gehen die Pfeile von Port zu Port, und mit Umschalt kommt das Kabel mit.',
    howSeveral: (key) =>
      `Um mehrere auf einmal zu ändern, halte ${key} und klick sie an, halte Umschalt für einen Bereich, oder zieh einen Rahmen um sie.`,
    several: 'Mehrere auswählen',
    severalHint: 'Jeder Klick wählt dann einen Port mehr aus, und Ziehen zeichnet einen Rahmen.',
    portsTitle: (n) => (n === 1 ? '1 Port ausgewählt' : `${n} Ports ausgewählt`),
    portsSpeed: 'Geschwindigkeit dieser Ports',
    different: 'verschieden',
    dragTogether: 'Zieh eines der Kabel, und die anderen gehen mit.',
    slowSome: (n) =>
      n === 1
        ? 'Ein Kabel ist schneller als sein Port.'
        : `${n} Kabel sind schneller als ihre Ports.`,
    itemsName: (n) => (n === 1 ? 'Name deines Geräts' : `Name deiner ${n} Geräte`),
    itemsNumbered: 'Jedes bekommt eine Nummer, in der Reihenfolge der Ports.',
    addItems: (n) =>
      n === 1 ? 'Gerät im freien Port hinzufügen' : `Gerät in ${n} freien Ports hinzufügen`,
    removeItems: (n) => (n === 1 ? 'Dein Gerät entfernen' : `Deine ${n} Geräte entfernen`),
    movedMany: (n, ports) => `${n} Kabel sind jetzt in den Ports ${ports}`,
    howRead: 'Wo ein Switch sagt, wer er ist, werden seine echten Ports übernommen.',
    byYou: 'Von dir angeordnet',
    byYouText: 'Die Kabel bleiben, wo du sie hinsteckst.',
    byApp: 'Vorschlag',
    byAppText:
      'StrataProx hat die Kabel angeordnet; vom Switch wurde nichts gelesen. Jede Bearbeitung kann sie an andere Ports verschieben. Behalte sie, dann bleiben sie, wo sie sind: bevor ein Plan gedruckt wird, oder sobald sie so eingesteckt sind.',
    isSo: 'Diese Ports behalten',
    giveBack: 'StrataProx anordnen lassen',
    usage: (used, all, free) =>
      `${used} von ${all} Ports belegt, ${free === 1 ? '1 ist' : `${free} sind`} frei`,
    summary: (used, all) => `${used} von ${all} Ports belegt`,
    settings: 'Einstellungen',
    settingsOf: (name) => `Ports von ${name}`,
    count: 'Ports',
    name: 'Name vor der Nummer',
    nameHint:
      'Ein Block steht im Bild für sich und kann einen Namen haben, so wie der Switch seine Ports nennt: ether, sfp-sfpplus. Leer = nur Nummern.',
    morePorts: 'Rechts sind weitere Ports',
    block: (ports) => `Ports ${ports}`,
    addGroup: 'Einen Block Ports hinzufügen',
    removeGroup: (n) => `Block ${n} entfernen`,
    startOver: 'Neu anfangen',
    startOverHint:
      'Vorgeschlagene Ports, von StrataProx angeordnet. Die Geräte, die du hinzugefügt hast, bleiben.',
    copy: 'Duplizieren',
    copyHint:
      'Noch ein Switch mit denselben Ports und Tempi. Kabel, Name und deine eigenen Geräte bleiben hier.',
    copyFull: (most) => `Es sind schon ${most} Switches, mehr gehen nicht.`,
    copied: (name) => `Ein weiterer Switch wie ${name} wurde hinzugefügt`,
    remove: 'Diesen Switch entfernen',
    addItem: 'Gerät hinzufügen',
    portAria: (port, what) => `Port ${port}: ${what}`,
    free: 'frei',
    portTitle: (port) => `Port ${port}`,
    goesTo: 'In Port',
    groups: {
      here: 'Schon an diesem Switch: hierher umstecken',
      elsewhere: 'An einem anderen Switch: hierher holen',
      switches: 'Mit einem anderen Switch verbinden',
      devices: 'Ein weiteres Kabel eines Geräts',
    },
    peerTwo:
      'Die beiden Switches arbeiten als einer, und StrataProx plant zwei Kabel dazwischen, damit eines ausfallen darf.',
    peerOne:
      'Die beiden Switches arbeiten als einer, aber nur über dieses Kabel: Fällt es aus, sind es wieder zwei.',
    peerSecond: 'Ein zweites planen',
    removeCable: 'Dieses Kabel entfernen',
    otherEnd: 'Das andere Ende steckt dort in einem freien Port. Dort kannst du es umstecken.',
    onSwitch: 'An Switch',
    connector: 'Anschluss',
    itsCable: 'Sein Kabel',
    atServer: 'Beim Server zeigen',
    theirCables: 'Kabel, für alle zwischen diesen Switches',
    slotsOnly: 'Ab 25 GbE haben Switches nur Schächte.',
    misfit: {
      module: (cable, port) =>
        `${cable}-Kabel in einem ${port}-Schacht: Es braucht dort ein Kupfermodul (RJ45).`,
      no: (cable, port) => `Ein ${cable}-Stecker passt nicht in einen ${port}-Port.`,
      optics: (cable, port) =>
        `Ein Glasfasermodul für ${cable} bekommt in einem ${port}-Port keine Verbindung: Beide Enden brauchen dieselbe Geschwindigkeit.`,
    },
    noFit: (cable, port) => `Passt nicht: ${cable} in ${port}`,
    needsModuleHere: 'mit einem Kupfermodul',
    portIs: (plug) => `Dieser Port ist ${plug}`,
    cables: (n) => `${n} Kabel`,
    alsoOnOthers: (port, n) =>
      n === 1
        ? `Auch ${port} des anderen Servers umstecken`
        : `Auch ${port} der anderen ${n} Server umstecken`,
    movedTo: (what, sw) => `Umgesteckt an ${sw}: ${what}.`,
    toPort: (what, sw, port) => `${what} → ${sw}, Port ${port}`,
    stays: {
      maintenance: 'Die Fernwartung geht an einen Switch: Wähl ihn oben',
      switches: 'Es verbindet zwei Switches',
      both: 'Es hat ein Kabel zu jedem Switch, damit einer ausfallen darf',
      room: 'Es geht an den Switch in seinem Raum: Ändere das unter „Räume & Strom“',
      only: 'Nur für die Fernwartung',
    },
    vlans: {
      title: 'VLANs auf den Ports',
      line: 'ungetaggt',
      square: 'getaggt',
      native: 'ungetaggt, ohne Nummer',
      how: 'Klick auf eines oder mehrere, um nur ihre Ports zu sehen. Die Farben stellst du in der Tabelle der Netze ein. Ein Kabel zwischen zwei Switches zeigt die VLANs, die auf beiden Seiten gebraucht werden. Ein Gerät, dessen Adresse StrataProx nicht kennt, zeigt keine.',
      alsoAlike: (n) => `Gilt für beide Enden des Kabels, bei allen ${n} gleichen Servern.`,
      oneByOne:
        'Was auf den Servern läuft, stellst du an einem Port nach dem anderen ein: Wähl nur einen.',
      differ: 'Die Ports unterscheiden sich: Angehakt ist, was alle haben.',
      change: (vlan) => `Farbe von ${vlan}`,
      usual: (vlan) => `Übliche Farbe für ${vlan}`,
      usualShort: 'übliche Farbe',
      color: 'Farbe eines VLANs',
      show: 'Nur seine Ports zeigen',
      all: 'Alle zeigen',
      onPorts: (n) => (n === 1 ? 'auf 1 Port' : `auf ${n} Ports`),
    },
    putHere: 'Hier einstecken',
    choose: 'Auswählen …',
    noPort: 'noch kein Port',
    untagged: (vlan) => `ungetaggt ${vlan}`,
    tagged: (vlans) => `getaggt ${vlans}`,
    itemName: 'Name',
    itemNote: 'Notiz',
    itemNoteHint: 'Zum Beispiel der Raum oder die Dose in der Wand.',
    removeItem: (name) => `${name} entfernen`,
    slow: (port, cable) => `Der Port hat ${port}, das Kabel ${cable}.`,
    noRoom:
      'Kein freier Port ist schnell genug für diese hier und hat den richtigen Anschluss. Die Prüfung der Planung hat Lösungen, oder ändere die Ports des Switches:',
    differs: 'Der Switch sagt beim letzten Lesen etwas anderes:',
    differsRow: (cable, there, here) => `${cable} steckt in ${there}, nicht in ${here}`,
    alone: 'Nichts verbindet ihn mit den anderen Switches.',
    slower: 'Langsamere freie Ports nehmen',
    linkIt: 'Ein Kabel zu ihnen einstecken',
    takeRead: 'Übernehmen, was der Switch sagt',
    moved: (cable, port) => `${cable} ist jetzt in Port ${port}`,
    portSpeed: 'Geschwindigkeit dieses Ports',
    rows: 'Die Ports stehen in',
    fromTop: 'Zwei Reihen, 1 oben',
    fromBelow: 'Zwei Reihen, 1 unten',
    oneRow: 'Einer Reihe',
    oob: 'Hier steckt die Fernwartung: die Management-Controller (BMC) der Server und die Management-Ports der übrigen Geräte, alle RJ45 mit 1 GbE.',
    needsModule:
      'Management-Ports sind RJ45. In einem SFP-Port braucht jeder ein Modul; der andere Weg ist ein kleiner Switch nur dafür.',
    oobGo: 'Einen anderen Switch nehmen',
  },
  racks: {
    options: {
      none: {
        label: 'Kein Rack',
        description: 'Auf einem Regal oder Tisch, oder jemand anderes plant es.',
      },
      existing: {
        label: 'In einem Rack, das da ist',
        description: 'StrataProx schaut, ob der Platz reicht.',
      },
      new: {
        label: 'In einem neuen Rack',
        description: 'Das Rack kommt auch auf die Bestellliste.',
      },
    },
    summary: (racks, used, units) =>
      `${racks === 1 ? '1 Rack' : `${racks} Racks`} · ${used} von ${units} Höheneinheiten belegt`,
    unitsFree: (n, from, to) => `${n} HE frei (${from}–${to})`,
    bandsOff: 'Jede Höheneinheit zeigen',
    bandsOn: (n) => `Ab ${n} freien Höheneinheiten nur eine Zeile zeigen`,
    unitShort: 'HE',
    how: 'Zieh ein Gerät an einen anderen Platz, oder klick es an, um Höhe und mehr zu ändern. Die Höhen sind Vorschläge, bis du die Modelle kennst.',
    byApp: 'Von StrataProx angeordnet',
    byYou: 'Von Hand angeordnet',
    giveBack: 'StrataProx anordnen lassen',
    usage: (used, units) => `${used} von ${units} Einheiten belegt`,
    freeUnits: (all, largest) =>
      all === 0
        ? 'Keine Einheit ist frei'
        : `${all} ${all === 1 ? 'Einheit ist' : 'Einheiten sind'} frei${largest < all ? `, höchstens ${largest} am Stück` : ''}`,
    strips: (count, outlets) =>
      `${count === 1 ? '1 Steckdosenleiste' : `${count} Steckdosenleisten`}, ${outlets} ${outlets === 1 ? 'Dose' : 'Dosen'} belegt${count === 1 ? '' : ' an jeder'}`,
    name: 'Name des Racks',
    height: 'Höhe des Racks (Einheiten)',
    settingsShort: 'Einstellungen',
    settings: (rack) => `Einstellungen von ${rack}`,
    addRack: 'Rack hinzufügen',
    removeRack: (rack) => `${rack} entfernen`,
    deviceAria: (name, rack, from, to) =>
      `${name}, ${rack}, ${from === to ? `Einheit ${from}` : `Einheiten ${from} bis ${to}`}`,
    units: 'Höhe (Einheiten)',
    allServers: 'Gleiche Höhe für alle Server',
    feeds: 'Netzteile',
    place: 'Platz',
    inRack: 'Rack',
    from: (at) => `ab Einheit ${at}`,
    up: 'Nach oben',
    down: 'Nach unten',
    moved: (name, rack, at) => `${name} ist jetzt in ${rack}, ab Einheit ${at}`,
    noRoom: 'Kein Platz für diese: Füge ein Rack hinzu oder wähl ein höheres.',
    own: 'Weiteres im Rack',
    ownText:
      'Was die Planung nicht kennt, etwa Patchpanels oder Geräte, die schon da sind. Es wird nicht bestellt. Ein Platzhalter steht für etwas, das nicht zu diesem Projekt gehört: Er nimmt nur Platz weg, damit du siehst, wie viel übrig ist.',
    addOwn: 'Gerät hinzufügen',
    addTaken: 'Platzhalter hinzufügen',
    newTaken: 'Belegt',
    newOwn: 'Patchpanel',
    ownName: 'Name',
    remove: (name) => `${name} entfernen`,
    orderHint:
      'Schienen, Stromkabel und Steckdosenleisten fehlen auf der Liste: Niemand hat gesagt, ob es ein Rack gibt.',
    orderGo: 'Rack planen',
  },
  guestVlans: {
    title: 'Weitere Netze für VMs',
    add: 'Netz hinzufügen',
    addSearch: 'Netz für VMs oder für die Server hinzufügen',
    forVms: 'für VMs',
    full: 'Mehr Netze sind nicht möglich.',
    addVlan: 'VLAN',
    addVnet: 'VNet',
    addHere: (bridge) => `auf ${bridge}`,
    addBridge: 'für VMs, ein Netz für sich mit eigenem Port oder ohne',
    subnetOpen: 'optional',
    name: 'Name',
    namePlaceholder: 'z. B. Helpdesk',
    remove: (name) => `Das Netz ${name} entfernen`,
    taken: (by, vlan, free) => `VLAN ${vlan} hat schon ${by}. Frei ist ${free}.`,
    subnetTaken: (by) => `Diese Adressen hat schon ${by}`,
    notANetwork: (subnet) => `Das ist eine einzelne Adresse. Das Netz ist ${subnet}`,
    useSubnet: (subnet) => `${subnet} nehmen`,
    inPve: (name) => `In Proxmox VE: ${name}`,
    vlanNeeded: 'Eine Zahl von 1 bis 4094',
    guestsInIt: (guests) =>
      `In diesem Netz sind VMs auf den Servern: ${guests}. Füge ein neues Netz hinzu und zieh sie dann einzeln um.`,
  },
  serverNets: {
    title: 'Weitere Netze der Server',
    addSub: 'für die Server: Jeder bekommt darin eine Adresse',
    namePlaceholder: 'z. B. Replikation',
    sitsOn: 'Liegt auf',
    hint: 'Es zieht auf jedem Server um. Eine Bridge ohne Port steht nicht in der Liste: Dort würden sich die Server nicht erreichen.',
    differs: 'nicht auf jedem Server gleich',
    free: 'frei',
    addresses: (range) => `Adressen der Server: ${range}`,
    isVlan: {
      can: (text, on, vlan) =>
        `${text} ist keine Bridge, sondern ein Linux VLAN: VLAN ${vlan} auf ${on}, für die Server.`,
      under: (text, on, vlan) =>
        `${text.split('.')[0]} gehört zur Bridge ${on}, also liegt das Linux VLAN darauf: ${on}.${vlan}.`,
      unknown: (text, on) =>
        `${text} wäre ein Linux VLAN, aber ${on} gibt es nicht auf jedem Server.`,
      noPort: (text, on) =>
        `${text} wäre ein Linux VLAN, aber ${on} hat nicht auf jedem Server einen Port. Wähl zuerst ihren Port.`,
      router: (text, on) =>
        `${text} wäre ein Linux VLAN, aber das Kabel von ${on} geht zum Internet-Router: Dort würden sich die Server nicht erreichen.`,
      taken: (text, _on, vlan) =>
        `${text} wäre ein Linux VLAN, aber VLAN ${vlan} hat schon etwas anderes.`,
    },
    make: (text) => `Linux VLAN ${text} anlegen`,
  },
  bridges: {
    title: 'Bridges',
    text: 'Jede Bridge der Server. Eine VM hängt an einer Bridge, direkt oder über ein VNet. „intern“ = sie hat keinen Port: VMs darauf erreichen nur einander, auf demselben Server.',
    aware: 'VLAN-fähig',
    name: 'Name',
    taken: 'Eine andere Bridge oder ein Netz heisst schon so.',
    note: 'Wofür',
    notePlaceholder: 'z. B. WAN',
    noPort: 'intern',
    notThere: 'nicht auf den Servern',
    subnetHint:
      'Subnetz: Mit einem bekommen die Server eine Adresse auf dieser Bridge. Für die VMs darauf braucht es keines.',
    noSubnet: 'Server ohne Adresse',
    remove: (name) => `Bridge ${name} entfernen`,
    sure: 'Trotzdem machen?',
    addressOf: (network) =>
      `Im Netz ${network} haben die Server ihre Adresse auf dieser Bridge selbst.`,
    forVms: 'für VMs',
    forVmsShort: 'VMs',
    count: (n) => (n === 1 ? '1 VM' : `${n} VMs`),
    onIt: 'VMs darauf',
    nobody: 'keine',
    moreOnIt: (n) => `und ${n} weitere`,
    awareNeeded: 'nötig für die Linux VLANs darauf',
    stays: 'Diese Bridge trägt die Netze der VMs, darum kann sie nicht weg.',
    number:
      'Das VLAN, in das der Switch legt, was die VMs hier ohne Tag senden. Es ändert nichts auf den Servern: Es steht für den Switch-Port und die Dokumente da.',
    noneFree: 'Kein Port ist frei.',
    morePorts: 'Einen bei den Server-Ports hinzufügen',
    sitsOnAt: (hosts) => `Liegt auf, bei ${hosts}`,
    noDefault: (guests) =>
      `${guests} nutzen diese Bridge ohne Tag, aber ihr Port hat kein Standard-VLAN: Was sie senden, endet am Switch.`,
    toPort: 'Am Port wählen',
    sitsOnMain:
      'Die VLANs der VMs gehen mit, und auch weitere Linux VLANs, die darauf liegen. Management, Corosync, Speicher und Migration bleiben auf ihrem Port.',
    sitsOnHint:
      'VMs erreichen das Netz über diesen Port. Ohne einen erreichen sie nur einander, auf demselben Server. Weitere Linux VLANs, die auf der Bridge liegen, gehen mit.',
    internal: 'Kein Port (intern)',
  },
  router: {
    title: 'Wer routet zwischen den Netzen?',
    column: 'Geroutet von',
    open: 'noch offen',
    text: 'Was den Verkehr zwischen den Netzen und ins Internet weitergibt. StrataProx zeigt, was davon abhängt; die Regeln bleiben im Gerät selbst.',
    kinds: {
      router: {
        label: 'Der Internet-Router',
        text: 'Das Gerät des Internetanschlusses. Oft kennt es nur ein Netz.',
      },
      firewall: {
        label: 'Eine Firewall',
        text: 'Sie entscheidet, was von einem Netz ins andere darf, zum Beispiel OPNsense, pfSense oder ein UniFi-Gateway.',
      },
      switch: {
        label: 'Ein Layer-3-Switch',
        text: 'Ein Switch, der routet (Layer 3): schnell, aber er filtert wenig.',
      },
    },
    /** Of the lists in the table. */
    this: 'Dieses Netz',
    all: 'Alle Netze',
    forAll: (device) => `${device}, für alle Netze`,
    gatewayTitle: 'Gateway, DNS und Zeitserver',
    known: {
      title: (names) => `Ist es das? ${names}`,
      address: 'Diese VM hat die Adresse des Standard-Gateways.',
      name: 'Eine VM auf dem Cluster heisst wie eine Firewall.',
      device: 'StrataProx kennt diese Firewall von der Seite Sicherheit.',
      take: 'Ja, übernehmen',
    },
    clear: 'Offen lassen',
    place: 'Wo läuft sie?',
    device: 'Ein eigenes Gerät',
    vm: 'Als VM auf diesem Cluster',
    pair: 'Es gibt zwei, und eine übernimmt, wenn die andere ausfällt (HA)',
    pairText:
      'Jede braucht dann in jedem Netz eine eigene Adresse, und beide teilen eine dritte: das Gateway. Beide brauchen auch einen Weg zum Internetanschluss.',
    both: 'Sie hängt an beiden Switches',
    bothText:
      'Zwei Kabel, eines zu jedem Switch: als LACP, wenn die Switches als einer arbeiten, sonst als Failover-Paar. Dann geht es weiter, wenn ein Switch ausfällt.',
    which: (n) => (n === 0 ? 'Welche VM ist es?' : 'Welche ist die zweite?'),
    whichHint: 'Dann werden ihr Server und ihr Start bei jeder Lesung geprüft.',
    noGuest: 'Nicht gewählt',
    speed: 'Wie schnell sind ihre Ports?',
    networksNote:
      'Netze von Speicher, Ceph und Corosync werden nicht geroutet: Sie bleiben unter sich.',
    by: {
      router: 'Internet-Router',
      firewall: 'Firewall',
      switch: 'Layer-3-Switch',
      none: 'Nicht geroutet',
      line: 'Internet-Router, direkt',
    },
    bySdn: 'Die Server selbst (SDN-Zone)',
    bySdnShort: 'Die Server (SDN)',
    wayOf: (network) => `Wer routet ${network}`,
  },
  portTable: {
    hasNoLink: (ports) => `kein Link auf ${ports}`,
    on: (state, hosts) => `${state} auf ${hosts}`,
    states: {
      up: 'hat einen Link',
      down: 'kein Link',
      noCable: 'ohne Kabel, mit Absicht',
      unread: 'nicht bekannt',
    },
    confirm: 'Ohne Kabel, mit Absicht',
    takeBack: 'Zurücknehmen',
    downText:
      'Das letzte Lesen fand keinen Link: Es steckt kein Kabel, oder die Gegenseite ist aus.',
    noCableText:
      'Du hast gesagt, dass es so sein soll. Das endet von selbst, sobald ein Lesen einen Link findet.',
  },
  portVlans: {
    default: 'Standard-VLAN (ungetaggt)',
    none: 'Keines: alles ist getaggt',
    noNumber: 'ohne Nummer',
    tagged: 'Getaggte VLANs',
    at: (link) => `jetzt auf ${link}`,
    noVlans: 'Die Switches können keine VLANs: Schalte das zuerst beim Switch ein.',
    add: 'Weiteres VLAN',
    number: 'VLAN-ID',
    numberWrong: 'Gib eine Zahl von 1 bis 4094 ein',
    name: 'Wofür',
    namePlaceholder: 'z. B. Drucker',
    save: 'Hinzufügen',
    remove: (vlan) => `VLAN ${vlan} von jedem Port entfernen`,
    movedTo: (network, link, from) => `${network} läuft jetzt auf ${link}, nicht mehr auf ${from}.`,
    no: {
      network: (name) =>
        `${name} muss irgendwo laufen. Hake es an dem Port an, auf den es soll, dann verlässt es diesen.`,
      vms: (name) => `Die VMs erreichen ${name} über die Bridge an diesem Port.`,
      vmsTagged: (name) =>
        `${name} ist ein Netz der VMs: Sie bekommen ihr VLAN als Tag, darum kann es hier nicht das Standard-VLAN sein.`,
      netTagged: (name) =>
        `${name} ist ein Linux VLAN der Server: Seine Nummer ist der Tag, darum kann es hier nicht das Standard-VLAN sein.`,
      noNumber: (name) =>
        `${name} hat keine VLAN-ID und muss darum hier das Standard-VLAN bleiben. Gib ihm eine unter „Netze“, oder mach es zum Standard an einem anderen Port.`,
      switch: () => 'Die Switches können keine VLANs: Schalte das zuerst beim Switch ein.',
      needed: (name) => `Was hier eingesteckt ist, ist in ${name}.`,
    },
  },
  serverPorts: {
    portsInOrder: (hosts) => `Switch-Ports in dieser Reihenfolge: ${hosts}.`,
    ports: 'Ports',
    countAria: (hosts) => `Anzahl Ports von ${hosts}`,
    alike: (n) => (n === 1 ? '' : `${n} Server mit gleichen Ports`),
    pick: 'Namen und Kabel von:',
    how: 'Klick auf einen Port für VLANs, Bridge, Geschwindigkeit und Kabel. Wähl mehrere, um sie zu einem Bond zu machen.',
    howInfo: (key) =>
      `Um mehrere auszuwählen, halte ${key} und klick sie an, oder zieh einen Rahmen darum. Zeig auf einen Port, und das andere Ende seines Kabels leuchtet am Switch auf.`,
    several: 'Mehrere auswählen',
    portAria: (name, what) => `${name}: ${what}`,
    nothing: 'hier läuft nichts',
    noNetwork: 'für diesen Port ist nichts geplant: weder ein VLAN noch ein Netz',
    free: 'frei',
    selected: (n) => (n === 1 ? '1 Port ausgewählt' : `${n} Ports ausgewählt`),
    createBond: 'Bond erstellen',
    vmsOn: (bridge) => `VMs auf ${bridge}`,
    renamed: (list) =>
      `Ports sind vom langsamsten zum schnellsten nummeriert, darum heissen sie jetzt anders: ${list}. Eine gedruckte Kabelliste stimmt nicht mehr.`,
    jumboNot: (link, hosts, numbered) =>
      `Nicht auf ${link}${hosts && ` von ${hosts}`}: Dort läuft das Management ungetaggt, und es braucht normale Pakete. Leg es auf einen anderen Port, oder ${numbered ? 'lass den Server das Tag setzen (Netze → Management → „VLAN-Tag kommt“)' : 'gib ihm eine VLAN-ID und lass den Server das Tag setzen'}.`,
    bondText: {
      lacp: 'Sie arbeiten dann als ein Port, beide gleichzeitig (LACP). Die Switch-Ports werden zu einer LAG.',
      speeds:
        'Sie arbeiten dann als ein Port. Weil sie verschieden schnell sind, arbeitet einer, und die anderen sind Reserve (active-backup).',
      switches:
        'Sie arbeiten dann als ein Port. Weil die Switches zusammen kein LACP können, arbeitet einer, und die anderen sind Reserve (active-backup).',
    },
    noBond: {
      one: 'Wähl noch einen Port für einen Bond.',
      already: 'Diese sind schon ein Bond.',
      mesh: 'Ports mit einem Kabel direkt zu einem anderen Server können nicht in einen Bond.',
      bridges:
        'Zwei davon haben je eine Bridge. Ein Bond kann nur eine haben: Nimm zuerst eine weg.',
      router:
        'Das Kabel von einem geht zum Internet-Router, und der kennt keinen Bond. Wähl dafür zuerst einen Switch.',
    },
    splitBond: 'Bond auflösen',
    splitText: 'Seine Netze bleiben auf dem ersten Port.',
    eachPort: 'Jeder Port für sich',
    cableOut: 'Sein Kabel weglassen',
    cableIn: 'Wieder einstecken',
    isOut: 'mit Absicht kein Kabel',
    made: (ports) => `${ports} sind jetzt ein Bond`,
    speed: 'Geschwindigkeit',
    connector: 'Anschluss und Kabel',
    rdma: 'RDMA (RoCE v2)',
    remove: (n) => (n === 1 ? 'Diesen Port entfernen' : `Diese ${n} Ports entfernen`),
    toSwitch: 'Am Switch zeigen',
    bridge: 'Bridge',
    noBridge: 'keine',
    newBridge: 'Neue Bridge',
    bridgeHint: 'VMs hängen an einer Bridge und erreichen das Netz über deren Port.',
    mainStays: (name) =>
      `${name} trägt die Netze der VMs. Um sie zu verschieben, wähl sie an einem anderen Port.`,
    giveBack: 'StrataProx anordnen lassen',
    byApp: 'Von StrataProx angeordnet',
    byYou: 'Von dir angeordnet',
    unused:
      'Noch läuft kein Netz darauf, darum ist kein Kabel geplant. Hake unten eines an, oder setz eine Bridge darauf.',
  },
  devicePorts: {
    title: 'Backup-Server, NAS und SAN',
    text: 'Ihre Ports, so wie sie an den Switches eingesteckt sind. Ein NAS oder Backup-Server mit mehreren ist als ein Bond geplant, denn er hat eine Adresse.',
    portsOf: (name) => `Ports von ${name}`,
    port: (n) => `Port ${n}`,
    paths: (n) => (n === 1 ? '1 Port' : `${n} Ports, einer für jeden Pfad`),
    san: 'Ein SAN braucht keinen Bond: Die Server nutzen jeden Pfad für sich (Multipath). Wie viele es sind, wählst du unter Speicher.',
    bondText:
      'Sie arbeiten dann als ein Port. Worüber das Gerät erreicht wird, bleibt auf dem Bond mit seinem ersten Port.',
    noPort: 'Es steckt noch in keinem Port des Switches: Gib ihm zuerst dort einen.',
    allAlike: 'Geschwindigkeit und Kabel gelten für alle Ports des Geräts.',
    goesTo: 'Kabel gehen an',
  },
  portLayout: {
    meshTitle: 'Kabel zwischen den Servern',
    meshCables: (n) =>
      n === 1
        ? 'Ein Port zum anderen Server, ohne Switch'
        : `Ein Port für jeden der ${n} anderen Server, ohne Switch`,
    switchAuto: 'Wie StrataProx es anordnet',
    switchLikeOthers: 'Wie auf den anderen Servern',
    switchTo: (letters, n) => (n === 1 ? `Switch ${letters}` : `Switches ${letters}`),
    oneSwitch: 'fällt er aus, sind alle weg',
    together: 'Beide gleichzeitig',
    spare: 'Einer als Reserve',
    switchNoLacp: 'können die Switches nicht',
    mixed: (speeds) => `${speeds} zusammen laufen mit der tiefsten Geschwindigkeit.`,
    lanes: {
      betweenRooms: (m) =>
        `Die Kabel zum anderen Raum sind ${m} m lang, wie unter Räume & Strom eingetragen.`,
      assumed:
        'An welchem Switch jedes Kabel steckt, ist angenommen: Die Server sagen es nicht. Trag es unter Switches ein, bevor du dich darauf verlässt.',
      morePorts: 'Weitere Ports rechts',
      pair: (link, how, gbps) => `${link}: ${how}, ${gbps} Gbit/s`,
      oneCable: 'nur eines der Kabel ist da',
      noCable: 'keines der Kabel ist da',
      without: (ports) => `Ohne Kabel, mit Absicht: ${ports}`,
      goesTo: 'Kabel geht zu',
      router: 'Internet-Router, kein Switch',
      routerNot: (nets) => `Internet-Router: Leg zuerst ${nets} auf einen anderen Port`,
      routerText: (n) =>
        `${n === 1 ? 'Der Router braucht dafür einen freien Port.' : `Der Router braucht ${n} freie Ports, einen je Server.`} Eine Firewall-VM hat das Internet nur auf Servern mit diesem Kabel.`,
      how: 'So arbeiten die Ports',
      cableLength: 'Länge des Kabels',
      pull: 'Was, wenn ein Kabel gezogen wird?',
      pullEnd: 'Kabel wieder einstecken',
      pullAria: (port) => `Das Kabel von ${port} ziehen`,
      pullHow: 'Klick auf einen Port, um sein Kabel zu ziehen. Nichts davon wird gespeichert.',
      out: 'Kabel gezogen',
      goesOn: (link, gbps) => `${link} läuft mit ${gbps} Gbit/s weiter.`,
      outNoHa:
        'Der Server fällt aus dem Cluster. Seine VMs laufen weiter, aber niemand kann dort eine starten oder ändern, bis er zurück ist.',
      fine: 'Alles läuft über die anderen Ports weiter.',
      effects: {
        outOfCluster:
          'Der Server fällt aus dem Cluster: Mit HA startet er neu, und seine VMs starten auf den anderen.',
        noStorage: 'Der Server erreicht den Speicher nicht mehr: Die VMs darauf stehen.',
        vmsOffline: 'Die VMs auf diesem Server haben kein Netz.',
        noInternet:
          'Was direkt am Internet-Router hängt, ist abgeschnitten: Eine Firewall-VM auf diesem Server hat kein Internet, und mit ihr alle dahinter.',
        bridgeOffline: 'Die VMs auf der weiteren Bridge dieses Ports haben kein Netz.',
        noManagement: 'Weboberfläche und SSH dieses Servers sind nicht erreichbar.',
        oneHeartbeat: 'Der Cluster läuft über den anderen Corosync-Link weiter.',
        noBackup: 'Backups dieses Servers schlagen fehl.',
        noFiles:
          'Der Server erreicht den Speicher für Backups und Dateien nicht mehr; die VMs laufen weiter.',
        noMoving: 'VMs lassen sich nicht auf diesen Server oder von ihm weg verschieben.',
        oneNeighbour:
          'Der Verkehr zu einem Nachbarn nimmt einen anderen Weg oder keinen, je nach Art des Full Mesh.',
      },
    },
  },
  nicNames: {
    title: 'Namen der Netzwerkports',
    descriptionPve9:
      'Leer lassen, um nic0 … nicN zu behalten und mit pve-network-interface-pinning festzulegen, oder die bereits verwendeten Namen der Server eingeben. Sie erscheinen in jeder erzeugten Konfiguration.',
    descriptionPve8:
      'Die Namen eingeben, die die Server verwenden (siehe ip -br link), z. B. eno1 oder enp65s0f0np0. Leere Zeilen behalten den Platzhalter nicN.',
    identifyTitle: 'Welcher Port ist welcher? Befehle für einen frisch installierten Server',
    identifyIntro:
      'Auf jedem Server nach der Grundinstallation ausführen, bevor die erzeugte Konfiguration angewendet wird.',
    identifyCommands: [
      '# Alle Interfaces mit Link-Status und MAC-Adresse',
      'ip -br link',
      '# Netzwerkkarten im Server mit PCI-Adresse und Modell',
      "lspci | grep -iE 'ethernet|network'",
      '# PCI-Adresse hinter jedem Interface (welche Karte, welcher Port)',
      'ls -l /sys/class/net/*/device',
      '# Treiber, Firmware und aktuelle Geschwindigkeit eines Ports',
      'ethtool -i eno1',
      "ethtool eno1 | grep -E 'Speed|Link detected'",
      '# Port-LED 10 Sekunden blinken lassen, um ihn hinten am Server zu finden',
      'ethtool -p eno1 10',
      '# Kabel ein- oder ausstecken und beobachten, welches Interface sich ändert',
      'ip monitor link',
    ].join('\n'),
    namesFor: 'Namen für:',
    allNodes: 'Alle Server',
    ownNames: ' (eigene Namen)',
    nodeNote: (host) =>
      `Nur Namen, die auf ${host} abweichen — z. B. nach einem NIC- oder Mainboard-Tausch. Leere Felder verwenden den Namen für alle Server (grau angezeigt).`,
    ownPortsNote: (host) =>
      `${host} hat eigene Ports, und diese Namen gelten nur dort. Ein leeres Feld behält nic0, nic1 und so weiter.`,
    colNic: 'NIC',
    colSpeed: 'Geschwindigkeit',
    colUsedFor: 'Verwendet für',
    colNameOn: (host) => `Name auf ${host}`,
    colNameOnHost: 'Name auf dem Host',
    meshPort: 'Full-Mesh-Port',
    unused: 'ungenutzt',
    nameOnNodeAria: (slot, host) => `Interface-Name für ${slot} auf ${host}`,
    nameAria: (slot, speed) => `Interface-Name für ${slot} (${speed})`,
  },
  sdn: {
    title: 'Netze der VMs (VNets)',
    zoneType: 'Zonentyp',
    zoneDescription: {
      vlan: 'Taggt den Gastverkehr mit 802.1Q-VLANs auf der VM-Bridge. Die einfachste Wahl, wenn die Switches die VLANs führen.',
      vxlan:
        'Layer-2-Tunnel zwischen den Servern über das bestehende Netz; keine Switch-VLANs nötig. Gäste brauchen eine um 50 Byte kleinere MTU.',
      evpn: 'VXLAN plus BGP-EVPN: geroutete VNets mit Anycast-Gateway auf jedem Server. Für grössere Multi-Tenant-Umgebungen.',
      simple:
        'Eine isolierte Bridge pro Server mit optionalem SNAT. Kein Verkehr zwischen Servern — für Labore und Einzelhosts.',
    },
    recommended: 'Empfohlen',
    zoneId: 'Zonen-ID',
    zoneIdHint: 'Bis zu 8 Kleinbuchstaben/Ziffern.',
    asn: 'BGP-AS-Nummer',
    asnHint: 'Privater Bereich 64512–65534 oder ab 4200000000.',
    vrfVni: 'VRF-VNI',
    vrfVniHint: 'Routet zwischen den VNets; muss sich von den VNIs der VNets unterscheiden.',
    corePeers: 'Core-Router (BGP)',
    corePeersHint:
      'Bis zu 4 Adressen, durch Kommas getrennt. Die Exit-Knoten melden ihnen die VNet-Subnetze. Leer = kein Peering.',
    coreAsn: 'AS-Nummer des Core',
    coreAsnHint: 'Anders als die des Clusters = eBGP, gleich = iBGP.',
    corePeersError: 'Bis zu 4 IPv4-Adressen eingeben, durch Kommas getrennt',
    vlanBefore: 'VNets werden auf ',
    vlanAfter: ' angelegt; ihre VLAN-Tags auf den Switch-Ports zulassen.',
    tunnelsBefore: 'Die Tunnel verlaufen zwischen den Management-Adressen ',
    tunnelsMtu: '; Gast-MTU ',
    tunnelsEnd: '.',
    exitNodes: (nodes) => ` Exit-Knoten: ${nodes} (leiten Verkehr aus dem Overlay heraus).`,
    simpleNote:
      'Jeder Server erhält eine eigene isolierte Bridge; das Gateway liegt auf dem Server selbst.',
    noVnets: 'Noch keine VNets — für jedes Netz für VMs eines hinzufügen.',
    vnetId: 'VNet-ID',
    vni: 'VNI',
    vlanTag: 'VLAN-Tag',
    gateway: 'Gateway',
    gatewayIpamOnly:
      'Gateway (für die Adressliste und das SDN; der Router hat es, nicht die Server)',
    removeVnetAria: (n) => `VNet ${n} entfernen`,
  },
  backup: {
    title: 'Backup',
    product: 'Name des Produkts',
    productAway: 'Es steht in einem anderen Gebäude',
    productAwayHint:
      'Dann überstehen die Backups hier einen Brand, und es braucht dafür keine zweite Kopie.',
    productHint: 'Er steht im Plan und in den Dokumenten.',
    productExample: 'z. B. Bacula',
    offsiteLabel: 'Externe Kopie (3-2-1-Regel)',
    schedule: 'Backup-Zeit',
    scheduleHint: 'Ein Proxmox-Zeitplan: 21:00 jeden Tag oder mon..fri 22:30.',
    retention: 'Aufbewahren',
    keep: {
      last: 'Letzte',
      daily: 'Täglich',
      weekly: 'Wöchentlich',
      monthly: 'Monatlich',
      yearly: 'Jährlich',
    },
    span: (points, days, most) => {
      const months = (d: number) => Math.round(d / 30.4);
      const [from, to] = most >= 60 ? [months(days), months(most)] : [days, most];
      const range = from === to ? `${to}` : `${from} bis ${to}`;
      return `${points} Backups. Das älteste ist je nach Datum ${range} ${most >= 60 ? (to === 1 ? 'Monat' : 'Monate') : to === 1 ? 'Tag' : 'Tage'} alt.`;
    },
    estimateDetail: (stored, data, rate, points) =>
      `${points} Backups von ${data} TB bei ${rate} % Änderung pro Tag belegen bis zu ${stored} TB; 20 % bleiben für die Garbage Collection frei. Das ist das Höchste: ein Backup pro Tag, jede Änderung an einer anderen Stelle, nichts komprimiert. Gewöhnlich trifft die Hälfte der Änderungen wieder dieselben Stellen, und die Kompression spart etwa 30 %; Filme, Bilder und verschlüsselte Daten lassen sich kaum komprimieren.`,
    leftComing: (n) =>
      `${n === 1 ? 'Eine VM, die noch hierher umzieht, ist' : `${n} VMs, die noch hierher umziehen, sind`} mitgezählt. Ein Job für alle Gäste nimmt sie von selbst auf; in einen mit einzelnen Gästen trägst du sie ein, sobald sie hier ${n === 1 ? 'läuft' : 'laufen'}.`,
    guestsLeft: (n) => (n === 1 ? '1 Gast ist in keinem Job.' : `${n} Gäste sind in keinem Job.`),
    server: {
      fillOf: (id, percent) => `${id} ist zu ${percent} % voll.`,
      fillUnknown: 'Wie voll er ist, sagt das letzte Lesen nicht.',
      title: 'Backup-Server jetzt',
      question: 'Was sagt der Backup-Server selbst?',
      why: 'Ist der Backup-Server verbunden, sagt er, wie lange der Platz reicht, wie seine Jobs endeten und was er aufbewahrt. StrataProx übernimmt dann seine Einstellungen in die Planung, statt dich zu fragen. Es liest nur.',
      connect: 'Backup-Server verbinden',
      byHand:
        'Diese Version im Browser hat keine Verbindung zu deinen Servern. Führ das Sammelskript auch auf dem Backup-Server aus und lade seine Datei, wie bei den Servern.',
      readAt: (at) => `Gelesen am ${at}`,
      store: (name) => `Datastore ${name}`,
      which: 'In welchem Datastore liegen die Backups dieses Clusters?',
      whichHint:
        'Der Server hat mehrere, und keiner heisst wie in der Planung. In Proxmox VE steht er unter Rechenzentrum → Storage.',
      choose: 'Auswählen …',
      storeFailed: (name) => `Der Datastore ${name} antwortet nicht.`,
      others: 'Weitere Datastores:',
      used: 'Belegt',
      usedOf: (used, all) => `${used} von ${all}`,
      dedup: 'Deduplizierung',
      dedupSaves: (all, disk) => `${all} Backups in ${disk}`,
      dedupLater: 'bekannt nach der ersten Garbage Collection',
      growth: 'Wächst um',
      perDay: 'pro Tag, im letzten Monat',
      none: 'nichts',
      steady: 'im letzten Monat',
      later: 'braucht einige Wochen an Zahlen',
      full: 'Voll',
      never: 'nicht absehbar',
      fullBasis: 'wenn es so weitergeht',
      differs: 'Auf dem Server anders eingestellt',
      differsHead: ['Einstellung', 'In der Planung', 'Auf dem Server'],
      open: 'nicht bestätigt',
      datastore: 'Datastore',
      size: 'Grösse des Datastores',
      sends: 'ja, er sendet an einen anderen Server',
      take: 'In die Planung übernehmen',
      takeNote:
        'Auf dem Server ändert sich nichts. Weil es dort schon so läuft, ist das keine Änderung zum Planen.',
      same: 'Es gibt nichts in die Planung zu übernehmen.',
      jobs: 'Jobs des Backup-Servers',
      jobsHead: ['Job', 'Datastore', 'Wann', 'Zuletzt'],
      noJobs: 'Der Server hat keine Jobs: Nichts wird geprüft, gelöscht oder kopiert.',
      kinds: {
        send: 'Kopiert auf einen anderen Server',
        fetch: 'Holt von einem anderen Server',
        local: 'Kopiert innerhalb des Servers',
        verify: 'Prüft die Backups',
        prune: 'Löscht alte Backups',
        gc: 'Gibt den Platz frei',
      },
      part: 'nur ein Namespace',
      notPlanned: 'nicht eingeplant',
      well: 'gut beendet',
      failed: 'fehlgeschlagen',
      twoRules: (own, server) =>
        `Hier löschen zwei Stellen: Proxmox VE nach seinem Backup-Job (behält ${own}) und der Backup-Server (behält ${server}). Ein Backup ist weg, sobald es eine von beiden fallen lässt, also zählt die kürzere Regel. Soll nur der Backup-Server entscheiden, stell im Job von Proxmox VE „Alle Backups behalten“ ein.`,
      neverRan: 'lief noch nie',
    },
    there: {
      title: 'Jetzt auf den Servern',
      look: 'Was gesichert ist und wie voll es ist, siehst du unter Betrieb.',
      full: (host, percent) => `${host} ist zu ${percent} % voll.`,
    },
    stored: {
      now: {
        title: 'Jetzt ein Backup machen',
        mayNotFit: (needs, free, storage) =>
          `Es passt vielleicht nicht: Die Disks sind ${needs} gross, und ${storage} hat ${free} frei`,
        mayNotFitText:
          'Es zählt nur, was darauf geschrieben ist, aber ein voller Speicher beendet die Backups von allen. Sieh zuerst nach, wie viel auf den Disks belegt ist, oder schaff Platz.',
        text: 'Ohne auf den nächsten Lauf zu warten. Die VM läuft dabei weiter.',
        which: 'Von welcher?',
        choose: 'Wählen …',
        steps: (guest, host, storage, pbs) =>
          `1. Öffne die Weboberfläche von ${host} und klick links ${guest} an.
2. Klick in der Liste daneben auf „Backup“, dann oben auf „Backup jetzt erstellen“.
3. Speicher: \`${storage}\`, Modus: „Snapshot“. Klick auf „Backup“ und warte auf „TASK OK“.
${
  pbs
    ? '4. Lass es prüfen: Wähl in derselben Liste oben rechts den Speicher, klick das neue Backup an, dann „Verifizieren“, falls deine Version das zeigt. Sonst auf dem Backup-Server: Datastore → Inhalt → der Gast → das Häkchen „Verifizieren“.'
    : '4. Schau, ob das neue Backup in der Liste steht, mit einer Grösse wie die anderen.'
}
5. Lies hier die Server noch einmal: Die rote Zeile ist weg, wenn alles gut ist.`,
        command: (host) => `Als Befehl, auf ${host}`,
        to: (host, storage) => `Von ${host} auf ${storage}.`,
        inPve: 'Oder in Proxmox VE, Schritt für Schritt',
        next: (guest) => `Als Nächstes: ${guest}`,
        done: (guest) => `Das Backup von ${guest} ist gemacht.`,
      },
      title: 'Backups der VMs und Container',
      question: 'Welche davon kämen zurück?',
      sum: (well, all) =>
        well === all
          ? all === 1
            ? 'Die einzige VM hat ein Backup.'
            : `Alle ${all} VMs und Container haben ein Backup.`
          : `${well} von ${all} VMs und Containern haben ein aktuelles Backup, von dem kein Schaden bekannt ist.`,
      notTold: 'Welche Backups es gibt, sagt das letzte Lesen nicht.',
      job: 'In einem Job',
      yes: 'ja',
      noJob: 'in keinem',
      withoutDisks: (disks) => `ohne ${disks}`,
      none: 'kein Backup',
      missed: 'der letzte Lauf schlug fehl',
      daysOld: (n) => `beim letzten Lesen ${n} Tage alt`,
      copies: (n) => (n === 1 ? '1 Backup' : `${n} Backups`),
      goneTitle: (n) =>
        n === 1 ? 'Backups von 1 VM, die weg ist' : `Backups von ${n} VMs, die weg sind`,
      goneText: 'Sie sind auf keinem Server mehr, ihre Backups brauchen aber weiter Platz.',
      guest: 'VM oder Container',
      storage: 'Speicher',
      size: 'Grösse',
      count: 'Backups',
      newest: 'Neustes',
      checked: 'Geprüft',
      unknown: 'Unbekannter Gast',
      sound: 'in Ordnung',
      damaged: 'beschädigt',
      notYet: 'noch nicht',
      cover: {
        title: (n) =>
          n === 1 ? '1 Gast ist in keinem Backup-Job' : `${n} Gäste sind in keinem Backup-Job`,
        readFirst:
          'Die Server können sie also inzwischen in einem Job haben. Lies zuerst die Server: Sonst landen sie in zwei Jobs.',
        which: 'Welche davon sollen ab jetzt gesichert werden?',
        tooLarge: (free) => `(passt neben den anderen nicht: dort sind ${free} frei)`,
        add: (id, schedule, storage, n) =>
          `Sie kommen in den Job ${id}, der ${n === 1 ? '1 Gast' : `${n} Gäste`} sichert: ${schedule}, auf ${storage}. Die anderen darin bleiben.`,
        make: (schedule, storage) =>
          `Sie erhalten einen eigenen Job, ${schedule}, auf ${storage}, denn die anderen Jobs lassen sie aus.`,
        asCounted: 'wie Proxmox VE zählt',
        tooSmall: (free) => `Das passt nicht: Dort sind ${free} frei.`,
        fits: (free) => `Dort sind ${free} frei.`,
        room: (tb, storage) =>
          `Ihre Disks sind zusammen ${tb} gross. Das erste Backup braucht bis zu so viel auf ${storage}.`,
        look: 'Schau nach, ob das dort frei ist.',
        none: 'StrataProx kennt hier keinen Speicher für Backups. Richte in Proxmox VE einen ein und lies die Server nochmals.',
        byHand: 'Oder führ den Befehl selbst aus, auf einem beliebigen Server',
        done: 'Sie sind im Job. Das erste Backup entsteht beim nächsten Lauf. Lies die Server nochmals, damit jede Seite es weiss.',
      },
      showAll: (n) => `Alle ${n} zeigen`,
      fewer: 'Weniger zeigen',
      dedupNote:
        'Die Grösse ist die des neusten Backups vor der Deduplizierung. Wie viel ein Gast auf dem Backup-Server wirklich belegt, lässt sich nicht sagen, weil sich die Gäste dort ihre Daten teilen.',
    },
    channelTest:
      'Läuft er schon? Proxmox VE schickt einen Test: Rechenzentrum → Benachrichtigungen → das Ziel wählen → Testen.',
    channels: {
      smtp: {
        label: 'E-Mail (SMTP)',
        description: 'Über deinen Mailserver, mit Anmeldung. Auch Cephs Zustand lässt sich mailen.',
      },
      gotify: { label: 'Gotify', description: 'Push-Nachrichten an einen Gotify-Server.' },
      webhook: {
        label: 'Webhook',
        description:
          'Ein Chat- oder Ticketsystem, das HTTP-Anfragen annimmt (Teams, Slack, Matrix …).',
      },
      none: {
        label: 'Noch nicht',
        description:
          'Nur die Standard-Mail an root, vom Server selbst verschickt — kommt oft nie an.',
      },
    },
    alertMailto: 'Senden an',
    alertServer: 'Mailserver',
    gotifyUrl: 'Adresse des Gotify-Servers',
    gotifyUrlHint:
      'Mit https, sonst geht das Token unverschlüsselt über die Leitung. Nach dem Token der Anwendung fragt das Cluster-Skript; hier wird es nicht gespeichert.',
    gotifyUrlRunning:
      'Mit https, sonst geht das Token unverschlüsselt über die Leitung. Das Token gibst du in Proxmox VE ein: Rechenzentrum → Benachrichtigungen.',
    webhookNote:
      'Die Adresse gibst du direkt in Proxmox VE ein, unter Rechenzentrum → Benachrichtigungen. Oft steckt das Geheimnis in ihr (Slack, Teams), darum speichert StrataProx sie nicht.',
    showStep: 'Den Schritt im Bereitstellungsplan zeigen',
    passwords:
      'Das Cluster-Skript fragt für jeden Benutzer nach einem ersten Passwort. Es geht direkt an Proxmox VE und wird hier nirgends behalten. Bleibt es leer, nennt das Skript den Befehl, um es später auf einem Server zu setzen.',
    passwordsRunning:
      'Die Passwörter setzt du in Proxmox VE: Rechenzentrum → Berechtigungen → Benutzer. StrataProx sieht sie nie.',
    updateEvery: 'Updates',
    updateEveryHint: 'Ein Server nach dem anderen, auf der Seite „Betrieb“.',
    restoreTestEvery: 'Wiederherstellungstest',
    restoreTestEveryHint:
      'Einen Gast wiederherstellen und prüfen: der einzige Beweis, dass die Backups funktionieren.',
    realm: 'Realm',
    sshLabel: 'SSH nur mit Schlüsseln',
    sshDescription:
      'Passwörter funktionieren für SSH nicht mehr und lassen sich so nicht erraten. Die Server nutzen untereinander weiter ihre eigenen Schlüssel.',
    osdEncryptLabel: 'Ceph-Disks verschlüsseln',
    osdEncryptDescription:
      'Eine ersetzte oder gestohlene Disk lässt sich nicht lesen. Die Schlüssel liegen auf den Monitoren, ein ganzer gestohlener Server ist also nicht abgedeckt. Kostet etwas CPU.',
    diskEncryptionZfs:
      'Für ZFS gibt es hier keine Disk-Verschlüsselung: Proxmox nennt sie experimentell, mit bekannten Problemen bei Replikation und Snapshots. Selbstverschlüsselnde Disks sind eine Alternative.',
    diskEncryptionLocal:
      'Für lokale Disks bietet Proxmox VE keine Verschlüsselung. Selbstverschlüsselnde Disks sind eine Alternative.',
    diskEncryptionShared:
      'Die Disk-Verschlüsselung stellst du am SAN oder NAS selbst ein; Proxmox sieht sie nicht.',
    certificate: 'Zertifikat der Weboberfläche',
    certificates: {
      'self-signed': {
        label: 'Das von Proxmox',
        description: 'Funktioniert sofort; der Browser warnt.',
      },
      acme: {
        label: 'Let’s Encrypt',
        description:
          'Vertrauenswürdig und automatisch erneuert. Braucht eine öffentliche Domain und API-Zugriff auf deren DNS.',
      },
      custom: {
        label: 'Eigene CA',
        description: 'Von der CA deiner Firma; du erneuerst es.',
      },
    },
    syslogHint:
      'IPv4-Adresse, optional. Bekommt eine Kopie der Logs jedes Servers (Syslog, TCP 514), damit ein Eindringling die Spuren nicht löschen kann.',
    migration: {
      stepsTitle: (n) => `Der Umzug, Schritt für Schritt (${n})`,
      stepsText: 'Jetzt zum Lesen; abgehakt wird er unter Betrieb, sobald der Cluster läuft.',
      source: 'Herkunft der VMs',
      sources: {
        none: { label: 'Neue VMs', description: 'Es muss nichts umziehen.' },
        hyperv: {
          label: 'Von Hyper-V',
          description: 'Dort exportiert, die Disks hier importiert, Gruppe für Gruppe.',
        },
        vmware: {
          label: 'Von VMware',
          description: 'Umzug mit dem Import von Proxmox VE, Gruppe für Gruppe.',
        },
      },
      vms: 'Anzahl VMs',
      vmsHint: '0 = noch nicht bekannt.',
      link: 'Leitung zu den alten Hosts',
      data: (tb, from, to) =>
        `Rechne mit etwa ${from} bis ${to} Stunden, um ${tb} TB zu kopieren, verteilt auf mehrere Abende. Die erste VM zeigt, wie schnell es wirklich geht.`,
      oldPerYear: 'Was es heute kostet, pro Jahr',
      oldPerYearHint: (currency) =>
        `Lizenzen und Support, in ${currency}. Steht in der Zusammenfassung auf einer Seite neben dem neuen Preis; 0 = weglassen.`,
      noData:
        'Gib im Schritt Speicher die geplanten Daten ein, um zu sehen, wie lange das Kopieren dauert.',
      vsan: 'Die Disks liegen auf vSAN',
      vsanDescription:
        'Der Import kann vSAN nicht lesen: Sie brauchen einen Umweg über einen anderen Datastore.',
      windows: 'Windows ist dabei',
      windowsDescription: 'Ergänzt die Schritte um die VirtIO-Treiber.',
    },
    power: {
      ups: 'USV',
      options: {
        none: { label: 'Keine USV', description: 'Ein Stromausfall stoppt alles hart.' },
        one: { label: 'Eine', description: 'Ein Netzteil an der USV, eines am Stromnetz.' },
        two: {
          label: 'Zwei',
          description: 'Jedes Netzteil an einer eigenen USV; eine darf ausfallen.',
        },
      },
      connection: 'Anbindung der USV',
      network: 'Netzwerkkarte',
      usb: 'USB an einem Server',
      connectionHint: 'Eine Netzwerkkarte hängt nicht davon ab, dass ein bestimmter Server läuft.',
      serverWatts: 'Watt pro Server',
      serverWattsHint: 'Unter Last: wie gemessen oder aus dem Rechner des Herstellers.',
      measured: {
        high: (watts, host, day) =>
          `Höchster Wert bisher: ${watts} W auf ${host}, beobachtet seit ${day}.`,
        grows:
          'StrataProx behält den höchsten Wert von allen Lesungen. Eine einzelne sagt wenig: Lass es ein paar Wochen beobachten oder lies die Server, während sie viel zu tun haben.',
        take: (watts) => `${watts} W übernehmen`,
        below: 'Der Wert oben ist tiefer als das, was gemessen wurde.',
        toolMissing: (hosts) =>
          `Diese Server haben einen Management-Controller, aber nicht das Programm, das ihn fragt: ${hosts}. Installiere es dort und lies die Server nochmals:`,
        silent: (hosts) =>
          `Diese Server sagen nicht, was sie verbrauchen: ${hosts}. Ein Messgerät an der Steckdose sagt es.`,
      },
      otherWatts: 'Andere Geräte (W)',
      runtime: 'Minuten auf Batterie',
      size: (count, va) =>
        `${count === 1 ? 'Eine USV' : `${count} USVs, jede`} mit mindestens ${va} VA.`,
    },
    monitoring: {
      system: 'Monitoring-System',
      options: {
        none: {
          label: 'Keines',
          description: 'Nur die Benachrichtigungen oben und die eingebauten Grafiken.',
        },
        influxdb: {
          label: 'InfluxDB',
          description: 'Proxmox sendet seine Werte dorthin, z. B. für Grafana.',
        },
        graphite: { label: 'Graphite', description: 'Dasselbe für ein vorhandenes Graphite.' },
        agent: {
          label: 'Zabbix, Checkmk, PRTG …',
          description: 'Das System fragt die Proxmox-API ab, nur lesend.',
        },
      },
      server: 'Adresse des Systems',
      serverHint: 'IPv4. Betreibe es ausserhalb dieses Clusters, sonst fällt es mit ihm aus.',
    },
    gpuLabel: 'GPU- / PCIe-Passthrough',
    gpuDescription:
      'Erfordert VT-d/AMD-Vi, saubere IOMMU-Gruppen und vfio. Gäste mit Passthrough können nicht live migriert werden.',
    nestedLabel: 'Verschachtelte Virtualisierung',
    nestedDescription:
      'Hypervisoren in VMs betreiben (Labore, CI). Erfordert CPU-Typ host, was die Live-Migration auf identische CPUs beschränkt.',
    vlanAwareLabel: 'VLAN-fähige VM-Bridges',
    vlanAwareDescription:
      'Eine Bridge führt viele VLANs; den VLAN-Tag pro VM-NIC setzen statt einer Bridge pro VLAN.',
  },
  topology: {
    moreRight: 'Rechts geht es weiter',
    save: 'Als Bild speichern',
    saveFailed: 'Das Bild liess sich nicht erstellen',
    expand: 'Breite Ansicht',
    size: 'Grösse',
    smaller: 'Kleiner',
    larger: 'Grösser',
    closeExpanded: 'Schliessen',
    title: 'Live-Topologie',
    show: 'Diagramm öffnen',
    hint: {
      servers: 'Hervorgehoben: Server, Stimmen und das QDevice.',
      cluster: 'Hervorgehoben: Server, Stimmen und das QDevice.',
      network: 'Hervorgehoben: Switches und alle Uplinks, eingefärbt nach ihrem Verkehr.',
      storage: 'Hervorgehoben: Speicherpfade, Mesh-Verkabelung, Ceph und gemeinsamer Speicher.',
      backup: 'Hervorgehoben: Backup-Ziele und die externe Kopie.',
      rooms: 'Die ganze Installation mit ihren Räumen.',
      operations: 'Die ganze Installation.',
    },
    filterLabel: 'Verkehr hervorheben',
    filterHint:
      'Eine Verkehrsart überfahren oder fokussieren hebt sie hervor; ein Klick hält sie fest.',
    diagramAria: (caption) => `Topologiediagramm: ${caption}`,
  },
};
