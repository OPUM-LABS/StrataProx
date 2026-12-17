import type { backup as en } from '../../en/rules/backup.ts';
import type { Translation } from '../../types.ts';

export const backup: Translation<typeof en> = {
  'backup.none': {
    label: 'Backups sind geplant',
    title: 'Kein Backup geplant',
    detail:
      'HA, RAID, Ceph-Replikation und Snapshots schützen vor Hardwareausfällen – nicht vor Löschen, Datenkorruption, Ransomware oder dem Verlust des ganzen Clusters. Proxmox Backup Server oder ein anderes Backup-Ziel einplanen.',
  },
  'backup.pbs-in-cluster': {
    label: 'Backup-Server unabhängig vom Cluster',
    title: 'PBS läuft im Cluster, den er sichert',
    detail:
      'Gehen der Cluster oder sein Speicher verloren, sind die Backups ebenfalls weg – genau dann, wenn sie gebraucht werden. PBS auf separater Hardware betreiben oder seinen Datastore zumindest auf einen entfernten PBS synchronisieren.',
  },
  'backup.no-offsite': {
    label: 'Externe Kopie (3-2-1)',
    title: 'Keine externe Backup-Kopie',
    detail:
      'Alle Backups liegen am selben Ort wie der Cluster. Feuer, Diebstahl oder Ransomware können beides zerstören. Der 3-2-1-Regel folgen: einen PBS-Sync-Job zu einem entfernten PBS (oder einen Veeam-Backup-Copy-Job) an einem anderen Standort einrichten.',
  },
  'backup.veeam': {
    label: 'Hinweise zur Veeam-Integration',
    title: 'Veeam benötigt sein Plug-in und Worker',
    detail:
      'Veeam Backup & Replication 12.2 oder neuer mit dem Proxmox-VE-Plug-in. Es stellt kleine Worker-VMs im Cluster bereit, die die Gast-Disks lesen; diesen Netzwerkzugriff auf das Veeam-Repository geben.',
  },
  'operations.no-subscription': {
    label: 'Repository für den Produktivbetrieb geeignet',
    title: 'No-Subscription-Repository auf einem HA-Cluster',
    detail:
      'Updates aus pve-no-subscription sind weniger gründlich getestet als die des Enterprise-Repositorys, und es gibt keinen Herstellersupport. Für produktive HA-Cluster wird eine Subscription empfohlen.',
  },
  'operations.gpu-ha': {
    label: 'Passthrough-Gäste und HA',
    title: 'Gäste mit GPU-Passthrough lassen sich nicht live migrieren',
    detail:
      'Eine VM, die an ein physisches PCIe-Gerät gebunden ist, kann nicht live migriert werden. HA kann sie nur auf einem anderen Knoten mit gleichwertigem Gerät neu starten – auf jedem infrage kommenden Knoten PCI-Ressourcenzuordnungen (Resource Mappings) definieren.',
  },
  'operations.gpu-iommu': {
    label: 'Voraussetzungen für Passthrough',
    title: 'Passthrough benötigt IOMMU und vfio',
    detail:
      'VT-d / AMD-Vi im BIOS aktivieren, IOMMU-Gruppen prüfen (`pvesh get /nodes/<node>/hardware/pci --pci-class-blacklist ""`), die vfio-Module laden und Host-Treiber von der GPU fernhalten.',
  },
  'operations.nested-virt': {
    label: 'Verschachtelte Virtualisierung und Migration',
    title: 'Verschachtelte Virtualisierung erfordert CPU-Typ host',
    detail:
      'Verschachtelte Gäste benötigen den CPU-Typ `host`, der die exakte Host-CPU durchreicht. Live-Migration funktioniert dann nur zwischen Knoten mit identischen CPUs.',
  },
};
