// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { MeshMode } from '../../../model/schema.ts';
import type { storage as en } from '../../en/rules/storage.ts';
import type { Translation } from '../../types.ts';

/** Decimal comma for pre-formatted English numbers (`15.4 TB` → `15,4 TB`). */
const dec = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2');

const MESH_TITLE: Record<MeshMode, string> = {
  'frr-openfabric': 'Mesh mit FRR OpenFabric',
  'frr-ospf': 'Mesh mit FRR OSPF',
  'routed-simple': 'Mesh mit einfachem Routing',
  'broadcast-bond': 'Mesh mit Broadcast-Bond',
};

export const storage: Translation<typeof en> = {
  // --- Ceph ----------------------------------------------------------------
  'ceph.min-nodes': {
    label: 'Ceph hat genügend Server',
    titleTooFew: (nodes) => `Ceph mit ${nodes} Servern`,
    detailTooFew:
      'Ceph braucht mindestens 3 Server (3 MONs für das Quorum, Pools mit size=3/min_size=2 und Host als Failure Domain). Mit weniger Servern müssen Replikation oder Failure Domain reduziert werden – mit dem Risiko von Datenverlust und blockierter I/O, solange ein Server ausgefallen ist. Für 2 Server stattdessen ZFS-Replikation verwenden.',
    titleThree: 'Ceph mit 3 Servern kann sich nicht selbst heilen',
    detailThree:
      'Drei Server betreiben Pools mit size=3/min_size=2 problemlos, aber nach dem Ausfall eines Servers kann Ceph die dritte Kopie nirgends neu anlegen und bleibt degradiert, bis der Server zurück ist. Ein 4. Server ermöglicht die automatische Wiederherstellung.',
  },
  'ceph.network-speed': {
    label: 'Ceph-Netzwerk ist schnell genug',
    titleSlow: (gbps) => `Ceph über ${gbps} GbE`,
    detailSlow:
      'Jeder Schreibvorgang wird über das Netzwerk auf andere Server repliziert. Unter 10 GbE dauert die Wiederherstellung nach einem Disk- oder Serverausfall Stunden, und die I/O der VMs leidet stark. Proxmox empfiehlt für Ceph mindestens 10 GbE.',
    titleNvme: 'NVMe-OSDs über 10 GbE',
    detailNvme:
      'Ein einzelnes NVMe-Laufwerk kann einen 10-GbE-Link übertreffen, das Netzwerk begrenzt also die Schreibgeschwindigkeit und verlangsamt die Wiederherstellung. Für das Ceph-Netzwerk 25 GbE oder schneller einplanen.',
    titleMinimum: '10 GbE ist das Minimum für Ceph',
    detailMinimum:
      'Ausreichend für HDD- und SATA-SSD-OSDs. Mit NVMe-OSDs wird ein einzelner 10-GbE-Link zum Engpass; 25 GbE oder schneller wird empfohlen.',
  },
  'ceph.dedicated-network': {
    label: 'Ceph-Verkehr ist getrennt',
    title: 'Ceph ohne eigenes Netzwerk',
    detail:
      'Ceph-Replikation und -Wiederherstellung teilen sich die Links mit anderem Verkehr, etwa dem der VMs. Während Ceph wiederherstellt, werden die VMs dann langsam; läuft Corosync auf denselben Links, können sich die Server verlieren. Eigene NICs für Ceph verwenden (optional ein separates Cluster-Netzwerk für die OSD-Replikation).',
  },
  'ceph.replicas': {
    label: 'Ceph hält drei Kopien',
    title: 'Ceph-Pool mit nur 2 Kopien',
    detail:
      'Mit size=2 bleibt nach einem Disk-Ausfall nur eine Kopie. Mit min_size=2 stoppt dann jede I/O auf den betroffenen PGs bis zur Wiederherstellung; min_size=1 hält die VMs zwar am Laufen, riskiert aber dauerhaften Datenverlust, wenn diese letzte Kopie ausfällt oder beschädigt ist. Proxmox empfiehlt size=3/min_size=2.',
  },
  'ceph.capacity': {
    label: 'Ceph hat Platz für die geplanten Daten',
    titleNoFit: (planned) => `${dec(planned)} passen nicht in Ceph`,
    titleFill: (planned, fill) => `${dec(planned)} füllen Ceph zu ${fill}`,
    detailFull: (usable, copies, nearfull, full, recommended) =>
      `Der Cluster fasst mit ${copies} Kopien höchstens ${dec(usable)}. Ab ${nearfull} warnt Ceph (nearfull), bei ${full} blockiert es alle Schreibvorgänge. Weitere OSDs oder grössere Disks hinzufügen; höchstens ${dec(recommended)} einplanen.`,
    titleHeadroom: (planned) => `${dec(planned)} lassen Ceph zu wenig Reserve`,
    detailNodeLoss: (fill, usable, recommended) =>
      `Die Daten passen (${fill} von ${dec(usable)} nutzbar), aber nach einem Serverausfall würden die wiederhergestellten Daten die verbleibenden Server über nearfull bringen. Höchstens ${dec(recommended)} einplanen.`,
    detailOsdLoss: (fill, usable, recommended) =>
      `Die Daten passen (${fill} von ${dec(usable)} nutzbar), aber nach einem Disk-Ausfall würden die anderen Disks dieses Servers über nearfull laufen. Höchstens ${dec(recommended)} einplanen.`,
    detailFillTarget: (fill, usable, recommended) =>
      `Die Daten passen (${fill} von ${dec(usable)} nutzbar), aber es bleibt kein Platz für Wachstum, Snapshots und Umverteilen. Höchstens ${dec(recommended)} einplanen.`,
  },
  'ceph.osd-count': {
    label: 'Ceph hat mehrere OSDs pro Server',
    titleAll: 'Ein OSD pro Server',
    titleSome: (hostnames) => `Ein OSD auf ${hostnames}`,
    detail:
      'Eine einzige ausgefallene Platte kostet dann die Kopie eines ganzen Servers, und Ceph verteilt die Last auf sehr wenige Laufwerke. Mindestens zwei, idealerweise vier oder mehr gleich grosse OSDs pro Server verwenden.',
  },
  'ceph.uneven': {
    label: 'Ceph-Server sind ausgewogen',
    titleStranded: (stranded) => `${dec(stranded)} der Ceph-Brutto-Kapazität sind nicht nutzbar`,
    detailStranded: (copies, hosts) =>
      `Jeder Server hält höchstens eine Kopie jedes Objekts, daher lassen sich die grösseren Server mit ${copies} Kopien nur so weit füllen, wie die kleineren spiegeln können (${dec(hosts)}). Server angleichen oder den kleineren Servern Platten hinzufügen.`,
    costs: (host, tb) =>
      `Ohne die Disks in ${host} liessen sich ${dec(tb)} mehr einplanen: Der Platz bleibt für den Ausfall eines grösseren Servers frei.`,
    titleUneven: 'Ungleiche Ceph-Server',
    detailUneven: (hosts) =>
      `${dec(hosts)}. Ceph gewichtet OSDs nach Grösse, grössere Server erhalten also mehr Daten und mehr I/O. Die Ausfallplanung berücksichtigt bereits den Verlust des grössten Servers.`,
    detailUnevenMixed: (hosts) =>
      `${dec(hosts)}. Ceph gewichtet OSDs nach Grösse, grössere Server erhalten also mehr Daten und mehr I/O, und bei gemischten Disk-Typen geben die langsamsten OSDs das Tempo vor – Device Classes (pveceph pool create … --crush_rule) verwenden, um Pools auf einem Typ zu halten. Die Ausfallplanung berücksichtigt bereits den Verlust des grössten Servers.`,
  },
  'ceph.media': {
    label: 'Ceph-OSD-Medien eignen sich für VM-Disks',
    title: 'HDD-OSDs sind langsam für VM-Disks',
    detail:
      'Rotierende Platten liefern wenige IOPS und lange Wiederherstellungszeiten. DB/WAL jedes OSDs auf eine Enterprise-SSD/NVMe legen oder HDD-Pools nur für Massendaten und Backups verwenden.',
  },
  'ceph.hardware': {
    label: 'Hinweise zur Ceph-Hardware',
    title: 'Ceph braucht direkten Zugriff auf die Disks',
    detail:
      'Einen HBA (oder RAID-Controller im IT-/Passthrough-Modus) verwenden – niemals Hardware-RAID-Volumes als OSDs. Enterprise-SSDs/NVMe mit Power-Loss-Protection bevorzugen und RAM einplanen: etwa 4–8 GiB pro OSD plus MON/MGR.',
  },

  // --- ZFS replication -----------------------------------------------------
  'storage.sites-single-array': {
    label: 'Der Speicher übersteht den Verlust eines Raums',
    title: (kind) => `Ein ${kind} für zwei Räume`,
    detail: (kind, site) =>
      `Das ${kind} steht in einem Raum (in diesem Plan Raum ${site}): Fällt dieser aus, stehen alle Gäste in beiden Räumen. ${kind === 'NAS' ? 'Ein NAS-Paar plant StrataProx nicht: Nimm für zwei Räume ZFS auf den Servern mit Kopien, oder ein gespiegeltes SAN-Paar.' : 'Plane ein gespiegeltes Array-Paar ein, eines pro Raum.'}`,
  },
  'storage.sites-sas': {
    label: 'SAS bleibt in einem Raum',
    title: 'SAS reicht nicht zum zweiten Raum',
    main: 'das SAN',
    detail: (ids, a, b) =>
      `SAS wird direkt von jedem Server zum Array verkabelt, und seine Kabel reichen wenige Meter (Kupfer) oder etwa 100 m (aktiv optisch): ein Rack oder Raum. Die Server in Raum ${b} erreichen ${ids} in Raum ${a} nicht. Für zwei Räume Fibre Channel, iSCSI oder NVMe/TCP nutzen, mit einem gespiegelten Array-Paar.`,
  },
  'storage.sites-ceph': {
    label: 'Ceph bleibt in einem Raum',
    title: 'Ceph über zwei Räume',
    detail:
      'Ceph über zwei Räume braucht ein Stretch-Setup: vier Kopien, zwei pro Raum, und einen Tiebreaker-Monitor in einem dritten Raum. StrataProx plant das nicht: Der Verlust eines Raums kann Ceph hier stoppen, und die Wiederherstellung läuft über die Räume. Lass Ceph in einem Raum. Für zwei Räume braucht die ZFS-Replikation keine weitere Hardware und verliert höchstens einige Minuten an Daten; ein gespiegeltes SAN-Paar verliert keine und kostet mehr.',
  },
  'storage.extra-id': {
    label: 'Jeder Speicher hat einen eigenen Namen',
    title: (ids) => `Speicher-ID vergeben: ${ids}`,
    detail:
      'Proxmox VE lehnt eine bereits vorhandene Speicher-ID ab. Gib jedem Speicher einen Namen, den weder der Installer (local, local-lvm, local-zfs) noch der Backup-Server oder ein anderer Speicher verwendet.',
  },
  'storage.extra-ceph': {
    label: 'Höchstens ein Ceph, auf einem Cluster',
    title: 'Weiterer Ceph-Speicher ist hier nicht möglich',
    detail: {
      oneCeph:
        'Ein Proxmox-Cluster betreibt ein Ceph-Cluster. Nutze statt eines zweiten Ceph-Speichers einen zweiten Pool im selben Ceph (mit eigener Regel, z. B. für SSDs).',
      cephCluster:
        'Ceph verteilt Kopien über mehrere Server; ein einzelner Server kann es nicht betreiben.',
    },
  },
  'storage.extra-local-ha': {
    label: 'HA-Gäste liegen auf gemeinsamem Speicher',
    title: (ids) => `Gäste auf ${ids} sind nicht durch HA geschützt`,
    detail: (zfs) =>
      `Lokaler Speicher bleibt auf seinem Server: Fällt der Server aus, kann HA die Gäste mit Disks darauf nicht auf einem anderen starten. Gäste unter HA auf gemeinsamen Speicher legen und lokalen Speicher für Gäste nutzen, die warten können${zfs ? ', oder den ZFS-Pool mit Replikationsjobs auf die anderen Server replizieren' : ''}.`,
  },
  'storage.shared-storage-link': {
    label: 'Kein Link trägt mehrere Speicher',
    title: (links) => `Mehrere Speicher teilen sich einen Link: ${links}`,
    detail:
      'Ihr Verkehr konkurriert: Ein Backup auf ein NAS oder eine Ceph-Recovery bremst die VM-Disks des anderen Speichers. Jedem Speicher eigene NICs geben oder die Bandbreite von Backups und Migrationen begrenzen.',
  },
  'storage.shared-single-uplink': {
    label: 'Der gemeinsame Speicher selbst hat Ports an beiden Switches',
    title: (ids) => `${ids} hängt an einem Switch`,
    detailFiles:
      'Fällt dieser Switch aus, sind die Dateien darauf nicht erreichbar, bis er wieder da ist: Backups laufen nicht, und ISO-Images fehlen. Die Gäste laufen weiter. Verkable den Speicher mit beiden Switches, wenn dir das wichtig ist (Speicher → „angeschlossen an“: beide wählen).',
    detail:
      'Fällt dieser Switch aus, ist der Speicher abgeschnitten und jede VM-Disk darauf hängt, obwohl die Server weiterlaufen. Verkable den Speicher mit beiden Switches (Speicher → „angeschlossen an“: beide wählen).',
  },
  'storage.metro-witness': {
    label: 'Die gespiegelten Arrays haben einen Witness',
    title: 'Die gespiegelten Arrays haben keinen Witness',
    detail: (witness) =>
      `Fällt die Spiegelverbindung zwischen den Arrays aus, sieht jedes nur noch sich selbst. Ohne ${witness ?? 'einen Witness'} in einem dritten Raum halten je nach Einstellung beide an (der Speicher steht) oder laufen beide weiter (die Daten laufen auseinander). Den Witness einplanen oder vorab festlegen, welches Array anhält.`,
  },
  'storage.metro-paths': {
    label: 'Jedes Array hat zwei Pfade',
    title: 'Ein Pfad zu jedem gespiegelten Array',
    detail:
      'Mit einem Pfad zu jedem Array schickt ein defektes Kabel oder ein ausgefallener Switch-Port den I/O des Servers zum anderen Array, über die Räume hinweg. Zwei Pfade zu jedem Array einplanen, einen über jeden Switch bzw. jede Fabric.',
  },
  'storage.nvme-speed': {
    label: 'NVMe über Ethernet hat die Bandbreite',
    title: (protocol, gbps) => `${protocol} auf ${gbps} GbE`,
    detail:
      'NVMe-Namespaces liefern weit mehr, als ein langsamer Link trägt: Der Link, nicht das Array, bestimmt die Geschwindigkeit, und VMs warten auf den Speicher. 25 GbE oder schneller für den Speicher-Link einplanen, oder iSCSI, wenn er langsamer bleiben muss.',
  },
  'storage.roce-shared-link': {
    label: 'RoCE hat einen eigenen Link',
    title: (links) => `NVMe/RoCE teilt ${links} mit anderem Verkehr`,
    detail:
      'RoCE braucht eine verlustfreie Verkehrsklasse: PFC pausiert die ganze Klasse, wenn das Array ausgelastet ist, und anderer Verkehr darin wartet mit. Dem Speichernetz eigene NICs geben oder die verlustfreie Klasse strikt auf das Speicher-VLAN beschränken.',
  },
  'storage.roce-rdma': {
    label: 'NVMe/RoCE läuft auf RDMA-NICs',
    title: (links) => `NVMe/RoCE auf ${links} braucht RDMA-fähige NICs`,
    detail: (ports) =>
      `RoCE überträgt den NVMe-Verkehr per RDMA; ohne RDMA verbinden sich die Namespaces nie. Nicht als RDMA markiert: ${ports}. Ihre NIC-Zeile als RDMA (RoCE v2) markieren, wenn sie es können, oder NVMe/TCP wählen.`,
  },
  'storage.zfs-replication-standalone': {
    label: 'Replikation hat ein Ziel',
    title: 'Replikation braucht einen zweiten Server',
    detail:
      'Die Speicher-Replikation (pvesr) kopiert ZFS-Volumes zwischen den Servern des Clusters. Auf einem einzelnen Host ist das einfach lokales ZFS – Backups sind die einzige Kopie.',
  },
  'storage.zfs-replication-rpo': {
    label: 'Datenverlustfenster der Replikation verstanden',
    title: 'HA mit ZFS-Replikation kann jüngste Schreibvorgänge verlieren',
    detail:
      'Die Replikation ist asynchron (kürzestes Intervall 1 Minute). Stellt HA einen Gast auf einem anderen Server wieder her, startet er vom zuletzt replizierten Snapshot; Änderungen seitdem gehen verloren. Geeignet, wo ein RPO von einigen Minuten akzeptabel ist.',
  },
  'storage.zfs-replication-scale': {
    label: 'Replikation passt zur Clustergrösse',
    title: (nodes) => `ZFS-Replikation über ${nodes} Server`,
    detail:
      'Jeder Replikationsjob zielt auf bestimmte Server, und jeder Gast muss auf jeden Server repliziert werden, auf den HA ihn verschieben darf. Das wächst schnell und verschwendet Kapazität; für grössere Cluster eignen sich Ceph oder gemeinsamer Speicher besser.',
  },

  // --- Shared storage ------------------------------------------------------
  'ceph.consumer-ssd': {
    label: 'Ceph liegt auf Enterprise-SSDs',
    title: 'Ceph auf Consumer-SSDs',
    detail:
      'Ceph bestätigt einen Schreibvorgang erst, wenn er sicher auf den Disks mehrerer Server ist. SSDs ohne Power-Loss-Protection werden dabei sehr langsam, manchmal langsamer als eine Festplatte, und nutzen sich schnell ab. Enterprise-SSDs mit Power-Loss-Protection verwenden, auch gebrauchte. Geht das nicht, passt ZFS mit Replikation besser zu Consumer-SSDs.',
  },
  'storage.zfs-hdd': {
    label: 'ZFS für die VMs liegt nicht auf Festplatten',
    title: 'VMs mit ZFS auf Festplatten',
    detail:
      'Festplatten schaffen wenige Zugriffe pro Sekunde, und mehrere VMs brauchen viele gleichzeitig. Ein Cache überdeckt das nur zum Teil. Die VMs auf SSDs legen und die Festplatten für grosse Dateien und Backups behalten. Müssen es Festplatten sein, eher Spiegel als RAIDZ verwenden; welche Ergänzungen helfen, steht in der Planung unter Speicher, „ZFS-Cache“.',
  },
  'storage.consumer-zfs': {
    label: 'ZFS für die VMs liegt auf Enterprise-SSDs',
    title: 'VMs mit ZFS auf Consumer-SSDs',
    detail: (cluster) =>
      `ZFS schreibt synchrone Daten zweimal, zuerst in sein Log und dann in den Pool, und eine SSD ohne Power-Loss-Protection muss jeden dieser Schreibvorgänge sofort in den Flash bringen. Das kostet Tempo und nutzt sie ab. Für wenige ruhige Gäste geht das gut: TRIM einschalten, Platz frei lassen${cluster ? ', nicht öfter als nötig replizieren' : ''} und die Abnutzung beobachten. Für Datenbanken und andere Gäste, die viel schreiben, Enterprise-SSDs verwenden, auch gebrauchte.${cluster ? '' : ' Auf einem einzelnen Server nutzt LVM-thin die SSDs weniger ab, hat aber keine Prüfsummen gegen stille Fehler.'} Nicht sync=disabled setzen: Nach einem Absturz fehlen die letzten Sekunden an Daten.`,
  },
  'storage.consumer-boot': {
    label: 'Boot-Disks sind Enterprise-SSDs',
    title: 'Consumer-SSDs als Boot-Disks',
    detail: (mirror) =>
      `Proxmox VE schreibt ständig Logs, Statistiken und die Cluster-Konfiguration. Ohne Gäste darauf hält eine Consumer-SSD das jahrelang aus, ihre Abnutzung gehört aber kontrolliert.${mirror ? ' Beide Disks des Spiegels bekommen dieselben Schreibvorgänge: Zwei verschiedene Modelle sind nicht gleichzeitig am Ende.' : ''}`,
  },
  'storage.zfs-hw-raid': {
    label: 'ZFS für die VMs liegt nicht auf Hardware-RAID',
    title: 'ZFS für die VMs auf Hardware-RAID',
    detail:
      'Die VMs sollen mit ZFS auf den Boot-Disks liegen, aber diese hängen an einem Hardware-RAID-Controller. ZFS braucht direkten Zugriff auf die Disks. Gib den VMs eigene Disks oder richte die Boot-Disks als ZFS-Spiegel (RAID1) ein.',
  },
  'storage.local-ha': {
    label: 'HA erreicht die Disks der Gäste',
    title: 'HA funktioniert nicht mit lokalen Disks',
    detail:
      'Fällt ein Server aus, sind die Disks seiner Gäste mit weg, und HA kann auf einem anderen nichts starten. ZFS mit Replikation oder einen gemeinsamen Speicher wählen oder HA ausschalten.',
  },
  'storage.local-single': {
    label: 'Der Speicher für neue VMs liegt nicht nur auf den Disks eines Servers',
    title: 'Die Disks jedes Gastes liegen nur auf einem Server',
    detail:
      'Fällt ein Server aus, stehen seine Gäste, bis er zurück ist oder sie aus einem Backup kommen. Beim Verschieben eines Gastes werden seine Disks kopiert, das dauert länger. Für eine kleine Umgebung mit guten Backups reicht das; für mehr eignen sich ZFS mit Replikation oder ein gemeinsamer Speicher.',
  },
  'storage.local-zfs-boot': {
    label: 'Die Boot-Disks haben den geplanten Speicher',
    title: 'Kein LVM-thin auf ZFS-Boot-Disks',
    detail:
      'Mit einem ZFS-Spiegel auf den Boot-Disks legt der Installer local-zfs an und kein local-lvm. Wähl stattdessen ZFS, oder gib LVM-thin eigene Disks.',
  },
  'storage.moves-room': {
    label: 'Platz für die VMs, die noch hierher umziehen',
    title: (vms) =>
      vms === 1
        ? 'Die VM, die noch hierher umzieht, hat keinen Platz'
        : `Die ${vms} VMs, die noch hierher umziehen, haben keinen Platz`,
    titleTight: (vms) =>
      `Zu wenig Reserve für ${vms === 1 ? 'die VM, die noch hierher umzieht' : `die ${vms} VMs, die noch hierher umziehen`}`,
    apart: (real, design) =>
      `Die ${real} sagen die Server; die Planung errechnet ${design}. Finde zuerst heraus, was stimmt, wie es unter „Server und Planung“ steht: Mehr Disks in der Planung ändern nichts an dem, was die Server sagen.`,
    detail: (need, own, good, all) =>
      `Ihre Disks sind ${need} gross, die der Gäste, die schon da sind, ${own}. Der Speicher soll höchstens ${good} halten und hat ${all}. Disks, die nicht voll sind, brauchen weniger, können sich aber füllen. Setz mehr Disks ein, lass einige VMs weg, oder gib ihnen kleinere Disks.`,
  },
  'storage.guest-data': {
    label: 'Die geplante Datenmenge folgt den VMs',
    title: (need, planned) => `Die VMs bringen ${need} mit, die Planung rechnet mit ${planned}`,
    titleNone: (need) => `Die VMs bringen ${need} mit, und es ist keine Datenmenge eingetragen`,
    detail:
      'Platz, Backups, die Dauer einer Wiederherstellung und die Dokumente rechnen mit „Zu speichernde Daten“. Übernimm dort die Disks der Gäste, mit Reserve für das Wachstum.',
  },
  'storage.capacity': {
    label: 'Der Speicher hat Platz für die geplanten Daten',
    titleNoFit: (planned) => `${dec(planned)} passen nicht auf den Speicher`,
    titleHeadroom: (planned) => `${dec(planned)} lassen auf dem Speicher zu wenig Reserve`,
    detailNoFit: (usable, recommended, replicated) =>
      `Er fasst höchstens ${dec(usable)}${replicated ? ' mit einem Replikat pro VM' : ''}. Mehr oder grössere Disks einplanen, oder weniger Daten: höchstens ${dec(recommended)}.`,
    detailHeadroom: (usable, recommended, replicated) =>
      `Die Daten passen (${dec(usable)} nutzbar${replicated ? ' mit einem Replikat pro VM' : ''}), aber es bleibt zu wenig Platz für Wachstum und Snapshots. Höchstens ${dec(recommended)} einplanen.`,
  },
  'storage.multipath': {
    label: 'SAN hat mehrere Pfade',
    title: 'Nur ein Pfad zum SAN',
    detail:
      'Der Ausfall eines einzigen Kabels, HBAs, Switches oder Controller-Ports lässt alle LUNs verschwinden und friert alle Gäste ein. Mindestens zwei unabhängige Pfade mit multipath-tools konfigurieren.',
  },
  'storage.san-one-network': {
    label: 'Jeder Pfad zu einem SAN hat ein eigenes Netz',
    title: (ids) => `${ids}: beide Pfade über ein Netz`,
    detail:
      'Multipath soll auch einen Fehler im Netz überstehen. Proxmox empfiehlt für zwei Pfade zwei Ports, zwei Netze und zwei Switches, damit eine Adresse, ein Kabel oder ein Switch nur einen davon mitnimmt. Mit einer Adresse auf jeder Seite hat iSCSI nur einen Pfad, was auch immer unter „Pfade“ steht.',
  },
  'storage.paths-one-bond': {
    label: 'Die zwei Pfade zu einem SAN haben eigene Ports',
    title: (ids) => `${ids}: beide Pfade über einen Bond`,
    detail: (others) =>
      `${others ? `${others} nutzt dieselben Ports und hat keinen zweiten Pfad, darum bleiben die zwei Ports ein Bond, und beide Netze des SAN laufen darüber.` : 'Beide Netze des SAN laufen über dieselben Ports.'} Ein Kabel oder ein Switch darf weiterhin ausfallen, aber Multipath hat nur einen Weg zur Auswahl. Für zwei echte Pfade gib den Servern zwei Ports mehr, oder nutze ein Netz.`,
  },
  'storage.shared-lvm': {
    label: 'Einschränkungen von Shared LVM',
    title: 'Thick-LVM auf gemeinsamen LUNs verwenden',
    detailPve9:
      'Eine gemeinsame (Thick-)LVM-Volume-Group auf dem Multipath-Gerät anlegen – LVM-thin ist nicht clustersicher. PVE 9 bietet Snapshots auf Shared LVM als Technology Preview (Volume Chains); bei älteren Installationen gibt es auf diesem Speicher keine VM-Snapshots.',
    detailPve8:
      'Eine gemeinsame (Thick-)LVM-Volume-Group auf dem Multipath-Gerät anlegen – LVM-thin ist nicht clustersicher. Shared LVM unterstützt unter PVE 8 keine VM-Snapshots.',
  },
  'spof.nas': {
    label: 'Der Speicher hängt nicht an einem einzigen Gerät',
    titleOther: (ids) => `${ids}: Fällt es aus, steht alles darauf`,
    detailOther: (ids) =>
      `HA schützt vor Serverausfällen, aber die Gast-Disks auf ${ids} liegen auf einem einzigen externen System. Sicherstellen, dass es redundante Controller, Stromversorgung und Netzwerkpfade hat – sonst stehen bei seinem Ausfall alle Gäste darauf still.`,
    titleNas: 'Alles hängt an einem einzigen NAS',
    titleSan: 'Alles hängt an einem einzigen SAN',
    detail:
      'HA schützt vor Serverausfällen, aber jede Gast-Disk liegt auf einem einzigen externen System. Sicherstellen, dass es redundante Controller, Stromversorgung und Netzwerkpfade hat – sonst legt sein Ausfall den ganzen Cluster still.',
  },

  // --- Boot disk -----------------------------------------------------------
  'spof.boot-disk': {
    label: 'Boot-Disk ist gespiegelt',
    title: 'Einzelne Boot-Disk',
    detailCluster:
      'Eine ausgefallene OS-Disk legt den Server lahm und erfordert Neuinstallation und erneuten Cluster-Beitritt. Ein ZFS-RAID1-Mirror (im Installer auswählbar) verhindert das für den Preis einer zweiten kleinen SSD.',
    detailStandalone:
      'Eine ausgefallene OS-Disk legt den einzigen Host und alle Gäste darauf lahm. Einen ZFS-RAID1-Mirror verwenden (im Installer auswählbar).',
  },

  // --- Full mesh -----------------------------------------------------------
  'mesh.port-count': {
    label: 'Genügend Ports für das Mesh',
    title: 'Nicht genügend NICs für ein Full Mesh',
    detail: (meshPorts, total, planned, host) =>
      `Jeder Server braucht ${meshPorts} Ports für das Mesh plus mindestens einen für Management-, VM- und Corosync-Verkehr – insgesamt ${total}, ${host ? `${host} hat` : 'geplant sind'} aber nur ${planned}.`,
  },
  'mesh.unlike-ports': {
    label: 'Beide Enden eines Mesh-Kabels passen',
    title: 'Ein Kabel des Mesh passt nicht an beiden Enden',
    detail: (cables) =>
      `Die Server sind direkt verbunden, darum brauchen beide Ports eines Kabels denselben Anschluss. Das geht nicht: ${cables}. Gib diesen Servern Ports derselben Art, oder verbinde den Speicher über Switches.`,
  },
  'mesh.node-count': {
    label: 'Grösse des Mesh',
    title: (nodes) => `Full Mesh mit ${nodes} Servern`,
    detail: (cables, ports) =>
      `Ein Full Mesh braucht ${cables} direkte Kabel und ${ports} Ports pro Server. Es ist für 3 bis 5 Server dokumentiert; jeder weitere braucht ein Kabel zu jedem anderen. Bei mehr Servern Storage-Switches verwenden.`,
  },
  'mesh.routing-mode': {
    label: 'Mesh übersteht einen Kabelausfall',
    title: (mode) => MESH_TITLE[mode],
    detailRouted:
      'Mit statischen Routen trennt ein defektes Kabel die beiden Server voneinander; der Verkehr wird nicht über den dritten Server umgeleitet. FRR (OpenFabric oder OSPF) leitet automatisch um.',
    detailBroadcast:
      'Ein Broadcast-Bond sendet jedes Paket über alle Mesh-Ports und halbiert so die nutzbare Bandbreite. FRR (OpenFabric oder OSPF) nutzt jeden Link Punkt-zu-Punkt und leitet bei Ausfällen um.',
  },

  'mesh.corosync': {
    label: 'Betriebshinweise zum Mesh',
    title: 'Speicher direkt per Kabel: Ein weiterer Server braucht mehr Kabel',
    detail:
      'Kommt später ein Server dazu, braucht jeder einen Port mehr, oder der Speicher zieht auf Switches um. Corosync darf nicht nur über diese Kabel laufen, höchstens zusätzlich zu einem Netz über die Switches.',
  },
};
