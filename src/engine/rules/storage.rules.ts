// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { bothHavePorts, hasTwoControllers } from '../../model/nasControllers.ts';
import { portsOfDevice } from '../devicePorts.ts';
import { guestSpace } from '../guestSpace.ts';
import { guestStorageIds } from '../guestList.ts';
import { allNodes } from '../networkRenderer.ts';
import { guestDataTb } from '../guestLoad.ts';
import { withoutServers } from '../../model/serverEdit.ts';
import { pathedSans, twoStorageNetworks } from '../../model/inactive.ts';
import { zfsOnHdd } from '../zfsAdvice.ts';
import { asksBootSsd, consumerCeph, consumerZfsPools } from '../ssdWear.ts';
import {
  storageDualHomed,
  storageNetwork,
  switchCount,
  switchedStorages,
} from '../switchFailure.ts';
import { hostName } from '../../model/naming.ts';
import { namedNics, nodesWithOwnPorts } from '../../model/nicNames.ts';
import { portCable } from '../cables.ts';
import { misfitOf, plugName, plugOf } from '../plugs.ts';
import {
  planForNode,
  meshEnds,
  pathsApart,
  planNetwork,
  type Link,
  type NetworkPlan,
  type PlanNic,
} from '../networkGenerator.ts';
import {
  isMetro,
  isTwoSites,
  METRO_NAMES,
  roomSite,
  SAN_PROTOCOL_LABEL,
  siteName,
  storageRoom,
} from '../../model/derive.ts';
import type { ProjectConfig, SwitchPlug } from '../../model/schema.ts';
import {
  CEPH_FULL,
  CEPH_NEARFULL,
  cephCapacity,
  describeHosts,
  formatTb,
  pct,
} from '../cephCapacity.ts';
import { spaceOf } from '../storageCapacity.ts';
import { DOCS, type Rule, type RuleHit } from './types.ts';
import {
  zfsReplication,
  bootDiskGb,
  disksStay,
  hasCeph,
  holdsDisks,
  idProblem,
  isLocal,
  kindBlocked,
  onEthernet,
  planStorages,
  storageDetails,
} from '../../model/extraStorage.ts';

/** The guests use the ports of Ceph. What a NAS beside it uses is no matter of Ceph. */
const cephWithGuests = (plan: NetworkPlan): boolean => {
  const guests = plan.links.find((l) => l.purposes.includes('frontend'))?.name;
  return plan.assignments.some(
    (a) => (a.role === 'cephPublic' || a.role === 'cephCluster') && a.link === guests,
  );
};

/** Whether ports of its own for the storage traffic are there once they are asked for. */
function portsForStorage(config: ProjectConfig): boolean {
  const next = { ...config, storage: { ...config.storage, dedicatedStorageNetwork: true } };
  return storageNetwork(next, planNetwork(next)).shared === null;
}

export const storageRules: Rule[] = [
  // --- Ceph ----------------------------------------------------------------
  {
    id: 'ceph.min-nodes',
    category: 'ceph',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.cephRecommendations,
    evaluate: ({ d, t }) => {
      if (!d.isHyperConverged) return null;
      if (d.nodeCount < 3)
        return {
          severity: 'critical',
          title: t.storage['ceph.min-nodes'].titleTooFew(d.nodeCount),
          detail: t.storage['ceph.min-nodes'].detailTooFew,
          inputs: { nodes: d.nodeCount },
        };
      if (d.nodeCount === 3)
        return {
          severity: 'info',
          title: t.storage['ceph.min-nodes'].titleThree,
          detail: t.storage['ceph.min-nodes'].detailThree,
          inputs: { nodes: 3 },
        };
      return null;
    },
  },
  {
    id: 'ceph.network-speed',
    ports: true,
    category: 'ceph',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.cephRecommendations,
    evaluate: ({ config, d, t }): RuleHit | null => {
      if (!d.isHyperConverged) return null;
      const gbps = cephSpeed(config) ?? d.fastestNicGbps;
      if (gbps < 10)
        return {
          severity: 'critical',
          title: t.storage['ceph.network-speed'].titleSlow(gbps),
          detail: t.storage['ceph.network-speed'].detailSlow,
          inputs: { fastest: gbps },
        };
      if (gbps === 10)
        return cephCapacity(config).mediaUsed.includes('nvme')
          ? {
              severity: 'warning',
              title: t.storage['ceph.network-speed'].titleNvme,
              detail: t.storage['ceph.network-speed'].detailNvme,
              inputs: { fastest: 10, media: 'nvme' },
            }
          : {
              severity: 'info',
              title: t.storage['ceph.network-speed'].titleMinimum,
              detail: t.storage['ceph.network-speed'].detailMinimum,
              inputs: { fastest: 10 },
            };
      return null;
    },
  },
  {
    id: 'ceph.dedicated-network',
    ports: true,
    category: 'ceph',
    step: 'storage',
    field: 'storage.dedicatedStorageNetwork',
    docs: DOCS.cephRecommendations,
    evaluate: ({ config, d, t }) =>
      // What the ports do decides, not the switch: with it on, network.dedicated-storage-ports
      // says that the ports do not allow it.
      d.isHyperConverged &&
      d.isCluster &&
      !config.storage.dedicatedStorageNetwork &&
      cephWithGuests(planNetwork(config))
        ? {
            severity: 'warning',
            title: t.storage['ceph.dedicated-network'].title,
            detail: t.storage['ceph.dedicated-network'].detail,
            inputs: { dedicated: false },
            // Without a free port the switch alone only brings the next warning.
            ...(portsForStorage(config) ? {} : { field: 'network.nicGroups' }),
          }
        : null,
  },
  {
    id: 'ceph.replicas',
    category: 'ceph',
    step: 'storage',
    field: 'storage.ceph.replicas',
    docs: DOCS.cephPools,
    evaluate: ({ config, d, live, t }) =>
      // Of a pool with one copy the plan knows nothing: live.ceph-copies says it.
      (live?.servers ?? []).some((s) => s.cephCluster?.pools?.some((p) => p.size < 2))
        ? undefined
        : d.isHyperConverged && config.storage.ceph.replicas === 2
          ? {
              severity: 'critical',
              title: t.storage['ceph.replicas'].title,
              detail: t.storage['ceph.replicas'].detail,
              inputs: { replicas: 2 },
            }
          : null,
  },
  {
    id: 'ceph.capacity',
    category: 'ceph',
    step: 'storage',
    field: 'storage.ceph.plannedDataTb',
    docs: DOCS.cephPools,
    evaluate: ({ config, d, t }) => {
      if (!d.isHyperConverged) return null;
      const cap = cephCapacity(config);
      if (cap.plannedTb === null || cap.plannedFill === null) return null;
      if (cap.plannedTb <= cap.recommendedTb) return null;
      const inputs = {
        planned: cap.plannedTb,
        raw: cap.rawTb,
        replicas: cap.size,
        nodes: cap.nodes,
      };
      if (cap.plannedFill >= CEPH_NEARFULL)
        return {
          severity: 'critical',
          title:
            cap.plannedFill >= 1
              ? t.storage['ceph.capacity'].titleNoFit(formatTb(cap.plannedTb))
              : t.storage['ceph.capacity'].titleFill(formatTb(cap.plannedTb), pct(cap.plannedFill)),
          detail: t.storage['ceph.capacity'].detailFull(
            formatTb(cap.usableTb),
            cap.size,
            pct(CEPH_NEARFULL),
            pct(CEPH_FULL),
            formatTb(cap.recommendedTb),
          ),
          inputs,
        };
      return {
        severity: 'warning',
        title: t.storage['ceph.capacity'].titleHeadroom(formatTb(cap.plannedTb)),
        detail: (cap.limit === 'node-loss'
          ? t.storage['ceph.capacity'].detailNodeLoss
          : cap.limit === 'osd-loss'
            ? t.storage['ceph.capacity'].detailOsdLoss
            : t.storage['ceph.capacity'].detailFillTarget)(
          pct(cap.plannedFill),
          formatTb(cap.usableTb),
          formatTb(cap.recommendedTb),
        ),
        inputs,
      };
    },
  },
  {
    id: 'ceph.osd-count',
    category: 'ceph',
    step: 'storage',
    field: 'storage.ceph.osdsPerNode',
    docs: DOCS.cephOsds,
    evaluate: ({ config, d, t }) => {
      if (!d.isHyperConverged) return null;
      const single = cephCapacity(config).hosts.filter((h) => h.osdsPerNode === 1);
      if (!single.length) return null;
      return {
        severity: 'warning',
        title:
          single.length === d.nodeCount
            ? t.storage['ceph.osd-count'].titleAll
            : t.storage['ceph.osd-count'].titleSome(single.map((h) => h.hostname).join(', ')),
        detail: t.storage['ceph.osd-count'].detail,
        inputs: { nodes: single.map((h) => h.node).join(',') },
      };
    },
  },
  {
    id: 'ceph.uneven',
    category: 'ceph',
    step: 'storage',
    field: 'storage.ceph.nodes',
    docs: DOCS.cephDeviceClasses,
    evaluate: ({ config, d, t }): RuleHit | null => {
      if (!d.isHyperConverged) return null;
      const cap = cephCapacity(config);
      if (cap.nodes < cap.size) return null;
      // A small server can cost more than it brings: Ceph plans for the loss of a large one.
      const small = cap.hosts.toSorted((a, b) => a.rawTb - b.rawTb)[0]!;
      const without = cap.nodes > cap.size ? cephCapacity(withoutServers(config, [small.node])) : null; // prettier-ignore
      const cost = without ? without.recommendedTb - cap.recommendedTb : 0;
      const more = cost > 0.1 ? ` ${t.storage['ceph.uneven'].costs(small.hostname, formatTb(cost))}` : ''; // prettier-ignore
      const raws = cap.hosts.map((h) => h.rawTb);
      const spread = Math.max(...raws) / Math.min(...raws);
      const stranded = cap.strandedTb / cap.rawTb;
      if (stranded >= 0.05)
        return {
          severity: 'warning',
          title: t.storage['ceph.uneven'].titleStranded(formatTb(cap.strandedTb)),
          detail: t.storage['ceph.uneven'].detailStranded(cap.size, describeHosts(cap)) + more,
          inputs: { raws: raws.join(','), size: cap.size },
        };
      if (spread > 1.2 || cap.mediaUsed.length > 1)
        return {
          severity: 'info',
          title: t.storage['ceph.uneven'].titleUneven,
          detail:
            cap.mediaUsed.length > 1
              ? t.storage['ceph.uneven'].detailUnevenMixed(describeHosts(cap)) + more
              : t.storage['ceph.uneven'].detailUneven(describeHosts(cap)) + more,
          inputs: { raws: raws.join(','), media: cap.mediaUsed.join(',') },
        };
      return null;
    },
  },
  {
    id: 'ceph.media',
    category: 'ceph',
    step: 'storage',
    field: 'storage.ceph.media',
    docs: DOCS.cephOsds,
    evaluate: ({ config, d, t }) =>
      d.isHyperConverged && cephCapacity(config).mediaUsed.includes('hdd')
        ? {
            severity: 'info',
            title: t.storage['ceph.media'].title,
            detail: t.storage['ceph.media'].detail,
            inputs: { media: 'hdd' },
          }
        : null,
  },
  {
    id: 'ceph.hardware',
    category: 'ceph',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.cephRecommendations,
    evaluate: ({ d, t }) =>
      d.isHyperConverged
        ? {
            severity: 'info',
            title: t.storage['ceph.hardware'].title,
            detail: t.storage['ceph.hardware'].detail,
            inputs: {},
          }
        : null,
  },

  {
    id: 'ceph.consumer-ssd',
    category: 'ceph',
    step: 'storage',
    field: 'storage.dataSsd',
    docs: DOCS.cephRecommendations,
    evaluate: ({ config, t }) => {
      const consumer = consumerCeph(config);
      if (!consumer) return consumer === undefined ? undefined : null;
      const r = t.storage['ceph.consumer-ssd'];
      return {
        severity: 'warning',
        title: r.title,
        detail: r.detail,
        inputs: { ssd: 'consumer' },
      };
    },
  },
  {
    id: 'storage.zfs-hdd',
    category: 'storage',
    step: 'storage',
    field: 'storage.zfs.media',
    docs: DOCS.zfs,
    evaluate: ({ config, t }) =>
      zfsOnHdd(config)
        ? {
            severity: 'info',
            title: t.storage['storage.zfs-hdd'].title,
            detail: t.storage['storage.zfs-hdd'].detail,
            ...(config.storage.primary === 'zfs-replication' ? {} : { field: 'storage.extra' }),
            inputs: { media: 'hdd' },
          }
        : null,
  },
  {
    id: 'storage.consumer-zfs',
    category: 'storage',
    step: 'storage',
    field: 'storage.dataSsd',
    docs: DOCS.zfs,
    evaluate: ({ config, d, t }) => {
      const pools = consumerZfsPools(config);
      if (!pools?.length) return pools ? null : undefined;
      const r = t.storage['storage.consumer-zfs'];
      return {
        severity: 'warning',
        title: r.title,
        detail: r.detail(d.isCluster),
        inputs: { pools: pools.join(',') },
        ...(pools.includes('rpool') ? { field: 'storage.bootSsd' } : {}),
      };
    },
  },
  {
    id: 'storage.consumer-boot',
    category: 'storage',
    step: 'storage',
    field: 'storage.bootSsd',
    docs: DOCS.installerZfs,
    evaluate: ({ config, t }) => {
      if (!asksBootSsd(config)) return null;
      const { bootSsd } = config.storage;
      if (!bootSsd) return undefined;
      // With the guests on them, storage.consumer-zfs says it.
      if (bootSsd !== 'consumer' || consumerZfsPools(config)?.includes('rpool')) return null;
      const r = t.storage['storage.consumer-boot'];
      const mirror = config.storage.bootDisk === 'zfs-mirror';
      return {
        severity: 'info',
        title: r.title,
        detail: r.detail(mirror),
        inputs: { ssd: 'consumer', mirror },
      };
    },
  },

  // --- ZFS replication -----------------------------------------------------
  {
    id: 'storage.zfs-replication-standalone',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replicationJobs,
    evaluate: ({ config, d, t }) =>
      config.storage.primary === 'zfs-replication' && !d.isCluster
        ? {
            severity: 'info',
            title: t.storage['storage.zfs-replication-standalone'].title,
            detail: t.storage['storage.zfs-replication-standalone'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.zfs-replication-rpo',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replicationSchedule,
    evaluate: ({ config, d, t }) =>
      config.storage.primary === 'zfs-replication' &&
      zfsReplication(config) === 'yes' &&
      d.isCluster &&
      config.cluster.haRequired
        ? {
            severity: 'info',
            title: t.storage['storage.zfs-replication-rpo'].title,
            detail: t.storage['storage.zfs-replication-rpo'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.zfs-replication-scale',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replicationNetwork,
    evaluate: ({ config, d, t }) =>
      config.storage.primary === 'zfs-replication' &&
      zfsReplication(config) === 'yes' &&
      d.nodeCount > 4
        ? {
            severity: 'warning',
            title: t.storage['storage.zfs-replication-scale'].title(d.nodeCount),
            detail: t.storage['storage.zfs-replication-scale'].detail,
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },

  // --- Shared storage ------------------------------------------------------
  {
    id: 'storage.zfs-hw-raid',
    category: 'storage',
    step: 'storage',
    field: 'storage.zfs.place',
    docs: DOCS.zfs,
    evaluate: ({ config, config: { storage }, t }) =>
      bootDiskGb(config).on && storage.bootDisk === 'hw-raid'
        ? {
            severity: 'warning',
            title: t.storage['storage.zfs-hw-raid'].title,
            detail: t.storage['storage.zfs-hw-raid'].detail,
            inputs: { bootDisk: storage.bootDisk },
          }
        : null,
  },
  {
    id: 'storage.local-ha',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.storageTypes,
    evaluate: ({ config, d, t }) =>
      disksStay(config) && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'critical',
            title: t.storage['storage.local-ha'].title,
            detail: t.storage['storage.local-ha'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.local-single',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.storageTypes,
    evaluate: ({ config, d, t }) =>
      // With HA, storage.local-ha says it.
      disksStay(config) && d.isCluster && !config.cluster.haRequired
        ? {
            severity: 'info',
            title: t.storage['storage.local-single'].title,
            detail: t.storage['storage.local-single'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.local-zfs-boot',
    category: 'storage',
    step: 'storage',
    field: 'storage.local.place',
    docs: DOCS.storageTypes,
    evaluate: ({ config, config: { storage, meta }, t }) =>
      planStorages(config).some(
        (p) => p.kind === 'local-lvm' && storageDetails(config, p).place === 'system',
      ) &&
      storage.bootDisk === 'zfs-mirror' &&
      !meta.running
        ? {
            severity: 'warning',
            title: t.storage['storage.local-zfs-boot'].title,
            detail: t.storage['storage.local-zfs-boot'].detail,
            inputs: { bootDisk: storage.bootDisk },
          }
        : null,
  },
  {
    id: 'storage.capacity',
    category: 'storage',
    step: 'storage',
    field: 'storage.plannedDataTb',
    docs: DOCS.storage,
    evaluate: ({ config, t }) => {
      // The fullest of them; every card says it of its own storage.
      const tight = planStorages(config)
        .flatMap((p) => {
          const cap = spaceOf(config, p);
          return cap?.plannedTb && cap.plannedTb > cap.recommendedTb
            ? [{ p, cap, plannedTb: cap.plannedTb }]
            : [];
        })
        .sort((a, b) => b.cap.plannedFill! - a.cap.plannedFill!)[0];
      if (!tight) return null;
      const { p, cap } = tight;
      const r = t.storage['storage.capacity'];
      const planned = formatTb(tight.plannedTb);
      const full = tight.plannedTb > cap.usableTb;
      return {
        severity: full ? 'critical' : 'warning',
        title: `${p.main ? '' : `${p.id}: `}${full ? r.titleNoFit(planned) : r.titleHeadroom(planned)}`,
        ...(p.main ? {} : { field: 'storage.extra' }),
        detail: (full ? r.detailNoFit : r.detailHeadroom)(
          formatTb(cap.usableTb),
          formatTb(cap.recommendedTb),
          cap.replicated,
        ),
        inputs: { kind: cap.kind, planned: tight.plannedTb, usable: cap.usableTb },
      };
    },
  },
  {
    // Entered once, and the list of the VMs grew since: every sum behind it is too small.
    id: 'storage.guest-data',
    category: 'storage',
    step: 'storage',
    field: 'storage.plannedDataTb',
    docs: DOCS.storage,
    evaluate: ({ config, guests, moves, live, t }) => {
      // On a cluster that runs, the storages say themselves how full they are.
      if (config.meta.running || live) return undefined;
      const need = guestDataTb(guests, config, null, moves);
      if (need === 0) return undefined;
      const ceph = config.storage.primary === 'ceph';
      const planned = ceph ? config.storage.ceph.plannedDataTb : config.storage.plannedDataTb;
      if (need <= planned * 1.05 + 0.1) return null;
      const r = t.storage['storage.guest-data'];
      return {
        // Without it nobody checks whether they have room at all.
        severity: 'warning',
        title: planned > 0 ? r.title(formatTb(need), formatTb(planned)) : r.titleNone(formatTb(need)), // prettier-ignore
        detail: r.detail,
        ...(ceph && { field: 'storage.ceph.plannedDataTb' }),
        inputs: { need, planned },
      };
    },
  },
  {
    // The VMs of the old platform come evening by evening: nobody wants to learn in the third one that
    // there is no room (round 29).
    id: 'storage.moves-room',
    category: 'storage',
    step: 'storage',
    field: 'storage.plannedDataTb',
    docs: DOCS.storage,
    evaluate: ({ config, guests, moves, live, t }) => {
      const space = guestSpace(
        config,
        guests,
        Object.fromEntries((live?.servers ?? []).map((f, i) => [String(i + 1), f])),
        moves,
      );
      if (!space || space.moves.count === 0) return undefined;
      if (space.fits === 'well') return null;
      const r = t.storage['storage.moves-room'];
      const rest = Math.max(space.usedTb, space.promisedTb) + Math.max(0, space.comesTb - space.moves.tb); // prettier-ignore
      return {
        severity: space.fits === 'full' ? 'critical' : 'warning',
        title: (space.fits === 'full' ? r.title : r.titleTight)(space.moves.count),
        // More disks in the design help nobody as long as the servers say that it holds less (round 32).
        detail: [r.detail(formatTb(space.moves.tb), formatTb(rest), formatTb(space.limitTb), formatTb(space.totalTb)), space.designTb !== null && Math.abs(space.totalTb / space.designTb - 1) > 0.2 && r.apart(formatTb(space.totalTb), formatTb(space.designTb))].filter(Boolean).join(' '), // prettier-ignore
        ...(hasCeph(config) && { field: 'storage.ceph.plannedDataTb' }),
        inputs: { vms: space.moves.count, all: Math.round((rest + space.moves.tb) * 10) / 10 },
      };
    },
  },
  {
    id: 'storage.multipath',
    category: 'storage',
    step: 'storage',
    field: 'storage.multipathPaths',
    docs: DOCS.multipath,
    evaluate: ({ config, t }) => {
      // A mirrored SAN has a finding of its own.
      const single = planStorages(config).filter(
        (p) => p.kind === 'shared-block' && p.paths < 2 && !(p.main && isMetro(config.storage)),
      );
      if (!single.length) return null;
      const r = t.storage['storage.multipath'];
      return {
        severity: 'warning',
        title: single[0]!.main ? r.title : `${single.map((p) => p.id).join(', ')}: ${r.title}`,
        detail: r.detail,
        inputs: { paths: single[0]!.paths },
        ...(single[0]!.main ? {} : { field: 'storage.extra' }),
      };
    },
  },
  {
    // Proxmox: two paths of iSCSI over ports, networks and switches of their own.
    id: 'storage.san-one-network',
    ports: true,
    category: 'storage',
    step: 'network',
    field: 'storage.twoNetworks',
    docs: DOCS.multipath,
    evaluate: ({ config, t }) => {
      const sans = pathedSans(config);
      if (sans.length === 0 || twoStorageNetworks(config)) return null;
      const r = t.storage['storage.san-one-network'];
      const ids = sans.map((p) => p.id).join(', ');
      return {
        ...{ severity: 'info', title: r.title(ids), detail: r.detail },
        inputs: { ids },
      };
    },
  },
  {
    // Something else on the storage ports needs their bond, so the paths are not apart any more.
    id: 'storage.paths-one-bond',
    category: 'storage',
    step: 'network',
    field: 'storage.twoNetworks',
    docs: DOCS.multipath,
    evaluate: ({ config, t }) => {
      const plan = planNetwork(config);
      if (!twoStorageNetworks(config) || pathsApart(plan)) return null;
      const r = t.storage['storage.paths-one-bond'];
      const others = planStorages(config).filter((p) => p.kind === 'shared-file' || p.kind === 'ceph').map((p) => p.id).join(', '); // prettier-ignore
      return {
        ...{ severity: 'warning', title: r.title(pathedSans(config).map((p) => p.id).join(', ')) }, // prettier-ignore
        detail: r.detail(others),
        inputs: { others },
      };
    },
  },
  {
    id: 'storage.shared-lvm',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.sharedLvm,
    evaluate: ({ config, t }) =>
      planStorages(config).some((p) => p.kind === 'shared-block' && holdsDisks(p))
        ? {
            severity: 'info',
            title: t.storage['storage.shared-lvm'].title,
            detail:
              config.meta.pveVersion === 9
                ? t.storage['storage.shared-lvm'].detailPve9
                : t.storage['storage.shared-lvm'].detailPve8,
            inputs: {},
          }
        : null,
  },
  {
    id: 'spof.nas',
    category: 'spof',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.storageTypes,
    evaluate: ({ config, d, t }) => {
      if (!d.isCluster || !config.cluster.haRequired) return null;
      const alone = planStorages(config).filter(
        (p) =>
          (p.kind === 'shared-file' || p.kind === 'shared-block') &&
          holdsDisks(p) &&
          !(p.main && isMetro(config.storage)) &&
          // Somebody has said that it goes on without one of its controllers.
          !(
            p.main &&
            p.kind === 'shared-file' &&
            hasTwoControllers(config) &&
            bothHavePorts(portsOfDevice(config, `nas-${p.id}`, 4))
          ),
      );
      const [first] = alone;
      if (!first) return null;
      const r = t.storage['spof.nas'];
      const ids = alone.map((p) => p.id).join(', ');
      return {
        severity: 'warning',
        title: !first.main
          ? r.titleOther(ids)
          : first.kind === 'shared-file'
            ? r.titleNas
            : r.titleSan,
        detail: first.main ? r.detail : r.detailOther(ids),
        inputs: { storage: first.main ? config.storage.primary : ids },
        ...(first.main ? {} : { field: 'storage.extra' }),
      };
    },
  },

  // --- Boot disk -----------------------------------------------------------
  {
    id: 'spof.boot-disk',
    category: 'spof',
    step: 'storage',
    field: 'storage.bootDisk',
    docs: DOCS.installerZfs,
    evaluate: ({ config, d, t }) =>
      config.storage.bootDisk === 'single'
        ? {
            severity: 'warning',
            title: t.storage['spof.boot-disk'].title,
            detail: d.isCluster
              ? t.storage['spof.boot-disk'].detailCluster
              : t.storage['spof.boot-disk'].detailStandalone,
            inputs: { bootDisk: 'single' },
          }
        : null,
  },

  // --- Full mesh -----------------------------------------------------------
  {
    id: 'mesh.port-count',
    ports: true,
    category: 'mesh',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.fullMesh,
    overridable: false,
    evaluate: ({ config, d, t }) => {
      if (!d.isFullMesh) return null;
      const x = t.storage['mesh.port-count'];
      const short = (nics: number, host = '') => ({
        severity: 'critical' as const,
        title: x.title,
        detail: x.detail(d.nodeCount - 1, d.nodeCount, nics, host),
        inputs: { nics, nodes: d.nodeCount, ...(host && { host }) },
      });
      if (d.totalNics < d.nodeCount) return short(d.totalNics);
      // One with other ports than the rest.
      for (const node of nodesWithOwnPorts(config)) {
        const nics = namedNics(config, node).length;
        if (nics < d.nodeCount) return short(nics, hostName(config, node));
      }
      return null;
    },
  },
  {
    // A cable from server to server has the same plug at both ends.
    id: 'mesh.unlike-ports',
    ports: true,
    category: 'mesh',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.fullMesh,
    overridable: false,
    evaluate: ({ config, d, t }) => {
      if (!d.isFullMesh) return null;
      const plan = planNetwork(config);
      const plug = (nic: PlanNic, node: number) =>
        plugOf(portCable(config, nic.ref, nic.speed, node).kind);
      const bad = meshEnds(config, plan).flatMap(({ a, b }, i) => {
        const c = plan.mesh!.cabling[i]!;
        if (!a || !b) return [];
        const [x, y] = [plug(a, c.a.node), plug(b, c.b.node)];
        const end = (n: PlanNic, node: number, p: SwitchPlug) =>
          `${hostName(config, node)} ${n.name} (${plugName(p, n.speed)})`;
        return x === y && !misfitOf({ plug: x, speed: a.speed }, { plug: y, speed: b.speed })
          ? []
          : [`${end(a, c.a.node, x)} – ${end(b, c.b.node, y)}`];
      });
      if (bad.length === 0) return null;
      const x = t.storage['mesh.unlike-ports'];
      return {
        ...{ severity: 'critical', title: x.title, detail: x.detail(bad.join(', ')) },
        inputs: { cables: bad.join(', ') },
      };
    },
  },
  {
    id: 'mesh.node-count',
    category: 'mesh',
    step: 'storage',
    field: 'storage.storageTopology',
    docs: DOCS.fullMesh,
    evaluate: ({ d, t }) =>
      d.isFullMesh && d.nodeCount > 3
        ? {
            severity: d.nodeCount > 5 ? 'critical' : 'info',
            title: t.storage['mesh.node-count'].title(d.nodeCount),
            detail: t.storage['mesh.node-count'].detail(
              (d.nodeCount * (d.nodeCount - 1)) / 2,
              d.nodeCount - 1,
            ),
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },
  {
    id: 'mesh.routing-mode',
    category: 'mesh',
    step: 'storage',
    field: 'storage.meshMode',
    docs: DOCS.fullMeshFailures,
    evaluate: ({ config, d, t }) => {
      const mode = config.storage.meshMode;
      if (!d.isFullMesh || d.nodeCount < 3 || mode.startsWith('frr')) return null;
      return {
        severity: mode === 'routed-simple' ? 'warning' : 'info',
        title: t.storage['mesh.routing-mode'].title(mode),
        detail:
          mode === 'routed-simple'
            ? t.storage['mesh.routing-mode'].detailRouted
            : t.storage['mesh.routing-mode'].detailBroadcast,
        inputs: { mode },
      };
    },
  },
  {
    id: 'mesh.corosync',
    category: 'mesh',
    step: 'storage',
    field: 'storage.storageTopology',
    docs: DOCS.clusterNetwork,
    evaluate: ({ d, t }) =>
      d.isFullMesh
        ? {
            severity: 'info',
            title: t.storage['mesh.corosync'].title,
            detail: t.storage['mesh.corosync'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.roce-rdma',
    ports: true,
    category: 'storage',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.storageTypes,
    // RoCE cannot run on NICs without RDMA: a fix, not a risk to accept.
    overridable: false,
    evaluate: ({ config, t }) => {
      const { storage } = config;
      if (storage.primary !== 'shared-block' || storage.sharedBlockProtocol !== 'nvme-roce')
        return null;
      const links = storageLinks(planNetwork(config));
      const missing = links.flatMap((l) => l.members.filter((m) => !m.rdma).map((m) => m.name));
      if (!missing.length) return null;
      return {
        severity: 'critical',
        title: t.storage['storage.roce-rdma'].title(links.map((l) => l.name).join(', ')),
        detail: t.storage['storage.roce-rdma'].detail(missing.join(', ')),
        inputs: { ports: missing.join(',') },
      };
    },
  },
  {
    id: 'storage.sites-single-array',
    category: 'storage',
    step: 'storage',
    field: 'storage.sanMirror',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      const { primary } = config.storage;
      if (!isTwoSites(config) || isMetro(config.storage)) return null;
      if (primary !== 'shared-block' && primary !== 'shared-file') return null;
      // SAS cannot span the sites at all: storage.sites-sas says so.
      if (primary === 'shared-block' && config.storage.sharedBlockProtocol === 'sas') return null;
      const kind = primary === 'shared-block' ? 'SAN' : 'NAS';
      return {
        severity: 'warning',
        title: t.storage['storage.sites-single-array'].title(kind),
        detail: t.storage['storage.sites-single-array'].detail(
          kind,
          siteName(config, roomSite(storageRoom(config))),
        ),
        inputs: { kind },
      };
    },
  },
  {
    // SAS cables reach a few metres (copper) to about 100 m (active optical): one rack or
    // room, never the servers at another site.
    id: 'storage.sites-sas',
    category: 'storage',
    step: 'storage',
    field: 'storage.sharedBlockProtocol',
    docs: DOCS.multipath,
    evaluate: ({ config, t }) => {
      if (!isTwoSites(config)) return null;
      const { storage } = config;
      const main = storage.primary === 'shared-block' && storage.sharedBlockProtocol === 'sas';
      const extras = storage.extra
        .filter((e) => e.kind === 'shared-block' && e.blockProtocol === 'sas')
        .map((e) => e.id);
      if (!main && extras.length === 0) return null;
      const tt = t.storage['storage.sites-sas'];
      const ids = [...(main ? [tt.main] : []), ...extras];
      return {
        severity: 'critical',
        title: tt.title,
        detail: tt.detail(
          ids.join(', '),
          siteName(config, roomSite(storageRoom(config))),
          siteName(config, storageRoom(config) === 'a' ? 1 : 0),
        ),
        ...(main ? {} : { field: 'storage.extra' }),
        inputs: { storages: ids.length },
      };
    },
  },
  {
    id: 'storage.sites-ceph',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.cephRecommendations,
    evaluate: ({ config, t }) =>
      isTwoSites(config) && hasCeph(config)
        ? {
            severity: 'warning',
            title: t.storage['storage.sites-ceph'].title,
            detail: t.storage['storage.sites-ceph'].detail,
            inputs: { nodes: config.cluster.nodeCount },
          }
        : null,
  },
  {
    id: 'storage.extra-id',
    category: 'storage',
    step: 'storage',
    field: 'storage.extra',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      const bad = config.storage.extra
        .map((e, i) => (idProblem(config, i) ? e.id : null))
        .filter((id) => id !== null);
      if (bad.length === 0) return null;
      return {
        severity: 'critical',
        title: t.storage['storage.extra-id'].title(bad.join(', ')),
        detail: t.storage['storage.extra-id'].detail,
        inputs: { ids: bad.join(',') },
      };
    },
  },
  {
    id: 'storage.extra-ceph',
    category: 'storage',
    step: 'storage',
    field: 'storage.extra',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      const at = config.storage.extra.findIndex(
        (e, i) => e.kind === 'ceph' && kindBlocked(config, 'ceph', i) !== null,
      );
      if (at < 0) return null;
      const why = kindBlocked(config, 'ceph', at)!;
      return {
        severity: 'critical',
        title: t.storage['storage.extra-ceph'].title,
        detail: t.storage['storage.extra-ceph'].detail[why],
        inputs: { why },
      };
    },
  },
  {
    id: 'storage.extra-local-ha',
    category: 'storage',
    step: 'storage',
    field: 'storage.extra',
    docs: DOCS.storageTypes,
    evaluate: ({ config, d, t, guests }) => {
      const local = planStorages(config).filter((p) => !p.main && isLocal(p) && holdsDisks(p));
      if (!local.length) return null;
      // Without HA nobody expects them elsewhere; in order it is not either.
      if (!d.isCluster || !config.cluster.haRequired) return undefined;
      const ids = local.map((p) => p.id).join(', ');
      return {
        severity: 'warning',
        title: t.storage['storage.extra-local-ha'].title(ids),
        detail: t.storage['storage.extra-local-ha'].detail(
          local.some((p) => p.kind === 'local-zfs'),
        ),
        items: guests.filter((g) => !g.draft && guestStorageIds(g).some((id) => local.some((p) => p.id === id))).map((g) => ({ name: g.name || String(g.id) })), // prettier-ignore
        inputs: { ids },
      };
    },
  },
  {
    id: 'storage.shared-storage-link',
    ports: true,
    category: 'storage',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      const links = storagesPerLink(config);
      const shared = links.filter((l) => l.ids.length > 1);
      if (!shared.length) return links.length > 1 ? null : undefined;
      // The servers have them on two; the plan can only show one.
      if (config.network.storageApart) return null;
      const named = shared.map((l) => `${l.link} (${l.ids.join(', ')})`).join('; ');
      return {
        severity: shared.some((l) => l.gbps < 25) ? 'warning' : 'info',
        title: t.storage['storage.shared-storage-link'].title(named),
        detail: t.storage['storage.shared-storage-link'].detail,
        inputs: { links: named },
      };
    },
  },
  {
    // With two switches, a NAS or Ethernet SAN on one switch is cut off when that one fails.
    id: 'storage.shared-single-uplink',
    category: 'storage',
    step: 'storage',
    field: 'storage.sharedDualUplink',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      if (switchCount(config) < 2) return null;
      const single = switchedStorages(config).filter((p) => !storageDualHomed(config, p));
      const ids = single.map((p) => p.id);
      if (!ids.length) return null;
      return {
        severity: 'warning',
        title: t.storage['storage.shared-single-uplink'].title(ids.join(', ')),
        // Without disks of guests on it, they do not notice.
        detail: single.some(holdsDisks)
          ? t.storage['storage.shared-single-uplink'].detail
          : t.storage['storage.shared-single-uplink'].detailFiles,
        // Its cables are plugged in there, so that step is not done either.
        also: [{ step: 'network', field: 'network.nicGroups' }],
        inputs: { ids: ids.join(', '), sharedDualUplink: false },
      };
    },
  },
  {
    id: 'storage.metro-witness',
    category: 'storage',
    step: 'storage',
    field: 'storage.sanMirror.witness',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      if (!isMetro(config.storage) || config.storage.sanMirror.witness) return null;
      const names = METRO_NAMES[config.storage.sanMirror.vendor];
      return {
        severity: 'warning',
        title: t.storage['storage.metro-witness'].title,
        detail: t.storage['storage.metro-witness'].detail(names?.witness ?? null),
        inputs: { vendor: config.storage.sanMirror.vendor },
      };
    },
  },
  {
    id: 'storage.metro-paths',
    category: 'storage',
    step: 'storage',
    field: 'storage.multipathPaths',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      if (!isMetro(config.storage) || config.storage.multipathPaths >= 2) return null;
      return {
        severity: 'warning',
        title: t.storage['storage.metro-paths'].title,
        detail: t.storage['storage.metro-paths'].detail,
        inputs: { paths: config.storage.multipathPaths },
      };
    },
  },
  {
    id: 'storage.nvme-speed',
    ports: true,
    category: 'storage',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      const p = ethernetNvme(config);
      if (!p) return null;
      const slow = storageLinks(planNetwork(config)).filter((l) => l.gbps < 25);
      if (!slow.length) return null;
      const gbps = Math.min(...slow.map((l) => l.gbps));
      return {
        severity: 'warning',
        title: t.storage['storage.nvme-speed'].title(SAN_PROTOCOL_LABEL[p], gbps),
        detail: t.storage['storage.nvme-speed'].detail,
        inputs: { protocol: p, gbps },
      };
    },
  },
  {
    id: 'storage.roce-shared-link',
    ports: true,
    category: 'storage',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.storageTypes,
    evaluate: ({ config, t }) => {
      if (ethernetNvme(config) !== 'nvme-roce') return null;
      const plan = planNetwork(config);
      const shared = storageLinks(plan).filter((l) =>
        plan.assignments.some(
          (a) => a.link === l.name && a.role !== 'storage' && a.role !== 'migration',
        ),
      );
      if (!shared.length) return null;
      const links = shared.map((l) => l.name).join(', ');
      return {
        severity: 'warning',
        title: t.storage['storage.roce-shared-link'].title(links),
        detail: t.storage['storage.roce-shared-link'].detail,
        inputs: { links },
      };
    },
  },
];

/**
 * The storages whose traffic each link carries (v1.13 item 5): the storage network carries
 * every NAS and every iSCSI or NVMe/TCP/RoCE SAN, Ceph's public and cluster networks carry Ceph.
 * With the bandwidth of the link (all members of a bond).
 */
function storagesPerLink(config: ProjectConfig): { link: string; gbps: number; ids: string[] }[] {
  const base = planNetwork(config);
  const storages = planStorages(config);
  const ethernet = storages.filter(onEthernet).map((p) => p.id);
  const ceph = storages.filter((p) => p.kind === 'ceph').map((p) => p.id);
  const out = new Map<string, { ids: Set<string>; gbps: number; hosts: string[] }>();
  const nodes = allNodes(config);
  // A server with other ports has its storages on other links.
  for (const { index, hostname } of nodes) {
    const plan = planForNode(config, index, base);
    for (const a of plan.assignments) {
      const ids =
        a.role === 'storage'
          ? ethernet
          : a.role === 'cephPublic' || a.role === 'cephCluster'
            ? ceph
            : [];
      if (!ids.length) continue;
      const l = plan.links.find((x) => x.name === a.link);
      const gbps = l ? l.gbps * l.members.length : Infinity;
      const at = out.get(a.link) ?? { ids: new Set<string>(), gbps, hosts: [] };
      for (const id of ids) at.ids.add(id);
      at.gbps = Math.min(at.gbps, gbps);
      if (!at.hosts.includes(hostname)) at.hosts.push(hostname);
      out.set(a.link, at);
    }
  }
  return [...out].map(([link, { ids, gbps, hosts }]) => ({
    ...{ link: hosts.length < nodes.length ? `${hosts.join(', ')}: ${link}` : link, gbps, ids: [...ids] }, // prettier-ignore
  }));
}

/** Links that carry the shared storage: as their purpose, or as a role assigned onto them. */
function storageLinks(plan: NetworkPlan): Link[] {
  return plan.links.filter(
    (l) =>
      l.purposes.includes('storage') ||
      plan.assignments.some((a) => a.link === l.name && a.role === 'storage'),
  );
}

/** NVMe/TCP or NVMe/RoCE, the NVMe transports on the Ethernet storage network. */
function ethernetNvme(config: ProjectConfig): 'nvme-tcp' | 'nvme-roce' | null {
  const { storage } = config;
  if (storage.primary !== 'shared-block') return null;
  const p = storage.sharedBlockProtocol;
  return p === 'nvme-tcp' || p === 'nvme-roce' ? p : null;
}

/** The slowest link Ceph runs over, in Gbit/s: faster ports for the VMs do not help it. */
function cephSpeed(config: ProjectConfig): number | null {
  const plan = planNetwork(config);
  const used = new Set(
    plan.assignments
      .filter((a) => a.role === 'cephPublic' || a.role === 'cephCluster')
      .map((a) => a.link),
  );
  const speeds = plan.links.filter((l) => used.has(l.name)).map((l) => l.gbps);
  return speeds.length > 0 ? Math.min(...speeds) : null;
}
