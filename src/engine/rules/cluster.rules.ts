// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { stillToCome } from '../moves.ts';
import { planNetwork } from '../networkGenerator.ts';
import { qdeviceVotesLost } from '../switchNet.ts';
import { KMS_MIN_SERVERS, windowsLicensing } from '../../model/windowsLicensing.ts';
import {
  computeSizing,
  formatGb,
  formatRatio,
  formatShare,
  RAM_TIGHT,
  VCPU_HIGH,
  VCPU_NOTE,
} from '../computeSizing.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { guestLoad } from '../guestLoad.ts';
import {
  allCompute,
  isTwoSites,
  qdeviceFailsWith,
  qdeviceRoom,
  roomSite,
  serversAt,
  siteName,
  siteRoom,
  switchRoom,
  coresPerServer,
} from '../../model/derive.ts';
import { networkSwitches } from '../../model/switches.ts';
import { DOCS, type Rule } from './types.ts';

export const clusterRules: Rule[] = [
  {
    // An imported cluster on it gets live.pve-eol, with its servers.
    id: 'cluster.pve-eol',
    category: 'operations',
    step: 'cluster',
    docs: DOCS.pveSupport,
    evaluate: ({ config, t }) =>
      config.meta.pveVersion === 8 && !config.meta.running
        ? {
            severity: 'warning',
            title: t.cluster['cluster.pve-eol'].title,
            detail: t.cluster['cluster.pve-eol'].detail,
            inputs: { version: 8 },
          }
        : null,
  },
  {
    id: 'quorum.site-loss',
    category: 'quorum',
    step: 'cluster',
    field: 'rooms.servers',
    docs: DOCS.qdevice,
    evaluate: ({ config, d, t }) => {
      if (!isTwoSites(config)) return null;
      // A QDevice in room C keeps its votes when a room fails; one in a server room goes too, and
      // so does one whose only switch stands there.
      const qdevice = d.hasQDevice ? qdeviceRoom(config) : null;
      const plan = planNetwork(config);
      const stops = ([0, 1] as const).filter(
        (s) =>
          d.expectedVotes - serversAt(config, s).length - qdeviceVotesLost(config, plan, s) <
          d.quorum,
      );
      // It stands well, but the servers that are left have no way to it.
      const unreached = (s: 0 | 1) =>
        !qdeviceFailsWith(config, siteRoom(s)) && qdeviceVotesLost(config, plan, s) > 0;
      const tt = t.cluster['quorum.site-loss'];
      if (stops.length === 2)
        return {
          severity: 'critical',
          title: tt.titleBoth,
          detail: !d.hasQDevice
            ? tt.detailBothNoQdevice
            : unreached(0) || unreached(1)
              ? tt.detailQdeviceWay(siteName(config, unreached(0) ? 0 : 1))
              : tt.detailBoth,
          inputs: {
            a: serversAt(config, 0).length,
            b: serversAt(config, 1).length,
            qdevice: qdevice ?? 'none',
          },
        };
      // Whatever the votes say, nobody could count them.
      const switches = networkSwitches(config);
      const rooms = new Set(switches.map((i) => switchRoom(config, i)));
      if (rooms.size === 1) {
        const [room] = rooms;
        const letter = siteName(config, roomSite(room!));
        return {
          severity: config.cluster.haRequired ? 'warning' : 'info',
          title: tt.titleOne(letter),
          detail: tt.detailSwitches(letter, switches.length),
          field: 'rooms.switches',
          inputs: { a: -1, b: -1, qdevice: `switches in ${room!}` },
        };
      }
      if (stops.length === 1) {
        const letter = siteName(config, stops[0]!);
        return {
          severity: config.cluster.haRequired ? 'warning' : 'info',
          title: tt.titleOne(letter),
          detail:
            qdevice === siteRoom(stops[0]!)
              ? tt.detailQdeviceHere(letter)
              : qdeviceFailsWith(config, siteRoom(stops[0]!))
                ? tt.detailQdeviceSwitch(letter)
                : unreached(stops[0]!)
                  ? tt.detailQdeviceWay(letter)
                  : d.isEvenNodeCount
                    ? tt.detailOne(letter)
                    : tt.detailOneOdd(letter),
          inputs: {
            a: serversAt(config, 0).length,
            b: serversAt(config, 1).length,
            qdevice: qdevice ?? 'none',
          },
        };
      }
      return null;
    },
  },
  {
    id: 'quorum.ha-single-node',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.haRequired',
    docs: DOCS.haRequirements,
    overridable: false,
    evaluate: ({ config, d, t }) =>
      config.cluster.haRequired && !d.isCluster
        ? {
            severity: 'critical',
            title: t.cluster['quorum.ha-single-node'].title,
            detail: t.cluster['quorum.ha-single-node'].detail,
            inputs: { ha: true, deployment: 'standalone' },
          }
        : null,
  },
  {
    // The storage would let the VMs start elsewhere, and nobody has asked for it.
    id: 'cluster.ha-off',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.haRequired',
    docs: DOCS.haRequirements,
    evaluate: ({ config, d, t }) => {
      if (!d.isCluster || d.survives === 0 || config.storage.primary === 'local') return undefined;
      if (config.cluster.haRequired) return null;
      const r = t.cluster['cluster.ha-off'];
      // On a cluster that runs it decides what stands still tonight: no mere tip (round 31).
      return { severity: config.meta.running ? 'warning' : 'info', title: r.title, detail: r.detail, inputs: { ha: false } }; // prettier-ignore
    },
  },
  {
    id: 'quorum.two-node-no-qdevice',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdevice,
    evaluate: ({ config, d, t }) =>
      d.isCluster && d.nodeCount === 2 && !d.hasQDevice && !isTwoSites(config)
        ? {
            severity: config.cluster.haRequired ? 'critical' : 'warning',
            title: t.cluster['quorum.two-node-no-qdevice'].title,
            detail: config.cluster.haRequired
              ? t.cluster['quorum.two-node-no-qdevice'].detailHa
              : t.cluster['quorum.two-node-no-qdevice'].detailNoHa,
            inputs: { nodes: 2, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.even-no-qdevice',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdevice,
    evaluate: ({ config, d, t }) =>
      d.isCluster && d.nodeCount >= 4 && d.isEvenNodeCount && !d.hasQDevice && !isTwoSites(config)
        ? {
            severity: config.cluster.haRequired ? 'warning' : 'info',
            title: t.cluster['quorum.even-no-qdevice'].title(d.nodeCount),
            detail: t.cluster['quorum.even-no-qdevice'].detail(d.nodeCount / 2),
            inputs: { nodes: d.nodeCount, qdevice: false, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'quorum.qdevice-odd',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdeviceSupported,
    // On two sites it is the third-site vote that carries either site (quorum.site-loss).
    evaluate: ({ config, d, t }) =>
      d.hasQDevice && !d.isEvenNodeCount && !isTwoSites(config)
        ? {
            severity: 'warning',
            title: t.cluster['quorum.qdevice-odd'].title,
            detail: t.cluster['quorum.qdevice-odd'].detail,
            inputs: { nodes: d.nodeCount, qdevice: true },
          }
        : null,
  },
  {
    // One room: a QDevice beside the servers shares their power and network.
    id: 'quorum.qdevice-room',
    category: 'quorum',
    step: 'cluster',
    field: 'rooms.qdevice',
    docs: DOCS.qdeviceSetup,
    evaluate: ({ config, d, t }) =>
      d.hasQDevice &&
      !isTwoSites(config) &&
      qdeviceRoom(config) !== 'c' &&
      serversAt(config, roomSite(qdeviceRoom(config) as 'a' | 'b')).length > 0
        ? {
            severity: 'info',
            title: t.cluster['quorum.qdevice-room'].title,
            detail: t.cluster['quorum.qdevice-room'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'quorum.qdevice-placement',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdevice',
    docs: DOCS.qdeviceSetup,
    evaluate: ({ d, t }) =>
      d.hasQDevice && d.isEvenNodeCount
        ? {
            severity: 'info',
            title: t.cluster['quorum.qdevice-placement'].title,
            detail: t.cluster['quorum.qdevice-placement'].detail,
            inputs: {},
          }
        : null,
  },
  {
    // With two switches, a QDevice on one link loses its vote when that switch fails.
    id: 'quorum.qdevice-single-uplink',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.qdeviceDualUplink',
    docs: DOCS.qdeviceSetup,
    evaluate: ({ config, d, t }) =>
      d.isCluster &&
      d.hasQDevice &&
      config.network.switch.redundantSwitches &&
      !config.cluster.qdeviceDualUplink
        ? {
            severity: 'warning',
            title: t.cluster['quorum.qdevice-single-uplink'].title,
            detail: t.cluster['quorum.qdevice-single-uplink'].detail,
            inputs: { qdeviceDualUplink: false },
          }
        : null,
  },
  {
    id: 'quorum.large-cluster',
    category: 'quorum',
    step: 'cluster',
    field: 'cluster.nodeCount',
    docs: DOCS.clusterNetwork,
    evaluate: ({ d, t }) =>
      d.nodeCount > 16
        ? {
            severity: 'warning',
            title: t.cluster['quorum.large-cluster'].title(d.nodeCount),
            detail: t.cluster['quorum.large-cluster'].detail,
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },
  {
    id: 'compute.ram-fit',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    docs: DOCS.qmMemory,
    evaluate: ({ config, live, guests, t }) => {
      // `live.ram` looks at each running server; the sum counts once guests are to be added.
      const added = config.cluster.compute.loadFrom === 'guests' && guestLoad(guests, live).planned;
      if (config.meta.running && live?.guests.length && !added) return undefined;
      const s = computeSizing(config);
      if (s.ramUse === null || s.ramUse <= RAM_TIGHT) return null;
      const r = t.cluster['compute.ram-fit'];
      const planned = config.cluster.compute.plannedRamGb;
      return {
        severity: s.ramUse > 1 ? 'critical' : 'warning',
        title:
          s.ramUse > 1
            ? r.titleNoFit(formatGb(planned), formatGb(s.guestRamGb))
            : r.titleTight(formatShare(s.ramUse)),
        detail: r.detail(formatGb(s.reservedGb)),
        inputs: {
          planned,
          ram: config.cluster.compute.ramPerNodeGb,
          nodes: s.nodes,
          reserved: s.reservedGb,
        },
      };
    },
  },
  {
    // Somebody gave a sum first and entered the VMs later: the bigger truth is in the list.
    id: 'compute.load-list',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.loadFrom',
    docs: DOCS.qmMemory,
    evaluate: ({ config, live, guests, moves, t }) => {
      const { compute } = config.cluster;
      if (compute.loadFrom === 'guests' || config.meta.running) return undefined;
      const load = guestLoad(guests, live, moves);
      if (load.count === 0 || (!compute.plannedRamGb && !compute.plannedVcpu)) return undefined;
      const ram = compute.plannedRamGb > 0 && load.memoryGb > compute.plannedRamGb;
      const cpu = compute.plannedVcpu > 0 && load.cores > compute.plannedVcpu;
      if (!ram && !cpu) return null;
      const r = t.cluster['compute.load-list'];
      return {
        severity: 'warning',
        title: ram
          ? r.ram(formatGb(load.memoryGb), formatGb(compute.plannedRamGb))
          : r.cpu(load.cores, compute.plannedVcpu),
        detail: r.detail(load.count),
        inputs: { list: load.memoryGb, own: compute.plannedRamGb, cores: load.cores },
      };
    },
  },
  {
    id: 'compute.ha-headroom',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    docs: DOCS.haRequirements,
    evaluate: ({ config, t }) => {
      const s = computeSizing(config);
      // Only when the load fits at all (compute.ram-fit reports that case).
      if (!s.ha || s.ramUse === null || s.ramUse > 1) return null;
      const after = s.ramUseAfterFailure;
      if (after === null || after <= RAM_TIGHT) return null;
      const r = t.cluster['compute.ha-headroom'];
      return {
        severity: after > 1 ? 'critical' : 'warning',
        title: after > 1 ? r.titleNoFit(formatShare(after)) : r.titleTight(formatShare(after)),
        detail: after > 1 ? r.detailNoFit : r.detailTight,
        inputs: {
          planned: config.cluster.compute.plannedRamGb,
          ram: config.cluster.compute.ramPerNodeGb,
          nodes: s.nodes,
          reserved: s.reservedGb,
        },
      };
    },
  },
  {
    // Two rooms: the other one has to hold every guest.
    id: 'compute.room-headroom',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    docs: DOCS.haRequirements,
    evaluate: ({ config, t }) => {
      if (!isTwoSites(config) || !config.cluster.haRequired) return null;
      const s = computeSizing(config);
      const planned = config.cluster.compute.plannedRamGb;
      if (!s.ramKnown || planned === 0) return undefined;
      const use = ([0, 1] as const).map((site) => {
        const gone = serversAt(config, site);
        const left = s.hosts
          .filter((h) => !gone.includes(h.node))
          .reduce((sum, h) => sum + h.guestGb, 0);
        return { site, share: left > 0 ? planned / left : Infinity };
      });
      const worst = use[0]!.share >= use[1]!.share ? use[0]! : use[1]!;
      if (worst.share <= 1) return null;
      const r = t.cluster['compute.room-headroom'];
      return {
        severity: 'warning',
        title: r.title(siteName(config, worst.site)),
        detail: r.detail(Number.isFinite(worst.share) ? formatShare(worst.share) : '–'),
        inputs: { planned, site: worst.site },
      };
    },
  },
  {
    id: 'compute.guest-fit',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.ramPerNodeGb',
    docs: DOCS.qmMemory,
    evaluate: ({ config, live, guests: own, moves, t, locale }) => {
      // Those that are still to move here need a server that is large enough, too.
      const known = new Set([...own, ...(live?.guests ?? [])].map((g) => g.id));
      const coming = stillToCome(moves, known).map((m) => ({ id: -1, name: m.name, cores: m.cores, memoryGb: m.memoryGb, kind: 'linux' as const, ha: false, draft: false })); // prettier-ignore
      const guests = [...own, ...coming];
      const hosts = computeSizing(config).hosts;
      const compute = allCompute(config);
      if (compute.some((c) => c.ramPerNodeGb === 0)) return undefined;
      const r = t.cluster['compute.guest-fit'];
      // One that runs has shown that it fits.
      const runs = new Set(live?.guests.filter((g) => g.running).map((g) => g.id));
      const cores = compute.map((c) => c.cores);
      const threads = Math.max(...cores) * 2;
      const real = guests.filter((g) => !g.draft && !runs.has(g.id));
      const num = (gb: number) => MESSAGES[locale].common.num(formatGb(gb));
      const largest = Math.max(...hosts.map((h) => h.guestGb));
      const tooBig = real.flatMap((g) => {
        // Proxmox VE starts no VM with more vCPUs than the server has threads.
        const cpu = g.kind !== 'container' && cores.every((c) => c > 0) && g.cores > threads;
        if (g.memoryGb <= largest && !cpu) return [];
        const note = cpu ? r.cores(g.cores, threads) : r.memory(num(g.memoryGb));
        return [{ name: g.name, ...(g.id > 0 && { guest: g.id }), note }];
      });
      // HA needs a second server that is large enough.
      const alone = real
        .filter(
          (g) => g.ha && hosts.length > 1 && !tooBig.some((x) => 'guest' in x && x.guest === g.id),
        )
        .filter((g) => hosts.filter((h) => h.guestGb >= g.memoryGb).length < 2)
        .map((g) => ({ name: g.name, guest: g.id, note: r.memory(num(g.memoryGb)) }));
      const items = tooBig.length > 0 ? tooBig : alone;
      if (items.length === 0) return guests.length > 0 ? null : undefined;
      return {
        severity: tooBig.length > 0 ? 'critical' : 'warning',
        title: tooBig.length > 0 ? r.title(items.length) : r.titleHa(items.length),
        detail: tooBig.length > 0 ? r.detail(num(largest)) : r.detailHa,
        items,
        inputs: { guests: items.map((i) => `${i.guest}: ${i.note}`).join(','), largest },
      };
    },
  },
  {
    id: 'compute.vcpu-ratio',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedVcpu',
    docs: DOCS.qmCpu,
    evaluate: ({ config, t }) => {
      const s = computeSizing(config);
      const ratio = s.ha ? s.vcpuRatioAfterFailure : s.vcpuRatio;
      if (ratio === null || ratio <= VCPU_NOTE) return null;
      const r = t.cluster['compute.vcpu-ratio'];
      return {
        severity: ratio > VCPU_HIGH ? 'warning' : 'info',
        title: r.title(formatRatio(ratio)),
        detail: r.detail(s.ha),
        inputs: {
          vcpu: config.cluster.compute.plannedVcpu,
          cores: coresPerServer(config),
          nodes: s.nodes,
          ha: s.ha,
        },
      };
    },
  },
  {
    id: 'windows.kms-count',
    category: 'operations',
    step: 'cluster',
    field: 'windows.activation',
    docs: DOCS.kms,
    evaluate: ({ config, t }) => {
      const { vms, channel, activation } = config.windows;
      const r = t.cluster['windows.kms-count'];
      return vms > 0 && vms < KMS_MIN_SERVERS && channel !== 'oem' && activation === 'kms'
        ? {
            severity: 'warning',
            title: r.title(vms),
            detail: r.detail(KMS_MIN_SERVERS),
            inputs: { vms },
          }
        : null;
    },
  },
  {
    // Two VMs a set: with many of them the same cores are bought again and again.
    id: 'windows.edition',
    category: 'operations',
    step: 'cluster',
    field: 'windows.edition',
    docs: DOCS.windows,
    evaluate: ({ config, t }) => {
      const lic = windowsLicensing(config);
      if (!lic || lic.byVm || config.windows.channel === 'oem') return null;
      if (config.windows.edition === 'datacenter' || lic.cheaper !== 'datacenter' || !lic.total) return null; // prettier-ignore
      const r = t.cluster['windows.edition'];
      const other = lic.total / lic.sets;
      return {
        severity: config.meta.running ? 'info' : 'warning',
        title: r.title,
        detail: r.detail(lic.perServer, lic.total, other),
        inputs: { perServer: lic.perServer, sets: lic.sets },
      };
    },
  },
  {
    id: 'windows.after-failure',
    category: 'operations',
    step: 'cluster',
    field: 'windows.maxPerServer',
    docs: DOCS.haRules,
    evaluate: ({ config, t }) => {
      const w = config.windows;
      const lic = windowsLicensing(config);
      if (!lic || lic.byVm || lic.servers < 2 || w.edition === 'datacenter') return null;
      const left = lic.servers - 1;
      if (lic.perServer * left >= w.vms) return null;
      const r = t.cluster['windows.after-failure'];
      return {
        severity: 'warning',
        title: r.title,
        detail: r.detail(lic.perServer, w.vms, Math.ceil(w.vms / left)),
        inputs: { vms: w.vms, perServer: lic.perServer, servers: lic.servers },
      };
    },
  },
];
