// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { bare as en } from '../en/bare.ts';
import type { Translation } from '../types.ts';

export const bare: Translation<typeof en> = {
  title: 'Server lesen',
  offer:
    'Starte jeden Server einmal von einem USB-Stick: StrataProx trägt dann seine Prozessoren, den Arbeitsspeicher, die Ports und die Disks ein.',
  offerMore:
    'An den Servern wird nichts verändert, und jeder schaltet sich danach wieder aus, ausser du lässt sie für „Welcher Port ist welcher?“ an. Mit demselben Stick wird später Proxmox VE installiert. Du kannst auch alles unten von Hand eintragen.',
  begin: 'Server lesen',
  installs:
    'Dieses Projekt wird schon bereitgestellt. Ein Server, der von dessen ISO startet, wird zuerst gelesen und wartet dann dort, bis er zugewiesen ist.',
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
  more: 'Weitere Server lesen, oder einen noch einmal',
  steps: [
    'Schreib das ISO auf einen USB-Stick oder häng es über die Fernwartung ein (iDRAC, iLO, IPMI).',
    'Steck ein Netzwerkkabel am Server ein, im Netz aus Schritt a. Die anderen können warten.',
    'Starte den Server vom Stick, zum Beispiel über das Boot-Menü (oft F11 oder F12).',
    'Nach ein paar Minuten erscheint er unten in der Liste der Server und schaltet sich aus. Nimm den Stick zum nächsten mit.',
  ],
  staysOn:
    'Nach ein paar Minuten erscheint er unten in der Liste der Server und bleibt an. Nimm den Stick zum nächsten mit.',
  waiting: 'Noch hat sich kein Server gemeldet. Diese Seite schaut selbst nach ihnen.',
  silent: {
    title: 'Ein Server erscheint nicht?',
    text: `Schau auf seinen Bildschirm; was dort unter „StrataProx“ steht, nennt den Grund (auf Englisch).
- **Nicht erreicht:** Das Kabel steckt in einem anderen Netz, oder nichts gibt ihm eine Adresse.
- **Anderes Zertifikat:** StrataProx hat seit dem Bau des ISOs ein neues. Bau ein neues ISO.
- **Sein Bildschirm nennt ein anderes Projekt:** Er ist vom ISO jenes Projekts gestartet und hat sich dort gemeldet. Vergiss ihn dort und starte ihn vom ISO dieses Projekts.
- **Er zeigt den Installer:** Er liess sich nicht lesen. Es wird nichts installiert oder gelöscht; schalte ihn aus und trag ihn von Hand ein.`,
  },
  machines: {
    becomes: (machine) => `${machine} wird`,
    added: (n) => `Server ${n}, kommt dazu`,
    leaveOut: 'weglassen',
    noSerial: 'keine Seriennummer',
    from: (address) => `gemeldet von ${address}`,
    serialWhere: 'Die Seriennummer steht auch auf dem Schild vorne am Server.',
    inside: (sockets, cores, ramGb) => `${sockets} × ${cores} Kerne, ${ramGb} GB RAM`,
    noDisks: 'keine Disks',
    oldData: (disks) =>
      `Auf ${disks} liegt noch etwas. Jetzt wird nichts gelöscht; bevor der Cluster entsteht, fragt StrataProx danach. Sichere, was du noch brauchst.`,
    boot: (disks) => `System: ${disks}`,
    data: (disks) => `Daten: ${disks}`,
    isServer: 'Das ist',
    states: {
      new: 'Hat sich gemeldet',
      changed: 'Hat sich gemeldet, mit anderer Hardware als vorher',
      moved: 'Kommt hierher',
      taken: 'In der Planung',
      out: 'Weggelassen',
    },
    which: (host) => `Nicht ${host}? Einen anderen Server für diese Maschine wählen`,
    forget: (machine) => `${machine} vergessen`,
  },
  reported: (n) => (n === 1 ? '1 Server hat sich gemeldet.' : `${n} Server haben sich gemeldet.`),
  reportedText: (n) =>
    n === 1
      ? 'Was darin steckt, steht unten in der Zeile des Servers, der er wird. Dort kannst du ihn auch benennen.'
      : 'Was darin steckt, steht unten, jeder in der Zeile des Servers, der er wird. Dort kannst du sie auch benennen.',
  later: {
    word: 'später',
    title:
      'Die Adresse, die der Server bei der Installation von Proxmox VE bekommt, wie die Planung sie vorsieht. Die, von der er sich gemeldet hat, war nur zum Lesen. Klick, um das Netz zu ändern.',
    aria: (host, address) => `${host} bekommt später ${address}: das Netz ändern`,
  },
  network: {
    title: (net) => `Laufen die Server später in ${net}?`,
    text: (planned) =>
      `Von dort haben sie sich gemeldet, aber die Planung sieht ihre Adressen noch in ${planned} vor.`,
    first: 'Adresse des ersten Servers',
    says: (first, last, gateway) =>
      `${first === last ? `${first} muss frei sein` : `${first} bis ${last} müssen frei sein`}, auch vom DHCP-Server dort. Gateway: ${gateway}.`,
    yes: 'Ja, dort planen',
    no: (planned) => `Nein, ${planned} behalten`,
    address: 'Gib eine IPv4-Adresse ein.',
    outside: (net) => `Von dort an haben nicht alle Server Platz in ${net}.`,
    highest: (n) =>
      `Zu hoch: Der erste Server kann in seinem Netz höchstens die Nummer ${n} haben.`,
    gateway: 'Einer der Server bekäme die Adresse des Gateways.',
  },
  showReported: 'In der Liste zeigen',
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
  still: (card) => `Alle Server sind gelesen, aber StrataProx vergibt auf ${card} noch Adressen.`,
  stopDhcp: 'DHCP stoppen',
  end: 'Lesen beenden',
  endConfirm:
    'Lesen beenden? StrataProx vergisst die Server, die sich gemeldet haben, und löscht das ISO; ein Stick davon funktioniert nicht mehr, auch nicht zum Installieren. Was schon in der Planung ist, bleibt.',
  reports: 'Der Server meldet, was in ihm steckt.',
  iso: {
    text: 'StrataProx baut ein ISO für alle Server aus einem ISO von Proxmox VE, das er behält. Solange es keine Bereitstellung gibt, liest es einen Server nur; später installiert ihn dasselbe ISO. Das Token steht darin, also behalte es für dich.',
    readsNot: {
      title: 'Dieses ISO installiert, kann aber nichts lesen',
      text: 'Diese Version von Proxmox VE startet auf eine Art, die StrataProx noch nicht kennt. Bau es aus einer anderen Version oder trag die Server von Hand ein.',
    },
  },
  dhcp: {
    title: 'DHCP für die Server',
    card: 'Netzwerkkarte im Netz der Server',
    text: 'Ein Server braucht eine Adresse, bevor er sich melden kann. Hat das Netz keinen DHCP-Server, kann StrataProx einer sein, auf nur einer Netzwerkkarte. Er ist aus, bis du ihn startest, und stoppt von selbst, wenn 4 Stunden lang kein neuer Server gelesen wurde.',
    idle: 'StrataProx hat seinen DHCP-Server gestoppt, weil 4 Stunden lang kein neuer Server gelesen wurde. Starte ihn wieder, um weitere zu lesen.',
  },
};
