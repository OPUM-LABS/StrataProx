/**
 * Texts of the rules in src/engine/rules/cluster.rules.ts, keyed by rule id.
 * `label` is the neutral name shown under "passed checks"; the rest is the finding.
 * Backticks mark inline code (rendered by InlineCode) and must be kept in translations.
 */
export const cluster = {
  'quorum.site-loss': {
    label: 'The cluster survives losing a site',
    titleBoth: 'Losing either site stops the cluster',
    detailBothNoQdevice:
      'With the servers split evenly, neither site holds a majority alone: losing a site, or only the link between the sites, stops the whole cluster. Add a QDevice at a third site, reachable from both sites on its own path.',
    detailBoth:
      'Neither site keeps a majority of the votes on its own, even with the QDevice. Move servers so that the sites are even and the QDevice at a third site decides.',
    detailOneOdd: (letter: string) =>
      `Site ${letter} holds the majority of the votes: the other site survives only the loss of the smaller one. Add a QDevice at a third site, reachable from both sites on its own path: with an odd number of servers it holds one vote less than there are servers and keeps either site quorate.`,
    titleOne: (letter: string) => `Losing site ${letter} stops the cluster`,
    detailOne: (letter: string) =>
      `Site ${letter} holds the majority of the votes: the other site survives only the loss of the smaller one. To survive either site, split the servers evenly and add a QDevice at a third site.`,
  },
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
  'quorum.qdevice-single-uplink': {
    label: 'QDevice on both switches',
    title: 'The QDevice hangs on one switch',
    detail:
      'If that switch fails, the cluster loses the tie-break vote exactly when it may need it. Give the QDevice host a second NIC on the other switch (Cluster → QDevice on both switches).',
  },
  'quorum.large-cluster': {
    label: 'Cluster size within comfortable Corosync limits',
    title: (nodes: number) => `Large cluster (${nodes} nodes)`,
    detail:
      'Corosync traffic and membership changes grow with every node. Beyond ~16 nodes use dedicated, redundant Corosync links on their own switches and consider splitting into several clusters.',
  },
  'compute.ram-fit': {
    label: 'Planned guest RAM fits the servers',
    titleNoFit: (planned: string, available: string) =>
      `${planned} of guest RAM does not fit (${available} available)`,
    titleTight: (use: string) => `Guest RAM is ${use} full`,
    detail: (reserved: string) =>
      `Each server keeps about ${reserved} for Proxmox VE, the ZFS cache and Ceph; the rest is for guests. Plan more RAM or fewer guests. Ballooning and KSM only reclaim memory that guests do not actually use.`,
  },
  'compute.ha-headroom': {
    label: 'Guests fit with one server down',
    titleNoFit: (use: string) => `With one server down, guests need ${use} of the remaining RAM`,
    detailNoFit:
      'HA restarts the failed server’s guests on the others. Without enough free RAM some of them cannot start. Add RAM or a server, or plan fewer guests.',
    titleTight: (use: string) => `Little RAM left with one server down (${use})`,
    detailTight:
      'After a failure the guests still fit, but with almost no room for peaks or growth. Plan about 10 % headroom.',
  },
  'compute.vcpu-ratio': {
    label: 'vCPUs per physical core are moderate',
    title: (ratio: string) => `${ratio} vCPUs per physical core`,
    detail: (afterFailure: boolean) =>
      `${afterFailure ? 'With one server down, each' : 'Each'} physical core carries this many vCPUs. Up to about 4 : 1 is common for mixed workloads; CPU-heavy guests need less. Check the guests’ real CPU use.`,
  },
};
