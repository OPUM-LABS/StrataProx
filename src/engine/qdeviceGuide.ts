import { derive } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

/**
 * Step-by-step guide for an external QDevice (corosync-qnetd), with the focus on
 * two-node clusters with HA. Follows the Proxmox VE admin guide, "Corosync External
 * Vote Support": https://pve.proxmox.com/pve-docs/chapter-pvecm.html#_corosync_external_vote_support
 */

export const QDEVICE_DOCS =
  'https://pve.proxmox.com/pve-docs/chapter-pvecm.html#_corosync_external_vote_support';

export type QDeviceApplicability = 'required' | 'recommended' | 'discouraged' | 'not-applicable';

export interface GuideCommand {
  /** Where to run it, e.g. "witness" or "pve1". */
  on: string;
  code: string;
}

export interface GuideSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  commands?: GuideCommand[];
  warning?: string;
}

export interface QDeviceGuide {
  applicability: QDeviceApplicability;
  verdict: string;
  witness: string;
  votes: { nodes: number; total: number; quorum: number };
  sections: GuideSection[];
}

export function qdeviceGuide(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): QDeviceGuide {
  const d = derive(config);
  const nodes = allNodes(config);
  const first = nodes[0]!;
  const witness = config.cluster.qdeviceAddress || '<QDEVICE-IP>';
  const twoNode = d.isCluster && d.nodeCount === 2;
  const ha = config.cluster.haRequired;
  const total = d.nodeCount + 1;
  const quorum = Math.floor(total / 2) + 1;

  const applicability: QDeviceApplicability = !d.isCluster
    ? 'not-applicable'
    : !d.isEvenNodeCount
      ? 'discouraged'
      : twoNode
        ? 'required'
        : 'recommended';

  const verdict = {
    'not-applicable':
      'A standalone node has no quorum to protect — this guide applies to clusters only.',
    discouraged: `With ${d.nodeCount} nodes the cluster already has a clear majority. A QDevice would get ${d.nodeCount - 1} votes (LMS algorithm) and become a single point of failure — the Proxmox docs advise against it.`,
    required: `A 2-node cluster loses quorum as soon as one node is down: /etc/pve turns read-only, guests cannot be started${ha ? ' and HA cannot fail anything over' : ''}. A QDevice adds the third vote.`,
    recommended: `With ${d.nodeCount} nodes a split into two equal halves leaves neither side quorate. A QDevice breaks the tie (ffsplit algorithm, 1 vote).`,
  }[applicability];

  const mgmtIps = nodes
    .map((n) => roleIp(plan, 'management', n))
    .filter((ip): ip is string => !!ip);
  const corosyncIps = nodes.map((n) => roleIp(plan, 'corosync0', n) ?? '?');
  const pbsHost = d.usesPbs && config.backup.pbsPlacement !== 'vm';
  const replication = config.storage.primary === 'zfs-replication';
  const pve9 = config.meta.pveVersion === 9;

  const sections: GuideSection[] = [
    {
      id: 'how',
      title: 'How it works',
      paragraphs: [
        `The QDevice is not a cluster member: it runs no guests and stores no data. Each node runs the corosync-qdevice daemon, which talks to corosync-qnetd on the external witness over TCP port 5403 and adds its vote to the cluster.`,
        `With ${d.nodeCount} nodes + QDevice there are ${total} votes and ${quorum} are needed for quorum.${twoNode ? ' The cluster stays quorate when either one node or the witness fails — but not when one node and the witness fail at the same time.' : ''}`,
        'The witness only needs a reliable network path to the nodes; unlike Corosync itself it tolerates higher latency, so it can live in another room or site.',
      ],
    },
    {
      id: 'witness',
      title: 'Choose the witness host',
      paragraphs: [
        'Any small, always-on Debian-based machine that is independent from the cluster:',
      ],
      bullets: [
        ...(pbsHost
          ? [
              'Your Proxmox Backup Server host — a common and supported choice, it is already always-on.',
            ]
          : []),
        'A Raspberry Pi or small mini-PC running Debian.',
        'A VM on a NAS or another hypervisor — never a VM on this cluster itself, it would go down with it.',
        'Ideally on separate power and a different switch than at least one of the nodes.',
      ],
      warning: config.cluster.qdeviceAddress
        ? undefined
        : 'Enter the witness IP in the wizard (Cluster & Compute) to fill it into the commands below.',
    },
    {
      id: 'witness-install',
      title: 'Prepare the witness',
      paragraphs: [
        `Install the qnetd server and allow TCP 5403 from the nodes. The setup command logs in as root via SSH once to exchange certificates; afterwards only port 5403 is used, so you can disable root SSH again.`,
      ],
      commands: [
        {
          on: 'witness',
          code: 'apt update && apt install corosync-qnetd\nsystemctl enable --now corosync-qnetd',
        },
        {
          on: first.hostname,
          code: `# give ${first.hostname} root SSH access to the witness (key-based)\nssh-copy-id root@${witness}\nssh root@${witness} true   # must succeed without a password prompt`,
        },
      ],
      bullets: mgmtIps.length
        ? [`Firewall on the witness: allow TCP 5403 from ${mgmtIps.join(', ')}.`]
        : undefined,
    },
    {
      id: 'nodes-install',
      title: 'Install the client on every node',
      paragraphs: [
        'The corosync-qdevice package must be installed on all cluster nodes before the setup.',
      ],
      commands: nodes.map((n) => ({
        on: n.hostname,
        code: 'apt update && apt install corosync-qdevice',
      })),
    },
    {
      id: 'setup',
      title: 'Connect the QDevice',
      paragraphs: [
        'Run the setup once, from any one node, while all nodes are online and the cluster is quorate. It creates the TLS certificates, distributes them and starts corosync-qdevice on every node.',
      ],
      commands: [{ on: first.hostname, code: `pvecm qdevice setup ${witness}` }],
    },
    {
      id: 'verify',
      title: 'Verify',
      paragraphs: [
        'The QDevice now appears as an extra vote. Check on any node and on the witness:',
      ],
      commands: [
        {
          on: first.hostname,
          code: [
            'pvecm status',
            '# expected (excerpt):',
            `#   Expected votes:   ${total}`,
            `#   Total votes:      ${total}`,
            `#   Quorum:           ${quorum}`,
            '#   Flags:            Quorate Qdevice',
            '#   Membership: each node shows "A,V,NMW" in the Qdevice column,',
            '#   plus a line "0x00000000  1  Qdevice"',
            ...corosyncIps
              .slice(0, 2)
              .map(
                (ip, i) => `#   0x0000000${i + 1}  1  A,V,NMW ${ip}${i === 0 ? ' (local)' : ''}`,
              ),
          ].join('\n'),
        },
        { on: 'witness', code: 'corosync-qnetd-tool -l   # lists the cluster and all nodes' },
      ],
    },
  ];

  if (ha && d.isCluster) {
    sections.push({
      id: 'ha',
      title: twoNode ? 'HA with two nodes' : 'Configure HA',
      paragraphs: [
        'HA needs storage that is available on the surviving node and a working fence mechanism. Proxmox fences with a watchdog (softdog by default): a node with active HA guests that loses quorum resets itself after about a minute, so the other side can safely take over.',
      ],
      bullets: [
        replication
          ? 'ZFS replication: replicate every HA guest to the other node (Guest → Replication). On failover the guest starts from the last replica — changes since then are lost, so choose a short schedule (e.g. */5).'
          : config.storage.primary === 'ceph' && twoNode
            ? 'Ceph with two nodes cannot keep 3 replicas or 3 monitors — use ZFS replication or shared storage for a 2-node cluster.'
            : 'Shared storage: the guest disks are reachable from both nodes, failover loses no data.',
        pve9
          ? 'Add the guests as HA resources (Datacenter → HA → Resources); node preferences are set with HA rules (node affinity).'
          : 'Add the guests as HA resources (Datacenter → HA → Resources), optionally with an HA group for node preferences.',
        'Set "ha: shutdown_policy=migrate" so planned reboots move HA guests away first.',
        'Optional: use the BMC hardware watchdog instead of softdog — WATCHDOG_MODULE=ipmi_watchdog in /etc/default/pve-ha-manager, then reboot.',
      ],
      commands: [
        {
          on: first.hostname,
          code: [
            ...(replication
              ? [`pvesr create-local-job 100-0 ${nodes[1]?.hostname ?? 'pve2'} --schedule "*/5"`]
              : []),
            'ha-manager add vm:100 --state started',
            '# /etc/pve/datacenter.cfg',
            'ha: shutdown_policy=migrate',
          ].join('\n'),
        },
      ],
    });
  }

  if (d.isCluster) {
    const other = nodes[1] ?? first;
    sections.push({
      id: 'test',
      title: 'Test failure scenarios',
      paragraphs: [
        'Test each case once before going into production, and note how long recovery took:',
      ],
      bullets: [
        `Witness down (stop corosync-qnetd): the cluster stays quorate with ${total - 1} of ${total} votes.`,
        `${other.hostname} hard-off (via BMC): ${first.hostname} stays quorate with the witness${ha ? `; after the fencing delay (~2–3 min) HA guests start on ${first.hostname}` : ''}.`,
        ...(twoNode
          ? [
              `${other.hostname} and the witness down together: ${first.hostname} loses quorum${ha ? ' and, if it runs HA guests, fences itself (reboot)' : ''}. This is expected — avoid planned work on the witness while a node is down.`,
            ]
          : []),
      ],
      commands: [{ on: first.hostname, code: 'pvecm status\nha-manager status' }],
    });

    sections.push({
      id: 'maintenance',
      title: 'Maintenance and changes',
      paragraphs: [],
      bullets: [
        'Updates on the witness can be done any time both nodes are up.',
        'Before adding or removing a cluster node, remove the QDevice first and set it up again afterwards (only if the new node count is even).',
        'To move the witness: pvecm qdevice remove, then pvecm qdevice setup <new IP>.',
        'Emergency only: if a single node is left and the witness is gone, "pvecm expected 1" makes it quorate again. Use it only when you are certain the other node is really off — otherwise both sides can write and you risk split-brain.',
      ],
      commands: [
        { on: first.hostname, code: `pvecm qdevice remove\npvecm qdevice setup ${witness}` },
      ],
    });
  }

  return {
    applicability,
    verdict,
    witness,
    votes: { nodes: d.nodeCount, total, quorum },
    sections,
  };
}
