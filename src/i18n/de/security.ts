import type { security as en } from '../en/security.ts';
import type { Translation } from '../types.ts';

/** Deutsche Texte — Namespace „security“. */
export const security: Translation<typeof en> = {
  title: 'Sicherheit',
  intro:
    'Bekannte Lücken in dem, was auf deinen Servern und in deinen Gästen installiert ist. StrataProx sagt nur, was die Hersteller der Pakete sagen, und nennt, was es nicht prüfen konnte.',
  onlyHosted: 'Nur im selbst betriebenen StrataProx',
  onlyHostedText:
    'StrataProx liest dafür, welche Pakete installiert sind, und vergleicht sie mit öffentlichen Listen bekannter Lücken. Diese Version im Browser hat keine Verbindung zu deinen Servern.',
  notConnected: 'Kein Server dieses Projekts ist verbunden',
  notConnectedText:
    'Verbinde einen Server des Clusters. StrataProx liest dann jede Nacht, welche Pakete installiert sind, und vergleicht sie.',
  toOperation: 'Zur Seite „Betrieb“',
  loading: 'Wird geladen …',
  first: 'Die Listen werden geholt und verglichen. Beim ersten Mal dauert das ein, zwei Minuten.',
  again: 'Wird verglichen …',
  nothingYet: 'Es wurde noch nichts verglichen.',
  off: {
    title: 'Die Suche nach bekannten Lücken einschalten',
    points: [
      'StrataProx lädt öffentliche Listen: die von Debian, Proxmox und den anderen Systemen in deinen Containern, und die Lücken, die für Angriffe benutzt werden.',
      'Es vergleicht sie hier mit deinen Paketen. Nichts über dein Netz geht hinaus.',
      'Es schaut nur: Kein Update wird installiert, und nichts wird an deinen Servern ausprobiert.',
      'Es braucht das Internet, etwa 25 bis 40 MB am Tag.',
    ],
    on: 'Einschalten',
    off: 'Ausschalten',
    ask: 'Ein Administrator kann sie einschalten.',
    confirm: 'Die Suche ausschalten? Die Listen und Ergebnisse werden gelöscht.',
  },
  tiles: {
    attacked: 'für Angriffe benutzt',
    attackedUnknown: 'Die Liste konnte noch nie geholt werden',
    attackedNone: 'Keine der gefundenen Lücken',
    repair: 'Pakete zu aktualisieren',
    repairNone: 'Nichts zu aktualisieren',
    waiting: 'Pakete ohne Reparatur',
    waitingText: 'Der Hersteller arbeitet noch daran',
    waitingNone: 'Keine offene Lücke ohne Reparatur',
    unknown: 'Maschinen nicht geprüft',
    checked: (n) => `${n} ${n === 1 ? 'Maschine' : 'Maschinen'} geprüft`,
    on: (n) => `auf ${n} ${n === 1 ? 'Maschine' : 'Maschinen'}`,
  },
  holes: 'Bekannte Lücken',
  holesText: (time) =>
    `Stand: eingelesen am ${time}. Zuerst kommt, wo etwas zu tun ist, das Dringendste oben.`,
  by: { label: 'Ordnung', machine: 'Nach Maschine', package: 'Nach Paket' },
  search: 'Name, Paket, CVE suchen …',
  noMatch: 'Nichts passt.',
  allGood: 'In dem, was geprüft wurde, ist keine Lücke bekannt.',
  onMachines: (n) => (n === 1 ? 'Auf 1 Maschine:' : `Auf ${n} Maschinen:`),
  chip: {
    attacked: (n) => `${n} für Angriffe benutzt`,
    repair: (n) => `${n} zu aktualisieren`,
    waiting: (n) => `${n} ohne Reparatur`,
    stale: (n) => (n === 1 ? '1 neu zu starten' : `${n} neu zu starten`),
    partly: 'teilweise geprüft',
    unknown: 'nicht geprüft',
    none: 'nichts bekannt',
  },
  checked: (n) => `${n} Pakete verglichen.`,
  minor: (n) =>
    `${n} kleinere ${n === 1 ? 'Lücke ist' : 'Lücken sind'} weggelassen: Debian repariert sie mit dem nächsten grösseren Update.`,
  onlyFixed:
    'Die Liste dieses Systems nennt nur, wofür es ein Update gibt. Was noch darauf wartet, steht nicht darin.',
  ended: (system, day) =>
    `${system} bekommt seit dem ${day} keine Updates mehr. Was später gefunden wurde, steht nicht hier: Wechsle auf eine aktuelle Version.`,
  updateIt: (node) => `Die Updates installieren, auf ${node}:`,
  updateInside: 'Die Updates installieren, in der VM selbst:',
  updateServers: 'Die Updates Server für Server installieren, während die Gäste weiterlaufen',
  toGuest: 'Zur Seite dieses Gastes',
  elsewhere: (n) =>
    `${n === 1 ? '1 Paket kommt' : `${n} Pakete kommen`} von anderswo, und es gibt keine Liste dafür:`,
  docker: 'Docker ist darin, aber keiner seiner Container wurde gelesen.',
  attackedNow: 'für Angriffe benutzt',
  likely: (percent) => `Angriff wahrscheinlich (${percent} %)`,
  isNew: 'neu',
  more: (n) => `${n} weitere`,
  fewer: 'Weniger',
  col: { package: 'Paket', what: 'Was zu tun ist', holes: 'Lücken' },
  state: {
    update: 'Aktualisieren',
    restart: 'Neu starten: Die reparierte Version ist installiert, aber die alte läuft noch',
    newer: 'Nur eine neuere Versionslinie hat die Reparatur',
    pro: 'Nur mit Ubuntu Pro, das für einige Maschinen gratis ist',
    waiting: 'Noch keine Reparatur',
  },
  from: (version) => `ab ${version}`,
  unknown: {
    system: (system) => `${system}: Für dieses System hat StrataProx noch keine Liste.`,
    old: (system) =>
      `${system}: Debian führt für diese Version keine Liste mehr und repariert nichts mehr darin. Bring es auf eine aktuelle.`,
    list: () => 'Die Liste für dieses System konnte noch nicht geholt werden.',
    packages: () =>
      'Welche Pakete installiert sind, ist nicht bekannt. Richte die Verbindung neu ein, damit das aktuelle Sammelskript auf dem Server ist.',
    late: () => 'Das Lesen des Servers dauerte zu lange, darum fehlt diese Maschine.',
    unread: () => 'Dieser Server konnte nicht gelesen werden.',
    image: () =>
      'Dieses Image enthält nur sein Programm, also gibt es keine Liste der Pakete. Schau auf der Seite des Herstellers.',
    agent: () => 'Der Gast-Agent dieser VM hat nicht geantwortet.',
    refused: () =>
      'Der Gast-Agent dieser VM darf keine Dateien herausgeben. Einige Systeme wie AlmaLinux und Rocky Linux schalten das aus.',
    files: () =>
      'Diese VM hat die Liste ihrer Pakete nicht herausgegeben. Das geht mit Debian, Ubuntu und Alpine.',
  },
  broken: 'Der letzte Vergleich ist fehlgeschlagen',
  brokenText:
    'Was du siehst, ist ein älteres Ergebnis. Versuch „Jetzt vergleichen“; der Grund steht im Protokoll von StrataProx.',
  noReport: 'Einer der verbundenen Server hat noch kein Ergebnis',
  noReportText:
    'Über ihn ist noch nichts bekannt. Lass ihn lesen, oder versuch „Jetzt vergleichen“.',
  goodSoFar: 'Bisher nichts gefunden, aber nicht alles konnte geprüft werden.',
  cut: 'Die Liste der Pakete dieser Maschine ist nicht vollständig, es kann also mehr geben.',
  noAdvisories:
    'Die Hinweise von Proxmox konnten noch nie geholt werden, darum steht hier nichts über seine Pakete.',
  mail: {
    broken:
      'Die Suche nach bekannten Lücken ist fehlgeschlagen. Was sie sagt, ist ein älteres Ergebnis.',
    lists: (names) =>
      `Listen bekannter Lücken, die seit mehr als drei Tagen nicht geholt werden konnten: ${names}`,
  },
  app: {
    in: (image, where) => `${image ? `${image}, ` : ''}in ${where}`,
    only: 'Das ist das System im Image. Was das Programm selbst mitbringt, etwa Pakete von npm, pip oder Go, wurde nicht geprüft.',
    update:
      'Hol das Image neu und starte den Container neu, zum Beispiel mit `docker compose pull && docker compose up -d`. Das hilft erst, wenn sein Hersteller es neu gebaut hat: Bleibt das hier stehen, such eine neuere Version des Images.',
  },
  allow: {
    title: (n) => (n === 1 ? 'Auch 1 VM prüfen' : `Auch ${n} VMs prüfen`),
    intro:
      'StrataProx schaut nur in eine VM, wenn du es erlaubst. Dafür bekommt die VM ein Tag in Proxmox VE.',
    points: [
      'Der Gast-Agent gibt dann den Namen des Systems, seinen Kernel und die Liste der installierten Pakete heraus. Sonst wird nichts gelesen, und in der VM wird nichts ausgeführt.',
      'Alle sehen das Tag in Proxmox VE. Nimm es weg, und StrataProx schaut nicht mehr in diese VM.',
      'Das geht mit Debian, Ubuntu und Alpine.',
    ],
    which: 'Welche VMs?',
    run: (node) => `Führe das auf ${node} aus. Die Tags, die die VMs haben, bleiben:`,
    after: 'Lass danach die Server neu lesen, oder warte auf die nächste Nacht.',
  },
  stale: {
    title: 'Aktualisiert, aber die alte Version läuft noch',
    intro: 'Ein Update hilft erst, wenn neu gestartet wurde, was es ersetzt hat.',
    vms: (n) => (n === 1 ? '1 VM mit dem alten QEMU' : `${n} VMs mit dem alten QEMU`),
    vmsText:
      'Fahre jede herunter und starte sie wieder; ein Neustart von innen genügt nicht. Oder verschiebe sie im laufenden Betrieb auf einen Server, der das Update hat.',
    server:
      'Am einfachsten startest du den Server neu, wie in der Update-Runde. Die Gäste ziehen vorher um.',
    container: (node) => `Diese Dienste neu starten, auf ${node}:`,
    whole: (node) => `Den ganzen Container neu starten, auf ${node}:`,
  },
  cpu: {
    title: 'Die Prozessoren',
    intro:
      'Lücken im Prozessor selbst. Ein Angreifer in einem Gast könnte lesen, was einem anderen gehört.',
    good: (n) =>
      `Der Kernel schützt ${n === 1 ? 'den Server' : `alle ${n} Server`} vor allem, was er kennt.`,
    off: 'Der Schutz ist ausgeschaltet (mitigations=off). Das ist schneller, aber nur richtig, wo du jedem Gast vertraust.',
    old: 'Die Updates des Prozessors sind zu alt:',
    noMicrocode:
      'Das Paket mit den Updates des Prozessors ist nicht installiert: `intel-microcode` oder `amd64-microcode`, aus dem Bereich „non-free-firmware“ von Debian. Das BIOS enthält auch welche, aber oft ältere.',
    help: 'Was offen ist, braucht meist ein Update des Prozessors (Microcode), über das Paket oder ein neues BIOS, und danach einen Neustart. Für sehr alte Prozessoren gibt es keines.',
  },
  ago: (day, n) => `${n} am ${day}`,
  save: 'Als Tabelle speichern (CSV)',
  file: 'sicherheitsluecken',
  table: {
    yes: 'ja',
    columns: [
      'Maschine',
      'ID',
      'Server',
      'Image',
      'System',
      'Paket',
      'Installiert',
      'Was tun',
      'Repariert ab',
      'Lücke',
      'CVE',
      'Für Angriffe benutzt',
      'Angriff wahrscheinlich (%)',
      'Hier gefunden am',
      'Akzeptiert bis',
      'Grund',
      'Link',
    ],
  },
  mailMore: (n) => `Und ${n} weitere, auf der Seite „Sicherheit“.`,
  accept: {
    button: 'Akzeptieren',
    label: (hole) => `${hole} akzeptieren`,
    reason: 'Warum ist das vorerst in Ordnung?',
    reasonHint: 'Zum Beispiel: Der Dienst ist nur von diesem Server aus erreichbar.',
    days: 'Wieder fragen in',
    forDays: (n) => (n === 365 ? 'einem Jahr' : `${n} Tagen`),
    save: 'Akzeptieren',
    cancel: 'Abbrechen',
    note: 'Sie zählt dann nicht mehr, auf allen Maschinen mit diesem Paket. An diesem Tag kommt sie von selbst wieder.',
    noteWaiting: 'Sie kommt auch wieder, sobald es eine Reparatur gibt.',
    title: 'Vorerst akzeptiert',
    intro: 'Diese sind noch offen, zählen aber bis zu ihrem Tag nicht mehr.',
    until: (day) => `bis ${day}`,
    by: (who) => `von ${who}`,
    back: 'Wieder zählen',
  },
  related: {
    title: 'Was die Prüfung sonst zur Sicherheit sagt',
    intro: 'Keine Lücken in Programmen, aber ein ebenso guter Weg hinein.',
    link: 'Zur Prüfung',
  },
  look: 'Hinweise von Proxmox zum Selberlesen, weil kein Programm erkennt, um welche Versionen es geht',
  compare: 'Jetzt vergleichen',
  lists: {
    title: 'Woher die Antworten kommen',
    text: 'Die Listen werden jede Nacht geholt. Ist eine nicht zu haben, bleibt die vorige.',
    debian: 'Security Tracker von Debian',
    proxmox: 'Sicherheitshinweise von Proxmox',
    attacked: 'Für Angriffe benutzte Lücken (CISA)',
    likely: 'Wie wahrscheinlich ein Angriff ist (EPSS)',
    maker: (system) => `Sicherheitsliste von ${system}`,
    from: (time) => `vom ${time}`,
    never: 'noch nicht geholt',
    failed: (why) => `Der letzte Versuch ist fehlgeschlagen: ${why}`,
  },
  not: {
    title: 'Was nicht geprüft wurde',
    intro: 'Über diese ist nichts bekannt. Das heisst nicht, dass sie sicher sind.',
    vm: 'VMs, für die es niemand erlaubt hat',
    vmSoon: 'VMs, für die es erlaubt ist: Das nächste Lesen zeigt es',
    vmSystem: 'VMs mit einem System ohne Liste, wie Windows',
    vmAgent: 'VMs, deren Gast-Agent nicht antwortet',
    vmRefused: 'VMs, die die Liste ihrer Pakete nicht herausgegeben haben',
    container: 'Container, deren Server nicht eingelesen wurde',
    system: 'Systeme, für die es noch keine Liste gibt',
    old: 'Systeme, die keine Reparaturen mehr bekommen',
    packages: 'Maschinen, deren Pakete nicht bekannt sind',
    list: 'Maschinen, deren Liste nicht geholt werden konnte',
    image: 'Images, in denen nur ein Programm steckt',
    docker: 'Docker in diesen Gästen, weil keiner seiner Container gelesen werden konnte',
    elsewhere: 'Einzelne Pakete von anderswo in diesen',
    unread: 'Server, die nicht gelesen werden konnten',
    late: 'Ausgelassen, weil das Lesen zu lange dauerte',
    cut: 'Nur teilweise gelesen: Die Liste der Pakete ist nicht vollständig',
    noAdvisories: 'Pakete von Proxmox: Seine Hinweise konnten noch nie geholt werden',
    off: 'Beim Lesen ausgeschaltet',
    appsLeft: (n) => `${n} weitere Container von Docker: Auf jedem Server werden nur 300 gelesen`,
    always: 'Grundsätzlich',
    alwaysText:
      'Programme, die nicht als Paket installiert wurden, Webanwendungen, Firmware von Geräten und Fehler in der Konfiguration. Neue Lücken stehen in keiner Liste, bis sie jemand meldet.',
  },
};
