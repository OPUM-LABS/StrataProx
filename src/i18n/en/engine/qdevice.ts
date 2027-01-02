// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts produced by src/engine/qdeviceGuide.ts. */
export const qdevice = {
  /** Shown as the place where a command runs ("On `witness`:"). */
  witnessHost: 'witness',
  verdict: {
    notApplicable:
      'A single server has no quorum to protect — this guide applies to clusters only.',
    discouraged: (nodes: number) =>
      `With ${nodes} servers the cluster already has a clear majority. A QDevice would get ${nodes - 1} votes (LMS algorithm) and become a single point of failure — the Proxmox docs advise against it.`,
    required: (ha: boolean) =>
      `A 2-server cluster loses quorum as soon as one server is down: /etc/pve turns read-only, guests cannot be started${ha ? ' and HA cannot fail anything over' : ''}. A QDevice adds the third vote.`,
    stretched: (nodes: number) =>
      `With ${nodes} servers in two rooms, the larger room holds the majority alone: losing it stops the cluster. A QDevice in a third room holds ${nodes - 1} votes (LMS algorithm) and keeps the other room quorate. The setup needs --force for an odd count, and the witness must be reachable from both rooms on its own path.`,
    recommended: (nodes: number) =>
      `With ${nodes} servers a split into two equal halves leaves neither side quorate. A QDevice breaks the tie (ffsplit algorithm, 1 vote).`,
  },
  how: {
    title: 'How it works',
    daemon:
      'The QDevice is not a cluster member: it runs no guests and stores no data. Each server runs the corosync-qdevice daemon, which talks to corosync-qnetd on the external witness over TCP port 5403 and adds its vote to the cluster.',
    votes: (nodes: number, total: number, quorum: number, twoNode: boolean) =>
      `With ${nodes} servers + QDevice there are ${total} votes and ${quorum} are needed for quorum.${twoNode ? ' The cluster stays quorate when either one server or the witness fails — but not when one server and the witness fail at the same time.' : ''}`,
    latency:
      'The witness only needs a reliable network path to the servers; unlike Corosync itself it tolerates higher latency, so it can live in another room or site.',
  },
  witness: {
    title: 'Choose the witness host',
    intro: 'Any small, always-on Debian-based machine that is independent from the cluster:',
    pbs: 'Your Proxmox Backup Server host — a common and supported choice, it is already always-on.',
    pi: 'A Raspberry Pi or small mini-PC running Debian.',
    vm: 'A VM on a NAS or another hypervisor — never a VM on this cluster itself, it would go down with it.',
    power: 'Ideally on separate power and a different switch than at least one of the servers.',
    missingIp:
      'Enter the QDevice’s address in the design (Networking → Addresses) to fill it into the commands below.',
  },
  witnessInstall: {
    title: 'Prepare the witness',
    intro:
      'Install the qnetd server and allow TCP 5403 from the servers. The setup command logs in as root via SSH once to exchange certificates; afterwards only port 5403 is used, so you can disable root SSH again.',
    sshComment: (host: string) => `# give ${host} root SSH access to the witness (key-based)`,
    sshCheckComment: '# must succeed without a password prompt',
    firewall: (ips: string) => `Firewall on the witness: allow TCP 5403 from ${ips}.`,
  },
  nodesInstall: {
    title: 'Install the client on every server',
    intro:
      'The corosync-qdevice package must be installed on all servers of the cluster before the setup.',
  },
  setup: {
    title: 'Connect the QDevice',
    intro:
      'Run the setup once, from any one server, while all servers are online and the cluster is quorate. It creates the TLS certificates, distributes them and starts corosync-qdevice on every server.',
  },
  verify: {
    title: 'Verify',
    intro: 'The QDevice now appears as an extra vote. Check on any server and on the witness:',
    expectedComment: '# expected (excerpt):',
    membershipComment: '#   Membership: each server shows "A,V,NMW" in the Qdevice column,',
    qdeviceLineComment: (votes: number) => `#   plus a line "0x00000000  ${votes}  Qdevice"`,
    qnetdToolComment: '# lists the cluster and all servers',
  },
  ha: {
    titleTwoNode: 'HA with two servers',
    title: 'Configure HA',
    intro:
      'HA needs storage that is available on the surviving server and a working fence mechanism. Proxmox fences with a watchdog (softdog by default): a server with active HA guests that loses quorum resets itself after about a minute, so the other side can safely take over.',
    replication:
      'ZFS replication: replicate every HA guest to the other server (Guest → Replication). On failover the guest starts from the last replica — changes since then are lost, so choose a short schedule (e.g. */5).',
    cephTwoNode:
      'Ceph with two servers cannot keep 3 replicas or 3 monitors — use ZFS replication or shared storage for a 2-server cluster.',
    shared:
      'Shared storage: the guest disks are reachable from all servers, failover loses no data.',
    resourcesPve9:
      'Add the guests as HA resources (Datacenter → HA → Resources); server preferences are set with HA rules (node affinity).',
    resources:
      'Add the guests as HA resources (Datacenter → HA → Resources), optionally with an HA group for server preferences.',
    shutdownPolicy:
      'Set "ha: shutdown_policy=migrate" so planned reboots move HA guests away first.',
    watchdog:
      'Optional: use the BMC hardware watchdog instead of softdog — WATCHDOG_MODULE=ipmi_watchdog in /etc/default/pve-ha-manager, then reboot.',
  },
  test: {
    title: 'Test failure scenarios',
    intro: 'Test each case once before going into production, and note how long recovery took:',
    witnessDown: (remaining: number, total: number) =>
      `Witness down (stop corosync-qnetd): the cluster stays quorate with ${remaining} of ${total} votes.`,
    nodeDown: (other: string, first: string, ha: boolean) =>
      `${other} hard-off (via BMC): ${first} stays quorate with the witness${ha ? `; after the fencing delay (~2–3 min) HA guests start on ${first}` : ''}.`,
    oneDown: (other: string, remaining: number, total: number, ha: boolean) =>
      `${other} hard-off (via BMC): the others stay quorate with ${remaining} of ${total} votes${ha ? '; after the fencing delay (~2–3 min) its HA guests start on them' : ''}.`,
    nodeAndWitnessDown: (other: string, first: string, ha: boolean) =>
      `${other} and the witness down together: ${first} loses quorum${ha ? ' and, if it runs HA guests, fences itself (reboot)' : ''}. This is expected — avoid planned work on the witness while a server is down.`,
  },
  maintenance: {
    title: 'Maintenance and changes',
    updates: 'Updates on the witness can be done any time both servers are up.',
    updatesAll: 'Updates on the witness can be done any time all servers are up.',
    nodeChanges:
      'Before adding or removing a server of the cluster, remove the QDevice first and set it up again afterwards (only if the new server count is even).',
    move: 'To move the witness: pvecm qdevice remove, then pvecm qdevice setup <new IP>.',
    emergencyAll: (quorum: number) =>
      `Emergency only: fewer than ${quorum} votes are left, and the rest will not come back soon. “pvecm expected <VOTES>” with the number of votes that are left makes these servers quorate again. First make sure that all the others are really off, best by pulling their power: otherwise both sides can write and you risk split-brain.`,
    emergency:
      'Emergency only: if a single server is left and the witness is gone, "pvecm expected 1" makes it quorate again. Use it only when you are certain the other server is really off — otherwise both sides can write and you risk split-brain.',
  },
};
