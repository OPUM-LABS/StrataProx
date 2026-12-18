import {
  computeSizing,
  formatGb,
  formatRatio,
  formatShare,
  RAM_TIGHT,
  VCPU_HIGH,
  VCPU_NOTE,
} from '../computeSizing.ts';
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
  {
    id: 'compute.ram-fit',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    docs: DOCS.qmMemory,
    evaluate: ({ config, t }) => {
      const s = computeSizing(config);
      if (s.ramUse === null || s.ramUse <= RAM_TIGHT) return null;
      const r = t.cluster['compute.ram-fit'];
      const planned = config.cluster.compute.plannedRamGb;
      return {
        severity: s.ramUse > 1 ? 'critical' : 'warning',
        title:
          s.ramUse > 1
            ? r.titleNoFit(formatGb(planned), formatGb(s.guestRamGb))
            : r.titleTight(formatShare(s.ramUse)),
        detail: r.detail(formatGb(s.reservedGb)),
        inputs: {
          planned,
          ram: config.cluster.compute.ramPerNodeGb,
          nodes: s.nodes,
          reserved: s.reservedGb,
        },
      };
    },
  },
  {
    id: 'compute.ha-headroom',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    docs: DOCS.haRequirements,
    evaluate: ({ config, t }) => {
      const s = computeSizing(config);
      // Only when the load fits at all (compute.ram-fit reports that case).
      if (!s.ha || s.ramUse === null || s.ramUse > 1) return null;
      const after = s.ramUseAfterFailure;
      if (after === null || after <= RAM_TIGHT) return null;
      const r = t.cluster['compute.ha-headroom'];
      return {
        severity: after > 1 ? 'critical' : 'warning',
        title: after > 1 ? r.titleNoFit(formatShare(after)) : r.titleTight(formatShare(after)),
        detail: after > 1 ? r.detailNoFit : r.detailTight,
        inputs: {
          planned: config.cluster.compute.plannedRamGb,
          ram: config.cluster.compute.ramPerNodeGb,
          nodes: s.nodes,
          reserved: s.reservedGb,
        },
      };
    },
  },
  {
    id: 'compute.vcpu-ratio',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedVcpu',
    docs: DOCS.qmCpu,
    evaluate: ({ config, t }) => {
      const s = computeSizing(config);
      const ratio = s.ha ? s.vcpuRatioAfterFailure : s.vcpuRatio;
      if (ratio === null || ratio <= VCPU_NOTE) return null;
      const r = t.cluster['compute.vcpu-ratio'];
      return {
        severity: ratio > VCPU_HIGH ? 'warning' : 'info',
        title: r.title(formatRatio(ratio)),
        detail: r.detail(s.ha),
        inputs: {
          vcpu: config.cluster.compute.plannedVcpu,
          cores: config.cluster.compute.coresPerNode,
          nodes: s.nodes,
          ha: s.ha,
        },
      };
    },
  },
];
