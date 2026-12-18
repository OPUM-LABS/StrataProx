import type { checklist as en } from '../../en/engine/checklist.ts';
import type { Translation } from '../../types.ts';
import type { ProjectConfig } from '../../../model/schema.ts';

type BootDisk = ProjectConfig['storage']['bootDisk'];

const BOOT_TARGET: Record<BootDisk, string> = {
  'zfs-mirror': 'Options → ZFS (RAID1) über beide Boot-Disks',
  single: 'einzelne Disk (ext4 oder ZFS RAID0)',
  'hw-raid': 'das RAID-1-Volume des Boot-Kits, mit ext4 oder xfs (kein ZFS auf Hardware-RAID)',
};

const disks = (k: number) => `${k} ${k === 1 ? 'Disk' : 'Disks'}`;

export const checklist: Translation<typeof en> = {
  phases: {
    prep: 'Vorbereitung & Hardware',
    install: 'Installation von Proxmox VE',
    repos: 'Repositories & Updates',
    network: 'Netzwerkkonfiguration',
    cluster: 'Cluster-Bildung',
    storage: 'Speicher',
    ha: 'Hochverfügbarkeit',
    backup: 'Backup',
    features: 'Optionale Funktionen',
    validate: 'Validierung & Übergabe',
  },

  // ---------------------------------------------------------------- prep
  'prep.firmware': {
    title: 'BIOS/UEFI-, BMC- und NIC/HBA-Firmware aktualisieren',
    detail:
      'Alle Knoten vor der Installation auf denselben, aktuellen Firmware-Stand bringen. Das BMC/IPMI für den Out-of-Band-Zugriff in einem separaten Management-Netz einrichten.',
  },
  'prep.virtualization': {
    title: (iommu: boolean) =>
      `CPU-Virtualisierung (VT-x/AMD-V)${iommu ? ' und IOMMU (VT-d/AMD-Vi)' : ''} im BIOS aktivieren`,
    detail:
      'Für KVM erforderlich. Bei Latenzproblemen unnötige Energiespar-C-States deaktivieren und auf allen Knoten identische CPU-Einstellungen verwenden.',
  },
  'prep.hba': {
    title: 'Disk-Controller in den HBA-/IT-Modus versetzen',
    detail: (ceph: boolean) =>
      `${ceph ? 'Ceph' : 'ZFS'} braucht direkten Zugriff auf die Disks — keine Hardware-RAID-Volumes. Enterprise-SSDs/NVMe mit Power-Loss-Protection bevorzugen${ceph ? ' (für OSDs)' : ''}.`,
  },
  'prep.switches': {
    title: 'Switch-Ports konfigurieren',
    vlanTrunks: 'VLAN-Trunks mit den VLANs aus dem Port- und VLAN-Plan',
    lacp: 'LACP-Port-Channels (802.3ad) für jeden Bond',
    mlag: 'MLAG/MC-LAG oder Stacking über beide Switches',
    jumbo: 'MTU 9000 (Jumbo Frames) auf allen Storage-Ports',
    portDescriptions: 'Port-Beschreibungen mit Knoten- und NIC-Namen',
    detail: (items: string[]) => `Vorbereiten: ${items.join('; ')}.`,
    cablingNote:
      'Jeden Server gleich verkabeln, damit jeder Bond und ein Corosync-Ring den Ausfall eines Switches überstehen. Eine Zeile pro Kabel (auch als CSV-Datei):',
    cablingNoteSingle: 'Eine Zeile pro Kabel (auch als CSV-Datei):',
    ports: {
      columns: [
        'Server',
        'Port',
        'Link',
        'LAG',
        'Geschwindigkeit',
        'untagged',
        'tagged',
        'MTU',
        'Beschreibung',
      ],
      heading: (name, total, speeds) =>
        `${name}: ${total} Port${total === 1 ? '' : 's'} (${speeds})`,
      switchName: (letter, single) => (single ? 'Switch' : `Switch ${letter}`),
      native: 'nativ',
    },
    csvHeader: [
      'Switch',
      'Server',
      'Port',
      'Link',
      'LAG',
      'Geschwindigkeit',
      'VLAN untagged',
      'VLANs tagged',
      'MTU',
      'Beschreibung',
    ],
    listingTitle: 'Port-Plan',
  },
  'prep.mesh-cabling': {
    title: 'Full Mesh verkabeln',
    detail: 'Die Mesh-Ports direkt verbinden (DAC/Glasfaser), ohne Switch dazwischen:',
    cable: (n: number, a: string, b: string) => `# Kabel ${n}: ${a}  ⇄  ${b}`,
  },
  'prep.dns-ntp': {
    title: 'IPs reservieren, DNS-Einträge anlegen, NTP bereitstellen',
    detail: (nodes: string, domain: string, ceph: boolean) =>
      `A/PTR-Einträge für ${nodes} in ${domain} anlegen und sicherstellen, dass eine NTP-Quelle erreichbar ist — Corosync${ceph ? ' und Ceph brauchen' : ' braucht'} eine genaue Uhrzeit.`,
  },
  'prep.qdevice-host': {
    title: 'QDevice-Host vorbereiten',
    detail:
      'Ein kleiner Debian-basierter Rechner außerhalb des Clusters (keine VM darauf), von allen Knoten über TCP 5403 erreichbar, mit vorübergehend erlaubtem SSH-Root-Login für die Einrichtung.',
  },

  // ---------------------------------------------------------------- install
  'install.iso': {
    title: (version: number) => `ISO von Proxmox VE ${version} herunterladen und prüfen`,
    detail:
      'Das ISO von proxmox.com laden, die SHA256-Prüfsumme prüfen und es auf einen USB-Stick schreiben (z. B. mit `dd` oder Etcher — bei Rufus nicht im ISO-Modus).',
  },
  'install.nodes': {
    title: (nodes: string) => `Proxmox VE auf ${nodes} installieren`,
    detail: (bootDisk) =>
      `Zieldisk: ${BOOT_TARGET[bootDisk]}. FQDN und Management-IP des jeweiligen Knotens verwenden; der Installer legt eine einfache vmbr0 an, die später durch die generierte Netzwerkkonfiguration ersetzt wird.`,
  },

  // ---------------------------------------------------------------- repos
  'repos.configure': {
    titleNoSub: 'Auf das No-Subscription-Repository umstellen',
    titleSub: 'Subscription aktivieren (Enterprise-Repository)',
    detailNoSub:
      'Das Enterprise-Repository deaktivieren und pve-no-subscription aktivieren (GUI: Knoten → Updates → Repositories). Auf jedem Knoten wiederholen.',
    detailSub:
      'Den Subscription-Key auf jedem Knoten hochladen (GUI: Knoten → Subscription); das Enterprise-Repository ist standardmäßig aktiv.',
    subComment: '# auf jedem Knoten, jeweils eigener Key',
    disableEnterprise: '# Enterprise-Repo deaktivieren: "Enabled: no" ergänzen in',
  },
  'repos.upgrade': {
    title: 'Alle Updates installieren und neu starten',
    detail:
      'full-upgrade verwenden (nie nur `apt upgrade`), damit sich Abhängigkeiten korrekt ändern. In den neuen Kernel neu starten.',
  },
  'repos.time': {
    title: 'Zeitsynchronisation prüfen',
    detail:
      'Proxmox VE verwendet chrony. Alle Knoten sollten eine synchronisierte Quelle mit kleinem Offset anzeigen.',
  },

  // ---------------------------------------------------------------- network
  'network.pinning': {
    ownNames: (nodes: string[]) =>
      ` ${nodes.join(', ')} ${nodes.length === 1 ? 'verwendet eigene Namen (siehe Konfiguration des Knotens).' : 'verwenden eigene Namen (siehe Konfiguration der Knoten).'}`,
    macComment: '# permanente MAC, zum Beschriften der Ports',
    verifyTitle: 'NIC-Namen prüfen',
    verifyDetail: (names: string) =>
      `Die generierte Konfiguration verwendet die eingegebenen Interface-Namen (${names}). Prüfen, dass jeder Knoten genau diese Namen hat und jedes Interface wie geplant verkabelt ist.`,
    remainingTitle: 'Restliche NIC-Namen zuordnen',
    remainingDetail: (names: string) =>
      `Einige NICs haben noch keinen Namen. Die Ports identifizieren und ${names} in der generierten Konfiguration ersetzen (oder die Namen im Schritt Netzwerk eingeben).`,
    pinTitle: 'NIC-Namen festlegen (Pinning)',
    mapTitle: 'NIC-Namen zuordnen',
    pinDetail:
      'Stabile Interface-Namen festlegen, damit sie zur generierten Konfiguration passen (nic0 … nicN, von der langsamsten zur schnellsten sortiert — Zuordnung vor dem Neustart prüfen). Alternativ die echten Namen im Schritt Netzwerk eingeben.',
    mapDetail:
      'Jeden Port identifizieren (`ip -br link`, `ethtool <if>`) und nic0 … nicN in der generierten Konfiguration durch die echten Namen ersetzen — oder diese im Schritt Netzwerk eingeben.',
    pinComment: '# /etc/systemd/network/*.link prüfen, dann neu starten',
  },
  'network.deploy': {
    title: '/etc/network/interfaces auf jedem Knoten einspielen',
    detail:
      'Jeder Knoten bekommt seine eigene, generierte Datei. Über die Konsole oder das BMC anwenden, nicht über eine SSH-Sitzung auf dem Interface, das gerade geändert wird.',
    pasteComment: '# generierte Datei einfügen',
  },
  'network.hosts': {
    title: 'Alle Knoten in /etc/hosts eintragen',
    detail:
      'Den generierten /etc/hosts-Block auf jeden Knoten kopieren, damit Namen auch bei ausgefallenem DNS aufgelöst werden.',
  },
  'network.bonds': {
    title: 'Bonds prüfen',
    detail: (lacp: boolean) =>
      `Jedes Mitglied sollte aktiv sein${lacp ? ' und die LACP-Partner müssen ausgehandelt sein (gleiche Aggregator-ID)' : ''}.`,
  },
  'network.mtu': {
    title: 'Jumbo Frames durchgängig testen',
    detail:
      'Scheitert ein großer Ping, während kleine Pings funktionieren, gibt es irgendwo auf dem Pfad eine abweichende MTU.',
    peerPlaceholder: '<Storage-IP des Gegenübers>',
  },
  'network.mesh': {
    titleFabric: 'Mesh als SDN-Fabric anlegen',
    titleFrr: 'FRR für das Mesh installieren und konfigurieren',
    detailFabric:
      'Rechenzentrum → SDN → Fabrics: die Fabric und alle Knoten mit den im Plan aufgeführten Einstellungen anlegen, dann Anwenden. Prüfen, dass jeder Knoten die Router-IPs der anderen erreicht.',
    detailFrr:
      'FRR installieren, den Routing-Daemon aktivieren, die frr.conf jedes Knotens einspielen und FRR neu starten.',
    frrComment: '# Daemon in /etc/frr/daemons aktivieren, frr.conf einspielen',
    fabricFile: 'SDN-Fabric-Einstellungen',
  },

  // ---------------------------------------------------------------- cluster
  'cluster.create': {
    title: (host: string) => `Cluster auf ${host} erstellen`,
    detail:
      'Erstellen, bevor auf den beitretenden Knoten Gäste existieren — ein Knoten mit Gästen kann nicht beitreten.',
  },
  'cluster.join': {
    title: 'Restliche Knoten hinzufügen',
    detail:
      'Auf jedem beitretenden Knoten ausführen, einen nach dem anderen; jeweils warten, bis der Beitritt abgeschlossen ist.',
    onNode: (host: string) => `# auf ${host}`,
  },
  'cluster.verify': {
    title: 'Quorum und Corosync-Links prüfen',
    detail: (nodes: number, qdevice: boolean) =>
      `Erwartet: ${nodes} Knoten${qdevice ? ' (+ QDevice nach dem nächsten Schritt)' : ''}, "Quorate: Yes" und jeder knet-Link verbunden.`,
  },
  'cluster.qdevice': {
    title: 'QDevice hinzufügen',
    detail:
      'corosync-qnetd auf dem Witness und corosync-qdevice auf jedem Knoten installieren, dann das Setup einmal von einem beliebigen Knoten ausführen. Die QDevice-Anleitung enthält die vollständige Anleitung inkl. SSH, Firewall und Ausfalltests.',
    onWitness: '# auf dem Witness-Host',
    onEveryNode: '# auf jedem Cluster-Knoten',
    onceOnOneNode: '# einmal, auf einem Knoten',
    statusComment: '# Qdevice aufgeführt, erwartete Stimmen +1',
  },
  'cluster.migration-net': {
    title: 'Migrationsnetz festlegen',
    detail: (replication: boolean) =>
      `Rechenzentrum → Optionen → Migrationseinstellungen oder in /etc/pve/datacenter.cfg.${replication ? ' Die Speicher-Replikation nutzt dieses Netz ebenfalls.' : ''}`,
  },

  // ---------------------------------------------------------------- storage
  'storage.ceph-install': {
    title: 'Ceph auf allen Knoten installieren',
    detail:
      'Oder den GUI-Assistenten verwenden (Knoten → Ceph). Denselben Repository-Typ wie für Proxmox VE verwenden.',
    onEveryNode: '# auf jedem Knoten',
  },
  'storage.ceph-init': {
    title: 'Ceph initialisieren, Monitore und Manager anlegen',
    detail: (threeMonitors: boolean) =>
      `init einmal ausführen. ${threeMonitors ? 'Drei Monitore (auf drei verschiedenen Knoten)' : 'Einen Monitor auf jedem Knoten'} und mindestens zwei Manager anlegen.`,
    monComment: (hosts: string) => `# auf ${hosts}`,
    mgrComment: '# auf mindestens zwei Knoten',
  },
  'storage.ceph-osd': {
    title: 'OSDs und den VM-Pool anlegen',
    detailUniform: (osds: number, replicas: number) =>
      `${osds} ${osds === 1 ? 'OSD' : 'OSDs'} pro Knoten, eines pro Daten-Disk, auf jedem Knoten dasselbe Layout. Pool size=${replicas}/min_size=2 mit der Failure-Domain "host"; die Placement Groups verwaltet der PG-Autoscaler.`,
    detailMixed: (hosts: string, replicas: number) =>
      `Ein OSD pro Daten-Disk: ${hosts}. Pool size=${replicas}/min_size=2 mit der Failure-Domain "host"; die Placement Groups verwaltet der PG-Autoscaler.`,
    zapComment: '# nur, falls die Disk bereits benutzt wurde',
    repeatComment: (osds: number) => `#   für jede der ${disks(osds)} auf jedem Knoten wiederholen`,
    hostComment: (host: string, osds: number, layout: string) =>
      `#   ${host}: ${disks(osds)} (${layout})`,
    healthComment: '# HEALTH_OK erwartet',
    dfComment: '# Brutto- und nutzbare Kapazität prüfen',
  },
  'storage.zfs-pools': {
    title: 'Identische ZFS-Pools auf jedem Knoten anlegen',
    detail: (cluster: boolean) =>
      `Knoten → Disks → ZFS → Erstellen (Mirror oder RAIDZ nach Bedarf). Pool- und Speichername müssen auf allen Knoten identisch sein${cluster ? ', damit die Replikation funktioniert' : ''}; den Speicher einmal auf Rechenzentrumsebene hinzufügen.`,
  },
  'storage.zfs-replication': {
    title: 'Replikationsjobs anlegen',
    detail:
      'Jeden Gast auf jeden Knoten replizieren, auf den HA ihn verschieben kann. Den Zeitplan nach dem akzeptablen Datenverlust-Fenster wählen (minimal jede Minute).',
  },
  'storage.iscsi': {
    title: 'iSCSI-Targets verbinden',
    detail: 'Auf jedem Knoten über jeden Speicherpfad am Target anmelden.',
  },
  'storage.fc': {
    title: 'FC-Fabric zonen und die LUNs bereitstellen',
    detail:
      'Die HBA-WWPNs jedes Knotens auf beiden Fabrics zum Array zonen und die LUNs allen Knoten zuordnen.',
    wwpnComment: '# WWPNs für das Zoning',
  },
  'storage.multipath': {
    title: 'Multipath konfigurieren',
    detail: (paths: number) =>
      `multipath-tools installieren, die WWIDs der LUNs hinzufügen und ${paths} aktive Pfade pro LUN prüfen.`,
    wwidComment: '# WWID',
  },
  'storage.shared-lvm': {
    title: 'Shared LVM auf dem Multipath-Device anlegen',
    detail:
      'Nur auf EINEM Knoten, dann den Speicher als shared hinzufügen. Thick LVM — kein LVM-thin.',
  },
  'storage.nas': {
    title: (protocol: string) => `${protocol}-Speicher hinzufügen`,
    detail:
      'Einmal auf Rechenzentrumsebene hinzufügen; er wird automatisch auf jedem Knoten eingebunden.',
  },

  // ---------------------------------------------------------------- ha
  'ha.policy': {
    title: 'HA-Shutdown-Policy festlegen',
    detail:
      'Mit "migrate" werden HA-Gäste live migriert, wenn ein Knoten zur Wartung heruntergefahren oder neu gestartet wird.',
  },
  'ha.resources': {
    titleRules: 'HA-Ressourcen und Knoten-Affinitätsregeln hinzufügen',
    titleGroups: 'HA-Gruppen und Ressourcen hinzufügen',
    detailRules:
      'Proxmox VE 9 ersetzt HA-Gruppen durch HA-Regeln: Knoten-/Ressourcen-Affinität unter Rechenzentrum → HA → Affinitätsregeln festlegen, dann Gäste als HA-Ressourcen hinzufügen.',
    detailGroups:
      'HA-Gruppen für Knotenpräferenzen anlegen, dann Gäste als HA-Ressourcen hinzufügen.',
  },

  // ---------------------------------------------------------------- backup
  'backup.pbs-install': {
    placement: { vm: 'VM', remote: 'Remote-Standort', dedicated: 'dedizierter Host' },
    title: (placement: string) => `Proxmox Backup Server installieren (${placement})`,
    detail:
      'Vom PBS-ISO installieren, die Repositories wie bei PVE einrichten und einen Datastore auf schnellem, möglichst SSD-basiertem Speicher anlegen.',
  },
  'backup.pbs-connect': {
    title: 'PBS zum Cluster hinzufügen und Backup-Jobs anlegen',
    detail:
      'Einen eigenen PBS-Benutzer bzw. API-Token mit der Rolle DatastoreBackup verwenden. Clientseitige Verschlüsselung erwägen — den Schlüssel sicher außerhalb des Clusters aufbewahren.',
    jobComment:
      '# Rechenzentrum → Backup → Hinzufügen: Zeitplan, Modus "Snapshot", alle/ausgewählte Gäste',
  },
  'backup.pbs-maintenance': {
    title: 'Prune-, Garbage-Collection- und Verify-Jobs auf dem PBS einrichten',
    detail:
      'Aufbewahrung über Prune-Jobs, regelmäßige GC zum Freigeben von Platz und periodische Verify-Jobs gegen Bit Rot.',
  },
  'backup.offsite': {
    title: 'Offsite-Kopie einrichten',
    detailPbs:
      'Auf dem Offsite-PBS den primären PBS als Remote hinzufügen und einen Sync-Job (Pull) anlegen.',
    detailVeeam: 'Einen Veeam-Backup-Copy-Job zum Offsite-Repository anlegen.',
  },
  'backup.veeam': {
    title: 'Veeam Backup & Replication anbinden',
    detail:
      'Das Proxmox-VE-Plug-in auf dem Veeam-Server installieren (B&R 12.2+), den Cluster hinzufügen, auf jedem Knoten eine Worker-VM bereitstellen und Backup-Jobs anlegen.',
  },

  // ---------------------------------------------------------------- features
  'features.iommu': {
    title: 'IOMMU und vfio für PCIe-Passthrough aktivieren',
    detail:
      'Ab Kernel 6.8 ist Intel-IOMMU standardmäßig aktiv; ältere Systeme brauchen intel_iommu=on. Prüfen, dass die GPU in einer eigenen IOMMU-Gruppe liegt, dann ein PCI-Resource-Mapping anlegen (Rechenzentrum → Ressourcen-Mappings), damit die Zuordnung HA und Migration berücksichtigt.',
  },
  'features.nested': {
    title: 'Nested Virtualization aktivieren',
    detail:
      'Meist bereits aktiv. Gästen mit verschachteltem Hypervisor den CPU-Typ "host" zuweisen.',
    checkComment: '# bzw. kvm_amd — Y/1 erwartet',
  },
  'features.sdn': {
    title: 'SDN-Zonen und VNets anlegen',
    detail: (zone: string, zoneId: string, vnets: number) =>
      `Die ${zone}-Zone „${zoneId}“ und ${vnets === 1 ? 'ihr VNet' : `ihre ${vnets} VNets`} anlegen (vollständige Befehle unten oder in der GUI unter Rechenzentrum → SDN), dann Anwenden. Gäste an die VNets anbinden statt an vmbr0 mit VLAN-Tag.`,
  },

  // ---------------------------------------------------------------- validate
  'validate.failover': {
    expect: 'Erwartet:',
    on: (host) => `# auf ${host}`,
    onConsole: (host) => `# auf ${host}, über die BMC-Konsole (Management ist ausgefallen)`,
    switch: {
      title: (letter) => `Failover-Test: Switch ${letter} fällt aus`,
      action: (letter) =>
        `In einem Wartungsfenster Switch ${letter} ausschalten (oder alle seine Server-Kabel ziehen).`,
      recover: (letter, rings) =>
        `Switch ${letter} wieder einschalten und prüfen, dass jeder Bond wieder auf allen Ports läuft${rings ? ' und beide Corosync-Links verbunden sind' : ''}.`,
    },
    server: {
      title: (host) => `Failover-Test: ${host} fällt aus`,
      action: (host) =>
        `${host} über sein BMC hart ausschalten (kein sauberes Herunterfahren) und von einem anderen Server aus beobachten.`,
      recover: (host, ceph) =>
        `${host} wieder einschalten; er muss dem Cluster wieder beitreten${ceph ? ' und `ceph -s` muss wieder HEALTH_OK zeigen' : ''}. Notieren, wie lange HA gebraucht hat.`,
    },
    osd: {
      title: (host) => `Failover-Test: Eine OSD auf ${host} fällt aus`,
      action: (host) =>
        `Auf ${host} eine OSD aus \`ceph osd tree\` wählen, stoppen und als out markieren, als wäre ihre Disk ausgefallen.`,
      recover:
        'Danach `ceph osd in <ID>` und `systemctl start ceph-osd@<ID>`, dann auf HEALTH_OK warten.',
    },
    bootDisk: {
      title: (host) => `Failover-Test: Eine Boot-Disk auf ${host} fällt aus`,
      action: (host) =>
        `Auf ${host} eine Disk des Boot-Mirrors offline nehmen (oder ziehen, wenn sie Hot-Swap ist).`,
      actionRaid: (host) =>
        `Auf ${host} eine Disk des Boot-RAIDs ziehen (Hot-Swap) und den Status des Controllers im BMC beobachten.`,
      recover: 'Danach `zpool online rpool <DISK>` und warten, bis das Resilvering fertig ist.',
      recoverRaid:
        'Die Disk wieder einsetzen und warten, bis der Controller den Mirror neu aufgebaut hat.',
    },
    bond: {
      title: (link, host) => `Failover-Test: Ein ${link}-Kabel an ${host} fällt aus`,
      action: (link, host) =>
        `Ein Kabel von ${link} an ${host} ziehen, während ein Gast darauf weiter nach außen pingt.`,
      recover: (link) =>
        `Wieder einstecken; beide Ports von ${link} müssen wieder \`MII Status: up\` zeigen.`,
    },
    mesh: {
      title: (a, b) => `Failover-Test: Das Mesh-Kabel ${a}–${b} fällt aus`,
      action: (a, b, port) => `Das Mesh-Kabel zwischen ${a} und ${b} ziehen (${port} an ${a}).`,
      recover: 'Wieder einstecken; die direkte Route muss in Sekunden zurück sein.',
    },
  },
  'validate.restore': {
    title: 'Wiederherstellung testen',
    detail:
      'Eine VM (und eine Datei per File-Level-Restore) wiederherstellen, um zu belegen, dass die Backups brauchbar sind. Die benötigte Zeit dokumentieren.',
  },
  'validate.document': {
    title: 'Dokumentation exportieren und ablegen',
    detail:
      'Diesen Plan als Markdown/PDF exportieren, akzeptierte Risiken beilegen und Zugangsdaten, Subscription-Keys und Verschlüsselungsschlüssel im Passwort-Tresor ablegen.',
  },

  perServer: {
    installDetail: (bootDisk) =>
      `Zieldisk: ${BOOT_TARGET[bootDisk]}. FQDN und Management-IP dieses Servers verwenden (unten); der Installer legt eine einfache vmbr0 an, die später durch die generierte Netzwerkkonfiguration ersetzt wird.`,
    reposNoSub:
      'Das Enterprise-Repository deaktivieren und pve-no-subscription aktivieren (GUI: Knoten → Updates → Repositories).',
    reposSub:
      'Den Subscription-Key dieses Servers hochladen (GUI: Knoten → Subscription); das Enterprise-Repository ist standardmäßig aktiv.',
    subComment: '# eigener Key dieses Servers',
    time: 'Proxmox VE verwendet chrony. Dieser Server sollte eine synchronisierte Quelle mit kleinem Offset anzeigen.',
    deployTitle: '/etc/network/interfaces einspielen',
    deployDetail:
      'Die eigene Datei dieses Servers steht unten. Über die Konsole oder das BMC anwenden, nicht über eine SSH-Sitzung auf dem Interface, das gerade geändert wird.',
    hostsDetail:
      'Den Block unten auf diesem Server eintragen, damit Namen auch bei ausgefallenem DNS aufgelöst werden.',
    frrDetail:
      'FRR installieren, den Routing-Daemon aktivieren, die frr.conf dieses Servers (unten) einspielen und FRR neu starten.',
  },
};
