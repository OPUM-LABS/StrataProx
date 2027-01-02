// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { qdeviceVotesGone } from '../switchNet.ts';
import { isWithoutCable } from '../../model/noCable.ts';
import { enteredAt, freeAddressIn, ownNetworks, planDevices } from '../addressPlan.ts';
import { networkLabel, routedNetworks } from '../router.ts';
import { mtuDiffers } from '../perServer.ts';
import type { Locale } from '../../i18n/types.ts';
import { switchWord } from '../switchNames.ts';
import { containsIp, networkCidr } from '../../lib/ipv4.ts';
import { switchRoom, isHomelab, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { duplicateNames, hostName } from '../../model/naming.ts';
import { nicNameProblems } from '../../model/nicNames.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../../model/router.ts';
import { planNetwork, portLayoutProblems, usesVni } from '../networkGenerator.ts';
import {
  deviceConflicts,
  deviceField,
  farDevicesHere,
  outsideDevices,
  subnetProblems,
} from '../addressPlan.ts';
import { allNodes, roleIp } from '../networkRenderer.ts';
import { networkCollisions } from '../networks.ts';
import {
  SDN_ZONE_LABEL,
  sdnProblems,
  withVnetNames,
  type SdnProblemText,
} from '../sdnGenerator.ts';
import {
  routerSwitches,
  managementOnOne,
  portsByServer,
  bridgesOnOne,
  serverCablings,
  singleSwitchLinks,
  storageNetwork,
  switchCount,
} from '../switchFailure.ts';
import { canVlan, letterOf, networkSwitches, switchId } from '../../model/switches.ts';
import { oobPlan } from '../oobPlan.ts';
import { roomLinkGap, roomLinks } from '../roomLinks.ts';
import { plugName, type Misfit } from '../plugs.ts';
import {
  slowSlots,
  cableName,
  cableOnce,
  slowLinks,
  slowPorts,
  switchFaces,
} from '../switchFaces.ts';
import { overfullSwitches, switchPortPlan } from '../switchPortPlan.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { NicSpeed, ProjectConfig, TrafficRole } from '../../model/schema.ts';
import { besideCorosync, movedToCorosync } from '../portPlan.ts';
import { DOCS, type Rule, type RuleHit } from './types.ts';
import { dedicatedStorageInEffect, jumboInEffect } from '../../model/inactive.ts';

/** Number of separate networks a design wants when VLANs are unavailable. */
function requiredNetworks(ctx: Parameters<Rule['evaluate']>[0]): number {
  const { config, d } = ctx;
  let n = 1; // management + VM traffic
  if (d.isCluster) n++; // Corosync
  if (
    d.isCluster &&
    config.storage.primary !== 'local' &&
    config.storage.primary !== 'shared-file' &&
    config.storage.primary !== 'shared-block'
  )
    n++; // Ceph / replication
  if (config.storage.primary === 'shared-block' || config.storage.primary === 'shared-file') n++; // SAN/NAS
  return n;
}

/** With the name of the network, not the word the file has for it. */
const inWords = (p: SdnProblemText, locale: Locale): SdnProblemText =>
  'role' in p
    ? ({ ...p, role: MESSAGES[locale].common.labels.trafficRole[p.role as TrafficRole] ?? p.role } as SdnProblemText) // prettier-ignore
    : p;

/** The switches with which the cluster loses its majority: servers that hang on one alone, and the QDevice. */
function majorityGoneWith(config: ProjectConfig): number[] {
  const plan = planNetwork(config);
  const { quorum, expectedVotes } = plan.derived;
  const servers = serverCablings(config, plan);
  return networkSwitches(config).filter((i) => {
    const off = servers.filter((s) => {
      const to = s.plan.assignments.filter((a) => /^corosync/.test(a.role)).flatMap((a) => s.plan.links.find((l) => l.name === a.link)?.members.flatMap((m, k) => (isWithoutCable(config, s.index, m.ref) ? [] : [s.cabling[a.link]?.[k]])) ?? []); // prettier-ignore
      return to.length > 0 && to.every((x) => x === i);
    });
    // All of them on it is said already, as the whole traffic of the servers.
    return off.length > 0 && off.length < servers.length && expectedVotes - off.length - qdeviceVotesGone(config, plan, [i], off.map((x) => x.index)) < quorum; // prettier-ignore
  });
}

/** How the router or the firewall is plugged in, and whether there are two, nobody has said yet. */
const isAssumed = ({ meta, network: { router } }: ProjectConfig): boolean =>
  meta.running === true &&
  !!router &&
  !router.pair &&
  router.bothSwitches === undefined &&
  !router.on;

export const networkRules: Rule[] = [
  {
    id: 'spof.single-nic',
    ports: true,
    category: 'spof',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.bond,
    evaluate: ({ config, d, t }) =>
      d.totalNics === 1
        ? {
            severity: d.isCluster ? 'critical' : 'info',
            title: t.network['spof.single-nic'].title,
            detail: t.network['spof.single-nic'].detail,
            inputs: { nics: 1, cluster: d.isCluster, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'corosync.no-dedicated-link',
    ports: true,
    category: 'corosync',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.clusterNetwork,
    evaluate: ({ config, d, t, locale }): RuleHit | null => {
      if (!d.isCluster) return null;
      const severe = config.cluster.haRequired && d.isHyperConverged;
      if (d.totalNics >= 3) {
        const label = MESSAGES[locale].common.labels.trafficRole;
        const beside = movedToCorosync(config, planNetwork(config));
        if (beside.length === 0) {
          // StrataProx arranged them: with these ports there is none left for Corosync alone.
          const shared = besideCorosync(planNetwork(config));
          return shared.length === 0
            ? null
            : {
                severity: 'warning',
                title: t.network['corosync.no-dedicated-link'].titleShared,
                detail: t.network['corosync.no-dedicated-link'].detailShared(
                  shared.map((r) => label[r]).join(', '),
                ),
                inputs: { beside: shared.join(','), arranged: true },
              };
        }
        return {
          severity: severe ? 'critical' : 'warning',
          title: t.network['corosync.no-dedicated-link'].title,
          detail: t.network['corosync.no-dedicated-link'].detailMoved(
            beside.map((r) => label[r]).join(', '),
          ),
          field: 'network.portLayout',
          inputs: { beside: beside.join(','), ha: config.cluster.haRequired },
        };
      }
      return {
        severity: severe ? 'critical' : 'warning',
        title: t.network['corosync.no-dedicated-link'].title,
        detail: severe
          ? t.network['corosync.no-dedicated-link'].detailHaCeph
          : t.network['corosync.no-dedicated-link'].detail,
        inputs: { nics: d.totalNics, ha: config.cluster.haRequired, ceph: d.isHyperConverged },
      };
    },
  },
  {
    id: 'corosync.single-link',
    ports: true,
    category: 'corosync',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.corosyncRedundancy,
    evaluate: ({ d, t }) =>
      d.isCluster && d.totalNics === 1
        ? {
            severity: 'warning',
            title: t.network['corosync.single-link'].title,
            detail: t.network['corosync.single-link'].detail,
            inputs: { nics: 1 },
          }
        : null,
  },
  {
    id: 'spof.single-switch',
    category: 'spof',
    step: 'network',
    field: 'network.switch.redundantSwitches',
    docs: DOCS.corosyncRedundancy,
    evaluate: ({ config, d, t }) =>
      d.isCluster && !config.network.switch.redundantSwitches
        ? {
            severity: 'warning',
            title: t.network['spof.single-switch'].title,
            detail: config.cluster.haRequired
              ? t.network['spof.single-switch'].detail
              : t.network['spof.single-switch'].detailNoHa,
            inputs: { ha: config.cluster.haRequired, redundantSwitches: false },
          }
        : null,
  },
  {
    // Two switches, but traffic that stops something hangs on a port to one of them. With a
    // single NIC spof.single-nic says it already.
    id: 'spof.single-uplink',
    ports: true,
    category: 'spof',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.bond,
    evaluate: ({ config, whole, d, t }) => {
      if (switchCount(config) < 2 || d.totalNics < 2) return null;
      const plan = planNetwork(config);
      // What each server has on one switch only: with its own ports and cables.
      const servers = serverCablings(config, plan);
      const own = config.network.noCable;
      const found = new Map<string, { hosts: string[]; what: string; corosync: boolean; all: string }>(); // prettier-ignore
      const x = t.network['spof.single-uplink'];
      let leftOut = true;
      for (const s of servers) {
        const same = s.plan === plan && !own?.[String(s.index)] && !config.network.nodeSwitches?.[String(s.index)]; // prettier-ignore
        const here = [
          ...singleSwitchLinks(config, s.plan, same ? undefined : s.index).map((l) => ({
            ...{ link: l.link, what: x.what(l.traffic), corosync: l.traffic.includes('corosync') },
          })),
          ...bridgesOnOne(config, s.plan, s.index).map((l) => ({ link: l.link, what: x.onBridge(l.bridge), corosync: false })), // prettier-ignore
        ];
        for (const { link, what, corosync } of here) {
          const key = `${link} (${what})`;
          const known = found.get(key) ?? { hosts: [], what, corosync, all: link };
          known.hosts.push(s.hostname);
          // The other cable was left out: another switch for this one changes nothing.
          const l = s.plan.links.find((y) => y.name === link);
          const cabled = l?.members.filter((m) => !isWithoutCable(config, s.index, m.ref)).length;
          if (!l || l.members.length < 2 || cabled !== 1) leftOut = false;
          found.set(key, known);
        }
      }
      if (found.size === 0) return null;
      const list = [...found.values()];
      // Both cables of Corosync in one switch: that server is on its own then, not only slower.
      const alone = servers.filter((s) => {
        const at = s.plan.assignments.filter((a) => /^corosync/.test(a.role)).map((a) => s.plan.links.find((l) => l.name === a.link)); // prettier-ignore
        const to = at.flatMap((l) => l?.members.flatMap((m, i) => (isWithoutCable(config, s.index, m.ref) ? [] : [s.cabling[l.name]?.[i]])) ?? []); // prettier-ignore
        return to.length > 0 && new Set(to).size === 1;
      });
      // As the servers really are: this check runs once for each kind of them.
      const stops = majorityGoneWith(whole ?? config);
      const everywhere = (f: (typeof list)[number]) => f.hosts.length === servers.length;
      const links = list.map((f) => `${everywhere(f) ? f.all : x.at(f.all, f.hosts.join(', '))} (${f.what})`).join('; '); // prettier-ignore
      return {
        severity: stops.length > 0 ? 'critical' : 'warning',
        title: x.title(links),
        detail: list.some(everywhere)
          ? x.detail(config.cluster.haRequired && list.some((f) => f.corosync && everywhere(f)))
          : `${leftOut ? x.detailLeftOut : x.detailApart}${d.isCluster && alone.length > 0 ? ` ${x.alone(alone.map((s) => s.hostname).join(', '), config.cluster.haRequired)}` : ''}${stops.length > 0 ? ` ${x.stops(stops.map((i) => switchWord(config, i)).join(', '))}` : ''}`, // prettier-ignore
        inputs: {
          ...(stops.length > 0 && { stops: stops.join(',') }),
          links: list.map((f) => (everywhere(f) ? f.all : `${f.hosts.join(', ')} ${f.all}`)).join(', '), // prettier-ignore
          redundantSwitches: true,
        },
        // Where it is so on one or two servers only, the others are fine.
        ...(!list.some(everywhere) && { server: servers.find((s) => list[0]!.hosts.includes(s.hostname))!.index }), // prettier-ignore
      };
    },
  },
  {
    // The guests go on, but nobody can look at them or do anything until the switch is back.
    id: 'network.management-one-switch',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.bond,
    evaluate: ({ config, d, t }) => {
      // In a homelab one walks to the server.
      if (switchCount(config) < 2 || d.totalNics < 2) return null;
      const plan = planNetwork(config);
      const link = managementOnOne(config, plan);
      if (!link) return null;
      // It is not in order either.
      if (isHomelab(config)) return undefined;
      const x = t.network['network.management-one-switch'];
      return { severity: 'info', title: x.title(portsByServer(serverCablings(config, plan).map((s) => ({ hostname: s.hostname, link: managementOnOne(config, s.plan, s.index) ?? undefined })), link)), detail: x.detail, inputs: { link } }; // prettier-ignore
    },
  },
  {
    // Out-of-band management (network.oob): the way back in when a server's network is gone.
    id: 'network.oob-none',
    category: 'network',
    step: 'network',
    field: 'network.oob.placement',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) =>
      config.network.oob.placement === 'none'
        ? {
            severity: 'info',
            title: t.network['network.oob-none'].title,
            detail: t.network['network.oob-none'].detail,
            inputs: { oob: 'none' },
          }
        : null,
  },
  {
    id: 'network.oob-shared',
    category: 'network',
    step: 'network',
    field: 'network.oob.placement',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) =>
      // On one of the first two, it goes down with the servers' network as well.
      config.network.oob.placement === 'shared' || [0, 1].includes(oobPlan(config).on ?? -1)
        ? {
            severity: 'info',
            title: t.network['network.oob-shared'].title,
            detail: t.network['network.oob-shared'].detail,
            inputs: { oob: 'shared' },
          }
        : null,
  },
  {
    // Several networks on one port need tags, and the switch there has to know them.
    id: 'network.switch-vlan',
    category: 'network',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.vlan,
    evaluate: ({ config, t }) => {
      const cannot = switchPortPlan(config, planNetwork(config)).switches.filter(
        (s) => !canVlan(config, s.index) && canVlan(config, 0) && s.rows.some((r) => r.tagged.length > 0), // prettier-ignore
      );
      if (cannot.length === 0) return config.network.switch.own ? null : undefined;
      const r = t.network['network.switch-vlan'];
      const letters = cannot.map((s) => s.letter);
      const words = cannot.map((s) => s.name ?? s.letter);
      return {
        severity: 'critical',
        title: r.title(words.join(', ')),
        detail: r.detail(words),
        inputs: { switches: letters.join() },
      };
    },
  },
  {
    id: 'network.no-vlan',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.vlan,
    evaluate: (ctx) => {
      const { config, d, t } = ctx;
      const needed = requiredNetworks(ctx);
      return !config.network.switch.vlan8021q && d.totalNics < needed
        ? {
            severity: 'warning',
            title: t.network['network.no-vlan'].title,
            detail: t.network['network.no-vlan'].detail(needed, d.totalNics),
            inputs: { vlan: false, nics: d.totalNics, needed },
          }
        : null;
    },
  },
  {
    id: 'network.dedicated-storage-ports',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.networkChoice,
    evaluate: ({ config, d, t }) => {
      if (!dedicatedStorageInEffect(config)) return null;
      const { shared: link, roles } = storageNetwork(config, planNetwork(config));
      if (!link) return null;
      // Put into the management network on purpose: no port is missing for that.
      const { uses } = config.network.addressing;
      if (roles.every((r) => uses?.[r] === 'management')) return null;
      return {
        severity: 'warning',
        title: t.network['network.dedicated-storage-ports'].title,
        detail: t.network['network.dedicated-storage-ports'].detail(link),
        inputs: { nics: d.totalNics, dedicated: true, link },
      };
    },
  },
  {
    id: 'network.slow-links',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.migrationNetwork,
    evaluate: ({ config, d, t }) =>
      d.isCluster &&
      !d.isHyperConverged &&
      d.fastestNicGbps < 10 &&
      config.storage.primary !== 'zfs-replication' &&
      config.storage.primary !== 'local'
        ? {
            severity: 'warning',
            title: t.network['network.slow-links'].title,
            detail: t.network['network.slow-links'].detail(
              config.storage.primary === 'shared-block' ? 'SAN' : 'NAS',
              d.fastestNicGbps,
            ),
            inputs: { fastest: d.fastestNicGbps, storage: config.storage.primary },
          }
        : null,
  },
  {
    // Moving a server's VMs away takes hours then, although fast ports are there.
    id: 'network.slow-migration',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.migrationNetwork,
    evaluate: ({ config, d, t }) => {
      if (!d.isCluster) return undefined;
      const plan = planNetwork(config);
      const at = plan.assignments.find((a) => a.role === 'migration');
      const link = plan.links.find((l) => l.name === at?.link);
      const fast = Math.max(0, ...plan.links.map((l) => l.gbps));
      if (!at || at.sharesAddressWith || !link || link.gbps >= 10 || fast < 10) return null;
      const r = t.network['network.slow-migration'];
      return {
        severity: config.meta.running ? 'info' : 'warning',
        title: r.title(link.gbps),
        detail: r.detail(link.name, link.gbps, fast),
        inputs: { link: link.name, gbps: link.gbps },
      };
    },
  },
  {
    id: 'network.lacp-unsupported',
    category: 'network',
    step: 'network',
    field: 'network.switch.lacp8023ad',
    docs: DOCS.bond,
    evaluate: ({ config, d, t }) =>
      // Of a running cluster it is known which bonds there are.
      d.totalNics >= 2 && !config.network.switch.lacp8023ad && !config.meta.running
        ? {
            severity: 'info',
            title: t.network['network.lacp-unsupported'].title,
            detail: t.network['network.lacp-unsupported'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'network.mlag-without-lacp',
    category: 'network',
    step: 'network',
    field: 'network.switch.lacp8023ad',
    docs: DOCS.bond,
    evaluate: ({ config, t }) =>
      config.network.switch.redundantSwitches && !config.network.switch.lacp8023ad
        ? {
            severity: 'info',
            title: t.network['network.mlag-without-lacp'].title,
            detail: t.network['network.mlag-without-lacp'].detail,
            inputs: {},
          }
        : null,
  },
  {
    // Small packets get through, large ones do not: the worst kind of fault to look for.
    id: 'network.mtu-differs',
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.networkConfig,
    evaluate: ({ config, t, locale }) => {
      const nets = mtuDiffers(config);
      if (nets.length === 0) return null;
      const r = t.network['network.mtu-differs'];
      const name = MESSAGES[locale].common.labels.trafficRole;
      const at = (n: (typeof nets)[number]) => n.by.map((b) => r.at(b.mtu, b.hosts.join(', '))).join(', '); // prettier-ignore
      return {
        severity: 'critical',
        title: r.title(nets.map((n) => name[n.role]).join(', ')),
        detail: r.detail(nets.map((n) => `${name[n.role]}: ${at(n)}`).join('; ')),
        inputs: { nets: nets.map((n) => `${n.role}:${at(n)}`).join('|') },
      };
    },
  },
  {
    id: 'network.jumbo-frames',
    category: 'network',
    step: 'network',
    field: 'network.jumboFramesStorage',
    docs: DOCS.networkConfig,
    evaluate: ({ config, t }) =>
      jumboInEffect(config) && planNetwork(config).assignments.some((a) => a.mtu === 9000)
        ? {
            severity: 'info',
            title: t.network['network.jumbo-frames'].title,
            detail: t.network['network.jumbo-frames'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'network.sdn',
    category: 'network',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdnZones,
    evaluate: ({ config, t }) => {
      if (config.network.stack !== 'sdn') return null;
      const type = config.network.sdn.zoneType;
      return {
        severity: 'info',
        title: t.network['network.sdn'].title(type),
        detail: t.network['network.sdn'].detail[type],
        inputs: { zone: type },
      };
    },
  },
  {
    id: 'sdn.config',
    category: 'network',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdnVnets,
    overridable: false,
    evaluate: ({ config, t, locale }) => {
      const problems = sdnProblems(config, planNetwork(config)).filter(
        (p) => p.severity === 'critical',
      );
      if (!problems.length) return null;
      return {
        severity: 'critical',
        title: t.network['sdn.config'].title,
        detail: t.network['sdn.config'].detail(
          problems
            .map((p) => t.network.sdnProblem(inWords(withVnetNames(config, p.text), locale)))
            .join('; '),
        ),
        inputs: { problems: problems.map((p) => p.message).join('|') },
      };
    },
  },
  {
    id: 'sdn.overlap',
    category: 'network',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdnSubnets,
    evaluate: ({ config, t, locale }) => {
      const problems = sdnProblems(config, planNetwork(config)).filter(
        (p) => p.severity === 'warning',
      );
      if (!problems.length) return null;
      return {
        severity: 'warning',
        title: t.network['sdn.overlap'].title,
        detail: t.network['sdn.overlap'].detail(
          problems
            .map((p) => t.network.sdnProblem(inWords(withVnetNames(config, p.text), locale)))
            .join('; '),
        ),
        inputs: { problems: problems.map((p) => p.message).join('|') },
      };
    },
  },
  {
    id: 'network.sdn-for-cluster',
    category: 'network',
    step: 'network',
    field: 'network.stack',
    docs: DOCS.sdnZones,
    evaluate: ({ config, d, t }) =>
      d.isCluster && config.network.stack !== 'sdn'
        ? {
            severity: 'info',
            title: t.network['network.sdn-for-cluster'].title,
            detail: t.network['network.sdn-for-cluster'].detail,
            inputs: { stack: config.network.stack, cluster: true },
          }
        : null,
  },
  {
    id: 'sdn.vlan-switch',
    category: 'network',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.sdnVlanZone,
    evaluate: ({ config, t }) =>
      config.network.stack === 'sdn' &&
      config.network.sdn.zoneType === 'vlan' &&
      !config.network.switch.vlan8021q
        ? {
            severity: 'warning',
            title: t.network['sdn.vlan-switch'].title,
            detail: t.network['sdn.vlan-switch'].detail,
            inputs: { zone: 'vlan', vlan: false },
          }
        : null,
  },
  {
    // Only where faster ports for VM traffic exist: without them there is nothing to move to.
    id: 'sdn.slow-tunnels',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.sdnVxlanZone,
    evaluate: ({ config, d, t }) => {
      const { stack, sdn } = config.network;
      if (stack !== 'sdn' || !usesVni(sdn.zoneType) || !d.isCluster) return null;
      const plan = planNetwork(config);
      const mgmt = plan.assignments.find((a) => a.role === 'management')?.link;
      const tunnels = plan.links.find((l) => l.name === mgmt);
      const vm = plan.links.find((l) => l.purposes.includes('frontend'));
      if (!tunnels || !vm || tunnels.gbps >= 10 || vm.gbps <= tunnels.gbps) return null;
      const r = t.network['sdn.slow-tunnels'];
      const zone = SDN_ZONE_LABEL[sdn.zoneType];
      return {
        severity: 'warning',
        title: r.title(zone, tunnels.gbps),
        detail: r.detail(tunnels.name, tunnels.gbps, vm.name, vm.gbps),
        inputs: { zone: sdn.zoneType, tunnels: tunnels.gbps, vm: vm.gbps },
      };
    },
  },
  {
    id: 'network.vlan-aware-without-8021q',
    category: 'network',
    step: 'backup',
    field: 'backup.features.vlanAwareBridges',
    docs: DOCS.vlan,
    evaluate: ({ config, t }) =>
      config.backup.features.vlanAwareBridges && !config.network.switch.vlan8021q
        ? {
            severity: 'warning',
            title: t.network['network.vlan-aware-without-8021q'].title,
            detail: t.network['network.vlan-aware-without-8021q'].detail,
            inputs: { vlanAware: true, vlan: false },
          }
        : null,
  },
  {
    id: 'network.host-names',
    category: 'network',
    step: 'network',
    field: 'network.naming.pattern',
    docs: DOCS.preparingNodes,
    overridable: false,
    evaluate: ({ config, t }) => {
      const names = duplicateNames(config);
      if (names.length === 0) return null;
      return {
        severity: 'critical',
        title: t.network['network.host-names'].title,
        detail: t.network['network.host-names'].detail(names.join(', ')),
        inputs: { names: names.join(',') },
      };
    },
  },
  {
    id: 'network.nic-names',
    category: 'network',
    step: 'network',
    field: 'network.nicNames',
    docs: DOCS.nicNames,
    overridable: false,
    evaluate: ({ config, t }) => {
      const problems = nicNameProblems(config);
      if (problems.length === 0) return null;
      return {
        severity: 'critical',
        title: t.network['network.nic-names'].title(problems.length),
        detail: t.network['network.nic-names'].detail(
          problems.map((p) => ({
            where: `${p.node === null ? '' : `${hostName(config, p.node)} `}${p.nic.slot}`,
            message: p.message,
          })),
        ),
        inputs: { names: problems.map((p) => `${p.node ?? '*'}:${p.nic.name}`).join(',') },
      };
    },
  },
  {
    id: 'network.port-layout',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.bond,
    overridable: false,
    evaluate: ({ config, t }) => {
      const problems = portLayoutProblems(config);
      if (problems.length === 0) return null;
      return {
        severity: problems.some((p) => p.code === 'noFrontend' || p.code === 'missingPorts')
          ? 'critical'
          : 'warning',
        title: t.network['network.port-layout'].title,
        detail: t.network['network.port-layout'].detail(problems),
        inputs: { problems: problems.map((p) => JSON.stringify(p)).join(',') },
      };
    },
  },
  {
    id: 'network.subnets',
    category: 'network',
    step: 'network',
    field: 'network.addressing.networks',
    docs: DOCS.networkConfig,
    overridable: false,
    evaluate: ({ config, t, locale }) => {
      const problems = subnetProblems(config, planNetwork(config));
      if (!problems.length) return null;
      const M = MESSAGES[locale];
      const name = (n: TrafficRole | 'oob') =>
        n === 'oob' ? M.engine.network.ipPlan.oob : M.common.labels.trafficRole[n];
      const r = t.network['network.subnets'];
      // An address of a server, not the network: it is entered in the list of the servers.
      const onServers = problems.every(
        (p) => p.code === 'gatewayIsServer' || p.code === 'sameAddress',
      );
      return {
        severity: 'critical',
        title: r.title,
        detail: (onServers ? r.detailServers : r.detail)(problems.map((p) => t.network.subnetProblem(p, name)).join('; ')), // prettier-ignore
        ...(onServers && { field: 'network.addressing.own' }),
        inputs: { problems: problems.map((p) => Object.values(p).join(' ')).join('|') },
      };
    },
  },
  {
    id: 'network.collision',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.addressing.networks',
    docs: DOCS.vlan,
    evaluate: ({ config, t, locale }) => {
      const pairs = networkCollisions(config);
      if (!pairs.length) return null;
      const name = MESSAGES[locale].common.labels.trafficRole;
      const r = t.network['network.collision'];
      return {
        // The guests have no address in the plan; a network of the servers would be missing.
        severity: pairs.some((p) => p.role !== 'vm') ? 'critical' : 'warning',
        title: r.title,
        detail: r.detail(
          pairs
            .map((p) =>
              p.vlan === null
                ? r.untagged(name[p.role], name[p.with])
                : r.vlan(name[p.role], name[p.with], p.vlan),
            )
            .join('; '),
        ),
        inputs: { pairs: pairs.map((p) => `${p.role}+${p.with}:${p.vlan}`).join('|') },
      };
    },
  },
  {
    id: 'network.address-conflict',
    category: 'network',
    step: 'network',
    field: 'network.addressing.devices',
    docs: DOCS.networkConfig,
    overridable: false,
    evaluate: ({ config, t, locale }) => {
      const conflicts = deviceConflicts(config, planNetwork(config), locale);
      if (!conflicts.length) return null;
      const r = t.network['network.address-conflict'];
      return {
        severity: 'critical',
        title: r.title,
        detail: r.detail(conflicts.map((c) => r.conflict(c.address, c.device, c.other)).join('; ')),
        inputs: { addresses: conflicts.map((c) => c.address).join('|') },
        field: deviceField(conflicts[0]!.key),
        also: enteredAt(planDevices(config, planNetwork(config), locale).filter((d) => conflicts.some((c) => c.address === d.address))), // prettier-ignore
      };
    },
  },
  {
    // It would ask itself, and the others a server that has the time from nobody.
    id: 'network.time-server-here',
    category: 'network',
    step: 'network',
    field: 'network.addressing.timeServers',
    docs: DOCS.timeSync,
    evaluate: ({ config, t }) => {
      const plan = planNetwork(config);
      const list = config.network.addressing.timeServers ?? [];
      const wrong = allNodes(config).flatMap((n) => {
        const own = plan.assignments.map((a) => roleIp(plan, a.role, n));
        return list.filter((x) => own.includes(x)).map((x) => ({ x, host: n.hostname }));
      });
      if (wrong.length === 0) return null;
      const r = t.network['network.time-server-here'];
      return {
        ...{ severity: 'warning', title: r.title },
        detail: r.detail(wrong.map((w) => r.one(w.x, w.host)).join('; ')),
        inputs: { wrong: wrong.map((w) => `${w.x}=${w.host}`).join('|') },
      };
    },
  },
  {
    id: 'network.address-outside',
    category: 'network',
    step: 'network',
    field: 'network.addressing.devices',
    docs: DOCS.networkConfig,
    evaluate: ({ config, live, t, locale }): RuleHit | null => {
      // Servers with an address in the device's network reach it directly.
      const direct = (ip: string) =>
        !!live &&
        live.servers.every((s) =>
          s.live.ifaces.some((i) => i.addrs.some((a) => containsIp(networkCidr(a), ip))),
        );
      const plan = planNetwork(config);
      // So do those of a design, where every one of them gets an address there (round 32).
      const planned = (ip: string) =>
        ownNetworks(plan).some((n) => n.subnet && containsIp(n.subnet, ip));
      const devices = outsideDevices(config, plan, locale).filter((x) => !direct(x.address) && !planned(x.address)); // prettier-ignore
      // At another place, but with an address of a network that is here.
      const far = farDevicesHere(config, plan, locale);
      if (!devices.length && far.length) {
        const r = t.network['network.address-outside'];
        return {
          ...{ severity: 'warning', title: r.titleFar },
          detail: r.detailFar(far.map((x) => `${x.label} (${x.address})`).join(', ')),
          inputs: { far: far.map((x) => `${x.key}=${x.address}`).join('|') },
          field: deviceField(far[0]!.key),
          also: enteredAt(far),
        };
      }
      const r = t.network['network.address-outside'];
      if (!devices.length) return null;
      return {
        // Of one that runs, its way over the router works every day: nobody is told to move it.
        severity: config.meta.running ? 'info' : 'warning',
        title: config.meta.running ? r.titleRuns : r.title,
        detail: config.meta.running
          ? r.detailRuns(
              devices.map((d) => r.device(d.label, d.address, d.network!.subnet)).join('; '),
            )
          : r.detail(
              // prettier-ignore
              devices.map((d) => r.device(d.label, d.address, d.network!.subnet)).join('; '),
              freeAddressIn(config, plan, devices[0]!.network!.subnet) ?? '',
            ),
        inputs: { addresses: devices.map((d) => `${d.key}=${d.address}`).join('|') },
        field: deviceField(devices[0]!.key),
        also: enteredAt(devices),
      };
    },
  },
  {
    // A rule of its own: whoever accepted another device outside its network must still hear of it.
    id: 'network.storage-beside',
    category: 'network',
    step: 'network',
    field: 'network.addressing.devices',
    docs: DOCS.networkConfig,
    evaluate: ({ config, t, locale }): RuleHit | null => {
      const beside = outsideDevices(config, planNetwork(config), locale).filter(
        (x) =>
          (x.ref.kind === 'nas' || x.ref.kind === 'portal') &&
          x.network !== null &&
          x.network.role !== 'management',
      );
      if (beside.length === 0) return null;
      const r = t.network['network.storage-beside'];
      return {
        ...{ severity: 'info', title: r.title },
        detail: r.detail(
          beside
            .map((d) =>
              t.network['network.address-outside'].device(d.label, d.address, d.network!.subnet),
            ) // prettier-ignore
            .join('; '),
        ),
        inputs: { beside: beside.map((d) => `${d.key}=${d.address}`).join('|') },
        field: deviceField(beside[0]!.key),
      };
    },
  },
  {
    id: 'network.switch-ports',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    overridable: false,
    evaluate: ({ config, t, locale }): RuleHit | null => {
      const plan = planNetwork(config);
      // Where the switches are drawn, their own ports count.
      const drawn = switchFaces(config, plan, {}, locale).filter((f) => f.homeless.length > 0);
      const x = t.network['network.switch-ports'];
      const unfit = drawn.flatMap((f) => f.unfit);
      const speedOf = (c: { speed: NicSpeed | null }) =>
        MESSAGES[locale].common.num(NIC_SPEED_LABEL[c.speed!]);
      // There are ports enough: they only have the other socket.
      if (unfit.length > 0 && unfit.length === drawn.flatMap((f) => f.homeless).length)
        return {
          severity: 'critical',
          title: x.socketTitle(unfit.length),
          detail: x.socket(
            drawn.map((f) => x.socketAt(f.title, f.unfit[0]!.plug === 'sfp' ? 'RJ45' : 'SFP+', f.unfit.map(cableName).join(', '))).join('; '), // prettier-ignore
            unfit.some((c) => c.plug === 'sfp' && c.of === 'server'),
          ),
          inputs: {
            homeless: drawn.flatMap((f) => f.homeless.map((c) => `${f.id}/${c.key}`)).join('|'),
          },
        };
      if (drawn.length > 0) {
        const what = drawn.map((f) => `${f.title}: ${f.homeless.map(cableName).join(', ')}`);
        return {
          severity: 'critical',
          title: x.noPortTitle(drawn.flatMap((f) => f.homeless).length),
          detail: drawn.every(slowSlots) ? x.slowSlot(what.join('; '), speedOf(drawn[0]!.homeless[0]!), speedOf(drawn[0]!.ports.find((p) => !p.cable && p.plug === 'rj45' && p.speed !== '1G')!)) : x.noPort(what.join('; ')), // prettier-ignore
          inputs: {
            homeless: drawn.flatMap((f) => f.homeless.map((c) => `${f.id}/${c.key}`)).join('|'),
          },
        };
      }
      if (Object.keys(config.switchFaces?.faces ?? {}).length > 0) return null;
      const ports = switchPortPlan(config, plan);
      const over = overfullSwitches(ports);
      if (over.length === 0) return null;
      const needed = Math.max(...over.map((s) => s.total));
      return {
        severity: 'critical',
        title: t.network['network.switch-ports'].title,
        detail: t.network['network.switch-ports'].detail(
          needed,
          ports.available,
          over.map((s) => s.name ?? s.letter),
          ports.switches.length,
        ),
        inputs: { needed, available: ports.available },
      };
    },
  },
  {
    // The drawing marks each of them; who does not open it would order the parts all the same.
    id: 'network.slow-switch-ports',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }): RuleHit | null => {
      if (!config.switchFaces) return null;
      const faces = switchFaces(config, planNetwork(config), {}, locale);
      const slow = slowPorts(faces);
      const links = slowLinks(faces);
      if (slow.length + links.length === 0) return null;
      const r = t.network['network.slow-switch-ports'];
      const speed = (s: NicSpeed) => MESSAGES[locale].common.num(NIC_SPEED_LABEL[s]);
      return {
        severity: 'warning',
        title: r.title(new Set([...slow, ...links].map((x) => cableOnce(x.face, x.port.cable!))).size), // prettier-ignore
        detail: r.detail(slow.length > 0, links.length > 0, slow.some((x) => x.port.plug === 'sfp' && x.port.cable?.of === 'server' && x.port.cable.speed === '25G')), // prettier-ignore
        items: [...slow, ...links].map(({ face, port }) => ({
          name: r.port(face.title, port.label, cableName(port.cable!), speed(port.speed), port.slow ? speed(port.cable!.speed!) : null), // prettier-ignore
        })),
        inputs: {
          ports: [...slow, ...links].map((x) => `${x.face.id}/${x.port.number}`).join(','),
        },
      };
    },
  },
  {
    id: 'network.switch-alone',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }): RuleHit | null => {
      const switches = networkSwitches(config).map(switchId);
      if (switches.length < 3) return null;
      const alone = switchFaces(config, planNetwork(config), {}, locale).filter(
        (f) => switches.includes(f.id) && f.cables.length === 0,
      );
      if (alone.length === 0) return null;
      const r = t.network['network.switch-alone'];
      return {
        severity: 'warning',
        title: r.title(alone.map((f) => f.title).join(', ')),
        detail: r.detail,
        inputs: { switches: alone.map((f) => f.id).join(',') },
      };
    },
  },
  {
    // It serves the network it stands on: a full stop is hard to get out of.
    id: 'network.firewall-vm',
    category: 'spof',
    step: 'network',
    field: 'network.router',
    docs: DOCS.guestStartup,
    evaluate: ({ config, d, t }) => {
      const router = routerOf(config);
      // Nothing to say as long as nobody has told what connects the networks.
      if (!router) return undefined;
      if (isRouterDevice(router)) return null;
      const r = t.network['network.firewall-vm'];
      const pair = isRouterPair(router);
      return {
        severity: pair ? 'info' : 'warning',
        title: r.title,
        detail: r.detail(d.isCluster, pair),
        inputs: { place: 'vm', pair },
      };
    },
  },
  {
    // Two switches do not help what hangs on one of them.
    id: 'spof.router-one-switch',
    category: 'spof',
    step: 'network',
    field: 'network.router',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const router = routerOf(config);
      if (!router || !isRouterDevice(router) || switchCount(config) < 2) return undefined;
      const [at, other] = routerSwitches(config);
      if (at === undefined || other !== undefined) return null;
      const r = t.network['spof.router-one-switch'];
      const letter = letterOf(config, at);
      return {
        severity: config.cluster.haRequired && router.kind === 'firewall' ? 'warning' : 'info',
        // Of a cluster that runs, a switch nobody has touched is no cable somebody saw (round 32).
        title: `${r.title[router.kind](switchWord(config, at))}${isAssumed(config) ? ` (${t.network['spof.single-router'].assumed})` : ''}`,
        detail: r.detail[router.kind],
        inputs: { kind: router.kind, switch: letter },
      };
    },
  },
  {
    // Counted before it is ordered: a line between buildings is no patch cable.
    id: 'rooms.between',
    category: 'network',
    step: 'rooms',
    field: 'rooms.between',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const links = roomLinks(config, planNetwork(config));
      const { between } = config.rooms;
      if (!links?.lines.length || !between) return undefined;
      const gap = roomLinkGap(config, links);
      if (!gap) return null;
      const r = t.network['rooms.between'];
      return {
        severity: gap === 'copper' ? 'warning' : 'critical',
        title: r.title[gap],
        detail:
          gap === 'fibres'
            ? r.fewFibres(links.fibres, between.fibres)
            : gap === 'copper'
              ? r.copper(
                  links.copper + links.fixed,
                  switchCount(config) > 1 && switchRoom(config, 0) !== switchRoom(config, 1),
                )
              : r.none(links.fibres, links.copper + links.fixed),
        inputs: { gap, fibres: links.fibres, copper: links.copper + links.fixed },
        // Where the kind of a cable is chosen, not where the rooms are.
        ...(gap === 'copper' ? { field: 'network.nicGroups' } : {}),
      };
    },
  },
  {
    // The plug decides: a jack takes no SFP plug, and a slot an RJ45 cable only with a module.
    id: 'network.plug-fits',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }) => {
      if (!config.switchFaces) return undefined;
      const wrong = switchFaces(config, planNetwork(config), {}, locale).flatMap((f) =>
        f.ports.flatMap((p) => {
          const { cable, misfit } = p;
          if (!cable || !misfit) return [];
          const has = plugName(cable.plug!, cable.speed ?? p.speed);
          return [{ misfit, has, once: cableOnce(f, cable), port: p.label, takes: plugName(p.plug, p.speed), face: f.title, cable: cableName(cable) }]; // prettier-ignore
        }),
      );
      if (wrong.length === 0) return null;
      const r = t.network['network.plug-fits'];
      const some = (m: Misfit) => wrong.some((w) => w.misfit === m);
      // One between two switches has two ends and is one cable.
      const onlyModules = wrong.every((w) => w.misfit === 'module');
      // Those that only need a module do fit then: they are not counted with the others.
      const count = new Set(wrong.filter((w) => onlyModules || w.misfit !== 'module').map((w) => w.once)).size; // prettier-ignore
      return {
        // The modules are on the order list: with them it works.
        severity: some('no') || some('optics') ? 'critical' : 'info',
        title: r.title(count, onlyModules),
        detail: r.detail({ no: some('no'), module: some('module'), optics: some('optics') }),
        items: wrong.map((w) => ({ name: w.cable, note: r.item(w.face, w.port, w.has, w.takes) })),
        inputs: { cables: wrong.map((w) => w.cable).join('|') },
      };
    },
  },
  {
    id: 'spof.single-router',
    category: 'spof',
    step: 'network',
    field: 'network.router',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const router = routerOf(config);
      if (!router || !isRouterDevice(router)) return undefined;
      if (isRouterPair(router)) return null;
      const r = t.network['spof.single-router'];
      const ha = config.cluster.haRequired;
      return {
        // The line to the internet is there once too; a firewall is a choice.
        severity: ha && router.kind === 'firewall' ? 'warning' : 'info',
        title: `${r.title[router.kind]}${isAssumed(config) ? ` (${r.assumed})` : ''}`,
        detail: r.detail[router.kind],
        inputs: { kind: router.kind, ha },
      };
    },
  },
  {
    // The box of an internet line often knows one network only, and lets everything pass.
    id: 'network.router-many',
    category: 'network',
    step: 'network',
    field: 'network.have.router',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t, locale }) => {
      const router = routerOf(config);
      if (router?.kind !== 'router') return undefined;
      // All it connects, as the drawing counts them; remote maintenance alone would ask nothing of it.
      const nets = routedNetworks(config, planNetwork(config)).filter((n) => n.by === 'router');
      if (nets.filter((n) => n.key !== 'oob').length < 2) return null;
      const r = t.network['network.router-many'];
      return {
        // A question to whoever knows the box, and no mistake: whoever says nothing is not better off.
        severity: 'info',
        title: r.title(nets.length),
        detail: r.detail(nets.map((n) => networkLabel(n, locale)).join(', ')),
        inputs: { nets: nets.map((n) => n.key).join() },
      };
    },
  },
  {
    // Two VMs only help when they are not lost together.
    id: 'live.firewall-together',
    category: 'spof',
    step: 'network',
    field: 'network.router',
    live: 'guests',
    docs: DOCS.haRules,
    evaluate: ({ config, d, live, t }) => {
      const router = routerOf(config);
      if (!router || isRouterDevice(router) || !isRouterPair(router)) return undefined;
      const r = t.live['live.firewall-together'];
      const hit = (host: string) => ({
        severity: 'warning' as const,
        title: r.title(host),
        detail: d.isCluster ? r.detail : r.detailAlone,
        inputs: { host },
      });
      if (!d.isCluster) return hit(allNodes(config)[0]!.hostname);
      const on = (live?.guests ?? []).filter((g) => router.guests.includes(g.id));
      if (on.length < 2) return undefined;
      return on.every((g) => g.node === on[0]!.node) ? hit(on[0]!.node) : null;
    },
  },
  {
    id: 'live.firewall-start',
    category: 'operations',
    step: 'network',
    field: 'network.router',
    live: 'guests',
    docs: DOCS.guestStartup,
    evaluate: ({ config, live, t }) => {
      const router = routerOf(config);
      if (!router || isRouterDevice(router)) return undefined;
      const mine = (live?.guests ?? []).filter((g) => router.guests.includes(g.id) && g.check);
      if (mine.length === 0) return undefined;
      const off = mine.filter((g) => !g.check!.onboot && !live!.ha.has(g.id));
      if (off.length === 0) return null;
      const r = t.live['live.firewall-start'];
      return {
        severity: 'warning',
        title: r.title,
        detail: r.detail,
        items: off.map((g) => ({ name: g.name, guest: g.id })),
        inputs: { guests: off.map((g) => g.id).join(',') },
      };
    },
  },
];
