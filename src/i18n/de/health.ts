import type { health as en } from '../en/health.ts';
import type { Translation } from '../types.ts';

const WAS = { critical: 'kritisch', warning: 'Warnung', info: 'Empfehlung' } as const;

export const health: Translation<typeof en> = {
  title: 'Prüfung der Planung',
  all: 'Alle Befunde',
  withCount: (title, n) => `${title} (${n})`,
  counts: {
    critical: (n) => `${n} kritisch`,
    warning: (n) => (n === 1 ? '1 Warnung' : `${n} Warnungen`),
    recommendation: (n) => (n === 1 ? '1 Empfehlung' : `${n} Empfehlungen`),
    accepted: (n) => `${n} akzeptiert`,
    unknown: (n) => `${n} nicht bekannt`,
  },
  consequence: {
    data: 'Daten können verloren gehen',
    outage: 'Etwas kann stillstehen',
    security: 'Offen für andere',
    blocked: 'Funktioniert so nicht',
    slow: 'Langsam',
    effort: 'Später mehr Arbeit',
  },
  fix: {
    solve: 'Beheben',
    hide: 'Schliessen',
    title: 'So lässt es sich beheben',
    apply: 'Übernehmen',
    plan: 'Diese Änderung planen',
    add: 'In die offene Änderung aufnehmen',
    pending:
      'In der Planung gibt es Änderungen, von denen StrataProx nicht weiss, ob der Cluster schon so läuft. Sag das zuerst; sonst fehlen sie im Plan dieser Änderung.',
    toPending: 'Zur Seite „Ändern“',
    planText:
      'Der Cluster läuft, das ist also Arbeit an ihm. StrataProx beginnt eine Änderung mit jedem Schritt; auf den Servern passiert nichts von selbst.',
    score: (from, to) => (from === to ? `Die Planung bleibt bei ${to}` : `Planung ${from} → ${to}`),
    left: {
      warning: 'Eine Warnung dazu bleibt.',
      info: 'Eine Empfehlung dazu bleibt.',
    },
    solves: 'Behebt auch',
    adds: 'Kommt dazu',
    buy: 'Zu kaufen',
    spare: 'Nicht mehr nötig',
    more: (euro) => `${euro} mehr im Jahr für Proxmox-Abos`,
    less: (euro) => `${euro} weniger im Jahr für Proxmox-Abos`,
    done: (what) => `Erledigt: ${what}`,
    undo: 'Rückgängig',
    titles: {
      pve9: 'Mit Proxmox VE 9 planen',
      haOff: 'Auf HA verzichten',
      threeServers: 'Drei Server planen',
      fourthServer: 'Einen vierten Server und ein QDevice dazunehmen',
      qdevice: 'Ein QDevice in einem eigenen Raum dazunehmen',
      noQdevice: 'Das QDevice entfernen',
      qdeviceRoomC: 'Das QDevice in einen eigenen Raum stellen',
      firewallBoth: 'Die Firewall an beide Switches anschliessen',
      qdeviceBoth: 'Das QDevice an beide Switches anschliessen',
      corosyncPorts: 'Jedem Server zwei Ports mit 1 GbE geben',
      rdma: 'Netzwerkkarten mit RDMA nehmen',
      secondSwitch: 'Einen zweiten Switch dazunehmen',
      oobSwitch: 'Einen kleinen Management-Switch dazunehmen',
      vlans: 'Switches mit VLANs nehmen',
      lacp: 'Die Switches wie einen arbeiten lassen (LACP)',
      sdn: 'Die Gastnetze mit SDN festlegen',
      threeCopies: 'Drei Kopien halten',
      enterpriseSsd: 'Enterprise-SSDs für die VMs nehmen',
      enterpriseBoot: 'Enterprise-SSDs als Boot-Disks nehmen',
      ssdMedia: 'SSDs statt Festplatten nehmen',
      bootMirror: 'Die Boot-Disks spiegeln',
      ownDisks: 'Den VMs eigene Disks geben',
      replication: 'ZFS mit Replikation nehmen',
      twoPaths: 'Zwei Pfade planen',
      witness: 'Einen Witness in einem dritten Raum planen',
      frr: 'FRR den Weg finden lassen (OpenFabric)',
      fasterPorts: 'Ports mit 25 GbE statt der mit 10 GbE nehmen',
      storageBoth: 'Den Speicher an beide Switches anschliessen',
      pbs: 'Einen Proxmox Backup Server planen',
      pbsOwn: 'Den Backup-Server auf eigener Hardware betreiben',
      offsite: 'Eine Kopie an einem anderen Ort planen',
      offsiteOutside: 'Die Kopie ausserhalb des Gebäudes halten',
      backupBoth: 'Den Backup-Server an beide Switches anschliessen',
      retention: 'Auch wöchentliche und monatliche Backups behalten',
      encrypt: 'Die Backups verschlüsseln',
      mail: 'Fehler per E-Mail melden',
      sshKeys: 'SSH nur mit Schlüsseln erlauben',
      ups: 'Eine USV planen',
      subscription: 'Proxmox-Abos nehmen (Community)',
      adActivation: 'Über Active Directory aktivieren',
      adminNetwork: 'Nur das Management-Netz zulassen',
      freeVlans: 'Jedem Netz ein eigenes VLAN geben',
      fastManagement: 'Management und Backups auf die schnellsten Ports legen',
      autoPorts: 'StrataProx die Ports verteilen lassen',
      shareNetworks: 'Ein Netz für beide nutzen',
    },
    counted: {
      storagePorts: (from, to) =>
        `${to} Ports mit 25 GbE pro Server statt ${from}, damit der Speicher eine eigene Verbindung hat`,
      moreRam: (from, to) => `${to} GB RAM pro Server statt ${from}`,
      moreOsds: (from, to) => `${to} OSDs pro Server statt ${from}`,
      moreDisks: (from, to) => `${to} Disks pro Server statt ${from}`,
      datastore: (from, to) => `Ein Datastore mit ${to} TB statt ${from}`,
      battery: (from, to) => `Eine Batterie für ${to} Minuten statt ${from}`,
    },
    notes: {
      fasterPorts: 'Auch die Switches brauchen Ports mit dieser Geschwindigkeit.',
      storagePorts: 'Auch die Switches brauchen freie Ports mit dieser Geschwindigkeit.',
      lacp: 'Zwei Switches brauchen dafür MLAG oder Stacking.',
      vlans: 'Jeder verwaltbare Switch kann das.',
      freeVlans: 'Die Switches brauchen diese VLANs auch.',
      mail: 'Trag den Empfänger danach im Schritt Administration ein.',
      sshKeys: 'Vorher braucht jeder Admin einen Schlüssel.',
      encrypt: 'Bewahr den Schlüssel sicher auf: Ohne ihn lässt sich kein Backup wiederherstellen.',
      ups: 'Trag danach die Watt der Server ein; dann zeigt sich ihre Grösse.',
      pbs: 'Seine Grösse zeigt der Schritt Backup.',
      replication:
        'Fällt ein Server aus, gehen die Änderungen seit der letzten Replikation verloren.',
    },
  },
  page: {
    parts: 'Teile dieser Seite',
    intro: 'Was die Prüfung in diesem Projekt findet, das Wichtigste zuerst.',
    introChange: (name) =>
      `Die Änderung „${name}“ ist offen: Hier geht es um den Cluster, wie er sein wird.`,
    now: 'Im Cluster gerade kaputt',
    nowText: (day, scored) =>
      scored
        ? `Ausgelesen am ${day}. Die Zahl unten gilt der Planung und zählt das nicht mit.`
        : `Ausgelesen am ${day}. Was darunter steht, gilt der Planung.`,
    toOperation: 'Zum Zustand des Clusters',
    first: 'Hier beginnen',
    firstText: 'Von allen Befunden hat dieser die schlimmsten Folgen.',
    allClear: 'Nichts Kritisches und keine Warnungen.',
    live: (n) => `Auf den laufenden Servern (${n})`,
    liveText: (day) =>
      `Wie am ${day} ausgelesen. Keine Einstellung der Planung repariert das; es verschwindet, sobald die Server erneut ausgelesen sind.`,
    accepted: 'Akzeptierte Risiken',
    acceptedText:
      'Du hast entschieden, damit zu leben. Sie kommen zurück, wenn sich die Einstellungen dahinter ändern. An dem Tag, an dem du sie wieder ansehen willst, sind sie eine Aufgabe auf der Seite Betrieb.',
    unknown: 'Fragen',
    unknownText: (scored) =>
      `Das sagt kein Server${scored ? ', darum zählt es noch nicht bei der Note' : ''}. Beantworte, was du weisst; auch die Dokumente nutzen die Antworten.`,
    recommendations: 'Empfehlungen',
    recommendationsText: (scored) =>
      scored ? 'Gut zu wissen. Sie kosten keine Punkte.' : 'Gut zu wissen.',
    hidden: 'Ausgeblendete Empfehlungen',
    hiddenText:
      'Sie sind für dich nicht wichtig, darum stehen sie auch nicht in den Dokumenten. Sie kommen zurück, wenn sich ändert, was dahintersteht.',
    passed: 'In Ordnung',
    passedText:
      'Prüfungen, die nichts gefunden haben. Was auf diese Planung nicht zutrifft, steht nicht hier.',
    unchecked: 'Noch nicht geprüft',
    uncheckedText: 'Dafür fehlt ein Wert. Ob hier alles stimmt, weiss noch niemand.',
  },
  sidebar: {
    allClear: 'Nichts Kritisches und keine Warnungen.',
    concerns: {
      step: 'In diesem Schritt',
      guests: 'Zu den Gästen',
    },
    clear: {
      step: 'In diesem Schritt ist nichts zu beheben.',
    },
    ports: 'Ports pro Server',
    portsHint:
      'Zahl und Breite = Geschwindigkeit in Gbit/s. Die Farben sind die der Live-Topologie: was ein Port trägt.',
    portUnused: 'nicht genutzt',
    portLost: 'im simulierten Ausfall verloren',
    lostLegend: (what) => `Rot: was „${what}“ lahmlegt`,
    rdmaLegend: 'RDMA (RoCE v2)',
    hbaLegend: (speed) => `SAN über HBA (${speed})`,
    portTitle: (name, speed, carries) => `${name} · ${speed} · ${carries}`,
    portsRow: (host, ports) => `${host}: ${ports}`,
  },
  card: {
    goToOperation: 'Zum Zustand des Clusters',
    goToDetails: 'Einzelheiten zeigen',
    showAll: (n) => `Alle ${n} anzeigen`,
    showLess: 'Weniger anzeigen',
    acceptedOn: (date, severity) => `Akzeptiert am ${date} · vorher ${WAS[severity]}`,
    acceptanceVoided:
      'Die frühere Risikoakzeptanz gilt nicht mehr – die Eingaben hinter diesem Befund haben sich geändert.',
    acceptanceVoidedCritical:
      'Die frühere Risikoakzeptanz gilt nicht mehr – kritische Befunde lassen sich nicht akzeptieren.',
    mustFix: 'Kritisch: beheben, nicht akzeptierbar',
    goToSetting: 'Zur Einstellung',
    goToGuests: 'Gäste zeigen',
    readAt: (date) => `Am ${date} von den Servern gelesen`,
    decideAgain: 'Neu entscheiden',
    hide: 'Ausblenden',
    unhide: 'Wieder zeigen',
    docs: 'Doku',
    acceptRisk: 'Risiko akzeptieren',
    revoke: 'Widerrufen',
  },
  questions: {
    step: (n, total) => `Frage ${n} von ${total}`,
    skip: 'Weiss ich nicht',
    elsewhere: {
      accounts: 'Ja, Namen eintragen',
      retention: 'Nein, in der Planung ändern',
    },
    answered: 'Beantwortet',
    fine: 'in Ordnung',
    change: 'Ändern',
    open: (n, scored) =>
      n === 1
        ? `1 Frage bleibt offen.${scored ? ' Sie zählt nicht bei der Note.' : ''}`
        : `${n} Fragen bleiben offen.${scored ? ' Sie zählen nicht bei der Note.' : ''}`,
    askAgain: 'Nochmals fragen',
    done: 'Alle Fragen sind beantwortet.',
    go: 'Fragen beantworten',
  },
  review: {
    task: (title) => `Akzeptiertes Risiko, neu entscheiden: ${title}`,
    by: (who) => `Entschieden von ${who}`,
    on: (day) => `Wieder ansehen am ${day}`,
    since: (day) => `Wieder anzusehen seit ${day}`,
    due: (n) =>
      n === 1 ? '1 akzeptiertes Risiko wieder ansehen' : `${n} akzeptierte Risiken wieder ansehen`,
    dueText: 'Gilt die Begründung noch? Entscheide neu oder widerrufe es.',
    later: 'Akzeptierte Risiken, die du später wieder ansiehst',
    link: 'Auf der Seite „Prüfung der Planung“ zeigen',
  },
  dialog: {
    again: (finding) => `Neu entscheiden: ${finding}`,
    by: 'Wer entscheidet',
    byHint: '(freiwillig)',
    review: 'Wieder ansehen',
    reviews: {
      quarter: 'In 3 Monaten',
      halfYear: 'In 6 Monaten',
      year: 'In einem Jahr',
      day: 'An einem Tag',
      never: 'Nie',
    },
    day: 'Tag',
    reviewOn: (day) => `Am ${day} ist es eine Aufgabe auf der Seite Betrieb.`,
    reviewNever:
      'Es bleibt akzeptiert, bis du es widerrufst oder sich die Einstellungen dahinter ändern.',
    keep: 'Weiter akzeptieren',
    title: (finding) => `Risiko akzeptieren: ${finding}`,
    justification: 'Begründung',
    justificationHint: '(erforderlich, erscheint in der exportierten Dokumentation)',
    placeholder: 'z. B. Nur Homelab – keine Produktivdaten; Ausfallzeit akzeptabel.',
    understood:
      'Mir ist bewusst, dass diese Konfiguration nicht empfohlen wird und zu Datenverlust oder Ausfallzeit führen kann. Der Befund erscheint erneut, wenn sich die zugehörigen Einstellungen ändern.',
    cancel: 'Abbrechen',
    confirm: 'Risiko akzeptieren',
  },
  score: {
    notYet: 'Noch nicht bewertet: Beantworte die ersten Fragen der Planung.',
    ariaLabel: (score, verdict) => `Planung ${score} von 100: ${verdict}`,
    caption: 'Planung',
    of: (score) => `${score} von 100`,
    how: 'So kommt die Zahl zustande',
    start: 'Am Anfang',
    critical: (n, each) => (n === 1 ? '1 kritischer Befund' : `${n} kritische Befunde, je ${each}`),
    warning: (n, each) => (n === 1 ? '1 Warnung' : `${n} Warnungen, je ${each}`),
    accepted: (n) =>
      n === 1
        ? '1 akzeptiertes Risiko, halb so viel wie eine Warnung'
        : `${n} akzeptierte Risiken, je halb so viel wie eine Warnung`,
    floor: 'Unter 0 geht sie nicht.',
    noInfo: 'Empfehlungen kosten nichts.',
    noUnknown: (n) =>
      n === 1
        ? '1 Punkt ist nicht bekannt und zählt nicht.'
        : `${n} Punkte sind nicht bekannt und zählen nicht.`,
    verdict: {
      critical: 'Kritische Probleme',
      healthy: 'Gesund',
      attention: 'Handlungsbedarf',
      atRisk: 'Gefährdet',
    },
  },
  acceptedRisk: 'Akzeptiertes Risiko',
};
