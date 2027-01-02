// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CableKind } from '../../../model/schema.ts';
import type { network as en } from '../../en/rules/network.ts';
import type { Translation } from '../../types.ts';
import { common } from '../common.ts';

const CABLE: Record<CableKind, string> = {
  copper: 'Kupferkabel (RJ45)',
  dac: 'DAC-Kabel',
  aoc: 'AOC-Kabel',
  multimode: 'Glasfaser Multimode',
  singlemode: 'Glasfaser Singlemode',
};

const role = (r: keyof typeof common.labels.trafficRole) => common.labels.trafficRole[r];

const subnetProblem: typeof en.subnetProblem = (p, name) => {
  switch (p.code) {
    case 'overlap':
      return `die Subnetze von ${name(p.a)} und ${name(p.b)} überschneiden sich`;
    case 'bridgeOverlap':
      return `${p.bridge} hat ein Subnetz, das sich mit ${name(p.b)} überschneidet, so hätte jeder Server zwei Adressen in einem Netz`;
    case 'netOverlap':
      return `die Subnetze von ${p.a} und ${p.b} überschneiden sich`;
    case 'netVlan':
      return `${p.net} ist auf keinem Server, weil etwas anderes dort VLAN ${p.vlan} schon nutzt`;
    case 'gatewayOutside':
      return `das Gateway ${p.gateway} ist keine Host-Adresse im Management-Subnetz ${p.subnet}`;
    case 'gatewayIsServer':
      return `${p.host} hat dieselbe Adresse wie das Gateway (${p.gateway})`;
    case 'serversDontFit':
      return `nicht alle Server passen ins Subnetz ${p.subnet} (${name(p.network)})`;
    case 'sameAddress':
      return `${p.a} und ${p.b} haben dieselbe Adresse ${p.address}`;
    case 'oobDontFit':
      return `${p.ports === 1 ? '1 Wartungsport bekommt' : `${p.ports} Wartungsports bekommen`} keine Adresse im Subnetz ${p.subnet}: ein grösseres wählen`;
  }
};

export const network: Translation<typeof en> = {
  /** Ends a finding on ports that only some servers have. */
  onServers: (hosts) => `Das betrifft ${hosts}.`,
  portNamesOf: (hosts) => `Die Portnamen sind die auf ${hosts}; andere Server nennen ihre anders.`,
  sdnProblem: (p) => {
    switch (p.code) {
      case 'noVnets':
        return `Zone ${p.zone} hat keine VNets – VMs können sich nicht damit verbinden`;
      case 'duplicateId':
        return `Die VNet-ID ${p.id} wird doppelt verwendet`;
      case 'duplicateTag':
        return `${p.id} und ${p.other} verwenden denselben Tag ${p.tag}`;
      case 'nameTaken':
        return `${p.id} heisst schon eine Bridge, ein Bond oder ein Port der Server`;
      case 'tagRange':
        return `${p.id}: VLAN-Tag ${p.tag} liegt über 4094 (VLAN-Zonen verwenden 802.1Q-IDs)`;
      case 'infraVlan':
        return `${p.id} verwendet VLAN ${p.tag}, das auch den eigenen ${role(p.role)}-Verkehr der Hosts trägt – VMs wären Teil dieses Netzes`;
      case 'gatewayWithoutSubnet':
        return `${p.id}: Ein Gateway benötigt ein Subnetz`;
      case 'gatewayOutside':
        return `${p.id}: Gateway ${p.gateway} liegt ausserhalb von ${p.subnet}`;
      case 'gatewayReserved':
        return `${p.id}: Gateway ${p.gateway} ist die Netz- oder Broadcast-Adresse`;
      case 'infraOverlap':
        return `${p.id}: Subnetz ${p.subnet} überschneidet sich mit dem ${role(p.role)}-Netz ${p.infraSubnet}`;
      case 'vnetOverlap':
        return `${p.id} und ${p.other} haben sich überschneidende Subnetze`;
      case 'noGateway':
        return `${p.id}: ${p.zone === 'simple' ? 'Simple' : p.zone.toUpperCase()}-Zonen routen auf den Servern – ohne Subnetz und Gateway können ihre VMs das VNet nicht verlassen`;
      case 'noCoreRoute':
        return `EVPN-Zone ${p.zone}: kein BGP zu den Core-Routern, also kennt das Netz ausserhalb des Clusters ${p.subnets} nicht – trag die Core-Router ein, setz auf dem Core statische Routen zu den Exit-Knoten oder schalte SNAT ein`;
    }
  },
  subnetProblem,
  'network.subnets': {
    label: 'Subnetze und Gateway passen zusammen',
    title: 'Subnetze passen nicht zusammen',
    detail: (problems) =>
      `${problems[0]!.toUpperCase()}${problems.slice(1)}. Ändere das unter Netzwerk → Netze.`,
    detailServers: (problems) =>
      `${problems[0]!.toUpperCase()}${problems.slice(1)}. Ändere das unter Netzwerk → Adressen, beim Server.`,
  },
  'network.collision': {
    label: 'Netze auf einem Port sind auseinanderzuhalten',
    title: 'Zwei Netze sind nicht auseinanderzuhalten',
    untagged: (a, b) => `${a} und ${b} sind beide ungetaggt auf einem Port`,
    vlan: (a, b, vlan) => `${a} und ${b} sind beide im VLAN ${vlan}`,
    detail: (pairs) =>
      `${pairs}. Für den Switch ist das ein einziges Netz, darum würden die Adressen von einem der beiden weggelassen. Gib ihm ein eigenes VLAN oder lass es das andere Netz nutzen.`,
  },
  'network.address-conflict': {
    label: 'Keine IP-Adresse ist doppelt vergeben',
    title: 'IP-Adresse doppelt vergeben',
    conflict: (address, device, other) => `${address}: ${device} und ${other}`,
    detail: (conflicts) =>
      `${conflicts}. Zwei Geräte mit derselben Adresse stören sich gegenseitig. Ändere sie unter Netzwerk → Adressen.`,
  },
  'network.cable-too-long': {
    label: 'Jedes Kabel reicht so weit wie nötig',
    title: 'Ein Kabel ist länger, als es seine Art gibt',
    cable: (kind, speed, length, reach) =>
      `${CABLE[kind]}, ${speed}, ${length} m (reicht ${reach} m)`,
    detail: (cables) =>
      `${cables}. So stünde es auf der Bestellliste. Nimm für den langen Weg Glasfaser, oder korrigiere die Länge: bei den Server-Ports oder auf der Karte des Switch-Ports.`,
  },
  'network.pair-one-cable': {
    label: 'Switches, die als einer arbeiten, haben zwei Kabel dazwischen',
    title: 'Ein Kabel hält zwei Switches zusammen',
    titlePlain: 'Nur ein Kabel zwischen den beiden Switches',
    detailPlain: (lacp) =>
      `Sie können nicht als einer arbeiten, darum benutzt jeder Server einen davon und wechselt nur, wenn sein eigenes Kabel ausfällt. Bricht das Kabel zwischen den Switches, bleiben alle Kabel der Server verbunden: Nichts wechselt, und was am anderen Switch benutzt wird, ist unerreichbar. Auch meldet nichts einen Fehler. ${lacp ? 'Steck ein zweites Kabel gleicher Geschwindigkeit ein und mach aus beiden ein Bündel (LAG).' : 'Ein zweites Kabel wäre hier eine Schleife, denn ein Bündel braucht LACP, und diese Switches können es nicht: Leg ein Ersatzkabel daneben, oder nimm Switches mit LACP.'}`,
    detail:
      'Fällt es aus, glaubt jeder der beiden, er sei allein. Je nach Hersteller schaltet dann einer seine Ports ab, oder beide machen weiter, und die Bonds der Server gehen nicht mehr. Zwei Kabel verhindern das.',
  },
  'network.switch-loop': {
    label: 'Die Kabel zwischen den Switches bilden keine Schleife',
    title: (switches) => `${switches}: mehr als ein Weg dazwischen`,
    detail:
      'Diese Kabel sind keine gemeinsame LAG, also eine Schleife: Spanning Tree muss eines davon sperren, sonst steht das Netz still.',
    why: {
      lacp: 'Einer der Switches ist ohne LACP. Damit arbeiten die Kabel als eines; sonst nimm das zweite heraus.',
      speed:
        'Eine LAG nimmt nur Kabel gleicher Geschwindigkeit. Gib beiden die gleiche, oder nimm eines heraus.',
      ring: 'Lass zwei der Switches als einen arbeiten, nimm ein Kabel heraus, oder prüf, dass Spanning Tree auf jedem davon eingeschaltet ist.',
    },
  },
  'network.time-server-here': {
    label: 'Die Zeit kommt von ausserhalb des Clusters',
    title: 'Ein Zeitserver hat die Adresse eines Servers',
    one: (address, host) => `${address} ist ${host}`,
    detail: (list) =>
      `${list}. Dieser Server würde sich selbst fragen, und die anderen folgten einer Uhr, die niemand stellt. Trag unter Netzwerk → Netze einen anderen ein.`,
  },
  'network.address-outside': {
    label: 'Geräte liegen in ihrem Netz',
    title: 'Gerät liegt ausserhalb seines Netzes',
    titleRuns: 'Ein Gerät wird über den Router erreicht',
    detailRuns: (devices) =>
      `${devices}. Das geht, und es hängt am Router: Fällt er aus, verlieren die Server auch dieses Gerät. Lass die Adresse, wie sie ist, ausser du willst es umziehen.`,
    titleFar: 'Ein Gerät anderswo hat eine Adresse von hier',
    detailFar: (devices) =>
      `${devices}: Das Gerät steht an einem anderen Standort, seine Adresse gehört aber zu einem Netz dieses Clusters. Die Server suchen es hier und finden es nicht. Trag die Adresse ein, die es dort hat.`,
    device: (device, address, subnet) => `${device} (${address}) liegt nicht in ${subnet}`,
    detail: (devices, free) =>
      `${devices}. Der Verkehr läuft dann über das Gateway statt direkt: langsamer und vom Router abhängig.${free && ` In seinem Netz ist ${free} frei: Trag diese Adresse in der Planung ein, und gib sie auch dem Gerät.`}`,
  },
  'network.storage-beside': {
    label: 'Speicher liegen im Speichernetz',
    title: 'Ein Speicher ist nicht im Speichernetz',
    detail: (devices) =>
      `${devices}. Er läuft weiter, wo er ist, aber sein Verkehr geht nicht über das Speichernetz. Um ihn umzuziehen, gib ihm dort eine Adresse, dann ändere das VLAN seiner Switch-Ports und seinen Eintrag in Proxmox VE.`,
  },
  'network.switch-more-ports': {
    label: 'Die Switches haben Ports für die neuen Kabel',
    title: (switches) => `${switches}: Ports für die neuen Kabel?`,
    detail: (what) =>
      `Die neuen Kabel brauchen Ports, die bisher niemand brauchte (${what}). Sieh nach, ob die Switches freie haben, und trag ihre echten Ports unter Netzwerk → Switches & Kabel ein.`,
  },
  'network.guest-outside': {
    label: 'VMs liegen in ihrem Netz',
    title: (n) =>
      n === 1 ? 'Eine VM liegt ausserhalb ihres Netzes' : `${n} VMs liegen ausserhalb ihres Netzes`,
    detail:
      'Die feste Adresse gehört nicht zum Netz, in dem die VM ist: Sie erreicht weder ihr Gateway noch die anderen dort. Ändere die Adresse, oder gib der VM das Netz, für das sie gedacht ist.',
    note: (address, subnet) => `${address} liegt nicht in ${subnet}`,
  },
  'network.router-port': {
    label: 'Kein Netz der Server liegt auf einem Kabel zum Internet-Router',
    title: (nets) => `Auf dem Kabel zum Internet-Router: ${nets}`,
    detail: (port) =>
      `${port} geht direkt zum Internet-Router, nicht zu einem Switch: Darüber finden sich die Server nicht, und ihr Netz ist zur Internetleitung hin offen. Leg es auf einen anderen Port, oder steck diesen in einen Switch.`,
  },
  'network.router-many': {
    label: 'Der Internet-Router kann die Netze auseinanderhalten',
    title: (n) => `Der Internet-Router muss ${n} Netze verbinden`,
    detail: (nets) =>
      `${nets}. Kann deiner mehrere Netze getrennt halten (VLANs, mit Regeln dazwischen)? Das Gerät eines Internetanschlusses kennt oft nur ein Netz. Eine Firewall kann es.`,
  },
  'network.plain-together': {
    label: 'Netze ohne VLAN-Nummer treffen sich nicht auf einem Switch',
    title: (nets) => `Auf dem Switch ein einziges Netz: ${nets}`,
    detail:
      'Sie gehen ungetaggt zu denselben Switches, und keines hat eine Nummer: Der Switch legt sie alle ins selbe VLAN, und VMs auf einer weiteren Bridge sind dann im Netz der Server. Gib jedem seine Nummer unter Netzwerk → Netze, damit sie getrennt bleiben, wenn jemand den Switch einrichtet.',
    unsaid:
      'Sie verlassen die Server ungetaggt, und niemand hat ihre Nummern aufgeschrieben. Legt der Switch sie in verschiedene VLANs, trag diese unter Netzwerk → Netze ein; an den Servern ändert sich dadurch nichts. Liegen sie im selben VLAN, sind sie ein einziges Netz.',
  },
  'network.vms-moved': {
    label: 'Mit der Änderung behält jede VM ihr Netz',
    title: (n) => (n === 1 ? 'Eine VM landet in einem anderen Netz' : `${n} VMs landen in einem anderen Netz`), // prettier-ignore
    cut: (n) => (n === 1 ? 'Eine VM verliert mit dieser Änderung ihr Netz' : `${n} VMs verlieren mit dieser Änderung ihr Netz`), // prettier-ignore
    detail:
      'Niemand fasst diese VMs an, aber die Bridge oder das VLAN, in dem sie sind, ändert sich. Gib ihm wieder einen eigenen Port mit seinem VLAN, oder zieh zuerst die VMs um.',
    none: (network) => `${network} erreicht dann nichts mehr`,
    away: (n) => (n === 1 ? 'Eine VM lässt sich nicht mehr auf jeden Server verschieben' : `${n} VMs lassen sich nicht mehr auf jeden Server umziehen`), // prettier-ignore
    into: (network, where) => `${network} ist dann ${where}`,
    notOn: (network, hosts) => `${network} ist auf ${hosts} nicht mehr wie bisher`,
  },
  'network.mtu-differs': {
    label: 'Jedes Netz hat auf allen Servern dieselbe Paketgrösse',
    title: (nets) => `Nicht auf jedem Server dieselbe Paketgrösse: ${nets}`,
    at: (mtu, hosts) => `MTU ${mtu} auf ${hosts}`,
    detail: (nets) =>
      `${nets}. Kleine Pakete kommen durch, grosse gehen verloren: Das Netz sieht gut aus und bleibt hängen. Es passiert dort, wo das Management ungetaggt auf demselben Port läuft wie der Speicher: Leg es dort auf einen anderen Port, oder schalte grosse Pakete für alle Server aus.`,
  },
  'network.vm-cut-off': {
    label: 'Firewall und Backup-Server kommen in die Netze, für die sie da sind',
    title: 'Eine VM kommt nicht in das Netz, für das sie da ist',
    firewall: (networks) =>
      `Die Firewall läuft als VM, aber keine Bridge für VMs führt in diese Netze: ${networks}. Die Server hätten dort kein Gateway.`,
    backup: (network) =>
      `Der Backup-Server läuft als VM und hat seine Adresse im Netz ${network}, aber keine Bridge für VMs führt dorthin.`,
    detail: 'Leg das Netz auf die Ports der VMs, oder nimm ein eigenes Gerät.',
  },
  'network.firewall-vm': {
    label: 'Der Weg zwischen den Netzen hängt nicht vom Cluster ab',
    title: 'Die Firewall läuft auf dem Cluster, dem sie dient',
    detail: (cluster, pair) =>
      `Nach einem Stromausfall gibt es kein Internet und keinen Weg zwischen den Netzen, bis ${cluster ? 'der Cluster seine Mehrheit hat' : 'der Server läuft'} und ${pair ? 'eine der VMs' : 'die VM der Firewall'} gestartet ist. Lass sie vor allen anderen VMs starten, und halte einen Computer oder einen Port im Netz der Server bereit, damit du ohne sie zu ihnen kommst.`,
  },
  'spof.router-one-switch': {
    label: 'Der Weg ins Internet erreicht beide Switches',
    title: {
      router: (letter) => `Der Internet-Router hängt nur an Switch ${letter}`,
      firewall: (letter) => `Die Firewall hängt nur an Switch ${letter}`,
    },
    detail: {
      router:
        'Fällt dieser Switch aus, haben die VMs kein Internet und erreichen kein anderes Netz, obwohl es einen zweiten Switch gibt. Halte ein Kabel zum anderen bereit, oder nimm eine Firewall mit einem Kabel zu jedem.',
      firewall:
        'Fällt dieser Switch aus, haben die VMs kein Internet und erreichen kein anderes Netz, obwohl es einen zweiten Switch gibt. Ein zweites Kabel zum anderen Switch schliesst die Lücke: als LACP, wenn die Switches als einer arbeiten, sonst als Failover-Paar.',
    },
  },
  'rooms.between': {
    label: 'Die Leitung zwischen den Räumen reicht',
    title: {
      none: 'Noch verbindet nichts die beiden Räume',
      copper: 'Kupferkabel zwischen den Räumen',
      fibres: 'Zu wenige Fasern zwischen den Räumen',
    },
    none: (fibres, other) =>
      `Der Plan braucht dazwischen ${[fibres ? `${fibres} Fasern` : '', other ? `${other} Kupfer- oder fertige Kabel` : ''].filter(Boolean).join(' und ')}. Zwischen zwei Gebäuden dauert das Verlegen Wochen: Kläre es, bevor du etwas bestellst.`,
    fewFibres: (need, have) =>
      `Der Plan braucht ${need} einzelne Fasern, und ${have} sind frei. Stelle beide Switches dorthin, wo die meisten Server stehen, nimm die schnelleren Ports, oder lass mehr Fasern verlegen.`,
    copper: (n, bothRooms) =>
      `${n === 1 ? '1 Kabel geht' : `${n} Kabel gehen`} nicht über die Fasern des Gebäudes: RJ45, DAC und AOC. Zwischen Gebäuden bringt Kupfer ausserdem Blitze und unterschiedliche Erdungen in die Server. ${bothRooms ? 'In jedem Raum steht schon ein Switch, und jeder Server hat ein Kabel zu beiden: Wähl Glasfaser für die, die hinübergehen. Mit zwei Switches in jedem Raum bräuchte es sie nicht, aber StrataProx plant insgesamt zwei, frag dafür deinen Netzwerklieferanten' : 'Wähl für diese Kabel Glasfaser, oder stelle in jeden Raum einen Switch'}.`,
  },
  'network.switches-apart': {
    label: 'Alle Switches erreichen einander',
    title: (switches) => `Kein Kabel zu den anderen Switches: ${switches}`,
    detail: (shared, servers) =>
      [
        servers
          ? `${servers} erreicht so die anderen Server nicht.`
          : shared
            ? 'Dieselben Netze laufen auf Switches, zwischen denen es keinen Weg gibt. Sobald ein Server sein Kabel hier nutzt und ein anderer seines dort, finden sie sich nicht mehr.'
            : 'Was dort steckt, erreicht nichts auf den anderen.',
        'Steck ein Kabel zwischen die Switches; es trägt die VLANs, die beide Seiten brauchen.',
      ].join(' '),
  },
  'network.vlan-mixed': {
    label: 'Alle Switches kennen die VLANs, oder keiner',
    title: (switches) => `Kennt keine VLANs, andere schon: ${switches}`,
    detail: (switches) =>
      `Auf den anderen Switches haben die Netze Nummern, auf ${switches} ist alles ein Netz ohne Nummer. Was dort steckt, erreicht sein eigenes Netz auf den anderen nicht und sieht solche, die es nicht sehen soll. Nimm einen Switch, der VLANs (802.1Q) kennt, oder schalte sie bei ihm ein.`,
  },
  'network.bridge-port': {
    label: 'Weitere Bridges haben eigene Ports',
    title: (bridge, net) => `VMs auf ${bridge} sind im Netz ${net}`,
    hit: (bridge, port, net) => `${bridge} ist auf ${port}, mit ${net}`,
    detail: (hits) =>
      `${hits}. Der Port trägt dieses Netz ungetaggt, also ist auch alles auf der Bridge darin: Bei einer WAN-Bridge ist das das Internet. Gib der Bridge einen eigenen Port, oder leg das Netz auf einen anderen.`,
  },
  'network.oob-vlan': {
    label: 'Die Fernwartung hat ein eigenes VLAN',
    title: (nets) => `Die Fernwartung teilt ihr VLAN mit ${nets}`,
    titleManagement: 'Die Fernwartung ist im Netz des Managements',
    detailManagement:
      'Das ist verbreitet und für kleinere Installationen in Ordnung. Zwei Dinge solltest du wissen: Wer in dieses Netz kommt, erreicht auch die Konsolen der Server (iLO, iDRAC) und kann sie ausschalten, und fällt dieses Netz aus, sind auch die Konsolen nicht mehr erreichbar. Gegen das Erste hilft ein eigenes Netz, gegen das Zweite ein eigener Switch.',
    detailOthers: (nets) =>
      `${nets} und die Fernwartung sind beide im Netz des Managements. Wer darin ist, erreicht die Konsolen der Server (iLO, iDRAC) und kann sie ausschalten. Gib einem davon ein eigenes Netz.`,
    detail: (vlan) =>
      `Beide sind im VLAN ${vlan}. Wer darin ist, erreicht die Konsolen der Server (iLO, iDRAC) und kann sie ausschalten. Gib der Fernwartung ein VLAN, das sonst nichts nutzt.`,
  },
  'network.no-number': {
    label: 'Netze auf verschiedenen Ports haben verschiedene VLANs',
    title: (n) => `${n} Netze sind auf dem Switch eines`,
    one: (net) => `${net} ist im VLAN 1`,
    detail: (nets, tagOne) =>
      `${nets}: Ohne Nummer, oder mit der 1, legt ein Switch sie alle in dasselbe Netz, auf welchem Port sie auch sind.${tagOne ? ' Die Bridge der VMs lässt ausserdem nur VLANs ab 2 durch.' : ''} Gib jedem eine eigene Nummer.`,
  },
  'corosync.busy-link': {
    label: 'Neben einem Corosync-Link läuft nichts Schweres',
    title: (beside, link) => `${beside} auf dem Port von ${link}`,
    detail: (port) =>
      `Ist ${port} voll, fällt dieser Link von Corosync aus, und nur der andere bleibt. Leg das schwere Netz auf einen schnelleren Port, oder lass StrataProx die Ports verteilen.`,
  },
  'network.storage-behind': {
    label: 'Der Speicher hat die schnellsten Ports',
    title: (ceph) => `${ceph ? 'Ceph' : 'Der Speicher'} hat langsamere Ports als die VMs`,
    detail: (storage, slow, vm, fast) =>
      `${storage} hat Ports mit ${slow} Gbit/s, ${vm} der VMs hat ${fast}. Alles, was eine VM schreibt, geht über das Speichernetz, mit Kopien mehrmals: Es hat mehr von den schnellen Ports.`,
  },
  'network.oob-unrouted': {
    label: 'Was die Fernwartung routet, erreicht sie auch',
    title: {
      firewall: 'Die Firewall hat kein Kabel zur Fernwartung',
      router: 'Der Router hat kein Kabel zur Fernwartung',
    },
    detail: (name) =>
      `Dieses Netz soll darüber mit den anderen verbunden sein, aber kein Kabel geht zu Switch ${name}. Steck dort einen Port davon ein (freien Port anklicken, „Ein weiteres Kabel eines Geräts“), oder sag unter „Geroutet von“ (Netze → Management), dass es nichts tut: Dann erreicht man die Konsolen nur vor Ort.`,
  },
  'network.plugged-nowhere': {
    label: 'Alles Eingesteckte ist in einem Netz',
    title: (n) =>
      n === 1
        ? 'Ein Gerät ist eingesteckt, und in keinem Netz'
        : `${n} Geräte sind eingesteckt, und in keinem Netz`,
    detail:
      'Für diese Ports ist kein VLAN gewählt, der Switch gibt ihnen also, was sein Hersteller eingestellt hat. Klick den Port unter Netzwerk → Switches & Kabel an und wähle sein VLAN.',
  },
  'network.plug-fits': {
    label: 'Jedes Kabel passt in seinen Port',
    title: (n, onlyModules) =>
      onlyModules
        ? n === 1
          ? '1 Kabel braucht ein Modul am Switch'
          : `${n} Kabel brauchen ein Modul am Switch`
        : n === 1
          ? '1 Kabel passt nicht in seinen Switch-Port'
          : `${n} Kabel passen nicht in ihre Switch-Ports`,
    detail: ({ no, module, optics }) =>
      [
        no &&
          'Der Stecker eines DAC oder eines Transceivers passt nicht in eine RJ45-Buchse, und RJ45 nicht in einen QSFP-Schacht. SFP, SFP+ und SFP28 sind klein, QSFP+ und QSFP28 doppelt so breit: Keines passt in das andere.',
        optics &&
          'Ein Modul für Glasfaser hat eine feste Geschwindigkeit: In einem langsameren Port gibt es keine Verbindung. Nimm Module mit der Geschwindigkeit des Ports, oder schnellere Ports.',
        module &&
          'Ein RJ45-Kabel passt nur mit einem Kupfermodul (RJ45) in einen SFP-Schacht, eines pro Kabel. Bei 10 GbE wird es warm und reicht etwa 30 m, und nicht jeder Switch nimmt eines: Frag den Hersteller.',
        'Steck das Kabel in einen anderen Port, wähl bei den Server-Ports oder auf der Karte des Switch-Ports ein anderes Kabel, oder korrigiere den Anschluss des Switch-Ports in seinem Bild.',
      ]
        .filter(Boolean)
        .join(' '),
    item: (face, port, has, takes) => `${has} in ${takes}: ${face}, Port ${port}`,
  },
  'spof.single-router': {
    label: 'Den Weg ins Internet gibt es zweimal',
    assumed: 'angenommen, da es niemand eingetragen hat: Netzwerk → Netze',
    title: { router: 'Nur ein Internet-Router', firewall: 'Nur eine Firewall' },
    detail: {
      router:
        'Fällt er aus, haben die VMs kein Internet und erreichen kein anderes Netz; der Cluster selbst läuft weiter. Sichere seine Einstellungen ausserhalb von ihm, damit schnell ein anderer an seine Stelle tritt.',
      firewall:
        'Fällt sie aus, haben die VMs kein Internet und erreichen kein anderes Netz; der Cluster selbst läuft weiter. Eine zweite, die übernimmt, schliesst die Lücke. Ohne sie: Sichere die Einstellungen ausserhalb von ihr und wisse, welches Gerät an ihre Stelle tritt.',
    },
  },
  'spof.single-nic': {
    label: 'Redundante Netzwerkschnittstellen',
    title: 'Nur eine NIC pro Server',
    detail:
      'Ein defektes Kabel, ein Port- oder NIC-Ausfall isoliert den Server, und der gesamte Verkehr (Management, Corosync, Speicher, VMs) teilt sich denselben Link. Mindestens eine zweite NIC ergänzen.',
  },
  'corosync.no-dedicated-link': {
    titleShared: 'Corosync teilt sich seine Ports',
    detailShared: (others) =>
      `Bei diesen Ports bleibt keiner für Corosync allein: Jeder Link teilt seinen Port mit ${others}. Ist der ausgelastet, kommen die Nachrichten von Corosync zu spät, und mit HA kann ein Server sich dann selbst neu starten. Zwei weitere Ports mit 1 GbE genügen.`,
    label: 'Corosync kann einen eigenen Link erhalten',
    title: 'Kein dedizierter Corosync-Link',
    detailHaCeph:
      'Corosync muss sich die Links mit Ceph teilen. Ceph-Recovery oder -Backfill kann sie auslasten, Corosync-Tokens verzögern und HA-Server zum Self-Fencing (Neustart) bringen. Eine eigene NIC für Corosync ergänzen (1 GbE genügt).',
    detail:
      'Corosync braucht eine niedrige, stabile Latenz (< 5 ms). Mit ≤ 2 NICs teilt es sich die Links mit Speicher- und Migrationsverkehr, was zu Token-Timeouts führen kann. Empfohlen ist eine eigene NIC – auch 1 GbE – für Corosync link0.',
    detailMoved: (others) =>
      `Corosync teilt sich seine Ports mit: ${others}. Sind sie ausgelastet, kommen seine Nachrichten zu spät, und mit HA kann ein Server sich dann selbst neu starten. Von StrataProx verteilt, hätte es einen ruhigen Port.`,
  },
  'corosync.single-link': {
    label: 'Corosync hat einen redundanten Link',
    title: 'Nur ein Corosync-Link möglich',
    detail:
      'Corosync (kronosnet) unterstützt bis zu 8 Links und schwenkt zwischen ihnen um. Mit nur einer NIC laufen beide Links über denselben Port, sodass ein einzelner Port-Ausfall den Server aus dem Cluster entfernt.',
  },
  'spof.single-switch': {
    label: 'Switches sind redundant',
    title: 'Alles hängt an einem einzigen Switch',
    detailNoHa:
      'Fällt der einzige Switch aus, verlieren die Server einander und ihre VMs das Netz, bis er ersetzt ist. Nimm zwei Switches, oder halt einen Ersatz bereit.',
    detail:
      'Fällt der einzige Switch aus, verlieren alle Server gleichzeitig Corosync und der gesamte Cluster steht still, HA eingeschlossen. Nimm zwei Switches, oder leg zumindest Corosync link1 auf einen zweiten, unabhängigen Switch.',
  },
  'spof.single-uplink': {
    label: 'VMs, Speicher und Corosync überstehen den Ausfall eines Switches',
    title: (links) => `Nur an einem Switch: ${links}`,
    at: (link, hosts) => `${link} auf ${hosts}`,
    onBridge: (bridge) => `VMs an ${bridge}`,
    what: (traffic) =>
      traffic
        .map((x) => ({ vm: 'VMs', ceph: 'Ceph', storage: 'Speicher', corosync: 'Corosync' })[x])
        .join(', '),
    detail: (fences) =>
      `Es gibt mehr als einen Switch, aber alle Kabel dieser Links gehen an einen davon. Fällt dieser Switch aus, steht dieser Verkehr auf jedem Server still${fences ? ', und ohne Corosync startet HA alle Server gleichzeitig neu' : ''}. Gib jedem dieser Links einen zweiten Port gleicher Geschwindigkeit, oder steck eines seiner Kabel an einen anderen Switch.`,
    detailLeftOut:
      'Auf diesen Servern wurde das zweite Kabel des Links weggelassen, also nimmt ein Switch alles davon mit. Steck es unter Netzwerk → Server-Ports wieder ein: Klick dort auf den Link, dann auf „Jeder Port für sich“. Oder akzeptier es.',
    alone: (hosts, ha) =>
      `Auf ${hosts} gehen alle Kabel von Corosync dorthin: Mit diesem Switch ${hosts.includes(',') ? 'verlieren diese Server' : 'verliert dieser Server'} den Cluster${ha ? `, und HA startet ${hosts.includes(',') ? 'sie' : 'ihn'} neu` : ''}.`,
    stops: (sw) =>
      `Fällt ${sw} aus, haben die übrigen Server keine Mehrheit mehr: Der ganze Cluster steht still, und nichts startet anderswo.`,
    detailApart:
      'Auf diesen Servern gehen alle Kabel des Links an einen Switch, anders als auf den übrigen. Fällt dieser Switch aus, steht dieser Verkehr dort still. Eines der Kabel an einen anderen Switch stecken.',
  },
  'network.management-one-switch': {
    label: 'Die Weboberfläche übersteht den Ausfall eines Switches',
    title: (link) => `Management nur an einem Switch: ${link}`,
    detail:
      'Fällt dieser Switch aus, laufen die VMs weiter, aber Weboberfläche und SSH jedes Servers sind nicht erreichbar, bis er zurück ist. Ein zweiter Port gleicher Geschwindigkeit am anderen Switch hält den Zugang offen.',
  },
  'network.oob-none': {
    label: 'Fernwartung ist geplant',
    title: 'Keine Fernwartung geplant',
    detail:
      'Ohne BMC-Zugang (iDRAC, iLO, IPMI) lässt sich ein Server, der sein Netzwerk verliert, nur vor Ort reparieren, und ein Speicher-Controller nur aus seinem eigenen Netz. Plane ein kleines Management-Netz für die BMCs und Management-Ports (Netzwerk → Switches & Kabel, Fernwartung).',
  },
  'network.oob-shared': {
    label: 'Die Fernwartung hat einen eigenen Switch',
    title: 'Die Fernwartung hängt an den Switches des Clusters',
    detail:
      'Ein ausgefallener Cluster-Switch nimmt dann auch die Fernwartung der Server daran mit, genau dann, wenn du sie brauchst. Ein kleiner 1-GbE-Switch nur dafür hält diesen Zugang offen.',
  },
  'network.switch-vlan': {
    label: 'Jeder Switch kann seine Netze trennen',
    title: (letters) => `Switch ${letters} kann die Netze an ihm nicht trennen`,
    detail: (letters) =>
      `Dort teilen sich mehrere Netze einen Port oder haben ein VLAN, und ${letters.length === 1 ? 'dieser Switch kennt' : 'diese Switches kennen'} keine VLANs. Leg diese Ports auf einen anderen Switch, oder nimm einen, der es kann.`,
  },
  'network.no-vlan': {
    label: 'Verkehr lässt sich trennen',
    title: 'Zu wenige NICs, um den Verkehr ohne VLANs zu trennen',
    detail: (needed, nics) =>
      `Dieses Design braucht ${needed} getrennte Netze (Management/VMs, Corosync, Speicher …), hat aber ${nics} ${nics === 1 ? 'NIC' : 'NICs'} und keine 802.1Q-VLANs. Die Verkehrsarten teilen sich ein ungetaggtes Netz.`,
  },
  'network.dedicated-storage-ports': {
    label: 'Dediziertes Speichernetz hat Ports',
    title: 'Keine Ports frei für das dedizierte Speichernetz',
    detail: (link) =>
      `Ein dediziertes Speichernetz ist gewählt, aber der Speicher teilt sich ${link} mit den VMs: Kein freier Port ist schnell genug. Zwei Ports mit mindestens 10 GbE ergänzen oder eines von beiden auf andere Ports verschieben.`,
  },
  'network.slow-links': {
    label: 'Links schnell genug für Migration und Speicher',
    title: 'Gemeinsamer Speicher über Links unter 10 GbE',
    detail: (target, gbps) =>
      `Die gesamte Disk-I/O der VMs läuft über das Netzwerk zum ${target}. Mit ${gbps} GbE wird das zum Engpass für VMs, Live-Migration und Backups; empfohlen sind 10 GbE oder mehr.`,
  },
  'network.slow-migration': {
    label: 'VMs ziehen über einen schnellen Port um',
    title: (gbps) => `VMs ziehen über einen Port mit ${gbps} GbE um`,
    detail: (link, gbps, fast) =>
      `Die Migration läuft auf ${link} (${gbps} GbE), obwohl es Ports mit ${fast} GbE gibt. Einen Server vor der Wartung leer zu machen, dauert dann ein Vielfaches und füllt so lange diesen Port. Leg die Migration auf einen schnelleren.`,
  },
  'network.lacp-unsupported': {
    label: 'Bonding-Modus',
    title: 'Bonds verwenden active-backup',
    detail:
      'Ohne LACP (802.3ad) am Switch schwenken Bonds bei einem Ausfall um, bündeln aber keine Bandbreite. active-backup benötigt keine Switch-Konfiguration und funktioniert über zwei unabhängige Switches hinweg.',
  },
  'network.mlag-without-lacp': {
    label: 'Zwei Switches und die Bonds passen zusammen',
    title: 'Zwei Switches, die nicht als einer arbeiten',
    detail:
      'Jede Leitung eines Bonds an einen anderen Switch anschliessen: Der Bond nutzt eine auf einmal und wechselt, wenn ein Switch ausfällt. Können die Switches als einer arbeiten (MLAG oder Stacking), würde LACP beide Leitungen gleichzeitig nutzen.',
  },
  'network.jumbo-frames': {
    label: 'Jumbo Frames',
    title: 'MTU 9000 durchgängig prüfen',
    detail:
      'Ein einziger Port mit MTU 1500 verursacht schwer zu findende Hänger (kleine Pakete kommen an, grosse werden verworfen). Das Speichernetz ist mit grossen Paketen (MTU 9000) geplant. Teste nach der Einrichtung jeden Speicherpfad mit `ping -M do -s 8972 <peer>`.',
  },
  'network.sdn': {
    label: 'SDN-Voraussetzungen',
    title: (zone) => `SDN-${zone === 'simple' ? 'Simple' : zone.toUpperCase()}-Zone`,
    detail: {
      vlan: 'VLAN-Zonen taggen den Verkehr der VMs auf der VM-Bridge: Alle VNet-Tags auf den Switch-Ports der Server zulassen (Trunk). Änderungen werden erst nach „Anwenden“ wirksam.',
      vxlan:
        'VXLAN tunnelt den Verkehr der VMs zwischen den Servern über das Management-Netz. VMs müssen eine MTU 50 Byte unter der des Underlays verwenden (1450 bei einem 1500er-Netz), oder das Underlay braucht Jumbo Frames.',
      evpn: 'EVPN routet per BGP zwischen den VNets auf den Servern (Anycast-Gateway). frr-pythontools auf jedem Server installieren, die MTU der VMs 50 Byte unter die des Underlays setzen und die Exit-Knoten vom Upstream-Router aus erreichbar machen.',
      simple:
        'Simple-Zonen erstellen auf jedem Server eine isolierte Bridge: VMs auf verschiedenen Servern erreichen einander nicht, und SNAT ist der einzige Weg nach aussen. Gut für Testumgebungen, nicht für HA-VMs.',
    },
  },
  'sdn.config': {
    label: 'SDN-Zone und VNets sind gültig',
    title: 'Ungültige SDN-Konfiguration',
    detail: (problems) => `${problems}.`,
  },
  'sdn.overlap': {
    label: 'Netze der VMs sind von der Infrastruktur getrennt',
    title: 'SDN-Design erfordert Aufmerksamkeit',
    detail: (problems) => `${problems}.`,
  },
  'network.sdn-for-cluster': {
    label: 'Cluster legt die Netze seiner VMs mit SDN fest',
    title: 'Netze der VMs ohne SDN',
    detail:
      'Ohne SDN ist ein Netz für VMs nur eine Nummer: Jede VM hat ihren VLAN-Tag, und nirgends steht, welche Netze es gibt und wer sie benutzen darf. Proxmox SDN legt sie einmal für den ganzen Cluster fest, mit Namen und Rechten, und schreibt sie auf jeden Server (Rechenzentrum → SDN). Das lohnt sich bei vielen Netzen oder mehreren Personen; wenige VLANs auf einer Bridge gehen gut ohne.',
  },
  'sdn.vlan-switch': {
    label: 'VLAN-Zone hat VLAN-Unterstützung am Switch',
    title: 'Die Netze der VMs brauchen VLANs, und der Switch kann keine',
    detail:
      'VNets einer VLAN-Zone senden 802.1Q-getaggte Frames, die ein Switch ohne VLAN-Unterstützung verwirft. VLANs am Switch aktivieren oder eine VXLAN-/EVPN-Zone verwenden, die über das bestehende Netz tunnelt.',
  },
  'sdn.slow-tunnels': {
    label: 'VXLAN-/EVPN-Tunnel laufen über schnelle Ports',
    title: (zone, gbps) => `${zone}-Tunnel laufen über ${common.num(String(gbps))} GbE`,
    detail: (link, gbps, vmLink, vmGbps) =>
      `Die Tunnel nutzen das Management-Netz. Der gesamte VM-Verkehr zwischen den Servern teilt sich damit ${link} (${common.num(String(gbps))} GbE), während ${vmLink} (${common.num(String(vmGbps))} GbE) nichts davon trägt. Das Management-Netz auf ${vmLink} verschieben oder eine VLAN-Zone verwenden.`,
  },
  'network.vlan-aware-without-8021q': {
    label: 'VLAN-aware Bridges haben VLAN-Unterstützung',
    title: 'VLAN-aware Bridges ohne VLAN-Unterstützung am Switch',
    detail:
      'Ein Switch ohne 802.1Q verwirft getaggten Verkehr der VMs. VLANs auf den Switch-Ports aktivieren (Trunk) oder VLAN-aware Bridges deaktivieren.',
  },
  'network.host-names': {
    label: 'Server- und Gerätenamen sind eindeutig',
    title: 'Ein Name ist doppelt vergeben',
    detail: (names) =>
      `Mehr als ein Server oder Gerät heisst ${names}. Den eigenen Namen oder die Startnummer unter «Namen» ändern: Im Cluster und im DNS darf jeder Name nur einmal vorkommen.`,
  },
  'network.nic-names': {
    label: 'NIC-Namen sind eindeutig',
    title: (count) => (count === 1 ? 'Widersprüchlicher NIC-Name' : 'Widersprüchliche NIC-Namen'),
    detail: (issues) =>
      `${issues.map((i) => `${i.where}: ${common.validationError(i.message)}`).join('; ')}. Die erzeugte /etc/network/interfaces wäre ungültig.`,
  },
  'network.port-layout': {
    label: 'Die von Hand verteilten Ports gehen auf',
    title: 'Die von Hand verteilten Ports gehen nicht auf',
    detail: (problems) =>
      problems
        .map((p) => {
          switch (p.code) {
            case 'missingPorts':
              return p.count === 1
                ? 'Ein zugewiesener Port existiert nicht mehr (NICs wurden entfernt); die aktuellen Ports neu zuweisen.'
                : `${p.count} zugewiesene Ports existieren nicht mehr (NICs wurden entfernt); die aktuellen Ports neu zuweisen.`;
            case 'noFrontend':
              return 'Kein Link trägt die VM-Bridge; dafür wird der schnellste Link verwendet.';
            case 'mixedSpeeds':
              return `${p.link} bündelt Ports unterschiedlicher Geschwindigkeit; LACP fasst nur gleich schnelle Ports zusammen.`;
            case 'meshPorts':
              return `Das Full Mesh braucht ${p.expected} Mesh-Ports pro Server, zugewiesen ${p.got === 1 ? 'ist' : 'sind'} ${p.got}; Mesh-Verkehr läuft stattdessen über das geswitchte Netz.`;
            case 'lacpUnsupported':
              return `${p.links.join(', ')} ${p.links.length === 1 ? 'nutzt' : 'nutzen'} LACP, ${p.apart ? 'aber die beiden Switches können nicht als einer arbeiten: Ein Bündel über beide kommt nicht zustande. Nimm active-backup, oder Switches mit MLAG oder Stacking.' : 'der Switch kann aber kein LACP; active-backup wählen oder LACP am Switch aktivieren.'}`;
          }
        })
        .join(' '),
  },
  'network.slow-switch-ports': {
    label: 'Jedes Kabel steckt in einem Switch-Port, der schnell genug ist',
    title: (n) =>
      n === 1
        ? 'Ein Kabel steckt in einem zu langsamen Switch-Port'
        : `${n} Kabel stecken in zu langsamen Switch-Ports`,
    detail: (slow, links, smaller) =>
      [
        slow && 'Die Verbindung wird nur so schnell wie der Port.',
        smaller &&
          'SFP28-Schächte der Server laufen in SFP+-Ports mit 10 GbE, wenn die Netzwerkkarte das kann: Frag danach. Die Bestellliste hat die Kabel für diese Ports.',
        links &&
          'Was von einem Switch zum anderen geht, muss durch die Kabel zwischen ihnen passen, und beide Switches haben schnellere Ports frei.',
        'Steck sie im Bild der Switches um, oder ändere dort die Geschwindigkeit der Ports.',
      ]
        .filter(Boolean)
        .join(' '),
    port: (face, port, cable, speed, needs) =>
      `${face}, Port ${port} (${speed}): ${cable}${needs ? `, ${needs}` : ''}`,
  },
  'network.switch-alone': {
    label: 'Jeder Switch ist mit etwas verbunden',
    title: (switches) => `Hier steckt nichts: ${switches}`,
    detail:
      'Kein Server, kein Gerät und kein anderer Switch hat ein Kabel dorthin, also erreicht dort nichts das übrige Netzwerk. Ist der Switch nur für die Fernwartung da, wähl ihn unter Netzwerk → Switches & Kabel, Fernwartung. Sonst steck ein Kabel zu einem anderen Switch ein, oder entfern ihn.',
  },
  'network.switch-ports': {
    label: 'Die Switches haben genug Ports',
    title: 'Zu wenige Switch-Ports',
    detail: (needed, available, letters, switches) =>
      `Die Server brauchen ${needed} Port${needed === 1 ? '' : 's'} ${switches === 1 ? 'am Switch' : `an Switch ${letters.join(' und ')}`}, aber nur ${available} ${available === 1 ? 'ist' : 'sind'} frei. Einen grösseren Switch, weniger Kabel pro Server oder mehr Switches einplanen; Peer-Link und Uplinks brauchen eigene Ports.`,
    socketTitle: (n) =>
      `${n === 1 ? '1 Kabel passt' : `${n} Kabel passen`} nicht in die Anschlüsse des Switches`,
    socket: (where, slots) =>
      `Ports sind frei, aber mit dem anderen Anschluss: ${where}. Hat der Switch andere Anschlüsse als gezeichnet, sag es unter Netzwerk, „Was hast du?“. Sonst nimm einen anderen Switch${slots ? ' oder Module für die Schächte der Server, die aus SFP+ RJ45 machen (10GBASE-T; frag nach, ob die Netzwerkkarte sie nimmt)' : ''}.`,
    socketAt: (title, has, cables) => `${title} hat noch ${has} für ${cables}`,
    noPortTitle: (n) =>
      `${n === 1 ? '1 Kabel findet' : `${n} Kabel finden`} auf den Switches keinen passenden Port`,
    slowSlot: (what, card, port) =>
      `Am Switch ist noch RJ45 frei, und eine Karte mit ${card} geht in keinen RJ45-Anschluss: ${what}. Einen schnelleren Switch braucht es nicht: Die Karte geht auch in einen SFP+-Schacht mit ${port} und läuft dann so schnell. Nimm einen Switch mit SFP+-Schächten; wenn dieser welche hat, sag es unter Netzwerk, „Was hast du?“.`,
    noPort: (what) =>
      `Kein freier Port am Switch ist schnell genug und hat den richtigen Anschluss für: ${what}. Trag unter Switches & Kabel mehr oder andere Ports ein, oder lass das zweite Kabel eines Servers weg.`,
  },
};
