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
      'StrataProx lädt öffentliche Listen: den Security Tracker von Debian, die Hinweise von Proxmox und die Lücken, die für Angriffe benutzt werden.',
      'Es vergleicht sie hier mit deinen Paketen. Nichts über dein Netz geht hinaus.',
      'Es schaut nur: Kein Update wird installiert, und nichts wird an deinen Servern ausprobiert.',
      'Es braucht das Internet, etwa 25 MB am Tag.',
    ],
    on: 'Einschalten',
    off: 'Ausschalten',
    ask: 'Ein Administrator kann sie einschalten.',
    confirm: 'Die Suche ausschalten? Die Listen und Ergebnisse werden gelöscht.',
  },
  tiles: {
    attacked: 'für Angriffe benutzt',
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
    unknown: 'nicht geprüft',
    none: 'nichts bekannt',
  },
  checked: (n) => `${n} Pakete verglichen.`,
  minor: (n) =>
    `${n} kleinere ${n === 1 ? 'Lücke ist' : 'Lücken sind'} weggelassen: Debian repariert sie mit dem nächsten grösseren Update.`,
  updateIt: (node) => `Die Updates installieren, auf ${node}:`,
  updateServers: 'Die Updates Server für Server installieren, während die Gäste weiterlaufen',
  toGuest: 'Zur Seite dieses Gastes',
  elsewhere: (n) =>
    `${n === 1 ? '1 Paket kommt' : `${n} Pakete kommen`} von anderswo, und es gibt keine Liste dafür:`,
  docker: 'Docker ist darin. Was in seinen Images steckt, wurde nicht geprüft.',
  attackedNow: 'für Angriffe benutzt',
  likely: (percent) => `Angriff wahrscheinlich (${percent} %)`,
  more: (n) => `${n} weitere`,
  fewer: 'Weniger',
  col: { package: 'Paket', what: 'Was zu tun ist', holes: 'Lücken' },
  state: {
    update: 'Aktualisieren',
    restart: 'Neu starten: Die reparierte Version ist installiert, aber die alte läuft noch',
    newer: 'Nur eine neuere Versionslinie hat die Reparatur',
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
    from: (time) => `vom ${time}`,
    never: 'noch nicht geholt',
    failed: (why) => `Der letzte Versuch ist fehlgeschlagen: ${why}`,
  },
  not: {
    title: 'Was nicht geprüft wurde',
    intro: 'Über diese ist nichts bekannt. Das heisst nicht, dass sie sicher sind.',
    vm: 'VMs: StrataProx schaut nicht hinein',
    container: 'Container, deren Server nicht eingelesen wurde',
    system: 'Systeme, für die es noch keine Liste gibt',
    old: 'Systeme, die keine Reparaturen mehr bekommen',
    packages: 'Maschinen, deren Pakete nicht bekannt sind',
    list: 'Maschinen, deren Liste nicht geholt werden konnte',
    docker: 'Docker-Images in diesen Gästen',
    elsewhere: 'Einzelne Pakete von anderswo in diesen',
    always: 'Grundsätzlich',
    alwaysText:
      'Programme, die nicht als Paket installiert wurden, Webanwendungen, Firmware von Geräten und Fehler in der Konfiguration. Neue Lücken stehen in keiner Liste, bis sie jemand meldet.',
  },
};
