import type { output as en } from '../en/output.ts';
import type { Translation } from '../types.ts';

export const output: Translation<typeof en> = {
  check: {
    title: 'Den Aufbau gegen den Plan prüfen',
    intro:
      'Wenn der Aufbau fertig ist, dies auf einem Server als root ausführen. Es liest jeden Server erneut und pingt jede geplante Adresse mit ihrer MTU an; es ändert nichts. Die Datei, die es schreibt, hier laden: Du siehst, was dem Plan entspricht, und kannst die belegten Schritte abhaken.',
    scriptHint:
      'Der Collector aus dem Schritt Server; neu herunterladen, wenn deiner älter ist als diese Version.',
    state: { pass: 'bestanden', fail: 'nicht bestanden', unknown: 'nicht geprüft' },
    loaded: (host, node) => (host === node ? `${host} gelesen` : `${host} gelesen als ${node}`),
    unmatched: (host) => `${host} ist keiner der geplanten Server (nach Hostname oder Nummer).`,
    cluster: 'Cluster',
    readAt: (when) => `gelesen ${when}`,
    notRead: 'noch nicht gelesen',
    failing: (steps) => `Nicht wie geplant: ${steps}`,
    tick: (n) => (n === 1 ? '1 bestandenen Schritt abhaken' : `${n} bestandene Schritte abhaken`),
    allTicked: 'Jeder Schritt, den die Prüfung belegt, ist abgehakt.',
  },
  view: {
    alreadyDone: {
      title: 'Weggelassen: auf den Servern bereits erledigt',
      installed: (hosts) => `Proxmox VE ist auf ${hosts} installiert.`,
      repos: (hosts) => `Das geplante Repository ist auf ${hosts} eingerichtet.`,
      cluster: (hosts) => `${hosts} bilden bereits den geplanten Cluster.`,
    },
    eyebrow: 'Bereitstellungsplan',
    sections: 'Etappen des Bereitstellungsplans',
    stages: {
      overview: { title: 'Übersicht', intro: 'Was du aufbaust, auf einen Blick.' },
      prepare: { title: 'Vorbereiten', intro: 'Bevor der erste Server installiert wird.' },
      node: {
        title: 'Pro Server',
        intro: 'Auf jedem Server dieselben Schritte, mit den eigenen Dateien des Servers.',
      },
      cluster: {
        title: 'Cluster & Speicher',
        intro: 'Sobald auf allen Servern Proxmox VE läuft.',
      },
      verify: {
        title: 'Prüfen',
        intro:
          'Nachweisen, dass Ausfälle überstanden werden und Backups sich zurückspielen lassen.',
      },
      operate: {
        title: 'Betreiben',
        intro:
          'Sicher im Betrieb halten: zuerst einmalige Schritte, dann Routinen mit ihrem Intervall. Eine Routine abhaken, sobald sie im Kalender des Teams steht.',
      },
      export: {
        title: 'Export',
        intro: 'Alle Dateien des Plans als ZIP, die Projektdatei oder ein Link zum Projekt.',
      },
    },
    standaloneIntro: 'Speicher und Backup, sobald auf dem Server Proxmox VE läuft.',
    standaloneTitle: 'Speicher & Backup',
    overviewRail: 'Diagramm, Kennzahlen',
    exportRail: 'ZIP, Projektdatei, Link',
    progress: (done, total) => `${done} von ${total} erledigt`,
    totalProgress: (done, total) => `${done} von ${total} Schritten erledigt`,
    server: 'Server',
    next: (stage) => `Weiter: ${stage}`,
    doneLabel: (step) => `Erledigt: ${step}`,
    nothingToDo: 'In dieser Etappe ist für dein Design nichts zu tun.',
    lines: (n) => `${n} ${n === 1 ? 'Zeile' : 'Zeilen'}`,
    show: 'Anzeigen',
    hide: 'Ausblenden',
    commands: 'Befehle',
    every: {
      week: 'wöchentlich',
      month: 'monatlich',
      quarter: 'vierteljährlich',
      year: 'jährlich',
    },
    script: {
      title: (host) => `Einrichtungsskript für ${host}`,
      text: 'Erledigt die mit „Skript“ markierten Schritte in einem Durchgang. Ohne Optionen zeigt es nur, was sich ändern würde; mit `--apply` sichert es jede ersetzte Datei und fragt, bevor es das Netzwerk neu lädt.',
      copy: '# auf den Server kopieren',
      dryRun: '# auf dem Server: anzeigen, was sich ändern würde',
      apply: '# Änderungen vornehmen',
      clusterTitle: (host) => `Cluster- und Speicher-Skript, auf ${host} ausführen`,
      clusterText:
        'Führt die mit „Skript“ markierten Schritte vom ersten Server aus, nachdem jeder Server sein Setup-Skript angewendet hat. Es legt den Cluster an und hält an, bis die anderen Server beigetreten sind; dann für Ceph erneut ausführen. Es schreibt auch die Firewall-Datei (noch ausgeschaltet), die Admin-Benutzer und die Mail-Benachrichtigungen; Passwörter bleiben bei dir, es listet sie am Ende auf. Ohne Optionen zeigt es nur, was es tun würde; mit `--apply` tut es es und fragt vor jeder OSD-Disk. Es löscht nie eine Disk mit Daten.',
      badge: 'Skript',
      badgeTitle: 'Wird von einem Skript erledigt',
    },
    embeds: {
      'network-matrix': 'Port- und VLAN-Plan',
      'qdevice-guide': 'QDevice-Anleitung',
    },
  },
  install: {
    title: 'Proxmox VE installieren',
    question: 'Wie installierst du?',
    method: {
      auto: {
        label: 'Automatisch',
        description:
          'Ein vorbereitetes ISO pro Server. Braucht einen Debian-Rechner, um sie zu bauen.',
      },
      manual: {
        label: 'Von Hand',
        description: 'Das normale ISO, und du tippst die Werte ein. Geht von jedem Computer aus.',
      },
    },
    tableCaption: 'Installer-Werte pro Server',
    colServer: 'Server',
    colAddress: 'Management-Adresse',
    colGateway: 'Gateway',
    colDns: 'DNS',
    colBoot: 'Boot-Disks',
    tableNote:
      'Namen und Adressen stammen aus Netzwerk, Boot-Disks aus Speicher. Im Wizard ändern.',
    regionNote:
      'Tastatur, Land und Zeitzone eines neuen Projekts schlägt die App anhand dieses Browsers vor. Die Tastatur ist aus Land und Sprache geschätzt: bitte prüfen.',
    fromBrowser: (values) => `Von diesem Browser übernehmen: ${values}`,
    keyboard: 'Tastaturlayout',
    country: 'Land',
    countryHint: 'Zwei Buchstaben, z. B. ch, de, us.',
    timezone: 'Zeitzone',
    timezoneHint: 'Zum Beispiel Europe/Zurich oder UTC.',
    mailto: 'Mail für root',
    mailtoHint: (fallback) => `Leer = ${fallback}.`,
    toolDocs: 'Automatische Installation',
    mediaDocs: 'USB-Stick schreiben',
  },
  summary: {
    checklist: 'Fortschritt',
    stepsDone: (done, total) => `${done} von ${total} Schritten erledigt`,
    topology: 'Topologie',
    openIssues: (n) => `Offene Befunde (${n})`,
    noOpenIssues: 'Keine offenen kritischen Probleme oder Warnungen.',
    acceptedRisks: (n) => `Akzeptierte Risiken (${n}) — dieses Design weicht von Best Practices ab`,
    acceptedAt: (date) => `Akzeptiert am ${date}`,
    checksPassed: (passed, total, info) =>
      `${passed} von ${total} Best-Practice-Prüfungen bestanden · ${info} ${info === 1 ? 'Empfehlung' : 'Empfehlungen'} in der Seitenleiste „Architektur-Zustand“.`,
  },
  network: {
    trafficTitle: 'Verkehrs- und VLAN-Zuordnung',
    trafficDescription:
      'Welches Interface welchen Verkehr trägt, auf jedem Knoten gleich; Adressen werden pro Knoten hochgezählt.',
    colTraffic: 'Verkehr',
    colInterface: 'Interface',
    colCarrier: 'Physischer Träger',
    colVlan: 'VLAN',
    colSubnet: 'Subnetz',
    colAddresses: 'Knotenadressen',
    colMtu: 'MTU',
    fullMesh: (ports) => `Full Mesh: ${ports}`,
    untagged: 'untagged',
    perGuestNic: 'pro Gast-NIC',
    sharesAddress: (role) => `teilt Adresse mit ${role}`,
    addressesTitle: 'IP-Adressen',
    addressesDescription:
      'Alle Adressen des Plans. Als CSV im Schritt „IPs reservieren“, zum Übernehmen in dein IPAM.',
    colAddress: 'IP-Adresse',
    colDevice: 'Gerät',
    colPort: 'Port',
    colNetwork: 'Netz',
    suggested: 'Vorschlag',
    portsTitle: 'Physische Ports (pro Knoten)',
    colNic: 'NIC',
    colSpeed: 'Geschwindigkeit',
    colMemberOf: 'Mitglied von',
    colPurpose: 'Zweck',
    meshLink: 'Direkte Verbindung zwischen Knoten (siehe Verkabelung)',
    purpose: {
      frontend: 'VM-Bridge (vmbr0)',
      storage: 'Speicher / Migration',
      cephCluster: 'Ceph-Cluster-Netzwerk',
      management: 'Management',
      corosync: 'Corosync (dediziert)',
      unused: 'Nicht verwendet',
    },
    cablingTitle: (mode) => `Mesh-Verkabelung — ${mode}`,
    cablingDescription:
      'Diese Ports direkt mit DAC-/Glasfaserkabeln verbinden; kein Switch dazwischen.',
    colCable: 'Kabel',
    colFrom: 'Von',
    colTo: 'Nach',
    notesTitle: 'Hinweise zu diesem Layout',
  },
  checklist: {
    progress: 'Fortschritt der Bereitstellung',
    progressText: (done, total, percent) => `${done} / ${total} Schritte · ${percent} %`,
    progressLabel: 'Fortschritt der Checkliste',
    confirmReset: 'Alle Schritte der Checkliste zurücksetzen?',
    reset: 'Fortschritt zurücksetzen',
  },
  qdevice: {
    tone: {
      required: 'Erforderlich für deinen 2-Knoten-Cluster',
      recommended: 'Empfohlen bei gerader Knotenanzahl',
      discouraged: 'Nicht empfohlen bei ungerader Knotenanzahl',
      'not-applicable': 'Nicht anwendbar auf einen Einzelknoten',
    },
    votes: (nodes, total, quorum) =>
      `${nodes} Knoten + QDevice = ${total} Stimmen · Quorum ${quorum} · Witness `,
    docs: 'Proxmox-Dokumentation',
    changeSettings: 'QDevice-Einstellungen ändern',
    on: 'auf',
  },
  docs: {
    eyebrow: 'Dokumentation',
    title: 'Dokumentation',
    intro: 'Der Plan als Dokument für andere: Wähle, wie ausführlich es ist, und exportiere es.',
    chaptersNav: 'Kapitel des Dokuments',
    level: 'Wie ausführlich soll das Dokument sein?',
    levels: {
      overview:
        'Für Kunden oder die Geschäftsleitung: die Lösung in einfachen Worten, ohne Befehle.',
      design: 'Für ein IT-Team: die Übersicht plus Netzwerk, Adressen, Ports und Prüfungen.',
      full: 'Für alle, die es aufbauen: alles, mit jedem Schritt, Befehl und Skript.',
    },
    contents: 'Kapitel',
    contentsNote:
      'Jede Stufe merkt sich ihre eigenen Kapitel. Kapitel ohne Inhalt sind nicht aufgeführt.',
    costsNote: 'Preise stehen nur im Kapitel „Lizenzkosten“.',
    security: 'Sicherheitskonzept',
    framework: 'Verweise auf eine Norm oder ein Gesetz',
    frameworkHint:
      'Ergänzt eine Spalte mit der passenden Stelle. Das Dokument behauptet nie, dass eine Norm oder ein Gesetz erfüllt ist.',
    frameworks: {
      none: 'Keine',
      iso27001: 'ISO 27001',
      grundschutz: 'BSI IT-Grundschutz',
      nis2: 'NIS-2 (EU)',
      dsv: 'Datenschutz (CH)',
    },
    titlePage: 'Titel und Einleitung',
    customer: 'Kunde oder Empfänger',
    company: 'Erstellt von',
    introduction: 'Einleitung',
    introductionHint: 'Optional, z. B. das Ziel des Projekts. Sie steht am Anfang des Dokuments.',
    language: 'Sprache',
    exportTitle: 'Exportieren',
    word: 'Word',
    wordText:
      'Eine .docx mit den Überschriften-Formatvorlagen von Word, damit sich deine Vorlage anwenden lässt.',
    downloadWord: '.docx herunterladen',
    pdf: 'PDF',
    pdfText: 'Öffnet den Druckdialog. Wähle dort „Als PDF speichern“.',
    print: 'Drucken…',
    copy: 'OneNote, Outlook, Teams',
    copyText:
      'Kopiert Überschriften, Listen und Tabellen zum Einfügen. Das Diagramm kopierst du separat.',
    copyFormatted: 'Formatiert kopieren',
    copyDiagram: 'Diagramm kopieren',
    copied: 'Kopiert',
    markdown: 'Markdown',
    markdownText:
      'Für ein Wiki oder Git. Das Diagramm ist als topology.svg verlinkt, die Datei liegt im ZIP.',
    downloadMarkdown: '.md herunterladen',
    diagramSaved:
      'Dieser Browser erlaubt das Kopieren von Bildern nicht, deshalb wurde das Diagramm heruntergeladen.',
    failed: 'Das hat in diesem Browser nicht geklappt.',
    preview: 'Vorschau',
    open: (critical, warnings) =>
      `Der Plan hat noch ${[
        critical ? `${critical} ${critical === 1 ? 'kritischen Punkt' : 'kritische Punkte'}` : '',
        warnings ? `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}` : '',
      ]
        .filter(Boolean)
        .join(' und ')}`,
    openText:
      'Die Übersicht erwähnt sie nicht. Löse oder akzeptiere sie, bevor du sie weitergibst.',
  },
  export: {
    files: 'Dateien und Dokumente',
    docsText:
      'Der Plan zum Lesen oder Weitergeben, von der kurzen Übersicht für Kunden bis zum vollständigen Plan: als Word, PDF oder Markdown oder kopiert für OneNote.',
    openDocs: 'Dokumentation öffnen',
    zipTitle: 'Alle Dateien (ZIP)',
    zipText:
      'Ein Ordner pro Etappe und Server mit Skripten, Antwortdateien und Konfigurationsdateien, dazu der Plan als README.md, der Collector und die Projektdatei.',
    downloadZip: '.zip herunterladen',
    zipCount: (n) => `${n} ${n === 1 ? 'Datei' : 'Dateien'}`,
    jsonTitle: 'Projektdatei (JSON)',
    jsonText:
      'Alle Eingaben inkl. akzeptierter Risiken und Haken. Auf jedem Gerät über die obere Leiste wieder importieren.',
    downloadJson: '.json herunterladen',
    language: 'Sprache der Dateien',
    languageDescription:
      'Für das ZIP. Auch die Skripte geben ihre Meldungen in dieser Sprache aus.',
  },
};
