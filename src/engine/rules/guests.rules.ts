// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { containsIp, networkCidr } from '../../lib/ipv4.ts';
import { plannedJobs, usesPbs } from '../../model/backupTargets.ts';
import { planStorages } from '../../model/extraStorage.ts';
import type { Guest } from '../../model/guests.ts';
import type { BackupJob, ProjectConfig } from '../../model/schema.ts';
import { isRouterDevice, routerOf } from '../../model/router.ts';
import { onlyForMaintenance } from '../../model/switches.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { cephCapacity, formatTb } from '../cephCapacity.ts';
import { guestReach, intoText } from '../guestReach.ts';
import { guestVlanId } from '../guestVlans.ts';
import { mainBridge } from '../mainBridge.ts';
import { guestNetwork, planNetwork, type NetworkPlan } from '../networkGenerator.ts';
import { routedNetworks } from '../router.ts';
import { spaceOf } from '../storageCapacity.ts';
import { DOCS, type Rule } from './types.ts';

/**
 * What only shows when the VMs are looked at together with the design around them: their network,
 * their backups, and the ones that do something for the cluster itself. Five testers built such
 * designs and were told nothing (2026-12-29).
 */

const inJob = (j: BackupJob, g: Guest): boolean =>
  j.all ? !j.guests.includes(g.id) : j.pool ? g.pool === j.pool : j.guests.includes(g.id);
/** Those that are planned: of one on the servers the read tells more. */
const planned = (guests: readonly Guest[]) => guests.filter((g) => !g.draft && g.seen !== true);
const nameOf = (g: Guest) => (g.name ? `${g.name} (${g.id})` : String(g.id));

/** The subnet of a network of the guests, by what they call it. */
function subnetOf(config: ProjectConfig, id: string): string {
  const { stack, sdn, guestVlans } = config.network;
  if (stack === 'sdn') return (id ? sdn.vnets.find((v) => v.id === id) : sdn.vnets[0])?.subnet ?? ''; // prettier-ignore
  if (!id || id === mainBridge(config)) return guestNetwork(config).subnet;
  return (guestVlans ?? []).find((v) => guestVlanId(config, v.vlan) === id)?.subnet ?? '';
}

/** Whether a VM on the main bridge gets into the network of the servers. */
const vmsReachManagement = (plan: NetworkPlan): boolean => {
  const link = plan.assignments.find((a) => a.role === 'management')?.link;
  return plan.links.some((l) => l.name === link && l.bridge !== undefined);
};

export const guestRules: Rule[] = [
  {
    id: 'backup.guest-left-out',
    category: 'backup',
    step: 'backup',
    field: 'backup.schedule',
    docs: DOCS.pbsOnPve,
    evaluate: ({ config, guests, t }) => {
      const jobs = plannedJobs(config);
      if (jobs.length === 0 || jobs.some((j) => j.all && j.guests.length === 0)) return null;
      // Those on the servers are looked at by themselves (live.guest-backup).
      if (planned(guests).length === 0) return undefined;
      const left = planned(guests).filter((g) => !jobs.some((j) => inJob(j, g)));
      if (left.length === 0) return null;
      const r = t.backup['backup.guest-left-out'];
      return {
        ...{ severity: 'warning', title: r.title(left.length), detail: r.detail },
        items: left.map((g) => ({ name: nameOf(g), guest: g.id })),
        inputs: { guests: left.map((g) => g.id).join(',') },
      };
    },
  },
  {
    id: 'network.guest-outside',
    category: 'network',
    step: 'network',
    field: 'network.stack',
    docs: DOCS.networkConfig,
    evaluate: ({ config, guests, t }) => {
      const out = planned(guests).flatMap((g) =>
        [{ network: g.network, address: g.address }, ...g.nets].flatMap(({ network, address }) => {
          const subnet = subnetOf(config, network);
          const ip = address.split('/')[0]!;
          return ip && subnet && /^[\d.]+$/.test(ip) && !containsIp(subnet, ip)
            ? [{ g, ip, subnet: networkCidr(subnet) }]
            : [];
        }),
      );
      if (out.length === 0) return null;
      const r = t.network['network.guest-outside'];
      return {
        ...{ severity: 'warning', title: r.title(new Set(out.map((x) => x.g)).size), detail: r.detail }, // prettier-ignore
        items: out.map(({ g, ip, subnet }) => ({
          ...{ name: nameOf(g), guest: g.id, note: r.note(ip, subnet) },
        })),
        inputs: { guests: out.map((x) => `${x.g.id}=${x.ip}`).join(',') },
      };
    },
  },
  {
    // A bridge that loses its port, or gets that of another network, takes its VMs along.
    id: 'network.vms-moved',
    category: 'network',
    step: 'network',
    field: 'network.bridges',
    docs: DOCS.networkConfig,
    evaluate: ({ config, before, guests, homes, t, locale }) => {
      if (!before || JSON.stringify(before.network) === JSON.stringify(config.network))
        return undefined;
      const { moved, elsewhere } = guestReach(before, config, guests, { homes });
      const r = t.network['network.vms-moved'];
      const all = moved.length > 0 ? moved : elsewhere;
      if (all.length === 0) return null;
      const cut = moved.filter((m) => m.into === null);
      const count = new Set((cut.length > 0 ? cut : all).map((m) => m.guest)).size;
      return {
        severity: cut.length > 0 ? 'critical' : 'warning',
        title: cut.length > 0 ? r.cut(count) : moved.length > 0 ? r.title(count) : r.away(count),
        detail: r.detail,
        items: [...moved, ...elsewhere].map((m) => ({
          ...{ name: nameOf(m.guest), guest: m.guest.id },
          note: elsewhere.includes(m)
            ? r.notOn(m.id, m.hosts.join(', '))
            : m.into === null
              ? r.none(m.id)
              : r.into(m.id, intoText(m.into, locale)),
        })),
        inputs: { guests: all.map((m) => `${m.guest.id}:${m.id}:${m.into ?? ''}`).join() },
      };
    },
  },
  {
    // A firewall or a backup server as a VM needs a card in the networks it is there for.
    id: 'network.vm-cut-off',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.networkConfig,
    evaluate: ({ config, t, locale }) => {
      const plan = planNetwork(config);
      const M = MESSAGES[locale];
      const role = M.common.labels.trafficRole;
      const router = routerOf(config);
      const isVm = router !== null && !isRouterDevice(router);
      const pbs = usesPbs(config) && config.backup.pbsPlacement === 'vm';
      if (!isVm && !pbs) return null;
      const servers = vmsReachManagement(plan) ? [] : [role.management];
      const routed = isVm
        ? routedNetworks(config, plan).filter((n) => n.by === 'router').map((n) => n.key) // prettier-ignore
        : [];
      const away = [
        ...(routed.includes('management') ? servers : []),
        ...(routed.includes('oob') && onlyForMaintenance(config)
          ? [M.wizard.network.oobNetwork]
          : []),
      ];
      const r = t.network['network.vm-cut-off'];
      const what = [
        ...(away.length > 0 ? [r.firewall(away.join(', '))] : []),
        ...(pbs && servers.length > 0 ? [r.backup(servers[0]!)] : []),
      ];
      if (what.length === 0) return null;
      return {
        ...{ severity: 'warning', title: r.title, detail: `${what.join(' ')} ${r.detail}` },
        inputs: { away: away.join(','), pbs: pbs && servers.length > 0 },
      };
    },
  },
  {
    id: 'backup.vm-space',
    category: 'backup',
    step: 'backup',
    field: 'backup.pbsDiskTb',
    docs: DOCS.pbsOnPve,
    evaluate: ({ config, t }) => {
      const { pbsPlacement, pbsDiskTb } = config.backup;
      if (!usesPbs(config) || pbsPlacement !== 'vm' || pbsDiskTb <= 0) return null;
      const p = planStorages(config).find((x) => x.main);
      const room =
        p && (p.kind === 'ceph' ? cephCapacity(config) : spaceOf(config, p))?.recommendedTb;
      if (!p || !room || pbsDiskTb <= room) return null;
      const r = t.backup['backup.vm-space'];
      return {
        severity: 'warning',
        title: r.title(formatTb(pbsDiskTb)),
        detail: r.detail(p.id, formatTb(room)),
        inputs: { wants: pbsDiskTb, room },
      };
    },
  },
];
