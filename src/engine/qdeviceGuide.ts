// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { storageNodes, hasCeph } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { derive, isTwoSites, qdeviceSetupCommand } from '../model/derive.ts';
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
  /** Where to run it, e.g. "witness" (localized) or "pve1". */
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
  locale: Locale = 'en',
): QDeviceGuide {
  const t = MESSAGES[locale].engine.qdevice;
  const witnessHost = t.witnessHost;
  const d = derive(config);
  const nodes = allNodes(config);
  const first = nodes[0]!;
  const witness = config.cluster.qdeviceAddress || '<QDEVICE-IP>';
  const twoNode = d.isCluster && d.nodeCount === 2;
  const ha = config.cluster.haRequired;
  // Even: one vote (ffsplit); odd: all but one of the servers (LMS).
  const own = d.isEvenNodeCount ? 1 : d.nodeCount - 1;
  const total = d.nodeCount + own;
  const quorum = Math.floor(total / 2) + 1;

  const applicability: QDeviceApplicability = !d.isCluster
    ? 'not-applicable'
    : !d.isEvenNodeCount
      ? // Two sites, an odd count: the larger site holds the majority alone, and the QDevice
        // at a third site lets the smaller one carry on without it.
        isTwoSites(config)
        ? 'recommended'
        : 'discouraged'
      : twoNode
        ? 'required'
        : 'recommended';

  const verdict = {
    'not-applicable': t.verdict.notApplicable,
    discouraged: t.verdict.discouraged(d.nodeCount),
    required: t.verdict.required(ha),
    recommended: d.isEvenNodeCount
      ? t.verdict.recommended(d.nodeCount)
      : t.verdict.stretched(d.nodeCount),
  }[applicability];

  const mgmtIps = nodes
    .map((n) => roleIp(plan, 'management', n))
    .filter((ip): ip is string => !!ip);
  const corosyncIps = nodes.map((n) => roleIp(plan, 'corosync0', n) ?? '?');
  const pbsHost = d.usesPbs && config.backup.pbsPlacement !== 'vm';
  const replication =
    config.storage.primary === 'zfs-replication' && storageNodes(config).length > 1;
  const pve9 = config.meta.pveVersion === 9;

  const sections: GuideSection[] = [
    {
      id: 'how',
      title: t.how.title,
      paragraphs: [t.how.daemon, t.how.votes(d.nodeCount, total, quorum, twoNode), t.how.latency],
    },
    {
      id: 'witness',
      title: t.witness.title,
      paragraphs: [t.witness.intro],
      bullets: [...(pbsHost ? [t.witness.pbs] : []), t.witness.pi, t.witness.vm, t.witness.power],
      warning: config.cluster.qdeviceAddress ? undefined : t.witness.missingIp,
    },
    {
      id: 'witness-install',
      title: t.witnessInstall.title,
      paragraphs: [t.witnessInstall.intro],
      commands: [
        {
          on: witnessHost,
          code: 'apt update && apt install corosync-qnetd\nsystemctl enable --now corosync-qnetd',
        },
        {
          on: first.hostname,
          code: `${t.witnessInstall.sshComment(first.hostname)}\nssh-copy-id root@${witness}\nssh root@${witness} true   ${t.witnessInstall.sshCheckComment}`,
        },
      ],
      bullets: mgmtIps.length ? [t.witnessInstall.firewall(mgmtIps.join(', '))] : undefined,
    },
    {
      id: 'nodes-install',
      title: t.nodesInstall.title,
      paragraphs: [t.nodesInstall.intro],
      commands: nodes.map((n) => ({
        on: n.hostname,
        code: 'apt update && apt install corosync-qdevice',
      })),
    },
    {
      id: 'setup',
      title: t.setup.title,
      paragraphs: [t.setup.intro],
      commands: [{ on: first.hostname, code: qdeviceSetupCommand(config, witness) }],
    },
    {
      id: 'verify',
      title: t.verify.title,
      paragraphs: [t.verify.intro],
      commands: [
        {
          on: first.hostname,
          code: [
            'pvecm status',
            t.verify.expectedComment,
            `#   Expected votes:   ${total}`,
            `#   Total votes:      ${total}`,
            `#   Quorum:           ${quorum}`,
            '#   Flags:            Quorate Qdevice',
            t.verify.membershipComment,
            t.verify.qdeviceLineComment(own),
            ...corosyncIps.map(
              (ip, i) =>
                `#   0x${(i + 1).toString(16).padStart(8, '0')}  1  A,V,NMW ${ip}${i === 0 ? ' (local)' : ''}`,
            ),
          ].join('\n'),
        },
        { on: witnessHost, code: `corosync-qnetd-tool -l   ${t.verify.qnetdToolComment}` },
      ],
    },
  ];

  if (ha && d.isCluster) {
    sections.push({
      id: 'ha',
      title: twoNode ? t.ha.titleTwoNode : t.ha.title,
      paragraphs: [t.ha.intro],
      bullets: [
        replication
          ? t.ha.replication
          : hasCeph(config) && twoNode
            ? t.ha.cephTwoNode
            : t.ha.shared,
        pve9 ? t.ha.resourcesPve9 : t.ha.resources,
        t.ha.shutdownPolicy,
        t.ha.watchdog,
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
      title: t.test.title,
      paragraphs: [t.test.intro],
      bullets: [
        t.test.witnessDown(total - own, total),
        twoNode
          ? t.test.nodeDown(other.hostname, first.hostname, ha)
          : t.test.oneDown(other.hostname, total - 1, total, ha),
        ...(twoNode ? [t.test.nodeAndWitnessDown(other.hostname, first.hostname, ha)] : []),
      ],
      commands: [{ on: first.hostname, code: 'pvecm status\nha-manager status' }],
    });

    sections.push({
      id: 'maintenance',
      title: t.maintenance.title,
      paragraphs: [],
      bullets: [
        twoNode ? t.maintenance.updates : t.maintenance.updatesAll,
        t.maintenance.nodeChanges,
        t.maintenance.move,
        twoNode ? t.maintenance.emergency : t.maintenance.emergencyAll(quorum),
      ],
      commands: [
        {
          on: first.hostname,
          code: `pvecm qdevice remove\n${qdeviceSetupCommand(config, witness)}`,
        },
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
