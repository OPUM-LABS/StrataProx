import type { bare as en } from '../en/bare.ts';
import type { Translation } from '../types.ts';

export const bare: Translation<typeof en> = {
  title: 'Server auslesen',
  offer:
    'Starte jeden Server einmal von einem USB-Stick: StrataProx trägt dann seine Prozessoren, den Arbeitsspeicher, die Ports und die Disks ein.',
  offerMore:
    'An den Servern wird nichts verändert, und jeder schaltet sich danach wieder aus. Mit demselben Stick wird später Proxmox VE installiert. Du kannst auch alles unten von Hand eintragen.',
  begin: 'Server auslesen',
  installs:
    'Dieses Projekt wird schon bereitgestellt. Ein Server, der von dessen ISO startet, wird zuerst ausgelesen und wartet dann dort, bis er zugewiesen ist.',
  count: (reported, taken, planned) =>
    reported === 0
      ? 'noch keiner hat sich gemeldet'
      : `${reported} gemeldet, ${taken} von ${planned} in der Planung`,
  parts: {
    network: 'Adressen für die Server',
    iso: 'Das ISO',
    start: 'Server starten',
  },
  locked: {
    iso: 'Öffnet sich, sobald klar ist, wer den Servern ihre Adresse gibt.',
    start: 'Öffnet sich, sobald das ISO gebaut ist.',
  },
  more: 'Weitere Server auslesen, oder einen noch einmal',
  steps: [
    'Schreib das ISO auf einen USB-Stick oder häng es über die Fernwartung ein (iDRAC, iLO, IPMI).',
    'Steck ein Netzwerkkabel am Server ein, im Netz aus Schritt a. Die anderen können warten.',
    'Starte den Server vom Stick, zum Beispiel über das Boot-Menü (oft F11 oder F12).',
    'Nach ein paar Minuten erscheint er auf dieser Seite und schaltet sich aus. Nimm den Stick zum nächsten mit.',
  ],
  waiting: 'Noch hat sich kein Server gemeldet. Diese Seite schaut selbst nach ihnen.',
  silent: {
    title: 'Ein Server erscheint nicht?',
    text: `Schau auf seinen Bildschirm; was dort unter „StrataProx“ steht, nennt den Grund (auf Englisch).
- **Nicht erreicht:** Das Kabel steckt in einem anderen Netz, oder nichts gibt ihm eine Adresse.
- **Anderes Zertifikat:** StrataProx hat seit dem Bau des ISOs ein neues. Bau ein neues ISO.
- **Er zeigt den Installer:** Er liess sich nicht auslesen. Es wird nichts installiert oder gelöscht; schalte ihn aus und trag ihn von Hand ein.`,
  },
  machines: {
    title: 'Server, die sich gemeldet haben',
    becomes: (machine) => `${machine} wird`,
    added: (n) => `Server ${n}, kommt dazu`,
    leaveOut: 'weglassen',
    noSerial: 'keine Seriennummer',
    serialWhere: 'Die Seriennummer steht auch auf dem Schild vorne am Server.',
    inside: (sockets, cores, ramGb) => `${sockets} × ${cores} Kerne, ${ramGb} GB RAM`,
    noDisks: 'keine Disks',
    boot: (disks) => `System: ${disks}`,
    data: (disks) => `Daten: ${disks}`,
    taken: 'in der Planung',
    changed: 'seither verändert',
    forget: (machine) => `${machine} vergessen`,
  },
  take: (n) => (n === 1 ? 'In die Planung übernehmen' : `${n} Server in die Planung übernehmen`),
  takeAdding: (n, planned) =>
    `${n === 1 ? 'Übernehmen' : `${n} Server übernehmen`} und ${planned} Server planen`,
  takeText:
    'Prozessoren, Arbeitsspeicher, Ports und Disks in der Planung werden die dieser Server. „Rückgängig“ holt zurück, was vorher dort stand.',
  raid: {
    bundled: 'RAID statt HBA-Modus',
    bundledText: (controller, disks) =>
      `${controller} gibt ${disks} als Verbund weiter, nicht als einzelne Disks. ZFS und Ceph brauchen jede Disk einzeln. Stell den Controller im Setup des Servers in den HBA-Modus um (auch IT-Modus, JBOD oder Non-RAID genannt); das löscht diese Disks. Starte ihn danach noch einmal vom Stick.`,
    empty: 'RAID-Controller ohne Disks',
    emptyText: (controller) =>
      `${controller} zeigt keine Disks. Entweder steckt dort keine, oder er wartet darauf, dass jemand sagt, was mit ihnen geschehen soll: Stell ihn im Setup des Servers in den HBA-Modus um und starte ihn noch einmal vom Stick.`,
  },
  still: (card) =>
    `Alle Server sind ausgelesen, aber StrataProx vergibt auf ${card} noch Adressen.`,
  stopDhcp: 'DHCP stoppen',
  end: 'Auslesen beenden',
  endConfirm:
    'Auslesen beenden? StrataProx vergisst die Server, die sich gemeldet haben, und löscht das ISO; ein Stick davon funktioniert nicht mehr, auch nicht zum Installieren. Was schon in der Planung ist, bleibt.',
  reports: 'Der Server meldet, was in ihm steckt.',
  iso: {
    text: 'StrataProx baut ein ISO für alle Server aus einem ISO von Proxmox VE, das er behält. Solange es keine Bereitstellung gibt, liest es einen Server nur aus; später installiert ihn dasselbe ISO. Das Token steht darin, also behalte es für dich.',
    readsNot: {
      title: 'Dieses ISO installiert, kann aber nichts auslesen',
      text: 'Diese Version von Proxmox VE startet auf eine Art, die StrataProx noch nicht kennt. Bau es aus einer anderen Version oder trag die Server von Hand ein.',
    },
  },
  dhcp: {
    title: 'DHCP für die Server',
    card: 'Netzwerkkarte im Netz der Server',
    text: 'Ein Server braucht eine Adresse, bevor er sich melden kann. Hat das Netz keinen DHCP-Server, kann StrataProx einer sein, auf nur einer Netzwerkkarte. Er ist aus, bis du ihn startest, und stoppt von selbst, wenn 4 Stunden lang kein neuer Server ausgelesen wurde.',
    idle: 'StrataProx hat seinen DHCP-Server gestoppt, weil 4 Stunden lang kein neuer Server ausgelesen wurde. Starte ihn wieder, um weitere auszulesen.',
  },
};
