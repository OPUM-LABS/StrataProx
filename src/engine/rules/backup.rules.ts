import { DOCS, type Rule } from './types.ts';

export const backupRules: Rule[] = [
  {
    id: 'backup.none',
    category: 'backup',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.backupJobs,
    evaluate: ({ config, t }) =>
      config.backup.solution === 'none'
        ? {
            severity: 'critical',
            title: t.backup['backup.none'].title,
            detail: t.backup['backup.none'].detail,
            inputs: { solution: 'none' },
          }
        : null,
  },
  {
    id: 'backup.pbs-in-cluster',
    category: 'backup',
    step: 'backup',
    field: 'backup.pbsPlacement',
    docs: DOCS.pbsOnPve,
    evaluate: ({ config, d, t }) =>
      d.usesPbs && config.backup.pbsPlacement === 'vm'
        ? {
            severity: 'warning',
            title: t.backup['backup.pbs-in-cluster'].title,
            detail: t.backup['backup.pbs-in-cluster'].detail,
            inputs: { placement: 'vm', offsite: config.backup.offsiteCopy },
          }
        : null,
  },
  {
    id: 'backup.no-offsite',
    category: 'backup',
    step: 'backup',
    field: 'backup.offsiteCopy',
    docs: DOCS.pbsSync,
    evaluate: ({ config, d, t }) => {
      if (!d.hasBackup || config.backup.offsiteCopy) return null;
      if (d.usesPbs && !d.usesVeeam && config.backup.pbsPlacement === 'remote') return null;
      return {
        severity: 'warning',
        title: t.backup['backup.no-offsite'].title,
        detail: t.backup['backup.no-offsite'].detail,
        inputs: { offsite: false, solution: config.backup.solution },
      };
    },
  },
  {
    id: 'backup.veeam',
    category: 'backup',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.veeam,
    evaluate: ({ d, t }) =>
      d.usesVeeam
        ? {
            severity: 'info',
            title: t.backup['backup.veeam'].title,
            detail: t.backup['backup.veeam'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.no-subscription',
    category: 'operations',
    step: 'backup',
    field: 'backup.repository',
    docs: DOCS.noSubscription,
    evaluate: ({ config, d, t }) =>
      config.backup.repository === 'no-subscription' && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'info',
            title: t.backup['operations.no-subscription'].title,
            detail: t.backup['operations.no-subscription'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.gpu-ha',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthroughClusters,
    evaluate: ({ config, d, t }) =>
      config.backup.features.gpuPassthrough && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'warning',
            title: t.backup['operations.gpu-ha'].title,
            detail: t.backup['operations.gpu-ha'].detail,
            inputs: { gpu: true, ha: true },
          }
        : null,
  },
  {
    id: 'operations.gpu-iommu',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthroughRequirements,
    evaluate: ({ config, t }) =>
      config.backup.features.gpuPassthrough
        ? {
            severity: 'info',
            title: t.backup['operations.gpu-iommu'].title,
            detail: t.backup['operations.gpu-iommu'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.nested-virt',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.nestedVirt',
    docs: DOCS.nested,
    evaluate: ({ config, d, t }) =>
      config.backup.features.nestedVirt && d.isCluster
        ? {
            severity: 'info',
            title: t.backup['operations.nested-virt'].title,
            detail: t.backup['operations.nested-virt'].detail,
            inputs: {},
          }
        : null,
  },
];
