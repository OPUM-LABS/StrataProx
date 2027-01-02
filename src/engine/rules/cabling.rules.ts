// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement, maintenanceNet } from '../../model/maintenance.ts';
import { canLacp } from '../../model/switches.ts';
import { linkedPairs } from '../peerFailure.ts';
import { plainTogether } from '../plainVlans.ts';
import { DEFAULT_BRIDGE } from '../../model/schema.ts';
import type { ProjectConfig, TrafficRole } from '../../model/schema.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { isRouterDevice, routerOf } from '../../model/router.ts';
import { canVlan, networkSwitches, onlyForMaintenance, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
import { MESSAGES } from '../../i18n/messages.ts';
import { guestVlans } from '../guestVlans.ts';
import { allNodes } from '../networkRenderer.ts';
import { planNetwork, type NetworkPlan } from '../networkGenerator.ts';
import { networkRows } from '../networks.ts';
import { withFastStorage } from '../portPlan.ts';
import { portVlans } from '../portVlans.ts';
import { isOobCut, routedNetworks } from '../router.ts';
import { cableName, portsBeyond, switchFaces } from '../switchFaces.ts';
import { peerPairs, reach, tooLongCables } from '../cables.ts';
import { routerLinks } from '../switchFailure.ts';
import { switchLoop } from '../switchLoop.ts';
import { cutOffServers, switchesApart } from '../switchNet.ts';
import { allRows, switchPortPlan } from '../switchPortPlan.ts';
import { switchWord } from '../switchNames.ts';
import { DOCS, type Rule } from './types.ts';

/**
 * Checks on what only shows when all cables are looked at together: whether every network gets
 * through from switch to switch, and stays apart from the others. They came from four people who
 * tried to build what StrataProx had planned (2026-12-29).
 */

const HEAVY: readonly TrafficRole[] = ['migration', 'storage', 'cephPublic', 'cephCluster'];

/** VLANs of the guests, with what they are called. */
function guestNetworks(
  c: ProjectConfig,
  plan: NetworkPlan,
): { vlan: number | null; name: string }[] {
  // prettier-ignore
  const { stack, sdn } = c.network;
  const beside = guestVlans(c).map((v) => ({ vlan: v.vlan, name: v.name || `VLAN ${v.vlan}` }));
  if (stack === 'sdn')
    return [...(sdn.zoneType === 'vlan' ? sdn.vnets.map((v) => ({ vlan: v.tag, name: v.alias || v.id })) : []), ...beside]; // prettier-ignore
  const vm = plan.assignments.find((a) => a.role === 'vm');
  return [
    ...(vm?.vlan ? [{ vlan: vm.vlan, name: '' }] : []),
    ...beside,
  ];
}

/** Networks of the servers with a line of their own, and the number of each. */
const ownVlans = (c: ProjectConfig, plan: NetworkPlan) =>
  networkRows(c, plan).flatMap((r) =>
    r.kind === 'own' && r.role !== 'vm' && r.link !== 'mesh'
      ? [{ role: r.role, link: r.link, vlan: c.network.addressing.vlans[r.role].id }]
      : [],
  );

export const cablingRules: Rule[] = [
  {
    // It would be ordered, and nobody makes it.
    id: 'network.cable-too-long',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const long = tooLongCables(config, planNetwork(config));
      if (long.length === 0) return null;
      const r = t.network['network.cable-too-long'];
      const what = [...new Set(long.map((x) => r.cable(x.cable.kind, NIC_SPEED_LABEL[x.speed], x.cable.lengthM, reach(x.cable.kind, x.speed))))]; // prettier-ignore
      return {
        ...{ severity: 'warning', title: r.title },
        detail: r.detail(what.join('; ')),
        inputs: { cables: what.join('|') },
      };
    },
  },
  {
    id: 'network.pair-one-cable',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    evaluate: ({ config, t }) => {
      // One somebody plugged in by hand is a second one, too. Two that cannot act as one need the
      // second one even more: nothing changes over when the only one breaks (round 28).
      const one = linkedPairs(config).filter((x) => x.cables === 1 && x.pair.every((i) => i < 2));
      const pairs = one.map((x) => x.pair);
      if (pairs.length === 0) return null;
      const r = t.network['network.pair-one-cable'];
      const plain = !pairs.some((p) => peerPairs(config).some((q) => q.toSorted().join() === p.toSorted().join())); // prettier-ignore
      return {
        ...{ severity: 'warning', title: plain ? r.titlePlain : r.title, detail: plain ? r.detailPlain(pairs.flat().every((i) => canLacp(config, i))) : r.detail }, // prettier-ignore
        inputs: { pairs: pairs.map((p) => p.join('-')).join('|') },
      };
    },
  },
  {
    // Two ways between the same switches that are not one: a loop, or a cable that does nothing.
    id: 'network.switch-loop',
    category: 'network',
    step: 'network',
    field: 'network.switch.portsPerSwitch',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }) => {
      const loop = switchLoop(config, planNetwork(config), locale);
      if (!loop) return null;
      const r = t.network['network.switch-loop'];
      return {
        ...{ severity: 'warning', title: r.title(loop.switches.join(', ')) },
        detail: `${r.detail} ${r.why[loop.why]}`,
        inputs: { switches: loop.switches.join('|'), why: loop.why },
      };
    },
  },
  {
    // Nobody has said which ports the switches of a running cluster have.
    id: 'network.switch-more-ports',
    category: 'network',
    step: 'network',
    field: 'network.switch.cables',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }) => {
      const { drawn } = config.network.switch;
      if (!drawn) return undefined;
      const more = portsBeyond(config, planNetwork(config), locale)
        .filter((s) => drawn[s.id])
        .map((s) => ({
          title: s.title,
          speeds: [...new Set(s.ports.map((p) => NIC_SPEED_LABEL[p.speed]))].join(', '),
        }));
      if (more.length === 0) return null;
      const r = t.network['network.switch-more-ports'];
      return {
        ...{ severity: 'warning', title: r.title(more.map((m) => m.title).join(', ')) },
        detail: r.detail(more.map((m) => `${m.title}: ${m.speeds}`).join('; ')),
        inputs: { switches: more.map((m) => m.title).join(',') },
      };
    },
  },
  {
    id: 'network.switches-apart',
    category: 'network',
    step: 'network',
    field: 'network.switch.cables',
    docs: DOCS.bond,
    evaluate: ({ config, t, locale }) => {
      if (networkSwitches(config).length < 2) return undefined;
      const plan = planNetwork(config);
      const faces = switchFaces(config, plan, {}, locale, true);
      const apart = switchesApart(config, faces, portVlans(config, plan, faces));
      if (apart.length === 0) return null;
      const r = t.network['network.switches-apart'];
      const name = (i: number) => switchWord(config, i);
      const hosts = allNodes(config);
      // Not only once something fails: these servers do not find the others at all.
      const cut = [...new Set(cutOffServers(config, plan).flatMap((x) => x.nodes))];
      const servers = cut.map((n) => hosts[n - 1]!.hostname);
      const switches = apart.flatMap((a) => a.switches);
      const shared = apart.some((a) => a.vlans.length > 0);
      return {
        // What was read from running servers says nothing about the cables between their switches.
        severity: servers.length > 0 ? 'critical' : config.meta.running ? 'info' : 'warning',
        title: r.title(switches.map(name).join(', ')),
        detail: r.detail(shared, servers.join(', ')),
        inputs: { switches: switches.join(), servers: servers.join() },
      };
    },
  },
  {
    // A switch that knows no VLANs beside one that does: one network has two names.
    id: 'network.vlan-mixed',
    category: 'network',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.vlan,
    evaluate: ({ config, t }) => {
      const all = networkSwitches(config);
      const cannot = all.filter((i) => !canVlan(config, i));
      if (cannot.length === 0 || cannot.length === all.length) return undefined;
      const { switches } = switchPortPlan(config, planNetwork(config));
      const numbered = (i: number) =>
        allRows(switches.find((s) => s.index === i)!).some(
          (x) => x.tagged.length > 0 || typeof x.untagged === 'number',
        );
      const used = cannot.filter((i) => allRows(switches.find((s) => s.index === i)!).length > 0);
      if (used.length === 0 || !all.some(numbered)) return null;
      const r = t.network['network.vlan-mixed'];
      const names = used.map((i) => switchWord(config, i)).join(', ');
      return {
        severity: 'critical',
        title: r.title(names),
        detail: r.detail(names),
        inputs: { switches: used.join() },
      };
    },
  },
  {
    // Over a cable to the internet router no server finds another one.
    id: 'network.router-port',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t, locale }) => {
      const plan = planNetwork(config);
      const label = MESSAGES[locale].common.labels.trafficRole;
      const hits = routerLinks(plan).flatMap((l) => {
        const names = [
          ...plan.assignments
            .filter((a) => a.link === l.name && a.role !== 'vm' && !a.sharesAddressWith)
            .map((a) => label[a.role]),
          ...plan.nets.filter((n) => n.link === l.name).map((n) => n.name || `VLAN ${n.vlan}`),
        ];
        return names.length > 0 ? [{ port: l.name, names: names.join(', ') }] : [];
      });
      if (hits.length === 0) return null;
      const r = t.network['network.router-port'];
      return {
        severity: 'critical',
        title: r.title(hits.map((h) => h.names).join(', ')),
        detail: r.detail(hits.map((h) => h.port).join(', ')),
        inputs: { hits: hits.map((h) => `${h.port}:${h.names}`).join('|') },
      };
    },
  },
  {
    // Untagged and without a number they are both in the VLAN the switch has for everything.
    id: 'network.plain-together',
    category: 'network',
    step: 'network',
    field: 'network.bridges',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t, locale }) => {
      const nets = plainTogether(config, planNetwork(config), locale);
      if (nets.length === 0) return null;
      const r = t.network['network.plain-together'];
      return {
        // Of switches that run somebody knows how it is: here it only is not written down.
        severity: config.meta.running ? 'info' : 'warning',
        title: r.title(nets.join(', ')),
        detail: config.meta.running ? r.unsaid : r.detail,
        inputs: { nets: nets.join('|') },
      };
    },
  },
  {
    // Whoever sits on that bridge is in the network of the servers.
    id: 'network.bridge-port',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.bridges',
    docs: DOCS.networkConfig,
    evaluate: ({ config, t, locale }) => {
      const more = new Set((config.network.bridges ?? []).map((b) => b.name));
      if (more.size === 0 || config.meta.running) return undefined;
      const plan = planNetwork(config);
      const label = MESSAGES[locale].common.labels.trafficRole;
      const hits = plan.links.flatMap((l) =>
        l.bridge && more.has(l.bridge)
          ? plan.assignments
              .filter(
                (a) =>
                  a.link === l.name &&
                  a.role !== 'vm' &&
                  a.hostAddressed &&
                  a.vlan === null &&
                  !a.sharesAddressWith,
              ) // prettier-ignore
              .map((a) => ({ bridge: l.bridge!, role: a.role, port: l.name }))
          : [],
      );
      if (hits.length === 0) return null;
      const r = t.network['network.bridge-port'];
      const [first] = hits;
      return {
        severity: 'warning',
        title: r.title(first!.bridge, label[first!.role]),
        detail: r.detail(hits.map((h) => r.hit(h.bridge, h.port, label[h.role])).join('; ')),
        inputs: { hits: hits.map((h) => `${h.bridge}:${h.role}`).join() },
      };
    },
  },
  {
    // Who gets there can switch the servers off and see their screens.
    id: 'network.oob-vlan',
    category: 'network',
    step: 'network',
    field: 'network.oob.vlan',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t, locale }) => {
      const beside = inManagement(config);
      const { oob } = config.network;
      if (oob.placement === 'none' || (onlyForMaintenance(config) && !beside)) return undefined;
      const vlan = maintenanceNet(config).id;
      if (!vlan && !beside) return undefined;
      const plan = planNetwork(config);
      const M = MESSAGES[locale].common.labels.trafficRole;
      const same = vlan
        ? [
            ...guestNetworks(config, plan).filter((g) => g.vlan === vlan).map((g) => g.name || M.vm), // prettier-ignore
            ...ownVlans(config, plan)
              .filter((o) => o.vlan === vlan && !(beside && o.role === 'management'))
              .map((o) => M[o.role]),
          ]
        : [];
      if (beside && config.network.addressing.uses?.vm === 'management') same.push(M.vm);
      const others = [...new Set(same)].join(', ');
      const r = t.network['network.oob-vlan'];
      // In the network of the management on purpose: said once, and no fault.
      if (beside && !others)
        return { severity: 'info', title: r.titleManagement, detail: r.detailManagement, field: 'network.oob.uses', inputs: { vlan: vlan ?? 0, with: 'management' } }; // prettier-ignore
      if (!others) return null;
      return {
        severity: 'warning',
        title: r.title(others),
        detail: beside ? r.detailOthers(others) : r.detail(vlan!),
        ...(beside && { field: 'network.oob.uses' }),
        inputs: { vlan: vlan ?? 0, with: same.join() },
      };
    },
  },
  {
    // It is drawn in a port, and nobody has said in which network: the port stays dead (round 30).
    id: 'network.plugged-nowhere',
    category: 'network',
    step: 'network',
    field: 'network.switch.cables',
    docs: DOCS.vlan,
    evaluate: ({ config, t, locale }) => {
      const own = (config.switchFaces?.own ?? []).filter((o) => !o.far && !o.planned);
      if (own.length === 0 || !config.network.switch.vlan8021q) return undefined;
      const plan = planNetwork(config);
      const faces = switchFaces(config, plan, {}, locale);
      const at = portVlans(config, plan, faces);
      const dead = faces.flatMap(
        (f) =>
        f.ports.flatMap((p) => (p.cable && own.some((o) => o.id === p.cable!.key) && !at.get(f.id)?.has(p.cable.key) ? [{ name: cableName(p.cable), port: `${f.title}, ${p.label}` }] : [])), // prettier-ignore
      );
      if (dead.length === 0) return null;
      const r = t.network['network.plugged-nowhere'];
      return {
        severity: 'info',
        title: r.title(dead.length),
        detail: r.detail,
        items: dead.map((x) => ({ name: x.name || x.port, note: x.name ? x.port : '' })),
        inputs: { ports: dead.map((x) => x.port).join('|') },
      };
    },
  },
  {
    // On ports of their own they look apart; for the switch they are one network.
    id: 'network.no-number',
    category: 'network',
    step: 'network',
    field: 'network.addressing.networks',
    docs: DOCS.vlan,
    evaluate: ({ config, t, locale }) => {
      // Of running servers nobody read which VLAN the switch gives a port.
      if (config.meta.running || !config.network.switch.vlan8021q) return undefined;
      const plan = planNetwork(config);
      const M = MESSAGES[locale].common.labels.trafficRole;
      // VLAN 1 is what most switches do with everything that has no number.
      const none = ownVlans(config, plan).filter((o) => o.vlan === null || o.vlan === 1);
      const one = guestNetworks(config, plan).filter((g) => g.vlan === 1);
      if (none.length < 2 && one.length === 0) return null;
      const r = t.network['network.no-number'];
      const names = [...none.map((o) => M[o.role]), ...one.map((g) => g.name || M.vm)];
      return {
        severity: 'warning',
        title: names.length > 1 ? r.title(names.length) : r.one(names[0]!),
        detail: r.detail(names.join(', '), one.length > 0),
        inputs: { networks: [...none.map((o) => o.role), ...one.map((g) => g.name)].join() },
      };
    },
  },
  {
    // The other link keeps the cluster together, but this one is no spare while it is busy.
    id: 'corosync.busy-link',
    ports: true,
    category: 'corosync',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.clusterNetwork,
    evaluate: ({ config, d, t, locale }) => {
      if (!d.isCluster) return undefined;
      const plan = planNetwork(config);
      const rings = plan.assignments.filter((a) => a.role === 'corosync0' || a.role === 'corosync1'); // prettier-ignore
      const busy = rings.flatMap((ring) => {
        const beside = plan.assignments.filter((a) => a.link === ring.link && HEAVY.includes(a.role)); // prettier-ignore
        return beside.length > 0 && ring.link !== 'mesh' ? [{ ring, beside }] : [];
      });
      // With both of them busy it is said that Corosync has none for itself.
      if (busy.length === 0 || busy.length === rings.length) return null;
      const M = MESSAGES[locale].common.labels.trafficRole;
      const r = t.network['corosync.busy-link'];
      const { ring, beside } = busy[0]!;
      const list = [...new Set(beside.map((a) => M[a.role]))].join(', ');
      const gbps = plan.links.find((l) => l.name === ring.link)?.gbps ?? 0;
      return {
        severity: gbps < 10 ? 'warning' : 'info',
        title: r.title(list, M[ring.role]),
        detail: r.detail(ring.link),
        inputs: { link: ring.role, beside: beside.map((a) => a.role).join() },
      };
    },
  },
  {
    id: 'network.storage-behind',
    ports: true,
    category: 'network',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const plan = planNetwork(config);
      const at = (role: TrafficRole) => {
        const link = plan.assignments.find((a) => a.role === role)?.link;
        return plan.links.find((l) => l.name === link);
      };
      const vm = at('vm') ?? plan.links.find((l) => l.bridge === (config.network.bridge ?? DEFAULT_BRIDGE)); // prettier-ignore
      const storage = at('cephPublic') ?? at('storage');
      const speed = (l: typeof vm) => (l ? NIC_SPEED_GBPS[l.members[0]!.speed] : 0);
      if (!vm || !storage || vm === storage || speed(storage) < 10) return undefined;
      if (speed(vm) <= speed(storage) || withFastStorage(config) === null) return null;
      const r = t.network['network.storage-behind'];
      return {
        severity: 'info',
        title: r.title(at('cephPublic') !== undefined),
        detail: r.detail(storage.name, storage.gbps, vm.name, vm.gbps),
        inputs: { storage: storage.gbps, vm: vm.gbps },
      };
    },
  },
  {
    id: 'network.oob-unrouted',
    category: 'network',
    step: 'network',
    field: 'network.router',
    docs: DOCS.networkChoice,
    evaluate: ({ config, t }) => {
      const router = routerOf(config);
      if (!router || !isRouterDevice(router) || !onlyForMaintenance(config)) return undefined;
      const routes = routedNetworks(config, planNetwork(config)).some((n) => n.key === 'oob' && n.by === 'router'); // prettier-ignore
      if (!routes) return undefined;
      // Over another switch it gets there as well.
      if (!isOobCut(config)) return null;
      const r = t.network['network.oob-unrouted'];
      const name = switchWord(config, THIRD_SWITCH);
      return {
        severity: 'info',
        title: r.title[router.kind],
        detail: r.detail(name),
        inputs: { kind: router.kind },
      };
    },
  },
];
