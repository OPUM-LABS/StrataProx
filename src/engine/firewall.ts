// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, roleSubnet } from './networkRenderer.ts';

/**
 * The Proxmox VE firewall for this design (PLAN.md v1.7 item 3): one cluster.fw with an
 * IP set per network and the ports each one needs. It is written switched off
 * (`enable: 0`); the Operation page switches it on with the user watching.
 *
 * With the firewall on, Proxmox VE itself lets the `management` IP set reach the GUI,
 * SSH and the consoles, and Corosync talk on the cluster network. The rules below say
 * the same explicitly and add what it does not allow: Ceph, a separate Corosync or
 * migration network, and SDN tunnels.
 */

export const CLUSTER_FW_PATH = '/etc/pve/firewall/cluster.fw';

export interface FirewallPlan {
  /** Admin sources: the configured ones, or the management subnet. */
  adminSources: string[];
  /** True when the admin sources default to the management subnet. */
  adminDefault: boolean;
  ipsets: { name: string; comment: string; entries: { cidr: string; comment?: string }[] }[];
  rules: ({ source: string; comment: string } & (
    | { proto: 'tcp' | 'udp'; dport: string }
    /** A service Proxmox VE knows by name, for what has no port. */
    | { macro: 'Ping' | 'OSPF' }
  ))[];
}

export function firewallPlan(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): FirewallPlan {
  const t = MESSAGES[locale].engine.firewall;
  const cluster = config.cluster.deployment === 'cluster';
  const nodes = allNodes(config);
  const subnets = (...roles: TrafficRole[]) => [
    ...new Set(roles.map((r) => roleSubnet(plan, r)).filter((s): s is string => s !== null)),
  ];
  const mgmt = roleSubnet(plan, 'management');
  const configured = config.security.adminSources;
  const adminSources = configured.length > 0 ? configured : mgmt ? [mgmt] : [];

  const ipsets: FirewallPlan['ipsets'] = [
    {
      name: 'management',
      comment: t.ipset.management,
      entries: adminSources.map((cidr) => {
        const comment = config.security.sourceNames?.[cidr];
        return comment ? { cidr, comment } : { cidr };
      }),
    },
  ];
  const rules: FirewallPlan['rules'] = [
    { source: '+management', proto: 'tcp', dport: '8006', comment: t.rule.gui },
    { source: '+management', proto: 'tcp', dport: '22', comment: t.rule.ssh },
  ];
  const set = (name: string, comment: string, entries: FirewallPlan['ipsets'][number]['entries']) =>
    entries.length > 0 && ipsets.push({ name, comment, entries });

  if (cluster) {
    set(
      'nodes',
      t.ipset.nodes,
      nodes.flatMap((n) => {
        const ip = roleIp(plan, 'management', n);
        return ip ? [{ cidr: ip, comment: n.hostname }] : [];
      }),
    );
    rules.push(
      { source: '+nodes', proto: 'tcp', dport: '8006', comment: t.rule.api },
      { source: '+nodes', proto: 'tcp', dport: '22', comment: t.rule.nodeSsh },
    );
    if (
      set(
        'corosync',
        t.ipset.corosync,
        subnets('corosync0', 'corosync1').map((cidr) => ({ cidr })),
      )
    )
      rules.push({
        source: '+corosync',
        proto: 'udp',
        dport: '5405:5412',
        comment: t.rule.corosync,
      });
    const migration = roleSubnet(plan, 'migration');
    if (
      migration &&
      migration !== mgmt &&
      set('migration', t.ipset.migration, [{ cidr: migration }])
    )
      rules.push(
        { source: '+migration', proto: 'tcp', dport: '22', comment: t.rule.migrationSsh },
        { source: '+migration', proto: 'tcp', dport: '60000:60050', comment: t.rule.migration },
      );
    const sdn = config.network.stack === 'sdn' ? config.network.sdn.zoneType : null;
    if (sdn === 'vxlan' || sdn === 'evpn')
      rules.push({ source: '+nodes', proto: 'udp', dport: '4789', comment: t.rule.vxlan });
    if (sdn === 'evpn')
      rules.push({ source: '+nodes', proto: 'tcp', dport: '179', comment: t.rule.bgp });
    if (config.power.ups !== 'none' && config.power.connection === 'usb')
      rules.push({ source: '+nodes', proto: 'tcp', dport: '3493', comment: t.rule.ups });
  }
  if (
    hasCeph(config) &&
    set(
      'ceph',
      t.ipset.ceph,
      subnets('cephPublic', 'cephCluster').map((cidr) => ({ cidr })),
    )
  )
    rules.push(
      { source: '+ceph', proto: 'tcp', dport: '3300', comment: t.rule.cephMon },
      { source: '+ceph', proto: 'tcp', dport: '6789', comment: t.rule.cephMonLegacy },
      { source: '+ceph', proto: 'tcp', dport: '6800:7300', comment: t.rule.cephOsd },
    );

  if (plan.mesh?.mode === 'frr-ospf')
    rules.push({ source: '+ceph', macro: 'OSPF', comment: t.rule.ospf });
  // Without them the servers do not answer each other, and every check of the network fails.
  if (cluster) {
    const storage = roleSubnet(plan, 'storage');
    if (storage && !subnets('management', 'corosync0', 'corosync1', 'migration').includes(storage))
      set(
        'storage',
        t.ipset.storage,
        subnets('storage', 'storage2').map((cidr) => ({ cidr })),
      );
    for (const { name } of ipsets)
      if (['nodes', 'corosync', 'migration', 'ceph', 'storage'].includes(name))
        rules.push({ source: `+${name}`, macro: 'Ping', comment: t.rule.ping });
  }

  const { system, server } = config.monitoring;
  if (system === 'agent' && server && set('monitoring', t.ipset.monitoring, [{ cidr: server }]))
    rules.push({ source: '+monitoring', proto: 'tcp', dport: '8006', comment: t.rule.monitoring });

  const manager = config.manager?.address;
  if (manager && set('manager', t.ipset.manager, [{ cidr: manager }]))
    rules.push({ source: '+manager', proto: 'tcp', dport: '8006', comment: t.rule.manager });

  return { adminSources, adminDefault: configured.length === 0, ipsets, rules };
}

/** /etc/pve/firewall/cluster.fw, switched off. */
export function renderClusterFw(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.firewall;
  const fw = firewallPlan(config, plan, locale);
  const lines = [
    ...t.header.map((l) => `# ${l}`),
    '',
    '[OPTIONS]',
    '',
    'enable: 0',
    'policy_in: DROP',
    'policy_out: ACCEPT',
    '',
  ];
  for (const s of fw.ipsets) {
    lines.push(`[IPSET ${s.name}] # ${s.comment}`, '');
    for (const e of s.entries) lines.push(e.comment ? `${e.cidr} # ${e.comment}` : e.cidr);
    lines.push('');
  }
  lines.push('[RULES]', '');
  for (const r of fw.rules)
    lines.push(
      'macro' in r
        ? `IN ${r.macro}(ACCEPT) -source ${r.source} # ${r.comment}`
        : `IN ACCEPT -source ${r.source} -p ${r.proto} -dport ${r.dport} # ${r.comment}`,
    );
  return lines.join('\n') + '\n';
}
