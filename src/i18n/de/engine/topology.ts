// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { topology as en } from '../../en/engine/topology.ts';
import type { Translation } from '../../types.ts';

export const topology: Translation<typeof en> = {
  extraTitle: (kind, id) => `${kind} ${id}`,
  extraCephTitle: (id, nodes) => `Ceph ${id} – OSDs auf allen ${nodes} Servern`,
  extraLocal: (id, kind, holds, hosts) =>
    `${id}: ${kind} auf ${hosts ?? 'jedem Server'} · ${holds}`,
  poolOn: (name, kind, hosts) => `${name}: ${kind} auf ${hosts}`,
  poolKind: { zfs: 'ZFS-Pool', folder: 'Ordner', volume: 'Volume Group' },
  poolLayout: {
    stripe: 'ohne Redundanz',
    mirror: 'Mirror',
    raidz1: 'RAIDZ1',
    raidz2: 'RAIDZ2',
    raidz3: 'RAIDZ3',
    other: 'verschieden',
  },
  purpose: {
    frontend: 'VMs',
    storage: 'Speicher',
    cephCluster: 'Ceph-Cluster',
    management: 'Mgmt',
    corosync: 'Corosync',
    bridge: 'VMs',
    server: 'Server',
    unused: 'ungenutzt',
  },
  migration: 'Migration',
  facts: {
    each: (what) => `${what} je Server`,
    cores: (n) => `${n} Kerne`,
    ram: (gb) => `${gb} GB RAM`,
    guests: (all, on) =>
      all === 0 ? 'keine Gäste' : `${all} ${all === 1 ? 'Gast' : 'Gäste'}, ${on} an`,
  },
  devices: (n) => (n === 1 ? '1 Gerät' : `${n} Geräte`),
  corosyncLinks: (links: string) => `Corosync ${links}`,
  sdnVlans: (tags) => `SDN-VLAN ${tags}`,
  meshRow: {
    ceph: 'Mesh · Ceph',
    storage: 'Mesh · Speicher',
  },
  qdevice: {
    title: 'QDevice',
    missingTitle: 'Kein QDevice',
    missingSub: 'seine Stimme fehlt',
  },
  pbs: {
    vmTitle: 'PBS als VM',
    title: 'Backup-Server',
    vmSub: 'läuft auf diesem Cluster',
    remoteSub: 'PBS · externer Standort',
    dedicatedSub: 'PBS · eigener Server',
  },
  veeam: { title: 'Veeam B&R', sub: 'Proxmox-VE-Plug-in' },
  otherBackup: { title: 'Backup-Lösung', sub: 'nicht Teil dieses Plans' },
  noBackup: { title: 'Kein Backup', sub: 'Daten ungeschützt' },
  oob: { sub: (what) => `Fernwartung: eigene Kabel zu ${what}` },
  offsite: 'Offsite-Kopie',
  offsiteFrom: (storage) => `von ${storage}`,
  manager: {
    title: 'Datacenter Manager',
    sub: {
      own: 'alle Cluster auf einen Blick',
      vm: 'VM auf diesem Cluster',
      elsewhere: 'an einem anderen Ort',
    },
  },
  switchCaps: {
    vlan: '802.1Q',
    noVlan: 'keine VLANs',
    lacp: 'LACP',
    noLacp: 'kein LACP',
  },
  switchTitle: 'Switch',
  assumed: 'angenommen',
  switchTitleRedundant: (letter: string) => `Switch ${letter}`,
  switchSubRedundant: (caps: string) => `${caps} · MLAG`,
  serverGroup: (n) => `${n} Server`,
  ownPorts: 'eigene Ports',
  osdSum: (n) => `${n} OSDs, nicht überall gleich viele`,
  osdCellLost: (host) => `${host}: 1 OSD ausgefallen`,
  meshLabel: (mode: string) => `Full Mesh · ${mode} · Direktkabel, kein Switch`,
  replicationLabel: 'Lokales ZFS auf jedem Server · asynchrone Replikation zwischen Servern',
  osdCell: (host, osds, size) => `${host} · ${osds}× ${size}`,
  cephTitle: (nodeCount, mons) =>
    nodeCount === 1
      ? 'Ceph · MON/MGR/OSDs auf dem Server'
      : mons < nodeCount
        ? `Ceph-Cluster · OSDs auf allen ${nodeCount} Servern, Monitore auf ${mons}`
        : `Ceph-Cluster · MON/MGR/OSDs auf allen ${nodeCount} Servern`,
  cephSub: (osds: number, usable: string, size: number, minSize: number) =>
    `${osds} OSDs · ${usable} nutzbar · RBD-Pool size ${size} / min_size ${minSize}, jede Kopie auf einem anderen Server`,
  rooms: {
    c: 'Raum C',
    building: 'Anderer Raum im Gebäude',
    external: 'Extern',
  },
  ups: (n, va) => `${n === 1 ? 'USV' : `${n} USV`}${va && ` ${va} VA`}`,
  siteLabel: (letter, servers) => `Raum ${letter} · ${servers} Server`,
  sanMetroTitle: (side) => `SAN ${side}`,
  sanMirror: 'Spiegel',
  sanWitness: 'Witness',
  sanWitnessSub: 'dritter Raum',
  sanSub: (protocol: string, paths: number) =>
    `${protocol} · ${paths} ${paths === 1 ? 'Pfad' : 'Pfade'} · gemeinsames LVM`,
  nasSub: (protocol: string) => `${protocol}-Freigabe`,
  localLabel: 'Lokales ZFS auf dem Server · kein Replikationsziel',
  legend: {
    vm: 'VMs',
    management: 'Management',
    corosync: 'Corosync',
    storage: 'Speicher / Migration',
    ceph: 'Ceph',
    backup: 'Backup',
    server: 'Weitere Netze der Server',
    witness: 'QDevice',
  },
  captionCluster: (nodes: number, votes: number, quorum: number, tolerated: number) =>
    `Cluster mit ${nodes} Servern · ${votes} Stimmen, Quorum ${quorum}, verkraftet ${tolerated} ${tolerated === 1 ? 'Serverausfall' : 'Serverausfälle'}`,
  captionStandalone: 'Einzelner Server',
  redundantSwitches: 'mehrere Switches',
  singleSwitch: 'ein Switch',
  manySwitches: (n) => `${n} Switches`,
  front: {
    reach: {
      disks: (n, hosts) => `${n === 1 ? '1 Disk' : `${n} Disks`} in ${hosts}`,
      boot: (n) => (n === 1 ? '1 Boot-Disk' : `${n} Boot-Disks`),
      over: (lanes) => `Geht über ${lanes}`,
      at: (switches) => `Steckt in ${switches}`,
      usedBy: (names) => `Genutzt von ${names}`,
      cables: (n, name) => `${n === 1 ? '1 Kabel' : `${n} Kabel`} zu ${name}`,
      ports: (used, free) => `${used} Ports belegt${free > 0 ? `, ${free} frei` : ''}`,
      peer: 'Zwischen den Switches',
    },
    freePort: 'freier Port',
    freeDisk: 'Disk, die niemand nutzt',
    boot: 'Boot-Disk',
    used: (percent) => `${percent} % belegt`,
    planned: (percent) => `${percent} % geplant`,
    lights: {
      label: 'Lampen',
      up: 'alles aktiv',
      partly: 'nicht alles aktiv',
      down: 'aus',
      unread: 'nicht gelesen',
    },
  },
  live: {
    server: (host) => `${host} ist aus`,
    link: (host, link) => `${host}: ${link} ist aus`,
    ports: (host, link, up, all) => `${host}: nur ${up} von ${all} Ports von ${link} sind aktiv`,
    storage: (id, hosts) => `${id} ist auf ${hosts} nicht aktiv`,
    allUp: (at) => `Gelesen am ${at}: Alle Server und Links sind aktiv.`,
    some: (at, what) => `Gelesen am ${at}: ${what}.`,
    servers: (n) => `${n} Server aus`,
    links: (n) => `${n} ${n === 1 ? 'Link' : 'Links'} nicht ganz aktiv`,
    storages: (n) => `${n} Speicher nicht überall aktiv`,
    unread: (hosts) => `Noch nicht gelesen: ${hosts}.`,
    notThere: (what) => `In der Planung, aber nicht auf den Servern: ${what}.`,
  },
  signs: {
    label: 'Zeichen',
    warning: 'Warnung',
    critical: 'kritisch',
    down: 'beim letzten Lesen aus',
    noCable: 'ohne Kabel, mit Absicht',
    shown: (shown, total) =>
      shown === total
        ? 'Alle offenen Warnungen sind markiert.'
        : `${shown} von ${total} offenen Warnungen sind markiert; die anderen betreffen keinen einzelnen Teil.`,
    open: (part) => `${part}: Einstellung öffnen`,
    openOrName: (part) => `${part}: Name und Einstellung`,
  },
  failure: {
    simulate: 'Ausfall simulieren',
    severity: { critical: 'Fällt aus:', warning: 'Eingeschränkt:', info: 'Hinweis:' },
    fails: (letter) => `Switch ${letter} fällt aus`,
    failsSingle: 'Der Switch fällt aus',
    failedSub: 'ausgefallen',
    unreachableSub: 'nicht erreichbar',
    syncStoppedSub: 'Sync gestoppt',
    laneDown: 'ausgefallen',
    laneDegraded: (left, total) => `${left} von ${total} Ports übrig`,
    replace: 'Den Ersatz planen',
    verdict: {
      ok: 'Nichts fällt aus: alles läuft weiter.',
      degraded: 'Alles läuft weiter, mit weniger Redundanz oder Reserve.',
      partly:
        'Die Gäste laufen weiter, aber etwas ist nicht erreichbar, bis das ausgefallene Teil wieder läuft.',
      restart: 'Kurzer Unterbruch: Die Gäste der ausgefallenen Server starten auf den anderen neu.',
      outage: 'Ausfall: Einige Dienste stehen, bis das ausgefallene Teil wieder läuft.',
    },
    verdictUnknown: 'Nicht für alle Gäste bekannt; die anderen laufen weiter.',
    bridgeUnknown: (bridges, names) =>
      `Nicht bekannt für ${names ? `${names}, geplant auf ${bridges}` : `die Gäste, die auf ${bridges} geplant sind`}: Kein Server hat diese Bridge. So wie geplant hätten sie hier kein Netz. Schau auf den Servern nach, welche Bridge sie nutzen.`,
    verdictAll: 'Ausfall: Der ganze Cluster steht still, bis das ausgefallene Teil wieder läuft.',
    noSpareCable: (host, link) => `${host}: ${link} ist weg, denn der andere Port hat kein Kabel.`,
    allOnIt: (host, link) => `${host}: ${link} ist weg, denn alle seine Kabel gehen dorthin.`,
    loses: (host, what) => `${host} verliert: ${what}.`,
    haStays:
      'Sein Corosync läuft weiter, darum hält HA den Server für gesund und verschiebt keine seiner VMs. Von Hand geht es auch nicht, denn er erreicht niemanden. Schalte ihn am Knopf aus, oder über die Fernwartung, wenn sie noch antwortet: Dann startet HA sie auf den anderen.',
    ringsOnIt: (host) =>
      `${host}: Corosync hat keinen Link mehr, denn alle seine Kabel gehen dorthin. Der Server steht allein da.`,
    noRingCable: (host) =>
      `${host}: Corosync hat keinen Link mehr, denn der andere Port hat kein Kabel. Der Server steht allein da.`,
    ringsApart: (hosts, ha) =>
      `Corosync: ${hosts} erreicht die anderen Server nicht mehr, weil zwischen ihren Switches kein Kabel bleibt${ha ? '. HA startet neu' : ''}.`,
    netApart: (hosts, net) =>
      `${net}: ${hosts} erreicht die anderen nicht mehr, weil zwischen ihren Switches kein Kabel bleibt.`,
    vmDown: (link) => `Ohne ${link} verlieren die VMs ihr Netzwerk.`,
    bridgeDown: (bridge, link) =>
      `Ohne ${link}, das einzige Kabel von ${bridge}, verlieren die VMs auf ${bridge} ihr Netzwerk.`,
    cephPublicDown: (link) => `Ohne ${link} fehlt das Public-Netz von Ceph, und VM-Disks hängen.`,
    cephCut: (hosts, mons, all) =>
      `Von Ceph abgeschnitten: ${hosts}. Die Ceph-Disks darin fehlen den anderen, und die VMs auf Ceph, die dort laufen, stehen still. Ceph läuft mit den Kopien auf den anderen weiter, und ${mons} von ${all} Monitoren bleiben.`,
    cephCutStops: (hosts) =>
      `Von Ceph abgeschnitten: ${hosts}. Was bleibt, reicht nicht: Ceph steht still und mit ihm jede VM darauf. Steck eines der Ceph-Kabel von dort in einen anderen Switch.`,
    cephAllRestart:
      'Auch Ceph steht still: Seine Monitore starten mit den Servern neu, und jede VM darauf wartet, bis genug davon zurück sind.',
    cephWithRestart: (cut, restarts, mons, all, stops) =>
      `${cut ? `Von Ceph abgeschnitten: ${cut}. Gleichzeitig ${restarts.includes(',') ? 'starten' : 'startet'} ${restarts} neu` : `Ceph: ${restarts} ${restarts.includes(',') ? 'starten' : 'startet'} neu`}, damit ${mons === 1 ? 'bleibt' : 'bleiben'} ${mons} von ${all} Monitoren${stops ? '. Das reicht nicht: Ceph steht still und mit ihm jede VM darauf' : ', und ein Teil der Daten hat zu wenige Kopien: Die VMs damit stehen still'}, bis ${restarts} zurück ${restarts.includes(',') ? 'sind' : 'ist'}. Verteil die Kabel von Corosync dort auf zwei Switches.`,
    cephClusterDown: (link) =>
      `Ohne ${link} fehlt das Cluster-Netz von Ceph: OSDs können nicht replizieren, und I/O steht.`,
    storageDown: (link, ids) =>
      `Ohne ${link} fehlt das Speichernetz zu ${ids}, und VM-Disks dort hängen.`,
    storageNetFiles: (link, ids) =>
      `Ohne ${link} fehlt das Speichernetz zu ${ids}: Was dort liegt, zum Beispiel ISO-Images oder Backups, ist nicht erreichbar, bis es wieder da ist. Die Gäste laufen weiter.`,
    corosyncDown: (ha) =>
      `Alle Corosync-Links sind ausgefallen: Die Server verlieren das Quorum${ha ? ' und HA startet sie neu' : ''}.`,
    haFences:
      'Die Hochverfügbarkeit startet ihn neu, und seine Gäste unter HA starten auf den anderen Servern.',
    corosyncOneLeft: (links) => `Corosync hält das Quorum über ${links}.`,
    managementDown: (link) => `Ohne ${link} sind Weboberfläche, SSH und API nicht erreichbar.`,
    migrationDown: (link) => `Ohne ${link} steht die Live-Migration.`,
    backupNetworkDown: (link) => `Ohne ${link} stehen die Backups zum Backup-Server still.`,
    qdeviceNoWay:
      'Kein Server erreicht das QDevice mehr: Seine Stimme fehlt, bis der Switch zurück ist.',
    upsUnheard: (names) =>
      `Die Server hören die USV nicht mehr (${names}): Fällt jetzt der Strom aus, gehen sie hart aus.`,
    qdeviceDown: (letter) =>
      `Das QDevice (an Switch ${letter}) ist nicht erreichbar: seine Stimme fehlt, bis es zurück ist.`,
    storageHostDown: (ids, letter) =>
      `${ids} (an Switch ${letter}) ist nicht erreichbar: VM-Disks dort hängen.`,
    storageOtherPath: (link, ids) =>
      `${link} ist ausgefallen: ${ids} läuft über den anderen Pfad weiter.`,
    storageFilesDown: (ids, letter) =>
      `${ids} (an Switch ${letter}) ist nicht erreichbar, und damit auch, was dort liegt, zum Beispiel ISO-Images oder Backups, bis er wieder da ist. Die Gäste laufen weiter.`,
    storageOtherSwitch: (ids, letter) => `${ids} läuft über die Ports an Switch ${letter} weiter.`,
    oobLost: (ports) => `Keine Fernwartung mehr für: ${ports}.`,
    qdeviceOtherSwitch: (letter) =>
      `Das QDevice behält seine Stimme über seine NIC an Switch ${letter}.`,
    ownDown: (names, sw) => `Ohne Verbindung, weil nur an Switch ${sw}: ${names}.`,
    ownNameless: (n, sw) =>
      `${n} ${n === 1 ? 'weiteres Gerät' : 'weitere Geräte'} an Switch ${sw} ${n === 1 ? 'verliert seine' : 'verlieren ihre'} Verbindung.`,
    peer: {
      label: (a, b) => `Das Kabel zwischen Switch ${a} und ${b} fällt aus`,
      another: (n) =>
        `${n === 1 ? 'Ein weiteres Kabel verbindet' : `${n} weitere Kabel verbinden`} die beiden: Nichts ist unerreichbar, es ist nur weniger Reserve da.`,
      otherWay: 'Sie erreichen einander noch über einen anderen Switch.',
      asOne: (a, b) =>
        `Switch ${a} und ${b} arbeiten als einer und verlieren einander. Die meisten schliessen dann die Ports von einem der beiden, und die Server laufen über den anderen weiter: Schau es für dein Modell nach. Ein zweites Kabel verhindert das.`,
      stays:
        'Kein Kabel eines Servers fällt aus. Darum wechselt kein Server, und nichts meldet einen Fehler.',
      net: (hosts, net) =>
        `${net}: ${hosts} erreicht die anderen nicht mehr, denn dafür wird der andere Switch benutzt.`,
      storage: (id, sw) =>
        `Die Server benutzen Switch ${sw} und erreichen ${id} nicht mehr: Die VM-Disks dort bleiben stehen.`,
      files: (id, sw) =>
        `Die Server benutzen Switch ${sw} und erreichen ${id} nicht mehr, und damit auch nicht, was dort liegt. Die Gäste laufen weiter.`,
      either: (id, sw, other, disks) =>
        `${id} hat Ports an beiden. Ist es in dem Moment an Switch ${other} aktiv, erreichen es die Server, die Switch ${sw} benutzen, nicht mehr${disks ? ', und die VM-Disks dort bleiben stehen' : ''}. Stell seinen bevorzugten Port auf Switch ${sw}.`,
      backup: 'Der Backup-Server ist nicht erreichbar: Die Backups pausieren.',
      backupEither: (sw, other) =>
        `Der Backup-Server hat Ports an beiden. Ist er in dem Moment an Switch ${other} aktiv, erreichen ihn die Server, die Switch ${sw} benutzen, nicht mehr, und die Backups pausieren.`,
      qdeviceEither: (sw, other) =>
        `Das QDevice hat Ports an beiden. Ist es in dem Moment an Switch ${other} aktiv, erreichen es die Server, die Switch ${sw} benutzen, nicht mehr, und seine Stimme fehlt.`,
      qdevice: 'Das QDevice ist nicht erreichbar: Seine Stimme fehlt, bis das Kabel wieder da ist.',
      routerVms: (sw) =>
        `Der Router hängt am anderen Switch: Die VMs benutzen Switch ${sw} und verlieren das Internet und die anderen Netzwerke.`,
      routerManagement: (sw, hosts) =>
        `Der Router hängt am anderen Switch: Die Weboberfläche und SSH${hosts ? ` von ${hosts}` : ''} sind nur noch von Geräten an Switch ${sw} aus erreichbar.`,
      others: (sw, list) => `Ebenfalls ohne den Router, weil an Switch ${sw}: ${list}.`,
      otherConsoles: (sw, hosts) =>
        `Von einem Gerät an Switch ${sw} aus ist die Fernwartung von ${hosts} nicht zu erreichen: Sie hängt am anderen Switch.`,
      maintenance: (hosts) => `die Fernwartung von ${hosts}`,
      nothing:
        'Alles, was die Server brauchen, ist an dem Switch, den sie benutzen: Nichts steht still.',
      second:
        'Ein zweites Kabel zwischen den beiden Switches, als ein Bündel (LAG), nimmt diesen Ausfall weg.',
    },
    central: {
      label: (id) => `${id} fällt aus`,
      labelOne: (id) => `Ein Controller von ${id} fällt aus`,
      stops: (id) =>
        `Die Disks aller VMs auf ${id} sind weg: Jede VM dort steht still, bis es wieder da ist.`,
      servers:
        'Die Server selbst laufen weiter, und HA hilft nicht: Kein Server erreicht die Disks.',
      pathsLeft: (id) =>
        `Die VM-Disks auf ${id} laufen über die Pfade zum anderen Controller weiter. Bis multipath gewechselt hat, einige Sekunden lang, warten sie.`,
      takesOver: (id) =>
        `Der andere Controller von ${id} übernimmt seine Adresse. Bis dahin, einige Sekunden lang, warten die VM-Disks.`,
      hasPorts: 'In dieser Planung hat er eigene Kabel zu den Switches, also geht das.',
      noPorts: (id) =>
        `Der andere Controller von ${id} hat in dieser Planung kein eigenes Kabel: Alle Ports sind in einem Bündel. Darum steht dort jede VM still. Gib jedem Controller eigene Ports unter Netzwerk → Server-Ports.`,
      itsPorts:
        'Das geht nur, wenn der andere Controller eigene Kabel zu den Switches hat, die die Server benutzen.',
    },
    managerDown:
      'Der Datacenter Manager ist nicht erreichbar: Die Cluster laufen weiter, nur die gemeinsame Übersicht fehlt.',
    backupHostDown: (letter) =>
      `Der Backup-Server (an Switch ${letter}) ist nicht erreichbar: Backups pausieren.`,
    backupHostOtherSwitch: (letter) =>
      `Der Backup-Server läuft über seine NIC an Switch ${letter} weiter.`,
    degraded: (link, left, total, together = true) =>
      `${link} läuft auf ${left} von ${total} Ports: ${together ? 'weniger Bandbreite, ' : ''}keine weitere Redundanz.`,
    meshUnaffected: 'Das Full Mesh nutzt keine Switches: Ceph läuft weiter.',
    failedNode: 'ausgefallen',
    redLegend:
      'Rot, gestrichelt: was dieser Ausfall lahmlegt. Was einzelne Server darüber hinaus verlieren, steht im Text.',
    cutOffNode: 'abgeschnitten',
    noQuorumNode: 'kein Quorum',
    server: {
      cephPartStops: (host, share, heals) =>
        `Etwa ${share} der Daten in Ceph haben eine Kopie auf ${host} und noch eine weitere: Mit nur einer Kopie steht ihr I/O still${heals ? ', bis Ceph die fehlenden Kopien neu angelegt hat (frühestens nach zehn Minuten)' : `, bis ${host} zurück ist`}.`,
      zfsUnknown: (host) =>
        `Ob die Gäste von ${host} auf einen anderen Server kopiert werden, ist nicht bekannt. Mit Replikation startet HA sie aus der letzten Kopie; ohne sie bleiben sie aus, bis ${host} zurück ist.`,
      label: (host) => `${host} fällt aus`,
      standalone: 'Der einzige Server ist ausgefallen: Alle Gäste stehen, bis er zurück ist.',
      quorumHolds: (votes, total, quorum) =>
        `${votes} von ${total} Stimmen bleiben (Quorum braucht ${quorum}): Der Cluster behält das Quorum.`,
      quorumLost: (votes, quorum, ha) =>
        `Nur ${votes} Stimme${votes === 1 ? '' : 'n'} bleiben, das Quorum braucht ${quorum}: Der Cluster verliert das Quorum, Gäste lassen sich nicht starten oder ändern${ha ? ' und HA startet die übrigen Server neu' : ''}.`,
      haRestarts: (host, use) =>
        `HA startet die Gäste von ${host}, die unter HA sind, auf den anderen neu; deren RAM ist dann zu ${use} belegt.`,
      haTight: (host, use) =>
        `HA startet die Gäste von ${host}, die unter HA sind, auf den anderen neu, die dann bei ${use} RAM laufen: kaum Reserve.`,
      haNoRoom: (host, use) =>
        `Die Gäste von ${host} passen nicht auf die anderen (${use} von deren RAM): HA kann nicht alle neu starten.`,
      haUnknown: (host, ram) =>
        `HA startet die Gäste von ${host}, die unter HA sind, auf den anderen neu. Ob sie passen, ist offen: ${ram ? 'geplante Last' : 'RAM und geplante Last'} unter „Hardware & Lizenzen“ angeben.`,
      vcpuHigh: (ratio) => `Die CPU-Überbuchung steigt auf den übrigen Servern auf ${ratio}.`,
      noHaLocal: (host, ids) =>
        `HA ist aus: Die Gäste von ${host} stehen, bis sie jemand auf einem anderen Server startet. Hat einer Disks auf ${ids}, kann er dort nicht starten: Er kommt erst mit ${host} zurück oder, wenn es eines gibt, aus einem Backup.`,
      noHa: (host) =>
        `HA ist aus: Die Gäste von ${host} stehen, bis sie jemand auf einem anderen Server startet oder er zurück ist.`,
      cephRecovers: (host) =>
        `Ceph erstellt die Kopien von ${host} auf den anderen neu. Geplante Datenmenge unter Speicher angeben, um den Füllstand zu sehen.`,
      cephFill: (host, fill) =>
        `Ceph erstellt die Kopien von ${host} auf den anderen neu, die dann zu ${fill} voll sind (Warnung ab 85 %, Schreibstopp ab 95 %).`,
      cephDegraded: (host, left, size) =>
        `Ceph liefert weiter mit ${left} von ${size} Kopien, kann die fehlende aber erst neu erstellen, wenn ${host} zurück ist.`,
      cephStops: (left, minSize) =>
        `Nur ${left} Kopie${left === 1 ? '' : 'n'} übrig, Ceph braucht ${minSize}: I/O steht, bis der Server zurück ist.`,
      monsLeft: (left, total) =>
        `${left} von ${total} Ceph-Monitoren bleiben: Ceph behält sein eigenes Quorum.`,
      zfsReplica: (host) =>
        `HA startet die Gäste von ${host} vom letzten ZFS-Replikat: Änderungen seit der letzten Replikation gehen verloren.`,
      localDown: (host) =>
        `Die Disks der Gäste von ${host} gibt es nur auf ${host}: Seine Gäste stehen, bis er zurück ist, oder kommen aus einem Backup zurück.`,
      localExtra: (ids, host) =>
        `Gäste mit Disks auf ${ids}, den eigenen Disks von ${host}, stehen, bis er zurück ist: HA kann sie nicht anderswo starten.`,
      meshCut: (host) =>
        `Die Mesh-Kabel von ${host} tragen nichts mehr; die anderen behalten ihre direkten Kabel.`,
    },
    site: {
      cephPartStops: (site, share, gone) =>
        `Ceph weiss nichts von Räumen: Etwa ${share} seiner Daten behalten ohne ${site} weniger als zwei Kopien, ihr I/O steht also still${gone ? `, und ${gone} haben gar keine Kopie mehr, bis der Raum zurück ist` : ''}.`,
      label: (letter) => `Raum ${letter} fällt aus`,
      name: (letter) => `Raum ${letter}`,
      down: (site, hosts) => `${site} ist ausgefallen: ${hosts}.`,
      downNoServers: (site) => `${site} ist ausgefallen; darin steht kein Server.`,
      switchesDown: (site, other) =>
        `Alle Switches stehen in Raum ${site}: Die Server in Raum ${other} verlieren das Netz und einander, und der Cluster steht.`,
      allSwitchesDown: (site) =>
        `Auch alle Switches stehen in Raum ${site}: In den anderen Räumen hat nichts mehr ein Netz.`,
      switchDown: (sw, site, other) =>
        `Switch ${sw} steht in Raum ${site} und fällt mit ihm aus: Die übrigen Server laufen nur noch über Switch ${other}, ohne Redundanz.`,
      qdeviceDown: (site) =>
        `Das QDevice steht in Raum ${site} und fällt mit ihm aus: Seine Stimmen fehlen ebenfalls.`,
      backupDown: (site, only) =>
        `Der Backup-Server steht in Raum ${site}: keine Backups und Wiederherstellungen, bis der Raum wieder da ist.${only ? ' Nirgends sonst liegt eine Kopie: Brennt der Raum, sind alle Backups mit ihm weg.' : ''}`,
      metroTakesOver: (other) =>
        `Das Array in Raum ${other} läuft allein weiter: Der Witness gibt ihm grünes Licht, und die Pfade dorthin übernehmen.`,
      metroNoWitness: (other) =>
        `Das Array in Raum ${other} kann einen verlorenen Raum nicht von einer verlorenen Spiegelverbindung unterscheiden: Ohne Witness hält es an (oder läuft nur weiter, wenn es als Gewinner eingestellt ist).`,
      storageLost: (kind, site) =>
        `Das ${kind} steht in Raum ${site}: Alle Gast-Disks sind weg, bis der Raum wieder da ist.`,
      extraLost: (id, site) =>
        `${id} steht in Raum ${site}: Die Gäste mit Disks darauf stehen, bis der Raum wieder da ist.`,
      extraOutOfReach: (id, holds, site) =>
        `${id} steht in Raum ${site}: Was darauf liegt (${holds}), ist nicht erreichbar, bis der Raum wieder da ist.`,
      localExtra: (ids, site) =>
        `Gäste mit Disks auf ${ids} in ${site} stehen, bis der Raum wieder da ist: lokaler Speicher, HA kann sie nicht anderswo starten.`,
      cephRebuilds: (site) =>
        `Ceph legt die Kopien von ${site} im anderen Raum neu an: eine lange Wiederherstellung über die Räume hinweg, und Ceph über zwei Räume braucht ein Stretch-Setup, das StrataProx nicht plant.`,
      zfsNoRoom: (planned, left, other) =>
        `Die Kopien aller Gäste haben in Raum ${other} keinen Platz: ${planned} Daten, ${left} Disks dort. Ein Teil der Gäste hat keine Kopie und bleibt aus, bis der Raum zurück ist.`,
      zfsOtherRoom: (other) =>
        `Die Gäste starten nur aus Kopien in Raum ${other}: Jeder muss auf einen Server dort repliziert werden. Eine Kopie auf einem anderen Server im selben Raum geht mit verloren.`,
      monsLost: (left, total) =>
        `Nur ${left} von ${total} Ceph-Monitoren bleiben: Ceph verliert sein eigenes Quorum, und alle I/O stoppt.`,
    },
    disk: {
      partStops:
        'Bei insgesamt zwei Kopien bleibt den Daten dieser Disk nur eine: Ihr I/O steht still, bis Ceph die Kopien neu angelegt hat.',
      labelOsd: (host) => `Ein OSD auf ${host} fällt aus`,
      labelBoot: (host) => `Eine Boot-Disk auf ${host} fällt aus`,
      labelZfs: (host) => `Eine VM-Disk (ZFS) auf ${host} fällt aus`,
      zfsDown: (host, layout) =>
        `Der ZFS-Pool von ${host} läuft auf den anderen Disks weiter. ${
          layout === 'mirror'
            ? 'Fällt auch die andere Disk desselben Mirrors aus, ist der Pool verloren'
            : layout === 'raidz1'
              ? 'Fällt noch eine Disk aus, ist der Pool verloren'
              : 'Eine weitere Disk darf ausfallen, mit der dritten ist der Pool verloren'
        }: Die Disk bald tauschen.`,
      bootMirror: (host) =>
        `Der Boot-Mirror von ${host} läuft auf einer Disk: bald tauschen, der nächste Ausfall stoppt den Server.`,
      bootSingle: (host) => `${host} hat nur eine Boot-Disk: Der Server fällt mit ihr aus.`,
      osdDown: (host, left, total) =>
        `${host} läuft auf ${left} von ${total} OSDs; die Kopien der Disk fehlen, bis Ceph sie wiederhergestellt hat.`,
      recovers:
        'Ceph erstellt die Kopien auf den anderen Disks neu. Geplante Datenmenge unter Speicher angeben, um den Füllstand zu sehen.',
      fill: (fill) =>
        `Ceph erstellt die Kopien auf den anderen Disks neu, die dann zu ${fill} voll sind (Warnung ab 85 %, Schreibstopp ab 95 %).`,
      recoversHost: (host) =>
        `Mit so vielen Servern wie Kopien können die Kopien nur auf die anderen Disks von ${host} wandern. Geplante Datenmenge angeben, um den Füllstand zu sehen.`,
      fillHost: (host, fill) =>
        `Mit so vielen Servern wie Kopien wandern die Kopien auf die anderen Disks von ${host}, die dann zu ${fill} voll sind (Warnung ab 85 %, Schreibstopp ab 95 %).`,
      noRoom: (host, left, size) =>
        `${host} hat keine weitere OSD: Seine Daten laufen mit ${left} von ${size} Kopien, bis die Disk getauscht ist.`,
    },
    cable: {
      labelBond: (link, host) => `Ein ${link}-Kabel an ${host} fällt aus`,
      labelMesh: (a, b) => `Das Mesh-Kabel ${a}–${b} fällt aus`,
      bondDegraded: (host, link, left, total, together = true) =>
        `${link} von ${host} läuft auf ${left} von ${total} Ports: ${together ? 'weniger Bandbreite, ' : ''}keine weitere Redundanz.`,
      lacp: 'LACP nimmt den Port aus dem Bond; der Verkehr wechselt in Sekunden auf den anderen Port.',
      activeBackup: 'active-backup wechselt auf den anderen Port; sonst ändert sich nichts.',
      changesOver: 'active-backup wechselt auf den anderen Port, und der ist am anderen Switch.',
      alone: (host, from, to) =>
        `War es das Kabel zu Switch ${from}: Von dort führt kein Kabel zu Switch ${to}. ${host} erreicht also nichts mehr, was an Switch ${from} benutzt wird: die anderen Server, ihre VMs und einen Speicher dort.`,
      slowWay: (host, from, line) =>
        `War es das Kabel zu Switch ${from}: ${host} erreicht dann alles an Switch ${from} nur über das Kabel zwischen den Switches, ${line}. Ein Speicher dort wird für seine VMs langsam.`,
      meshRerouted: (a, b) =>
        `${a} und ${b} erreichen sich über einen anderen Server: ein Hop mehr, und dessen Kabel tragen beides.`,
      meshCut: (a, b, pair) =>
        `${a} und ${b} verlieren sich im Mesh (${pair ? 'es gibt keinen anderen Weg' : 'statische Routen und der Broadcast-Bond leiten nicht um'}): Replikation und Live-Migration zwischen ihnen stehen still, bis das Kabel zurück ist. Die Gäste laufen weiter.`,
      meshCutCeph: (a, b, pair) =>
        `${a} und ${b} verlieren sich im Mesh (${pair ? 'es gibt keinen anderen Weg' : 'statische Routen und der Broadcast-Bond leiten nicht um'}): Ceph markiert OSDs als down und I/O hängt, bis das Kabel zurück ist.`,
    },
  },
};
