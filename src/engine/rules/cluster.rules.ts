import { DOCS, type Rule } from './types.ts';

export const clusterRules: Rule[] = [
  {
    id: 'quorum.ha-single-node',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.deployment',
    docs: DOCS.haRequirements,
    overridable: false,
    evaluate: ({ config, d, t }) =>
      config.cluster.haRequired && !d.isCluster
        ? {
            severity: 'critical',
            title: t.cluster['quorum.ha-single-node'].title,
            detail: t.cluster['quorum.ha-single-node'].detail,
            inputs: { ha: true, deployment: 'standalone' },
          }
        : null,
  },
  {
    id: 'quorum.two-node-no-qdevice',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdevice,
    evaluate: ({ config, d, t }) =>
      d.isCluster && d.nodeCount === 2 && !d.hasQDevice
        ? {
            severity: config.cluster.haRequired ? 'critical' : 'warning',
            title: t.cluster['quorum.two-node-no-qdevice'].title,
            detail: config.cluster.haRequired
              ? t.cluster['quorum.two-node-no-qdevice'].detailHa
              : t.cluster['quorum.two-node-no-qdevice'].detailNoHa,
            inputs: { nodes: 2, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.even-no-qdevice',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdevice,
    evaluate: ({ config, d, t }) =>
      d.isCluster && d.nodeCount >= 4 && d.isEvenNodeCount && !d.hasQDevice
        ? {
            severity: config.cluster.haRequired ? 'warning' : 'info',
            title: t.cluster['quorum.even-no-qdevice'].title(d.nodeCount),
            detail: t.cluster['quorum.even-no-qdevice'].detail(d.nodeCount / 2),
            inputs: { nodes: d.nodeCount, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.qdevice-odd',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdeviceSupported,
    evaluate: ({ d, t }) =>
      d.hasQDevice && !d.isEvenNodeCount
        ? {
            severity: 'warning',
            title: t.cluster['quorum.qdevice-odd'].title,
            detail: t.cluster['quorum.qdevice-odd'].detail,
            inputs: { nodes: d.nodeCount, qdevice: true },
          }
        : null,
  },
  {
    id: 'quorum.qdevice-placement',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdeviceSetup,
    evaluate: ({ d, t }) =>
      d.hasQDevice && d.isEvenNodeCount
        ? {
            severity: 'info',
            title: t.cluster['quorum.qdevice-placement'].title,
            detail: t.cluster['quorum.qdevice-placement'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'quorum.large-cluster',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.nodeCount',
    docs: DOCS.clusterNetwork,
    evaluate: ({ d, t }) =>
      d.nodeCount > 16
        ? {
            severity: 'warning',
            title: t.cluster['quorum.large-cluster'].title(d.nodeCount),
            detail: t.cluster['quorum.large-cluster'].detail,
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },
];
