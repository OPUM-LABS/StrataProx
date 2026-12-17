import { DOCS, type Rule } from './types.ts';

export const backupRules: Rule[] = [
  {
    id: 'backup.none',
    category: 'backup',
    label: 'Backups are planned',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.backup,
    evaluate: ({ config }) =>
      config.backup.solution === 'none'
        ? {
            severity: 'critical',
            title: 'No backup planned',
            detail:
              'HA, RAID, Ceph replication and snapshots protect against hardware failure — not against deletion, corruption, ransomware or a lost cluster. Plan Proxmox Backup Server or another backup target.',
            inputs: { solution: 'none' },
          }
        : null,
  },
  {
    id: 'backup.pbs-in-cluster',
    category: 'backup',
    label: 'Backup server independent of the cluster',
    step: 'backup',
    field: 'backup.pbsPlacement',
    docs: DOCS.pbs,
    evaluate: ({ config, d }) =>
      d.usesPbs && config.backup.pbsPlacement === 'vm'
        ? {
            severity: 'warning',
            title: 'PBS runs inside the cluster it backs up',
            detail:
              'If the cluster or its storage is lost, the backups go with it, exactly when you need them. Run PBS on separate hardware, or at least sync its datastore to a remote PBS.',
            inputs: { placement: 'vm', offsite: config.backup.offsiteCopy },
          }
        : null,
  },
  {
    id: 'backup.no-offsite',
    category: 'backup',
    label: 'Offsite copy (3-2-1)',
    step: 'backup',
    field: 'backup.offsiteCopy',
    docs: DOCS.pbs,
    evaluate: ({ config, d }) => {
      if (!d.hasBackup || config.backup.offsiteCopy) return null;
      if (d.usesPbs && !d.usesVeeam && config.backup.pbsPlacement === 'remote') return null;
      return {
        severity: 'warning',
        title: 'No offsite backup copy',
        detail:
          'All backups are in the same place as the cluster. Fire, theft or ransomware can destroy both. Follow 3-2-1: add a PBS sync job to a remote PBS (or a Veeam backup copy job) at another site.',
        inputs: { offsite: false, solution: config.backup.solution },
      };
    },
  },
  {
    id: 'backup.veeam',
    category: 'backup',
    label: 'Veeam integration notes',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.backup,
    evaluate: ({ d }) =>
      d.usesVeeam
        ? {
            severity: 'info',
            title: 'Veeam needs its plug-in and workers',
            detail:
              'Veeam Backup & Replication 12.2 or later with the Proxmox VE plug-in. It deploys small worker VMs on the cluster that read guest disks; give them network access to the Veeam repository.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.no-subscription',
    category: 'operations',
    label: 'Repository suits production',
    step: 'backup',
    field: 'backup.repository',
    docs: DOCS.repos,
    evaluate: ({ config, d }) =>
      config.backup.repository === 'no-subscription' && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'info',
            title: 'No-subscription repository on an HA cluster',
            detail:
              'Updates from pve-no-subscription are tested less thoroughly than the enterprise repository, and there is no vendor support. For production HA clusters a subscription is recommended.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.gpu-ha',
    category: 'operations',
    label: 'Passthrough guests and HA',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthrough,
    evaluate: ({ config, d }) =>
      config.backup.features.gpuPassthrough && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'warning',
            title: 'GPU passthrough guests cannot live-migrate',
            detail:
              'A VM bound to a physical PCIe device cannot be live-migrated. HA can only restart it on another node that has an equivalent device — define PCI resource mappings on every candidate node.',
            inputs: { gpu: true, ha: true },
          }
        : null,
  },
  {
    id: 'operations.gpu-iommu',
    category: 'operations',
    label: 'Passthrough prerequisites',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthrough,
    evaluate: ({ config }) =>
      config.backup.features.gpuPassthrough
        ? {
            severity: 'info',
            title: 'Passthrough needs IOMMU and vfio',
            detail:
              'Enable VT-d / AMD-Vi in the BIOS, verify IOMMU groups (`pvesh get /nodes/<node>/hardware/pci --pci-class-blacklist ""`), load the vfio modules and keep host drivers off the GPU.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.nested-virt',
    category: 'operations',
    label: 'Nested virtualization and migration',
    step: 'backup',
    field: 'backup.features.nestedVirt',
    docs: DOCS.nested,
    evaluate: ({ config, d }) =>
      config.backup.features.nestedVirt && d.isCluster
        ? {
            severity: 'info',
            title: 'Nested virtualization requires CPU type host',
            detail:
              'Nested guests need CPU type `host`, which exposes the exact host CPU. Live migration then only works between nodes with identical CPUs.',
            inputs: {},
          }
        : null,
  },
];
