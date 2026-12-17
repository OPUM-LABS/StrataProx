import { DOCS, type Rule } from './types.ts';

export const clusterRules: Rule[] = [
  {
    id: 'quorum.ha-single-node',
    category: 'quorum',
    label: 'HA has a cluster to run on',
    step: 'cluster',
    field: 'cluster.deployment',
    docs: DOCS.ha,
    overridable: false,
    evaluate: ({ config, d }) =>
      config.cluster.haRequired && !d.isCluster
        ? {
            severity: 'critical',
            title: 'HA requires a cluster',
            detail:
              'High Availability restarts guests on other nodes. A standalone host has no other node and no quorum, so ha-manager cannot do anything. Plan at least 3 nodes (or 2 + QDevice), or disable HA.',
            inputs: { ha: true, deployment: 'standalone' },
          }
        : null,
  },
  {
    id: 'quorum.two-node-no-qdevice',
    category: 'quorum',
    label: '2-node cluster has a tie-breaker',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.cluster,
    evaluate: ({ config, d }) =>
      d.isCluster && d.nodeCount === 2 && !d.hasQDevice
        ? {
            severity: config.cluster.haRequired ? 'critical' : 'warning',
            title: '2-node cluster without QDevice',
            detail: config.cluster.haRequired
              ? 'Two votes need both nodes for quorum: if either node fails, the survivor loses quorum, /etc/pve becomes read-only and HA cannot fail anything over. Add a QDevice (corosync-qnetd on an external host).'
              : 'If either node fails, the other loses quorum: /etc/pve becomes read-only and guests cannot be started until you run `pvecm expected 1` by hand. A QDevice avoids this.',
            inputs: { nodes: 2, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.even-no-qdevice',
    category: 'quorum',
    label: 'Even node count has a tie-breaker',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.cluster,
    evaluate: ({ config, d }) =>
      d.isCluster && d.nodeCount >= 4 && d.isEvenNodeCount && !d.hasQDevice
        ? {
            severity: config.cluster.haRequired ? 'warning' : 'info',
            title: `Even node count (${d.nodeCount}) without QDevice`,
            detail: `A 50/50 split (e.g. a failed inter-switch link with ${d.nodeCount / 2} nodes on each side) leaves both halves without quorum, stopping HA cluster-wide. A QDevice or an odd number of nodes provides a tie-breaker.`,
            inputs: { nodes: d.nodeCount, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.qdevice-odd',
    category: 'quorum',
    label: 'QDevice used only where it helps',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.cluster,
    evaluate: ({ d }) =>
      d.hasQDevice && !d.isEvenNodeCount
        ? {
            severity: 'warning',
            title: 'QDevice on an odd-sized cluster',
            detail:
              'Proxmox does not recommend a QDevice for odd node counts: the cluster already has a clear majority, and the QDevice then holds (N−1) votes, making it a single point of failure for quorum. Remove it, or add/remove a node.',
            inputs: { nodes: d.nodeCount, qdevice: true },
          }
        : null,
  },
  {
    id: 'quorum.qdevice-placement',
    category: 'quorum',
    label: 'QDevice placement',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.cluster,
    evaluate: ({ d }) =>
      d.hasQDevice && d.isEvenNodeCount
        ? {
            severity: 'info',
            title: 'Place the QDevice outside the cluster',
            detail:
              'Run corosync-qnetd on a host that does not depend on the cluster (not a VM inside it), ideally on separate power and network paths. It needs only TCP port 5403 to all nodes, no low latency.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'quorum.large-cluster',
    category: 'quorum',
    label: 'Cluster size within comfortable Corosync limits',
    step: 'cluster',
    field: 'cluster.nodeCount',
    docs: DOCS.cluster,
    evaluate: ({ d }) =>
      d.nodeCount > 16
        ? {
            severity: 'warning',
            title: `Large cluster (${d.nodeCount} nodes)`,
            detail:
              'Corosync traffic and membership changes grow with every node. Beyond ~16 nodes use dedicated, redundant Corosync links on their own switches and consider splitting into several clusters.',
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },
];
