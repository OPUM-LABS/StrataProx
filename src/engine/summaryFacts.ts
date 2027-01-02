// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hearsFailures, targetsOf } from './notifications.ts';
import { allNodes } from './networkRenderer.ts';
import { backupJobsOf, jobGuests } from './backupJobs.ts';
import { poolSize } from './poolSize.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planVlans } from './portVlans.ts';
import { backupsAway } from '../model/backupTargets.ts';
import { leastRuntime } from '../model/ups.ts';
import { passthroughServers } from '../model/hardware.ts';
import { hostName } from '../model/naming.ts';
import { openQuestions, type QuestionId } from './confirm.ts';
import { ssdClasses } from './ssdWear.ts';
import { serverNames } from '../model/naming.ts';
import { windowsLicensing } from '../model/windowsLicensing.ts';
import { powerPlan } from './power.ts';
import { formatEuro, licensing, TIER_NAME } from '../model/licensing.ts';
import { byServer, nicsByServer, storageHosts } from './perServer.ts';
import { allCompute, nodeCompute, isMetro, METRO_NAMES, sanLabel } from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { describeSdn } from './sdnGenerator.ts';
import { cephCapacity, describeHosts, formatTb, pct } from './cephCapacity.ts';
import { computeSizing, formatGb, formatRatio, formatShare, VCPU_NOTE } from './computeSizing.ts';
import type { ExtraStorage, ProjectConfig } from '../model/schema.ts';
import {
  describeDisks,
  describeZfs,
  mainStorageLabel,
  spaceOf,
  storageCapacity,
  dataSaid,
} from './storageCapacity.ts';
import {
  contentOf,
  hasCeph,
  planStorages,
  storageDetails,
  type PlanStorage,
} from '../model/extraStorage.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { routingFact } from './router.ts';
import { storageNetwork, storageWays } from './switchFailure.ts';
import { backupLabel } from '../model/labels.ts';
import { timeServers } from './timeServers.ts';

export interface FactGroup {
  title: string;
  facts: [string, string][];
}

/** What the documents say elsewhere, and a comparison would miss. */
export function addressFacts(
  config: ProjectConfig,
  locale: Locale = 'en',
  /** What the servers say that they ask; [] = only those of Debian, null = no read tells. */
  read: readonly string[] | null = null,
  /** DNS servers the servers say they use: one of their own says nothing of the one behind it. */
  dns: readonly string[] = [],
): FactGroup {
  const M = MESSAGES[locale];
  const { sheet } = M.engine.install;
  const { gateway, dnsServer } = config.network.addressing;
  const { labels, values } = M.engine.summary;
  const time = timeServers(config);
  return {
    title: M.common.steps.network.title,
    facts: [
      [sheet.gateway, gateway],
      [
        sheet.dns,
        dns.length > 0 && !dns.includes(dnsServer)
          ? dns.every((x) => /^127\.|^::1$/.test(x))
            ? values.dnsSelf(dnsServer)
            : values.dnsOther(dnsServer, [...new Set(dns)].join(', '))
          : dnsServer,
      ],
      // Of a cluster that runs, nobody knows what it asks, unless StrataProx has set it up.
      [
        labels.timeServers,
        time.join(', ') ||
          read?.join(', ') ||
          (config.meta.running && !config.meta.built && !read
            ? values.timeOpen
            : values.timeDebian),
      ],
    ],
  };
}

/** Architecture facts shown in the Summary tab and in exports. */
export function summaryFacts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  /** Subscriptions with their list price; off for a document without costs. */
  prices = true,
): FactGroup[] {
  const m = MESSAGES[locale];
  const t = m.engine.summary;
  const L = t.labels;
  const v = t.values;
  const labels = m.common.labels;
  const d = plan.derived;
  const storageNet = storageNetwork(config, plan);
  const ways = storageWays(config, plan);
  /** Servers with other ports, where the storage goes the way of the VMs. */
  const sharedSomewhere = allNodes(config).filter((n) => storageNetwork(config, planForNode(config, n.index, plan)).shared !== null).map((n) => n.hostname).join(', '); // prettier-ignore
  const { cluster, network, storage, backup } = config;
  const ssd = ssdClasses(config);
  // Also those a switch gives a port, which the server does not know of.
  const vlanIds = planVlans(config, plan)
    .flatMap((x) => (x.key === 'native' ? [] : [Number(x.key)]))
    .sort((a, b) => a - b);
  const features = [
    backup.features.gpuPassthrough &&
      (backup.features.gpuServers
        ? `${v.gpuPassthrough} (${passthroughServers(config)
            .map((n) => hostName(config, n))
            .join(', ')})`
        : v.gpuPassthrough),
    backup.features.nestedVirt && v.nestedVirt,
    backup.features.vlanAwareBridges && v.vlanAwareBridges,
  ].filter(Boolean);
  const sec = config.security;
  const heard = targetsOf(config).filter(hearsFailures).map((x) => (x.kind === 'smtp' ? x.to.join(', ') : x.kind === 'gotify' ? 'Gotify' : 'Webhook')).filter(Boolean); // prettier-ignore
  const security = [
    d.usesPbs && backup.encrypt && v.backupsEncrypted,
    sec.osdEncryption && hasCeph(config) && v.osdsEncrypted,
    sec.sshKeysOnly && v.sshKeys,
    sec.syslogServer && v.syslog(sec.syslogServer),
    sec.certificate === 'acme' && v.certAcme,
    sec.certificate === 'custom' && v.certCustom,
  ].filter(Boolean);

  return [
    {
      title: t.groups.cluster,
      facts: [
        [L.topology, d.isCluster ? v.cluster(d.nodeCount, cluster.clusterName) : v.standalone],
        [L.nodes, `${serverNames(config)}.${network.addressing.domain}`],
        [
          L.quorum,
          d.isCluster
            ? v.quorum(d.expectedVotes, d.hasQDevice, cluster.qdeviceAddress, d.quorum)
            : t.dash,
        ],
        // Of the majority only: that two copies stop the storage is said with the storage (round 31).
        [L.toleratedFailures, v.nodeCount(d.toleratedNodeFailures)],
        ...computeFacts(config, locale),
        [L.pve, v.pve(config.meta.pveVersion, backup.repository === 'enterprise')],
        [L.subscriptions, subscriptions(config, locale, prices)],
      ],
    },
    {
      title: t.groups.storage,
      facts: [
        [
          L.bootDisks,
          storage.bootDisk === 'zfs-mirror'
            ? v.bootZfsMirror
            : storage.bootDisk === 'hw-raid'
              ? v.bootHwRaid
              : v.bootSingle,
        ],
        ...(ssd.boot ? [[L.bootSsd, labels.ssdClass[ssd.boot]] as [string, string]] : []),
        [L.primary, mainStorageLabel(config, MESSAGES[locale])],
        ...(storage.primary === 'shared-block'
          ? ([
              [
                L.san,
                isMetro(storage)
                  ? v.sanMetro(
                      sanLabel(storage),
                      METRO_NAMES[storage.sanMirror.vendor]?.feature ?? v.metroOther,
                      storage.multipathPaths,
                    )
                  : v.san(sanLabel(storage), storage.multipathPaths),
              ],
            ] as [string, string][])
          : []),
        ...(storage.primary === 'ceph' ? cephFacts(config, locale) : capacityFacts(config, locale)),
        ...(ssd.data ? [[L.dataSsd, labels.ssdClass[ssd.data]] as [string, string]] : []),
        ...(storage.primary === 'shared-file'
          ? ([[L.protocol, storage.sharedFileProtocol.toUpperCase()]] as [string, string][])
          : []),
        ...storage.extra.map((e, i): [string, string] => [
          L.extra(e.id),
          describeExtra(e, locale) +
            onlyOn(
              config,
              planStorages(config).find((p) => p.index === i),
              locale,
            ) +
            sizeOf(
              config,
              planStorages(config).find((p) => p.index === i),
              locale,
            ),
        ]),
        [
          L.storageNetwork,
          plan.mesh
            ? v.fullMesh(labels.meshMode[plan.mesh.mode])
            : storageNet.links.length > 0 &&
                !(
                  sharedSomewhere.split(', ').length === allNodes(config).length && sharedSomewhere
                ) &&
                ways.length === 0
              ? sharedSomewhere
                ? v.partly(sharedSomewhere)
                : v.dedicated
              : ways.length > 0
                ? ways.map((w) => `${w.roles.map((r) => labels.trafficRole[r]).join(', ')}: ${w.withVms ? v.withVms(w.link) : w.link}`).join('; ') // prettier-ignore
                : v.shared,
        ],
      ],
    },
    {
      title: t.groups.network,
      facts: [
        [L.nicsPerNode, nicsByServer(config, locale)],
        [
          L.bonds,
          byServer(config, (node) => {
            const bonds = planForNode(config, node, plan).links.filter((l) => l.kind === 'bond');
            return bonds.length
              ? bonds
                  .map((b) =>
                    v.bond(
                      b.name,
                      b.members.length,
                      m.common.num(NIC_SPEED_LABEL[b.members[0]!.speed]),
                      b.bondMode ?? '',
                    ),
                  )
                  .join(', ')
              : v.none;
          }),
        ],
        [
          L.vlans,
          network.switch.vlan8021q
            ? vlanIds.length
              ? vlanIds.join(', ')
              : v.noneUsed
            : v.notAvailable,
        ],
        [
          L.corosync,
          byServer(config, (node) => {
            const corosync = planForNode(config, node, plan).assignments.filter((a) =>
              a.role.startsWith('corosync'),
            );
            return corosync.length
              ? corosync
                  .map((a) => v.corosyncOn(a.role === 'corosync0' ? 'link0' : 'link1', a.iface))
                  .join(', ')
              : t.dash;
          }),
        ],
        [L.stack, network.stack === 'sdn' ? v.stackSdn : v.stackLinux],
        ...(network.router
          ? [[L.routing, routingFact(config, plan, locale)] as [string, string]]
          : []),
        ...(network.stack === 'sdn'
          ? ([[L.sdn, describeSdn(config, plan, locale) ?? t.dash]] as [string, string][])
          : []),
      ],
    },
    {
      title: t.groups.backup,
      facts: [
        [L.backup, backupLabel(config, labels.backupSolution)],
        ...backupJobsOf(config).map((j): [string, string] => [L.job(j.id || j.storage), `${j.schedule}, ${jobGuests(j, [], locale)}`]), // prettier-ignore
        ...(d.usesPbs
          ? ([[L.pbsPlacement, labels.pbsPlacement[backup.pbsPlacement]]] as [string, string][])
          : []),
        [
          L.offsiteCopy,
          !d.hasBackup
            ? t.dash
            : backup.offsiteCopy
              ? v.yes
              : backupsAway(config)
                ? v.onlyAway
                : v.no,
        ],
        [L.features, features.join(', ') || v.none],
        // What is not switched on has a chapter of its own; “none” would only sound careless.
        ...(security.length > 0 ? [[L.security, security.join(', ')] as [string, string]] : []),
        ...(heard.length > 0 ? [[L.messages, heard.join('; ')] as [string, string]] : []),
        ...(powerPlan(config) === null
          ? []
          : ([[L.ups, v.ups(powerPlan(config)!.count, leastRuntime(config))]] as [
              string,
              string,
            ][])),
        ...(config.monitoring.system === 'none'
          ? []
          : ([[L.monitoring, v.monitoring[config.monitoring.system]]] as [string, string][])),
        ...(config.manager
          ? ([[L.manager, v.manager[config.manager.place]]] as [string, string][])
          : []),
      ],
    },
  ];
}

/** The same for a document: of a running cluster it says what nobody confirmed (confirm.ts). */
export function confirmedFacts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  prices = true,
  /** The servers as read: a pool is as large as they say, not as reckoned. */
  servers: Record<string, ServerFacts> = {},
): FactGroup[] {
  const groups = summaryFacts(config, plan, locale, prices);
  if (!config.meta.running) return groups;
  const M = MESSAGES[locale].engine;
  const L = M.summary.labels;
  const open = new Set(openQuestions(config));
  const label = new Map([
    ...(dataSaid(config, null, true)?.counted ? [[L.plannedData, M.report.running.stored] as const] : []), // prettier-ignore
    [L.plannedLoad, M.report.running.load],
  ]);
  // Pools of one server, by the name of their storage.
  const sizes = new Map(
    config.storage.extra.flatMap((e) => {
      const read = poolSize(config, servers, e.id);
      return read ? [[L.extra(e.id), Math.round(read.sizeTb)] as const] : [];
    }),
  );
  const asked = new Map<string, QuestionId>([
    [L.pbsPlacement, 'backupPlace'],
    [L.offsiteCopy, 'offsite'],
    [L.bootDisks, 'bootDisk'],
  ]);
  return groups.map((g) => ({
    ...g,
    facts: g.facts.map(([k, v]): [string, string] => {
      const id = asked.get(k);
      const read = sizes.get(k);
      if (read !== undefined) return [k, withUsable(v, read, locale)];
      return [label.get(k) ?? k, id && open.has(id) ? M.confirm.unknown : v];
    }),
  }));
}

/** `… 96 TB usable …` with another size. */
export function withUsable(text: string, tb: number, locale: Locale): string {
  const { usable } = MESSAGES[locale].engine.bom;
  const said = usable(MESSAGES[locale].common.num(String(tb)));
  return text.replace(new RegExp(usable('#').replace('#', '[\\d.,]+')), said);
}

/** Disks and space of ZFS, or the capacity of a SAN or NAS when it is given. */
function capacityFacts(config: ProjectConfig, locale: Locale): [string, string][] {
  const m = MESSAGES[locale];
  const t = m.engine.summary;
  const tb = (x: number) => m.common.num(formatTb(x));
  const cap = storageCapacity(config);
  const out: [string, string][] = [];
  const only = onlyOn(config, planStorages(config)[0], locale);
  if (config.storage.primary === 'zfs-replication')
    out.push([t.labels.zfsDisks, describeZfs(config, locale) + only]);
  if (config.storage.primary === 'local') {
    const { type, place } = config.storage.local;
    out.push([
      t.labels.localType,
      `${m.storage.capacity.localTypes[type]}, ${m.storage.capacity.localPlaces[place]}${only}`,
    ]);
  }
  if (cap)
    out.push([
      t.labels.capacity,
      t.values.capacity(
        cap.rawTb === null ? null : tb(cap.rawTb),
        tb(cap.usableTb),
        tb(cap.recommendedTb),
        cap.replicated,
      ),
    ]);
  const said = cap && dataSaid(config, cap.plannedTb, true);
  if (cap && said?.tb)
    out.push([
      t.labels.plannedData,
      t.values.plannedData(tb(said.tb), pct(said.tb / cap.usableTb)),
    ]);
  return out;
}

function cephFacts(config: ProjectConfig, locale: Locale): [string, string][] {
  const m = MESSAGES[locale];
  const t = m.engine.summary;
  const tb = (x: number) => m.common.num(formatTb(x));
  const cap = cephCapacity(config);
  const said = dataSaid(config, cap.plannedTb, config.storage.primary === 'ceph');
  return [
    [
      t.labels.cephOsds,
      cap.uniform
        ? t.values.osdsUniform(
            cap.osdCount,
            tb(cap.osdSizeTb),
            m.common.labels.cephMedia[cap.media],
            cap.osdsPerNode,
          )
        : t.values.osdsMixed(cap.osdCount, describeHosts(cap, locale)),
    ],
    [
      t.labels.cephCapacity,
      t.values.cephCapacity(
        tb(cap.rawTb),
        tb(cap.usableTb),
        cap.size,
        cap.minSize,
        tb(cap.recommendedTb),
        cap.strandedTb > 0.01 ? tb(cap.strandedTb) : null,
      ),
    ],
    ...(said === null || cap.usableTb === 0
      ? []
      : ([
          [t.labels.plannedData, t.values.plannedData(tb(said.tb), pct(said.tb / cap.usableTb))],
        ] as [string, string][])),
  ];
}

/** `Proxmox VE Basic (3 CPUs), PBS Community · €1,670 per year`, or none. */
function subscriptions(config: ProjectConfig, locale: Locale, prices: boolean): string {
  const v = MESSAGES[locale].engine.summary.values;
  const { pve, pbs, sockets, perYear } = licensing(config);
  const parts = [
    pve.choice !== 'none' && v.pveSubscription(TIER_NAME[pve.choice], sockets),
    pbs && pbs.choice !== 'none' && `PBS ${TIER_NAME[pbs.choice]}`,
  ].filter(Boolean);
  if (!parts.length) return v.none;
  const list = parts.join(', ');
  return prices ? v.subscriptions(list, formatEuro(perYear, locale)) : list;
}

/** Compute sizing rows; only those whose inputs were given. */
function computeFacts(config: ProjectConfig, locale: Locale): [string, string][] {
  const m = MESSAGES[locale];
  const L = m.engine.summary.labels;
  const v = m.engine.summary.values;
  const dash = m.engine.summary.dash;
  const c = config.cluster.compute;
  const s = computeSizing(config);
  const out: [string, string][] = [];
  const num = m.common.num;
  if (allCompute(config).some((x) => x.cores || x.ramPerNodeGb))
    out.push([
      L.perServer,
      byServer(config, (node) => {
        const { cores, ramPerNodeGb } = nodeCompute(config, node);
        return v.hardware(
          cores ? String(cores) : dash,
          ramPerNodeGb ? formatGb(ramPerNodeGb) : dash,
        );
      }),
    ]);
  const room = [
    s.guestRoom.ramGb !== null && `${formatGb(s.guestRoom.ramGb)} RAM`,
    s.guestRoom.vcpus !== null && v.vcpus(s.guestRoom.vcpus, VCPU_NOTE),
  ].filter(Boolean);
  if (room.length) out.push([L.guestRoom, v.guestRoom(num(room.join(' · ')), s.ha)]);
  if (c.plannedVcpu || c.plannedRamGb)
    out.push([
      L.plannedLoad,
      v.load(
        c.plannedVcpu ? String(c.plannedVcpu) : dash,
        c.plannedRamGb ? formatGb(c.plannedRamGb) : dash,
      ),
    ]);
  const win = windowsLicensing(config);
  if (win)
    out.push([
      L.windows,
      v.windows(
        config.windows.vms,
        config.windows.edition === 'datacenter' ? 'Datacenter' : 'Standard',
        win.total === null ? null : num(String(win.total)),
      ),
    ]);
  if (s.ramUse !== null)
    out.push([
      L.guestRam,
      v.ramUse(
        formatShare(s.ramUse),
        s.ha && s.ramUseAfterFailure !== null ? formatShare(s.ramUseAfterFailure) : null,
      ),
    ]);
  const ratio = s.vcpuRatio;
  if (ratio !== null)
    out.push([
      L.vcpuRatio,
      v.ratio(
        num(formatRatio(ratio)),
        s.ha && s.vcpuRatioAfterFailure !== null ? num(formatRatio(s.vcpuRatioAfterFailure)) : null,
      ),
    ]);
  return out;
}

/** ` (only on pve1, pve3)` for a storage some servers lack, else nothing. */
function onlyOn(config: ProjectConfig, p: PlanStorage | undefined, locale: Locale): string {
  const hosts = p && storageHosts(config, p);
  return hosts ? ` (${MESSAGES[locale].engine.summary.values.onlyOn(hosts)})` : '';
}

/** `; 4 × 1.92 TB SSD per server; 7.68 TB usable`, as far as somebody has said it. */
function sizeOf(config: ProjectConfig, p: PlanStorage | undefined, locale: Locale): string {
  if (!p || p.kind === 'ceph') return '';
  const m = MESSAGES[locale];
  const { disks } = storageDetails(config, p);
  const space = spaceOf(config, p);
  return [
    disks && (p.kind === 'local-zfs' ? describeZfs(config, locale, p) : describeDisks(disks, locale)), // prettier-ignore
    space && m.engine.bom.usable(m.common.num(String(space.usableTb))),
  ]
    .filter(Boolean)
    .map((x) => `; ${x}`)
    .join('');
}

/** An extra storage in one line: its type, protocol or paths, and what it holds. */
export function describeExtra(e: ExtraStorage, locale: Locale): string {
  const m = MESSAGES[locale];
  const x = m.storage.step.extra;
  const v = m.engine.summary.values;
  const how =
    e.kind === 'shared-file'
      ? ` (${e.fileProtocol === 'nfs' ? 'NFS' : 'SMB/CIFS'})`
      : e.kind === 'shared-block'
        ? ` (${v.san(
            sanLabel({ sharedBlockProtocol: e.blockProtocol, sanPortSpeed: e.sanPortSpeed }),
            e.multipathPaths,
          )})`
        : '';
  return `${x.kinds[e.kind]}${how}: ${contentOf(e)
    .map((c) => x.contents[c])
    .join(', ')}`;
}
