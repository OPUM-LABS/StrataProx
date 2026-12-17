/**
 * Texts of the rules in src/engine/rules/cluster.rules.ts, keyed by rule id.
 * `label` is the neutral name shown under "passed checks"; the rest is the finding.
 * Backticks mark inline code (rendered by InlineCode) and must be kept in translations.
 */
export const cluster = {
  'quorum.ha-single-node': {
    label: 'HA has a cluster to run on',
    title: 'HA requires a cluster',
    detail:
      'High Availability restarts guests on other nodes. A standalone host has no other node and no quorum, so ha-manager cannot do anything. Plan at least 3 nodes (or 2 + QDevice), or disable HA.',
  },
  'quorum.two-node-no-qdevice': {
    label: '2-node cluster has a tie-breaker',
    title: '2-node cluster without QDevice',
    detailHa:
      'Two votes need both nodes for quorum: if either node fails, the survivor loses quorum, /etc/pve becomes read-only and HA cannot fail anything over. Add a QDevice (corosync-qnetd on an external host).',
    detailNoHa:
      'If either node fails, the other loses quorum: /etc/pve becomes read-only and guests cannot be started until you run `pvecm expected 1` by hand. A QDevice avoids this.',
  },
  'quorum.even-no-qdevice': {
    label: 'Even node count has a tie-breaker',
    title: (nodes: number) => `Even node count (${nodes}) without QDevice`,
    detail: (half: number) =>
      `A 50/50 split (e.g. a failed inter-switch link with ${half} nodes on each side) leaves both halves without quorum, stopping HA cluster-wide. A QDevice or an odd number of nodes provides a tie-breaker.`,
  },
  'quorum.qdevice-odd': {
    label: 'QDevice used only where it helps',
    title: 'QDevice on an odd-sized cluster',
    detail:
      'Proxmox does not recommend a QDevice for odd node counts: the cluster already has a clear majority, and the QDevice then holds (N−1) votes, making it a single point of failure for quorum. Remove it, or add/remove a node.',
  },
  'quorum.qdevice-placement': {
    label: 'QDevice placement',
    title: 'Place the QDevice outside the cluster',
    detail:
      'Run corosync-qnetd on a host that does not depend on the cluster (not a VM inside it), ideally on separate power and network paths. It needs only TCP port 5403 to all nodes, no low latency.',
  },
  'quorum.large-cluster': {
    label: 'Cluster size within comfortable Corosync limits',
    title: (nodes: number) => `Large cluster (${nodes} nodes)`,
    detail:
      'Corosync traffic and membership changes grow with every node. Beyond ~16 nodes use dedicated, redundant Corosync links on their own switches and consider splitting into several clusters.',
  },
};
