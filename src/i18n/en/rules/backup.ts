/** Texts of the rules in src/engine/rules/backup.rules.ts, keyed by rule id (see cluster.ts). */
export const backup = {
  'backup.none': {
    label: 'Backups are planned',
    title: 'No backup planned',
    detail:
      'HA, RAID, Ceph replication and snapshots protect against hardware failure — not against deletion, corruption, ransomware or a lost cluster. Plan Proxmox Backup Server or another backup target.',
  },
  'backup.pbs-in-cluster': {
    label: 'Backup server independent of the cluster',
    title: 'PBS runs inside the cluster it backs up',
    detail:
      'If the cluster or its storage is lost, the backups go with it, exactly when you need them. Run PBS on separate hardware, or at least sync its datastore to a remote PBS.',
  },
  'backup.no-offsite': {
    label: 'Offsite copy (3-2-1)',
    title: 'No offsite backup copy',
    detail:
      'All backups are in the same place as the cluster. Fire, theft or ransomware can destroy both. Follow 3-2-1: add a PBS sync job to a remote PBS (or a Veeam backup copy job) at another site.',
  },
  'backup.veeam': {
    label: 'Veeam integration notes',
    title: 'Veeam needs its plug-in and workers',
    detail:
      'Veeam Backup & Replication 12.2 or later with the Proxmox VE plug-in. It deploys small worker VMs on the cluster that read guest disks; give them network access to the Veeam repository.',
  },
  'operations.no-subscription': {
    label: 'Repository suits production',
    title: 'No-subscription repository on an HA cluster',
    detail:
      'Updates from pve-no-subscription are tested less thoroughly than the enterprise repository, and there is no vendor support. For production HA clusters a subscription is recommended.',
  },
  'operations.gpu-ha': {
    label: 'Passthrough guests and HA',
    title: 'GPU passthrough guests cannot live-migrate',
    detail:
      'A VM bound to a physical PCIe device cannot be live-migrated. HA can only restart it on another node that has an equivalent device — define PCI resource mappings on every candidate node.',
  },
  'operations.gpu-iommu': {
    label: 'Passthrough prerequisites',
    title: 'Passthrough needs IOMMU and vfio',
    detail:
      'Enable VT-d / AMD-Vi in the BIOS, verify IOMMU groups (`pvesh get /nodes/<node>/hardware/pci --pci-class-blacklist ""`), load the vfio modules and keep host drivers off the GPU.',
  },
  'operations.nested-virt': {
    label: 'Nested virtualization and migration',
    title: 'Nested virtualization requires CPU type host',
    detail:
      'Nested guests need CPU type `host`, which exposes the exact host CPU. Live migration then only works between nodes with identical CPUs.',
  },
};
