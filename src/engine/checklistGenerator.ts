// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { networkSwitches } from '../model/switches.ts';
import { hasTwoControllers } from '../model/nasControllers.ts';
import type { DiskRules } from './diskRoles.ts';
import { wayOutOfMaintenance } from './billOfMaterials.ts';
import { plannedServersJack } from '../model/jacks.ts';
import { portInWords } from './installSheet.ts';
import { portSets } from './serverPorts.ts';
import { gatewayIsVm, keptApart, networkLabel, routedNetworks } from './router.ts';
import { deviceName } from '../model/naming.ts';
import { pathedSans, twoStorageNetworks } from '../model/inactive.ts';
import { cableTables, cableTablesText } from './cableTable.ts';
import { passthroughServers } from '../model/hardware.ts';
import { arcLimitCommands, zfsForGuests, zfsOnHdd } from './zfsAdvice.ts';
import { bondNames, storageHosts } from './perServer.ts';
import { jobCommand } from './backupJobs.ts';
import { later } from './backupNight.ts';
import {
  PBS_ID,
  pbsStorageId,
  plannedJobs,
  storageOfJob,
  timesOf,
} from '../model/backupTargets.ts';
import { deviceNames, hostName, serverNames } from '../model/naming.ts';
import { isoToolCommands } from './answerFile.ts';
import { oobPlan, type OobPort } from './oobPlan.ts';
import { letterOf, onlyForMaintenance, allSwitches, THIRD_SWITCH } from '../model/switches.ts';
import { switchWord } from './switchNames.ts';
import {
  afterLoss,
  holdsDisks,
  cephStorage,
  hasCeph,
  planStorages,
  type PlanStorage,
  disksOn,
  iscsiId,
  isLocal,
  mainContent,
  mainStorageId,
  nasShare,
  sanVolumeGroup,
  storageDetails,
  storageNodes,
  zfsReplication,
} from '../model/extraStorage.ts';
import type { Derived } from '../model/derive.ts';
import {
  isMetro,
  isNvme,
  isTwoSites,
  METRO_NAMES,
  SAN_PROTOCOL_LABEL,
  serversAt,
  switchesActAsOne,
} from '../model/derive.ts';

import {
  namespaceCommands,
  pbsJobId,
  pbsPath,
  pbsSpace,
  pbsToken,
  pbsTokenName,
} from '../model/pbsNamespace.ts';
import { derive, pbsStore, qdeviceSetupCommand, siteName } from '../model/derive.ts';
import { nodesWithOwnNicNames } from '../model/nicNames.ts';
import type { Interval, ProjectConfig, SanProtocol } from '../model/schema.ts';
import { RAM_TIGHT, computeSizing, formatGb } from './computeSizing.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import {
  nodeInfo,
  allNodes,
  nextIdOption,
  roleIp,
  roleSubnet,
  type NodeInfo,
} from './networkRenderer.ts';
import { TIME_FILE, timeServers, timeSources } from './timeServers.ts';
import {
  cephCapacity,
  describeHosts,
  describeLayout,
  cephRelease,
  formatTb,
} from './cephCapacity.ts';
import { describeZfs, otherDisks, zpoolCreate } from './storageCapacity.ts';
import { SDN_ZONE_LABEL, renderSdnCommands } from './sdnGenerator.ts';
import { failoverTests } from './failoverTests.ts';
import { firewallPlan } from './firewall.ts';
import { consumerPools, consumerZfsPools, hasConsumerSsd, ssdClasses } from './ssdWear.ts';
import { ACME_PLUGIN, certificateLines, osdFlags, sshLines, syslogLines } from './hardening.ts';
import {
  alertAddress,
  channelsOf,
  failureMail,
  mailLogin,
  mailMode,
  mailServer,
  targetName,
  targetsOf,
} from './notifications.ts';
import { GROUP_OF, OWN_REALM, peopleOf, rolesUsed, userId, type Person } from '../model/people.ts';
import { windowsLicensing } from '../model/windowsLicensing.ts';
import { backupSize, keepOptions } from './backupSize.ts';
import {
  ESXI_STORAGE,
  fromHyperv,
  fromVmware,
  HYPERV_SHARE,
  HYPERV_STORAGE,
  likelyHours,
  MAX_DISKS,
  migrates,
  SOURCE_NAME,
} from './migration.ts';
import { exportFolder, pathPs } from './moves.ts';
import { guestNetworks } from './guestGuide.ts';
import { METRICS_ID, MONITOR_USER, metricsCommand, sendsMetrics } from './monitoring.ts';
import { powerPlan, roomsThatMayFail, serverPower, powerReturnCommands } from './power.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';

/** The SAN's NVMe-oF protocol, or null when the plan has no NVMe SAN. */
const nvmeSan = (c: ProjectConfig): SanProtocol | null =>
  c.storage.primary === 'shared-block' && isNvme(c.storage.sharedBlockProtocol)
    ? c.storage.sharedBlockProtocol
    : null;

/** Paths per LUN on each server: to one array, or to both arrays of a metro pair. */
const sanPaths = (c: ProjectConfig): number =>
  c.storage.multipathPaths * (isMetro(c.storage) ? 2 : 1);

/**
 * Implementation checklist generator (PLAN.md §8).
 *
 * Every step has a stable `id` so the user's ticked state survives regeneration. Steps
 * are defined declaratively below; `when` decides whether a step applies to the project.
 * To add a step, append it to the right phase in STEPS.
 */

/** Which hole at the back is `nic0`: by speed and place, once for each kind of server. */
const portNamesText = (c: ProjectConfig, plan: NetworkPlan, locale: Locale): string =>
  portSets(c)
    .flatMap(({ nodes }) => {
      const slots = planForNode(c, nodes[0]!, plan).nics.map((m) => m.slot);
      const hosts = nodes.map((n) => nodeInfo(c, n).hostname).join(', ');
      return [
        `# ${hosts}:`,
        ...[...new Set(slots)]
          .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
          .map((s) => `#   ${portInWords(c, plan, nodes[0]!, s, locale)}`),
      ];
    })
    .join('\n');

/** The installer uses one port of a bond, which does not speak LACP before the server is set up. */
const openBeforeLacp = (plan: NetworkPlan): boolean => {
  const link = plan.assignments.find((a) => a.role === 'management')?.link;
  return plan.links.some((l) => l.name === link && l.bondMode === '802.3ad');
};

export const PHASES = [
  { id: 'prep', title: 'Preparation & hardware' },
  { id: 'install', title: 'Proxmox VE installation' },
  { id: 'repos', title: 'Repositories & updates' },
  { id: 'network', title: 'Network configuration' },
  { id: 'cluster', title: 'Cluster formation' },
  { id: 'storage', title: 'Storage' },
  { id: 'ha', title: 'High availability' },
  { id: 'backup', title: 'Backup' },
  { id: 'features', title: 'Optional features' },
  { id: 'security', title: 'Security' },
  { id: 'alerts', title: 'Notifications' },
  { id: 'monitoring', title: 'Monitoring' },
  { id: 'power', title: 'Power and UPS' },
  { id: 'validate', title: 'Validation & handover' },
  { id: 'operate', title: 'Operation' },
] as const;

export type PhaseId = (typeof PHASES)[number]['id'];

/** PHASES with titles in the given language (ids unchanged). */
export function localizedPhases(locale: Locale = 'en'): { id: PhaseId; title: string }[] {
  const t = MESSAGES[locale].engine.checklist.phases;
  return PHASES.map((p) => ({ id: p.id, title: t[p.id] }));
}

/** A disk as last read, with its line in the lists (`sdb, 3.84 TB, model, serial`). */
export interface KeptDisk {
  name: string;
  serial: string;
  label: string;
  /** What is on it. */
  why?: string;
}

export interface ChecklistStep {
  id: string;
  phase: PhaseId;
  title: string;
  detail: string;
  commands?: string;
  /** Erases a disk: shown apart from the others and in red, never in one copy with them. */
  erase?: string;
  /** Disks with data to keep: a command that erases takes none of them. */
  keep?: KeptDisk[];
  /** Of a repair: which disk each field of the commands may take. */
  diskRules?: DiskRules;
  /** Those it is about, by name, where they are known. */
  disks?: string[];
  /** So many of them are planned: with fewer entered, some are missing. */
  disksPlanned?: number;
  /** The round for this server does most of it with buttons. */
  maintenance?: number;
  /** Set when `commands` is a listing to read rather than run (e.g. the port plan). */
  listing?: { title: string; download: string };
  /** A routine of the Operation page: how often it comes round. */
  every?: Interval;
  /** `detail` of a failover test in its parts. */
  test?: { action: string; expect: string; recover: string };
}

interface Ctx {
  c: ProjectConfig;
  d: Derived;
  plan: NetworkPlan;
  nodes: NodeInfo[];
  first: NodeInfo;
  pve9: boolean;
  ceph: boolean;
  noSub: boolean;
  locale: Locale;
  t: CT;
  num: (formatted: string) => string;
  /** Names of the content types (VM disks, ISO images, …). */
  contents: (typeof MESSAGES)['en']['storage']['step']['extra']['contents'];
}

type CT = (typeof MESSAGES)['en']['engine']['checklist'];

interface StepDef {
  id: string;
  phase: PhaseId;
  when?: (x: Ctx) => boolean;
  build: (x: Ctx) => Omit<ChecklistStep, 'id' | 'phase'>;
}

const nodeList = (x: Ctx) => serverNames(x.c);

/** Before HA, where every server has disks of its own: without a copy the VM could not start elsewhere. */
const replicaLine = (x: Ctx, ha: boolean) =>
  ha && x.c.storage.primary === 'zfs-replication'
    ? [
        `pvesr create-local-job <VMID>-0 <SERVER> --schedule "*/15"   ${x.t['migrate.after'].replicaComment}`,
      ]
    : [];

/** The first network for VMs, as `bridge=…,tag=…`. */
const guestBridge = (x: Ctx) => {
  const { bridge, tag } = guestNetworks(x.c, x.plan, x.locale)[0]!;
  return `bridge=${bridge}${tag === null ? '' : `,tag=${tag}`}`;
};

/** Room for the downloaded ISO and one copy per server, at about 2 GB each. */
const isoSpaceGb = (servers: number) => 2 * (servers + 1);

const STEPS: StepDef[] = [
  // ------------------------------------------------------------------ prep
  {
    id: 'prep.firmware',
    phase: 'prep',
    build: ({ c, t, locale }) => {
      const f = t['prep.firmware'];
      const oob = oobPlan(c, locale);
      if (oob.placement === 'none') return { title: f.title, detail: f.detail(f.oobNone) };
      // Out-of-band management (network.oob): where each BMC and management port goes.
      const where = (p: OobPort) =>
        !p.cabled
          ? f.inBand
          : f.toSwitch(switchWord(c, p.switch ?? THIRD_SWITCH), allSwitches(c).length === 1);
      const rows = [
        [...f.columns],
        ...oob.ports.map((p) => [p.device, p.port, p.address ?? '—', where(p)]),
      ];
      const widths = [0, 1, 2].map((i) => Math.max(...rows.map((r) => r[i]!.length)));
      return {
        title: f.title,
        detail:
          f.detail(
            oob.placement === 'separate'
              ? f.oobSeparate(
                  oob.subnet,
                  switchWord(c, oob.on ?? THIRD_SWITCH),
                  oob.on === null && !inManagement(c) ? undefined : oob.vlan,
                )
              : f.oobShared(oob.subnet, oob.vlan),
          ) + (inManagement(c) ? ` ${f.oobInManagement}` : ''),
        commands: rows
          .map((r) => r.map((cell, i) => (i < 3 ? cell.padEnd(widths[i]! + 2) : cell)).join(''))
          .join('\n'),
        listing: { title: f.listingTitle, download: 'strataprox-oob-addresses.txt' },
      };
    },
  },
  {
    id: 'prep.power',
    phase: 'prep',
    when: (x) => powerPlan(x.c) !== null,
    build: (x) => {
      const t = x.t['prep.power'];
      const { rooms } = powerPlan(x.c)!;
      /** The commands know it by the other one: `UPS-Basement (ups1)`. */
      const called = (key: string) => {
        const own = deviceName(x.c, key);
        return own ? `${own} (${key})` : key;
      };
      // Both kinds at once: each room then says its own below.
      const two = rooms.every((r) => r.ups.length === 2);
      return {
        title: t.title,
        detail: t.detail(two, Math.max(...rooms.flatMap((r) => r.units.map((u) => u.runtimeMin)))),
        commands: rooms
          .flatMap((r) => [
            ...(r.name ? [`# ${t.room(r.name)}`] : []),
            ...(r.need === null && r.units.every((u) => u.va === null)
              ? [t.unknownSize(r.ups.map(called).join(', '))]
              : r.units.map((u) =>
                  u.va !== null
                    ? t.sizeOwn(called(u.name), u.va, r.watts)
                    : r.need === null
                      ? t.unknownSize(called(u.name))
                      : t.size(called(u.name), r.need, r.watts!),
                )),
            t.supply(1, called(r.ups[0]!)),
            r.ups[1] ? t.supply(2, called(r.ups[1])) : t.mains,
          ])
          .join('\n'),
        listing: { title: t.listing, download: 'strataprox-power.txt' },
      };
    },
  },
  {
    id: 'prep.windows-licences',
    phase: 'prep',
    when: (x) => x.c.windows.vms > 0,
    build: (x) => {
      const t = x.t['prep.windows-licences'];
      const w = x.c.windows;
      const lic = windowsLicensing(x.c)!;
      return {
        title: t.title,
        detail: [
          lic.total === null
            ? t.open
            : t.order(x.num(String(lic.total)), w.edition === 'datacenter'),
          lic.byVm
            ? t.byVm
            : lic.servers > 1
              ? t.perServer(
                  w.edition === 'datacenter' ? null : lic.perServer,
                  lic.perServer < w.vms,
                )
              : '',
          t.channels[w.channel],
          t.cals,
        ]
          .filter(Boolean)
          .join(' '),
      };
    },
  },
  {
    id: 'prep.virtualization',
    phase: 'prep',
    build: (x) => ({
      title: x.t['prep.virtualization'].title(passthroughServers(x.c).length > 0),
      detail: x.t['prep.virtualization'].detail,
    }),
  },
  {
    id: 'prep.hba',
    phase: 'prep',
    when: (x) =>
      x.ceph ||
      x.c.storage.primary === 'zfs-replication' ||
      x.c.storage.bootDisk === 'zfs-mirror' ||
      planStorages(x.c).some((p) => p.kind === 'local-zfs'),
    build: (x) => ({
      title: x.t['prep.hba'].title,
      detail: x.t['prep.hba'].detail(x.ceph, ssdClasses(x.c).data === 'consumer'),
    }),
  },
  {
    id: 'prep.switches',
    phase: 'prep',
    build: (x) => {
      const t = x.t['prep.switches'];
      // The cabling rule the topology diagram's failure simulation relies on.
      const tables = cableTables(x.c, x.plan, {}, x.locale);
      const items = [
        x.c.network.switch.vlan8021q && t.vlanTrunks,
        x.c.network.switch.lacp8023ad &&
          x.plan.links.some((l) => l.bondMode === '802.3ad') &&
          (openBeforeLacp(x.plan) ? `${t.lacp}, ${t.lacpFirst}` : t.lacp),
        switchesActAsOne(x.c) && t.mlag,
        tables.some((s) => s.rows.some((r) => r.node === 0 && r.lag)) && t.links,
        x.plan.links.some((l) => l.mtu === 9000) && t.jumbo,
        t.portDescriptions,
      ].filter((i): i is string => typeof i === 'string');
      return {
        title: t.title,
        detail: `${t.detail(items)} ${x.c.network.switch.redundantSwitches ? t.cablingNote : t.cablingNoteSingle}${tables.some((s) => s.assumed && s.rows.length > 0) ? ` ${x.c.meta.running ? t.assumed : t.suggested}` : ''}${tables.some((s) => s.rows.some((r) => r.spare)) ? ` ${t.spares}${networkSwitches(x.c).length > 1 && !switchesActAsOne(x.c) ? ` ${t.sparesFirst}` : ''}${hasTwoControllers(x.c) ? ` ${t.controllers}` : ''}` : ''}${onlyForMaintenance(x.c) && !wayOutOfMaintenance(x.c) ? ` ${t.noWayOut(letterOf(x.c, THIRD_SWITCH))}` : ''}`,
        commands: `${cableTablesText(tables, { ...t.ports, cable: t.cable })}\n\n${portNamesText(x.c, x.plan, x.locale)}`,
        listing: { title: t.listingTitle, download: 'strataprox-switch-ports.txt' },
      };
    },
  },
  {
    id: 'prep.mesh-cabling',
    phase: 'prep',
    when: (x) => x.plan.mesh !== undefined,
    build: (x) => {
      const t = x.t['prep.mesh-cabling'];
      return {
        title: t.title,
        detail: t.detail(plannedServersJack(x.c) === 'rj45' && x.plan.mesh!.cabling.every((c) => x.plan.nics.find((n) => n.name === c.a.port)?.speed === '10G')), // prettier-ignore
        commands: x.plan
          .mesh!.cabling.map((cab, i) =>
            t.cable(
              i + 1,
              `${hostName(x.c, cab.a.node)}:${cab.a.port}`,
              `${hostName(x.c, cab.b.node)}:${cab.b.port}`,
            ),
          )
          .join('\n'),
      };
    },
  },
  {
    id: 'prep.dns-ntp',
    phase: 'prep',
    build: (x) => ({
      title: x.t['prep.dns-ntp'].title,
      detail: x.t['prep.dns-ntp'].detail(
        [nodeList(x), ...deviceNames(x.c).map((d) => d.name)].join(', '),
        x.c.network.addressing.domain,
        x.ceph,
        timeServers(x.c),
      ),
    }),
  },
  {
    // The servers need it for their updates, and it comes only after the cluster.
    id: 'prep.gateway',
    phase: 'prep',
    when: (x) => !x.c.meta.running && gatewayIsVm(x.c, x.plan),
    build: ({ t, c }) => ({
      title: t['prep.gateway'].title,
      detail: t['prep.gateway'].detail(c.network.addressing.gateway),
    }),
  },
  {
    id: 'prep.qdevice-host',
    phase: 'prep',
    when: (x) => x.d.hasQDevice,
    build: ({ t }) => ({
      title: t['prep.qdevice-host'].title,
      detail: t['prep.qdevice-host'].detail,
    }),
  },

  // ------------------------------------------------------------------ install
  {
    id: 'install.iso',
    phase: 'install',
    build: (x) => ({
      title: x.t['install.iso'].title(x.c.meta.pveVersion),
      detail: x.t['install.iso'].detail,
    }),
  },
  {
    id: 'install.machine',
    phase: 'install',
    when: (x) => x.c.install.method === 'auto',
    build: (x) => ({
      title: x.t['install.machine'].title,
      detail: x.t['install.machine'].detail(x.pve9 ? 13 : 12, isoSpaceGb(x.nodes.length)),
      commands: isoToolCommands(x.c.meta.pveVersion, x.locale),
    }),
  },
  {
    id: 'install.answers',
    phase: 'install',
    when: (x) => x.c.install.method === 'auto',
    // The plan adds the answer files and the commands, for the servers not installed yet.
    build: (x) => ({
      title: x.t['install.answers'].title,
      detail: x.t['install.answers'].detail,
    }),
  },
  {
    id: 'install.media',
    phase: 'install',
    build: (x) => ({
      title: x.t['install.media'].title,
      detail: x.t['install.media'].detail(x.c.install.method === 'auto'),
    }),
  },
  {
    id: 'install.nodes',
    phase: 'install',
    build: (x) => ({
      title: x.t['install.nodes'].title(nodeList(x)),
      detail: x.t['install.nodes'].detail(x.c.storage.bootDisk),
      commands: x.nodes
        .map(
          (n) =>
            `# ${n.fqdn.padEnd(24)} ${roleIp(x.plan, 'management', n) ?? '?'}  gw ${x.c.network.addressing.gateway}  dns ${x.c.network.addressing.dnsServer}`,
        )
        .join('\n'),
    }),
  },

  // ------------------------------------------------------------------ repos
  {
    id: 'repos.configure',
    phase: 'repos',
    build: (x) => {
      const t = x.t['repos.configure'];
      return {
        title: x.noSub ? t.titleNoSub : t.titleSub,
        detail: x.noSub ? t.detailNoSub : t.detailSub,
        commands: x.noSub ? noSubRepoCommands(x) : `pvesubscription set <KEY>   ${t.subComment}`,
      };
    },
  },
  {
    id: 'repos.upgrade',
    phase: 'repos',
    build: ({ t }) => ({
      title: t['repos.upgrade'].title,
      detail: t['repos.upgrade'].detail,
      commands: 'apt update && apt full-upgrade\nreboot',
    }),
  },
  {
    id: 'repos.time-servers',
    phase: 'repos',
    when: (x) => timeServers(x.c).length > 0,
    build: (x) => ({
      title: x.t['repos.time-servers'].title,
      detail: x.t['repos.time-servers'].detail(timeServers(x.c).join(', '), x.d.usesPbs),
      commands: [
        `cat > ${TIME_FILE} <<'EOF'`,
        timeSources(x.c),
        'EOF',
        'chronyc reload sources',
      ].join('\n'),
    }),
  },
  {
    id: 'repos.time',
    phase: 'repos',
    build: ({ t }) => ({
      title: t['repos.time'].title,
      detail: t['repos.time'].detail,
      commands: 'chronyc tracking\nchronyc sources',
    }),
  },

  // ------------------------------------------------------------------ network
  {
    id: 'network.pinning',
    phase: 'network',
    build: (x) => {
      const t = x.t['network.pinning'];
      const own = nodesWithOwnNicNames(x.c).map((n) => hostName(x.c, n));
      const ownNote = own.length ? t.ownNames(own) : '';
      const auto = x.plan.nics.filter((n) => n.name === n.slot);
      const identify = `ip -br link\nethtool -P <iface>   ${t.macComment}`;
      if (auto.length === 0)
        return {
          title: t.verifyTitle,
          detail: `${t.verifyDetail(x.plan.nics.map((n) => n.name).join(', '))}${ownNote}`,
          commands: identify,
        };
      if (auto.length < x.plan.nics.length)
        return {
          title: t.remainingTitle,
          detail: `${t.remainingDetail(auto.map((n) => n.name).join(', '))}${ownNote}`,
          commands: identify,
        };
      return {
        title: x.pve9 ? t.pinTitle : t.mapTitle,
        detail: x.pve9 ? t.pinDetail : t.mapDetail,
        commands: x.pve9 ? `pve-network-interface-pinning generate\n${t.pinComment}` : identify,
      };
    },
  },
  {
    id: 'network.deploy',
    phase: 'network',
    build: ({ t }) => ({
      title: t['network.deploy'].title,
      detail: t['network.deploy'].detail,
      commands: `cp /etc/network/interfaces /etc/network/interfaces.bak\n${t['network.deploy'].pasteComment}\nifreload -a\nip -br addr`,
    }),
  },
  {
    id: 'network.hosts',
    phase: 'network',
    when: (x) => x.d.isCluster,
    build: ({ t }) => ({
      title: t['network.hosts'].title,
      detail: t['network.hosts'].detail,
    }),
  },
  {
    id: 'network.bonds',
    phase: 'network',
    when: (x) => bondNames(x.c, x.plan).length > 0,
    build: (x) => ({
      title: x.t['network.bonds'].title,
      detail: x.t['network.bonds'].detail(x.c.network.switch.lacp8023ad),
      commands: bondNames(x.c, x.plan)
        .map((name) => `cat /proc/net/bonding/${name}`)
        .join('\n'),
    }),
  },
  {
    id: 'network.mtu',
    phase: 'network',
    when: (x) => x.plan.links.some((l) => l.mtu === 9000) || (x.plan.mesh?.mtu ?? 0) === 9000,
    build: (x) => {
      const t = x.t['network.mtu'];
      const role = x.plan.mesh
        ? x.plan.mesh.role
        : x.plan.assignments.find((a) => a.mtu === 9000 && a.hostAddressed)?.role;
      const peer = role && x.nodes[1] ? roleIp(x.plan, role, x.nodes[1]) : null;
      return {
        title: t.title,
        detail: t.detail,
        commands: `ping -M do -s 8972 -c 3 ${peer ?? t.peerPlaceholder}`,
      };
    },
  },
  {
    id: 'network.mesh',
    phase: 'network',
    when: (x) => x.plan.mesh !== undefined && x.plan.mesh.mode.startsWith('frr'),
    build: (x) => {
      const t = x.t['network.mesh'];
      return {
        title: x.pve9 ? t.titleFabric : t.titleFrr,
        detail: x.pve9 ? t.detailFabric : t.detailFrr,
        commands: x.pve9
          ? `apt install frr frr-pythontools   ${t.frrPackages}\nping -c 3 ${roleIp(x.plan, x.plan.mesh!.role, x.nodes[1] ?? x.first)}`
          : `apt install frr\n${t.frrComment}\nsystemctl restart frr\nvtysh -c '${x.plan.mesh!.mode === 'frr-openfabric' ? 'show openfabric topology' : 'show ip ospf neighbor'}'`,
      };
    },
  },

  // ------------------------------------------------------------------ cluster
  {
    id: 'cluster.sites-latency',
    phase: 'cluster',
    when: (x) => isTwoSites(x.c),
    build: (x) => {
      const b = x.nodes[serversAt(x.c, 1)[0]! - 1]!;
      const ips = [
        roleIp(x.plan, 'corosync0', b) ?? roleIp(x.plan, 'management', b) ?? '<IP>',
        ...(x.plan.assignments.some((a) => a.role === 'corosync1')
          ? [roleIp(x.plan, 'corosync1', b) ?? '<IP>']
          : []),
      ];
      const t = x.t['cluster.sites-latency'];
      return {
        title: t.title,
        detail: t.detail,
        commands: ips
          .map(
            (ip) =>
              `ping -c 100 -i 0.2 ${ip}   ${t.fromTo(x.first.hostname, b.hostname, siteName(x.c, 1))}`,
          )
          .join('\n'),
      };
    },
  },
  {
    id: 'cluster.create',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => {
      const l0 = roleIp(x.plan, 'corosync0', x.first);
      const l1 = x.plan.assignments.some((a) => a.role === 'corosync1')
        ? roleIp(x.plan, 'corosync1', x.first)
        : null;
      return {
        title: x.t['cluster.create'].title(x.first.hostname),
        detail: x.t['cluster.create'].detail,
        commands: `pvecm create ${x.c.cluster.clusterName}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`,
      };
    },
  },
  {
    id: 'cluster.join',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => {
      const t = x.t['cluster.join'];
      return {
        title: t.title,
        detail: t.detail,
        commands: x.nodes
          .slice(1)
          .map((n) => {
            const l0 = roleIp(x.plan, 'corosync0', n);
            const l1 = x.plan.assignments.some((a) => a.role === 'corosync1')
              ? roleIp(x.plan, 'corosync1', n)
              : null;
            return `pvecm add ${roleIp(x.plan, 'management', x.first)}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}   ${t.onNode(n.hostname)}`;
          })
          .join('\n'),
      };
    },
  },
  {
    id: 'cluster.verify',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => ({
      title: x.t['cluster.verify'].title,
      detail: x.t['cluster.verify'].detail(x.d.nodeCount, x.d.hasQDevice),
      commands: 'pvecm status\ncorosync-cfgtool -s',
    }),
  },
  {
    id: 'cluster.qdevice',
    phase: 'cluster',
    when: (x) => x.d.hasQDevice,
    build: (x) => {
      const t = x.t['cluster.qdevice'];
      return {
        title: t.title,
        detail: isTwoSites(x.c) ? `${t.detail} ${t.thirdSite}` : t.detail,
        commands: `${t.onWitness}\napt install corosync-qnetd\n${t.onEveryNode}\napt install corosync-qdevice\n${t.onceOnOneNode}\n${qdeviceSetupCommand(x.c, x.c.cluster.qdeviceAddress || '<QDEVICE-IP>')}\npvecm status   ${t.statusComment}`,
      };
    },
  },
  {
    id: 'cluster.migration-net',
    phase: 'cluster',
    when: (x) =>
      x.d.isCluster && roleSubnet(x.plan, 'migration') !== roleSubnet(x.plan, 'management'),
    build: (x) => ({
      title: x.t['cluster.migration-net'].title,
      detail: x.t['cluster.migration-net'].detail(x.c.storage.primary === 'zfs-replication'),
      commands: `migration: secure,network=${roleSubnet(x.plan, 'migration')}`,
    }),
  },

  {
    id: 'cluster.vm-ids',
    phase: 'cluster',
    when: (x) => x.c.cluster.vmIds !== undefined,
    build: (x) => {
      const t = x.t['cluster.vm-ids'];
      const { from, to } = x.c.cluster.vmIds!;
      return {
        title: t.title,
        detail: t.detail(from, to),
        commands: `pvesh set /cluster/options --next-id ${nextIdOption(x.c.cluster.vmIds!)}`,
      };
    },
  },

  // ------------------------------------------------------------------ storage
  {
    id: 'storage.ceph-install',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => ({
      title: x.t['storage.ceph-install'].title,
      detail: x.t['storage.ceph-install'].detail,
      commands: `pveceph install --version ${cephRelease(x.c)} --repository ${x.noSub ? 'no-subscription' : 'enterprise'}   ${x.t['storage.ceph-install'].onEveryNode}`,
    }),
  },
  {
    id: 'storage.ceph-init',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const t = x.t['storage.ceph-init'];
      const pub = roleSubnet(x.plan, 'cephPublic');
      const cl = x.plan.assignments.some((a) => a.role === 'cephCluster')
        ? roleSubnet(x.plan, 'cephCluster')
        : null;
      const monHosts = x.nodes
        .slice(0, 3)
        .map((n) => n.hostname)
        .join(', ');
      return {
        title: t.title,
        detail: t.detail(Math.min(3, x.d.nodeCount) === 3),
        commands: `pveceph init --network ${pub}${cl && cl !== pub ? ` --cluster-network ${cl}` : ''}\npveceph mon create   ${t.monComment(monHosts)}\npveceph mgr create   ${t.mgrComment}`,
      };
    },
  },
  {
    id: 'storage.ceph-osd',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const t = x.t['storage.ceph-osd'];
      const ceph = x.c.storage.ceph;
      const cap = cephCapacity(x.c);
      // The pool is named after its storage; `--add_storages` gives it disks of VMs and containers.
      const pool = cephStorage(x.c)!;
      const poolContent =
        pool.content.join(',') === 'images,rootdir'
          ? ''
          : `\npvesm set ${pool.id} --content ${pool.content.join(',')}`;
      const detail = cap.uniform
        ? t.detailUniform(ceph.osdsPerNode, ceph.replicas)
        : t.detailMixed(x.num(describeHosts(cap, x.locale)), ceph.replicas);
      const perNode = cap.uniform
        ? t.repeatComment(ceph.osdsPerNode)
        : cap.hosts
            .map((h) =>
              t.hostComment(h.hostname, h.osdsPerNode, x.num(describeLayout(h, x.locale))),
            )
            .join('\n');
      return {
        title: t.title,
        detail: x.c.security.osdEncryption ? `${detail} ${t.encrypted}` : detail,
        erase: 'ceph-volume lvm zap /dev/<disk> --destroy',
        commands: `lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE,MOUNTPOINTS   ${t.whichComment}\npveceph osd create /dev/<disk>${osdFlags(x.c)}\n${perNode}\npveceph pool create ${pool.id} --size ${ceph.replicas} --min_size 2 --add_storages${poolContent}\nceph -s   ${t.healthComment}\nceph df   ${t.dfComment}`,
      };
    },
  },
  {
    id: 'storage.zfs-pools',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'zfs-replication',
    build: (x) => {
      const t = x.t['storage.zfs-pools'];
      const { zfs, bootDisk } = x.c.storage;
      const main = planStorages(x.c)[0]!;
      if (zfs.place === 'own')
        return {
          title: t.title,
          detail: t.detailOwn(describeZfs(x.c, x.locale), x.d.isCluster),
          commands: poolCommands(x, main, true),
        };
      // The installer made the pool with the mirrored boot disks.
      if (bootDisk === 'zfs-mirror')
        return {
          title: t.titleSystem,
          detail: t.detailSystem,
          commands: 'zpool status rpool\npvesm status --storage local-zfs',
        };
      return { title: t.title, detail: t.detail(x.d.isCluster) };
    },
  },
  {
    id: 'storage.local',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'local',
    build: (x) => {
      const t = x.t['storage.local'];
      const { type, place } = x.c.storage.local;
      const id = mainStorageId(x.c);
      if (place === 'own') {
        const own = localDisks(
          x,
          type === 'dir' ? 'local-dir' : 'local-lvm',
          id,
          mainContent(x.c).join(','),
        );
        return { title: t.titleOwn(id), detail: t.detailOwn[type], commands: own };
      }
      return {
        title: t.titleSystem(id),
        detail: t.detailSystem[type],
        commands: [
          ...(type === 'dir'
            ? [`pvesm set ${id} --content images,rootdir,iso,vztmpl,backup,snippets   ${t.once}`]
            : []),
          `pvesm status --storage ${id}   ${t.everyNode}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'storage.zfs-ram',
    phase: 'storage',
    when: (x) => zfsForGuests(x.c),
    build: (x) => {
      const t = x.t['storage.zfs-ram'];
      return {
        title: t.title,
        detail: `${t.detail} ${zfsOnHdd(x.c) ? t.hdd : t.ssd}`,
        commands: arcLimitCommands(x.c, t),
      };
    },
  },
  {
    id: 'storage.ssd-care',
    phase: 'storage',
    when: (x) => consumerPools(x.c).length > 0,
    build: (x) => {
      const t = x.t['storage.ssd-care'];
      const pools = consumerPools(x.c);
      return {
        title: t.title,
        detail: t.detail,
        commands: pools
          .flatMap((p, i) => [
            `zfs set org.debian:periodic-trim=enable ${p}${i ? '' : `   ${t.everyNode}`}`,
            `zpool trim ${p}${i ? '' : `   ${t.trimNow}`}`,
            `zfs get atime,relatime ${p}${i ? '' : `   ${t.relatime}`}`,
          ])
          .join('\n'),
      };
    },
  },
  {
    id: 'storage.zfs-replication',
    phase: 'storage',
    when: (x) =>
      x.c.storage.primary === 'zfs-replication' && x.d.isCluster && zfsReplication(x.c) !== 'no',
    build: (x) => {
      const t = x.t['storage.zfs-replication'];
      const rooms = isTwoSites(x.c)
        ? ([0, 1] as const).map((site) => ({
            name: siteName(x.c, site),
            hosts: serversAt(x.c, site).map((n) => x.nodes[n - 1]?.hostname ?? `pve${n}`),
          }))
        : [];
      const [a, b] = rooms;
      const job = (guest: number, to: string, note = '') =>
        `pvesr create-local-job ${guest}-0 ${to} --schedule "*/15"${note && `   ${note}`}`;
      return {
        title: t.title,
        detail: [
          a && b ? t.rooms(a.name, a.hosts.join(', '), b.name, b.hosts.join(', ')) : '',
          t.detail,
          consumerZfsPools(x.c)?.length ? t.wear : '',
        ]
          .filter(Boolean)
          .join(' '),
        commands: [
          ...(a && b
            ? [
                job(100, b.hosts[0]!, t.onRoom(a.hosts.join(', '))),
                job(101, a.hosts[0]!, t.onRoom(b.hosts.join(', '))),
              ]
            : [job(100, x.nodes[1]?.hostname ?? 'pve2')]),
          'pvesr status',
        ].join('\n'),
      };
    },
  },
  {
    id: 'storage.metro-arrays',
    phase: 'storage',
    when: (x) => isMetro(x.c.storage),
    build: ({ c, t, nodes }) => {
      const m = c.storage.sanMirror;
      const names = METRO_NAMES[m.vendor];
      const tt = t['storage.metro-arrays'];
      return {
        title: tt.title(names?.feature ?? tt.other),
        detail: [
          tt.detail(m.witness ? (names?.witness ?? tt.witness) : null),
          ...(isTwoSites(c)
            ? [
                tt.sites(
                  siteName(c, 0),
                  siteName(c, 1),
                  serversAt(c, 0)
                    .map((n) => nodes[n - 1]?.hostname ?? `#${n}`)
                    .join(', '),
                  serversAt(c, 1)
                    .map((n) => nodes[n - 1]?.hostname ?? `#${n}`)
                    .join(', '),
                ),
              ]
            : []),
        ].join(' '),
      };
    },
  },
  {
    id: 'storage.iscsi',
    phase: 'storage',
    when: (x) =>
      x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'iscsi',
    build: ({ t, c }) => ({
      title: t['storage.iscsi'].title,
      detail: twoStorageNetworks(c)
        ? `${t['storage.iscsi'].detail} ${t['storage.iscsi'].twoNetworks}`
        : t['storage.iscsi'].detail,
      commands: `pvesm add iscsi ${iscsiId(mainStorageId(c))} --portal ${c.storage.sharedAddresses[0] || '<PORTAL-IP>'} --target <IQN> --content none\niscsiadm -m session`,
    }),
  },
  {
    id: 'storage.fc',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'fc',
    build: ({ t }) => ({
      title: t['storage.fc'].title,
      detail: t['storage.fc'].detail,
      commands: `cat /sys/class/fc_host/host*/port_name   ${t['storage.fc'].wwpnComment}`,
    }),
  },
  {
    id: 'storage.sas',
    phase: 'storage',
    when: (x) =>
      x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'sas',
    build: ({ t }) => ({
      title: t['storage.sas'].title,
      detail: t['storage.sas'].detail,
      commands: `cat /sys/class/scsi_host/host*/host_sas_address   ${t['storage.sas'].addressComment}\nlsblk -o NAME,SIZE,WWN,TRAN`,
    }),
  },
  // ---- NVMe over Fabrics (v1.12 item 3): nvme-cli, native NVMe multipath, shared LVM
  {
    id: 'storage.nvme-host',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) !== null,
    build: ({ t }) => ({
      title: t['storage.nvme-host'].title,
      detail: t['storage.nvme-host'].detail,
      commands: `apt install nvme-cli\ncat /etc/nvme/hostnqn   ${t['storage.nvme-host'].nqnComment}`,
    }),
  },
  {
    id: 'storage.nvme-roce',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) === 'nvme-roce',
    build: ({ t }) => ({
      title: t['storage.nvme-roce'].title,
      detail: t['storage.nvme-roce'].detail,
      commands: `rdma link show   ${t['storage.nvme-roce'].rdmaComment}\nmodprobe nvme-rdma\necho nvme-rdma > /etc/modules-load.d/nvme-rdma.conf`,
    }),
  },
  {
    id: 'storage.nvme-fc',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) === 'nvme-fc',
    build: ({ t }) => ({
      title: t['storage.nvme-fc'].title,
      detail: t['storage.nvme-fc'].detail,
      commands: `cat /sys/class/fc_host/host*/port_name   ${t['storage.fc'].wwpnComment}`,
    }),
  },
  {
    id: 'storage.nvme-connect',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) !== null,
    build: (x) => {
      const p = nvmeSan(x.c)!;
      const tt = x.t['storage.nvme-connect'];
      if (p === 'nvme-fc')
        return {
          title: tt.titleFc,
          detail: tt.detailFc,
          commands: `systemctl enable --now nvmefc-boot-connections.service\nnvme list   ${tt.listComment}`,
        };
      const transport = p === 'nvme-roce' ? 'rdma' : 'tcp';
      const portals = Array.from(
        { length: sanPaths(x.c) },
        (_, i) =>
          `-t ${transport} -a ${x.c.storage.sharedAddresses[i] || `<PORTAL-IP-${i + 1}>`} -s 8009`,
      );
      return {
        title: tt.title(p === 'nvme-roce' ? 'RoCE' : 'TCP'),
        detail: tt.detail(sanPaths(x.c)),
        commands: [
          `nvme discover ${portals[0]}`,
          `cat >> /etc/nvme/discovery.conf <<'EOF'`,
          ...portals,
          'EOF',
          `nvme connect-all   ${tt.connectComment}`,
          'systemctl enable nvmf-autoconnect.service',
          `nvme list   ${tt.listComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'storage.nvme-multipath',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) !== null,
    build: (x) => ({
      title: x.t['storage.nvme-multipath'].title,
      detail: x.t['storage.nvme-multipath'].detail,
      commands: `cat /sys/module/nvme_core/parameters/multipath   ${x.t['storage.nvme-multipath'].nativeComment}\nnvme list-subsys   ${x.t['storage.nvme-multipath'].pathsComment(sanPaths(x.c))}`,
    }),
  },
  {
    id: 'storage.metro-ana',
    phase: 'storage',
    when: (x) => isMetro(x.c.storage) && nvmeSan(x.c) !== null,
    build: ({ t }) => ({
      title: t['storage.metro-ana'].title,
      detail: t['storage.metro-ana'].detail,
      commands: `nvme list-subsys   ${t['storage.metro-ana'].anaComment}\ncat /sys/class/nvme-subsystem/nvme-subsys*/iopolicy   ${t['storage.metro-ana'].policyComment}`,
    }),
  },
  {
    id: 'storage.nvme-lvm',
    phase: 'storage',
    when: (x) => nvmeSan(x.c) !== null,
    build: ({ t, c }) => ({
      title: t['storage.nvme-lvm'].title,
      detail: t['storage.nvme-lvm'].detail,
      commands: `ls -l /dev/disk/by-id/ | grep nvme-eui   ${t['storage.nvme-lvm'].euiComment}\npvcreate /dev/disk/by-id/nvme-eui.<EUI>\n${mainSanCommands(c, '/dev/disk/by-id/nvme-eui.<EUI>')}`,
    }),
  },
  {
    id: 'storage.multipath',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block' && !isNvme(x.c.storage.sharedBlockProtocol),
    build: (x) => ({
      title: x.t['storage.multipath'].title,
      detail: isMetro(x.c.storage)
        ? x.t['storage.multipath'].detailMetro(x.c.storage.multipathPaths)
        : pathedSans(x.c).some((p) => p.main) && !twoStorageNetworks(x.c)
          ? x.t['storage.multipath'].detailOneNetwork
          : x.t['storage.multipath'].detail(sanPaths(x.c)),
      commands: `apt install multipath-tools\n/lib/udev/scsi_id -g -u -d /dev/sdX   ${x.t['storage.multipath'].wwidComment}\nmultipath -a <WWID>\nsystemctl restart multipathd\nmultipath -ll`,
    }),
  },
  {
    id: 'storage.metro-alua',
    phase: 'storage',
    when: (x) => isMetro(x.c.storage) && nvmeSan(x.c) === null,
    build: ({ t }) => ({
      title: t['storage.metro-alua'].title,
      detail: t['storage.metro-alua'].detail,
      commands: `mkdir -p /etc/multipath/conf.d\ncat > /etc/multipath/conf.d/metro.conf <<'EOF'\noverrides {\n    path_grouping_policy group_by_prio\n    prio alua\n    failback immediate\n}\nEOF\nmultipathd reconfigure\nmultipath -ll   ${t['storage.metro-alua'].groupsComment}`,
    }),
  },
  {
    id: 'storage.shared-lvm',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block' && !isNvme(x.c.storage.sharedBlockProtocol),
    build: ({ t, c }) => ({
      title: t['storage.shared-lvm'].title,
      detail: t['storage.shared-lvm'].detail,
      commands: `pvcreate /dev/mapper/<mpath>\n${mainSanCommands(c, '/dev/mapper/<mpath>')}`,
    }),
  },
  {
    id: 'storage.nas',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-file',
    build: (x) => ({
      title: x.t['storage.nas'].title(
        x.c.storage.sharedFileProtocol === 'nfs' ? 'NFS' : 'SMB/CIFS',
      ),
      detail: x.t['storage.nas'].detail,
      commands:
        x.c.storage.sharedFileProtocol === 'nfs'
          ? `pvesm add nfs ${mainStorageId(x.c)} --server ${x.c.storage.sharedAddresses[0] || '<NAS-IP>'} --export /export/${nasShare(mainStorageId(x.c))} --content ${mainContent(x.c).join(',')}   ${x.t['storage.extra'].nasPath}`
          : `pvesm add cifs ${mainStorageId(x.c)} --server ${x.c.storage.sharedAddresses[0] || '<NAS-IP>'} --share ${nasShare(mainStorageId(x.c))} --username <user> --password --content ${mainContent(x.c).join(',')}`,
    }),
  },

  // ------------------------------------------------------------------ ha
  {
    id: 'ha.policy',
    phase: 'ha',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: ({ t }) => ({
      title: t['ha.policy'].title,
      detail: t['ha.policy'].detail,
      commands: 'pvesh set /cluster/options --ha shutdown_policy=migrate',
    }),
  },
  {
    id: 'ha.resources',
    phase: 'ha',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: (x) => {
      const t = x.t['ha.resources'];
      return {
        title: x.pve9 ? t.titleRules : t.titleGroups,
        detail: x.pve9 ? t.detailRules : t.detailGroups,
        commands: x.pve9
          ? 'ha-manager add vm:100 --state started\nha-manager status'
          : `ha-manager groupadd prefer-${x.first.hostname} --nodes "${x.nodes.map((n, i) => `${n.hostname}:${x.nodes.length - i}`).join(',')}"\nha-manager add vm:100 --state started --group prefer-${x.first.hostname}\nha-manager status`,
      };
    },
  },

  // ------------------------------------------------------------------ backup
  {
    id: 'backup.pbs-install',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: (x) => {
      const t = x.t['backup.pbs-install'];
      const where = x.c.backup.pbsPlacement;
      return {
        title: t.title(
          where === 'vm'
            ? t.placement.vm
            : where === 'remote'
              ? t.placement.remote
              : t.placement.dedicated,
        ),
        detail: `${t.detail} ${sizeText(x)}`,
        commands: `proxmox-backup-manager datastore create ${pbsStore(x.c)} /mnt/datastore/${pbsStore(x.c)}`,
      };
    },
  },
  {
    id: 'backup.pbs-connect',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: ({ t, c: config }) => {
      const c = t['backup.pbs-connect'];
      return {
        title: c.title,
        detail: c.detail,
        commands: [
          c.onPbs,
          ...namespaceCommands(config).map((l) => `${l}   ${c.spaceComment}`),
          'proxmox-backup-manager user create pve@pbs',
          `proxmox-backup-manager acl update ${pbsPath(config)} DatastoreBackup --auth-id 'pve@pbs'`,
          `proxmox-backup-manager user generate-token pve@pbs ${pbsTokenName(config)}   ${c.secretComment}`,
          `proxmox-backup-manager acl update ${pbsPath(config)} DatastoreBackup --auth-id '${pbsToken(config)}'`,
          'proxmox-backup-manager cert info | grep Fingerprint',
          '',
          c.onPve,
          `pvesm add pbs ${pbsStorageId(config)} --server ${config.backup.pbsAddress || '<PBS-IP>'} --datastore ${pbsStore(config)}${pbsSpace(config) ? ` --namespace ${pbsSpace(config)}` : ''} --username '${pbsToken(config)}' --password --fingerprint <PBS-FINGERPRINT>   ${c.passwordComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'backup.encryption',
    phase: 'backup',
    when: (x) => x.d.usesPbs && x.c.backup.encrypt,
    build: ({ t, c }) => {
      const e = t['backup.encryption'];
      const id = pbsStorageId(c);
      return {
        title: e.title,
        detail: e.detail,
        commands: [
          `pvesm set ${id} --encryption-key autogen   ${e.autogenComment}`,
          `proxmox-backup-client key paperkey /etc/pve/priv/storage/${id}.enc --output-format text   ${e.paperComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'backup.job',
    phase: 'backup',
    when: (x) => plannedJobs(x.c).length > 0,
    build: (x) => {
      const j = x.t['backup.job'];
      const jobs = plannedJobs(x.c);
      const own = x.c.backup.jobs?.length ?? 0;
      const direct = jobs.some((job) => storageOfJob(x.c, job));
      return {
        title: j.title,
        detail: [
          own ? j.detailJobs(own) : j.detail(x.c.backup.schedule),
          ...(direct ? [j.detailStorage] : []),
        ].join(' '),
        commands: [
          // On a cluster that was read, the backup server has the name it has there.
          ...jobs.map((job) =>
            jobCommand(
              x.c.meta.running || storageOfJob(x.c, job) ? job : { ...job, storage: PBS_ID },
            ),
          ),
          `pvesh get /cluster/backup   ${j.listComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'backup.pbs-maintenance',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: (x) => {
      const m = x.t['backup.pbs-maintenance'];
      const ns = pbsSpace(x.c) ? ` --ns ${pbsSpace(x.c)}` : '';
      return {
        title: m.title,
        detail: m.detail(x.c.backup.encrypt),
        commands: [
          m.onPbs,
          `proxmox-backup-manager prune-job create ${pbsJobId(x.c, 'keep')} --store ${pbsStore(x.c)}${ns} --schedule '${timesOf(x.c).prune}' ${keepOptions(x.c.backup.retention)}`,
          `proxmox-backup-manager datastore update ${pbsStore(x.c)} --gc-schedule '${timesOf(x.c).gc}'`,
          `proxmox-backup-manager verify-job create ${pbsJobId(x.c, 'verify')} --store ${pbsStore(x.c)}${ns} --schedule '${timesOf(x.c).verify}' --ignore-verified true --outdated-after 30`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'backup.veeam',
    phase: 'backup',
    when: (x) => x.d.usesVeeam,
    build: ({ t }) => ({
      title: t['backup.veeam'].title,
      detail: t['backup.veeam'].detail,
    }),
  },
  {
    id: 'backup.other',
    phase: 'backup',
    when: (x) => x.d.usesOther,
    build: ({ c, t }) => ({
      title: t['backup.other'].title(c.backup.product ?? ''),
      detail: t['backup.other'].detail,
    }),
  },
  {
    id: 'backup.offsite',
    phase: 'backup',
    when: (x) => x.d.hasBackup && x.c.backup.offsiteCopy,
    build: (x) => {
      const o = x.t['backup.offsite'];
      if (!x.d.usesPbs)
        return {
          title: o.title,
          detail: x.d.onlyStorage ? o.detailStorage : x.d.usesOther ? o.detailOther : o.detailVeeam,
        };
      const { sync } = timesOf(x.c);
      return {
        title: o.title,
        detail: o.detailPbs(x.c.backup.encrypt),
        commands: [
          o.onPrimary,
          'proxmox-backup-manager user create sync@pbs',
          `proxmox-backup-manager acl update /datastore/${pbsStore(x.c)} DatastoreReader --auth-id 'sync@pbs'`,
          `proxmox-backup-manager user generate-token sync@pbs offsite   ${o.secretComment}`,
          `proxmox-backup-manager acl update /datastore/${pbsStore(x.c)} DatastoreReader --auth-id 'sync@pbs!offsite'`,
          '',
          x.c.backup.offsiteAddress ? `${o.onOffsite} (${x.c.backup.offsiteAddress})` : o.onOffsite,
          'proxmox-backup-manager datastore create store1 /mnt/datastore/store1',
          o.remoteComment(x.c.backup.pbsAddress || '<PBS-IP>'),
          `proxmox-backup-manager sync-job create offsite --store store1 --remote primary --remote-store ${pbsStore(x.c)} --schedule '${sync}' --remove-vanished false`,
          `proxmox-backup-manager prune-job create keep --store store1 --schedule '${later(sync, 120)}' ${keepOptions(x.c.backup.retention)}`,
          `proxmox-backup-manager datastore update store1 --gc-schedule '${later(sync, 180)}'`,
        ].join('\n'),
      };
    },
  },

  // ------------------------------------------------------------------ features
  {
    id: 'features.iommu',
    phase: 'features',
    when: (x) => passthroughServers(x.c).length > 0,
    build: ({ t, c, nodes }) => ({
      title: t['features.iommu'].title,
      detail: c.backup.features.gpuServers
        ? `${t['features.iommu'].detail} ${t['features.iommu'].only(
            nodes
              .filter((n) => passthroughServers(c).includes(n.index))
              .map((n) => n.hostname)
              .join(', '),
          )}`
        : t['features.iommu'].detail,
      commands:
        'dmesg | grep -e DMAR -e IOMMU\nprintf "vfio\\nvfio_iommu_type1\\nvfio_pci\\n" >> /etc/modules\nupdate-initramfs -u -k all\nreboot',
    }),
  },
  {
    id: 'features.nested',
    phase: 'features',
    when: (x) => x.c.backup.features.nestedVirt,
    build: ({ t }) => ({
      title: t['features.nested'].title,
      detail: t['features.nested'].detail,
      commands: `cat /sys/module/kvm_intel/parameters/nested   ${t['features.nested'].checkComment}\nqm set <VMID> --cpu host`,
    }),
  },
  {
    id: 'features.lldp',
    phase: 'features',
    when: (x) => x.c.network.lldp === true,
    build: ({ t }) => ({
      title: t['features.lldp'].title,
      detail: t['features.lldp'].detail,
      commands: `apt install -y lldpd\nlldpctl   ${t['features.lldp'].checkComment}`,
    }),
  },
  {
    id: 'features.sdn',
    phase: 'features',
    when: (x) => x.c.network.stack === 'sdn',
    build: (x) => {
      const sdn = x.c.network.sdn;
      return {
        title: x.t['features.sdn'].title,
        detail: x.t['features.sdn'].detail(
          SDN_ZONE_LABEL[sdn.zoneType],
          sdn.zoneId,
          sdn.vnets.length,
        ),
        commands: renderSdnCommands(x.c, x.plan, x.locale) ?? undefined,
      };
    },
  },

  // ------------------------------------------------------------------ validate
  {
    id: 'validate.restore',
    phase: 'validate',
    when: (x) => x.d.hasBackup,
    build: ({ t }) => ({
      title: t['validate.restore'].title,
      detail: t['validate.restore'].detail,
    }),
  },
  {
    id: 'validate.power',
    phase: 'validate',
    when: (x) => serverPower(x.c) !== null,
    build: (x) => {
      const t = x.t['validate.power'];
      const back = powerReturnCommands(x.c, t);
      return {
        title: t.title,
        detail: t.detail(
          x.d.isCluster,
          serverPower(x.c)!.rooms.length > 1
            ? roomsThatMayFail(x.c, x.plan).map((r) => r.name)
            : [],
          serverPower(x.c)!.rooms.length > 1,
        ),
        commands: [
          `upsc ${serverPower(x.c)!.rooms[0]!.ups[0]!}@localhost battery.runtime   ${t.runtimeComment}`,
          `upsmon -c fsd   ${t.fsdComment}`,
          ...(back.length ? ['', t.back, ...back] : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'validate.document',
    phase: 'validate',
    build: ({ t }) => ({
      title: t['validate.document'].title,
      detail: t['validate.document'].detail,
    }),
  },

  // ----------------------------------------------------------------- security
  {
    id: 'security.admins',
    phase: 'security',
    build: (x) => {
      const t = x.t['security.admins'];
      const known = peopleOf(x.c);
      const people: Person[] =
        known.length > 0 ? known : [{ name: '<ADMIN>', realm: x.c.security.realm, role: 'all' }];
      const realms = [...new Set(people.map((p) => p.realm))].filter((r) => r !== OWN_REALM);
      const roles = rolesUsed(people);
      return {
        title: t.title,
        detail: [
          t.detail(known.length, realms.length === 0),
          ...(roles.some((r) => r !== 'all') ? [t.rights] : []),
        ].join(' '),
        commands: [
          ...realms.map((r) => t.realmComment(r)),
          ...roles.flatMap((r) => {
            const { group, roles: list } = GROUP_OF[r];
            return [
              `pveum group add ${group} --comment "${t.groupComments[r]}"`,
              `pveum acl modify / --groups ${group} --roles ${list.join(',')}`,
            ];
          }),
          ...people.flatMap((p) => [
            `pveum user add ${userId(p)} --groups ${GROUP_OF[p.role].group}`,
            ...(p.realm === OWN_REALM ? [`pveum passwd ${userId(p)}   ${t.passwdComment}`] : []),
          ]),
        ].join('\n'),
      };
    },
  },
  {
    id: 'security.2fa',
    phase: 'security',
    build: (x) => {
      const t = x.t['security.2fa'];
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          `pvesh set /cluster/options --webauthn 'rp=<GUI-FQDN>,origin=https://<GUI-FQDN>:8006,id=<GUI-FQDN>'   ${t.webauthnComment}`,
          `pvesh get /access/tfa   ${t.listComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'security.firewall',
    phase: 'security',
    build: (x) => {
      const t = x.t['security.firewall'];
      const fw = firewallPlan(x.c, x.plan, x.locale);
      return {
        title: t.title,
        detail: t.detail(fw.adminSources.join(', '), fw.adminDefault, x.d.isCluster),
        commands: `pve-firewall status   ${t.statusComment}`,
      };
    },
  },

  {
    id: 'security.ssh',
    phase: 'security',
    when: (x) => x.c.security.sshKeysOnly,
    build: (x) => {
      const t = x.t['security.ssh'];
      const ip = roleIp(x.plan, 'management', x.first) ?? x.first.fqdn;
      return {
        title: t.title,
        detail: `${t.detail(x.d.isCluster)}\n\n${t.fromWindows("if (!(Test-Path ~\\.ssh\\id_ed25519.pub)) { ssh-keygen -t ed25519 }", `Get-Content ~\\.ssh\\id_ed25519.pub | ssh root@${ip} "cat >> /root/.ssh/authorized_keys"`)}`, // prettier-ignore
        commands: [
          `ssh-copy-id root@${ip}   ${t.copy}`,
          `ssh -o BatchMode=yes root@${ip} hostname   ${t.tryKey}`,
          ...sshLines(t),
        ].join('\n'),
      };
    },
  },
  {
    id: 'security.syslog',
    phase: 'security',
    when: (x) => x.c.security.syslogServer !== '',
    build: (x) => {
      const t = x.t['security.syslog'];
      const { syslogServer } = x.c.security;
      return {
        title: t.title,
        detail: t.detail(syslogServer),
        commands: syslogLines(syslogServer, t).join('\n'),
      };
    },
  },
  {
    id: 'security.certificate',
    phase: 'security',
    when: (x) => x.c.security.certificate !== 'self-signed',
    build: (x) => {
      const t = x.t['security.certificate'];
      const { certificate } = x.c.security;
      const acme = certificate === 'acme';
      return {
        title: t.title,
        detail: acme ? t.detailAcme : t.detailCustom,
        commands: [
          ...(acme
            ? [
                `pvenode acme account register default ${x.c.security.acme?.email || '<EMAIL>'}   ${t.account}`,
                `pvenode acme plugin add dns ${ACME_PLUGIN} --api ${x.c.security.acme?.dns || '<DNS-PROVIDER>'} --data /root/dns-credentials   ${t.plugin}`,
              ]
            : []),
          ...certificateLines(certificate, t),
          `pvenode cert info   ${t.check}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'security.pbs',
    phase: 'security',
    when: (x) => x.d.usesPbs,
    build: (x) => {
      const t = x.t['security.pbs'];
      return {
        title: t.title,
        detail: t.detail(x.c.backup.pbsPlacement === 'vm', x.c.backup.offsiteCopy),
        commands: [
          t.onPbs,
          `proxmox-backup-manager user permissions '${pbsToken(x.c)}' --path ${pbsPath(x.c)}   ${t.permissions}`,
          `proxmox-backup-manager acl list   ${t.others}`,
        ].join('\n'),
      };
    },
  },

  // ------------------------------------------------------------------- alerts
  {
    id: 'alerts.target',
    phase: 'alerts',
    when: (x) => x.c.notifications.channel !== 'none',
    build: (x) => {
      const t = x.t['alerts.target'];
      const channels = channelsOf(x.c);
      const hook = channels.includes('webhook');
      return {
        title: t.title,
        detail: [
          t.detail(channels, x.c.notifications.updates),
          ...(targetsOf(x.c).some((y) => y.told !== targetsOf(x.c)[0]!.told) ? [t.notAll] : []),
        ].join(' '),
        commands: [
          ...(channels.some((c) => c !== 'webhook') ? [t.addComment] : []),
          ...(hook
            ? [t.webhookName(targetName(x.c, 'webhook')), ...t.webhookGui].map((l) => `# ${l}`)
            : []),
          ...targetsOf(x.c).map(
            ({ name }) =>
              `pvesh create /cluster/notifications/targets/${name}/test   ${t.testComment}`,
          ),
        ].join('\n'),
      };
    },
  },
  {
    id: 'alerts.ceph',
    phase: 'alerts',
    when: (x) => x.ceph && failureMail(x.c) !== undefined,
    build: (x) => {
      const t = x.t['alerts.ceph'];
      const set = (k: string, v: string) => `ceph config set mgr mgr/alerts/${k} ${v}`;
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          'ceph mgr module enable alerts',
          set('smtp_host', mailServer(x.c)),
          ...(mailLogin(x.c.notifications)
            ? [
                `${set('smtp_port', '465')}   ${t.sslComment}`,
                set('smtp_ssl', 'true'),
                set('smtp_user', '<SMTP-USER>'),
                set('smtp_password', '<SMTP-PASSWORD>'),
              ]
            : [set('smtp_port', '25'), set('smtp_ssl', 'false')]),
          set('smtp_sender', `ceph@${x.c.network.addressing.domain}`),
          set('smtp_destination', alertAddress(x.c)),
          set('interval', '5m'),
          `ceph alerts send   ${t.testComment}`,
        ].join('\n'),
      };
    },
  },

  // --------------------------------------------------------------- monitoring
  {
    id: 'monitoring.metrics',
    phase: 'monitoring',
    when: (x) => sendsMetrics(x.c),
    build: (x) => {
      const t = x.t['monitoring.metrics'];
      const influx = x.c.monitoring.system === 'influxdb';
      return {
        title: t.title,
        detail: t.detail(influx, x.d.usesPbs),
        commands: [
          metricsCommand(x.c),
          `pvesh get /cluster/metrics/server/${METRICS_ID}   ${t.checkComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'monitoring.agent',
    phase: 'monitoring',
    when: (x) => x.c.monitoring.system === 'agent',
    build: (x) => {
      const t = x.t['monitoring.agent'];
      return {
        title: t.title,
        detail: t.detail(x.c.monitoring.server),
        commands: [
          `pveum user add ${MONITOR_USER}`,
          `pveum acl modify / -user ${MONITOR_USER} -role PVEAuditor   ${t.roleComment}`,
          `pveum user token add ${MONITOR_USER} read -privsep 0   ${t.tokenComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'monitoring.manager-install',
    phase: 'monitoring',
    when: (x) => x.c.manager !== undefined && x.c.manager.place !== 'elsewhere',
    build: (x) => {
      const t = x.t['monitoring.manager-install'];
      const vm = x.c.manager!.place === 'vm';
      return { title: t.title(vm), detail: t.detail(vm, x.c.manager!.address) };
    },
  },
  {
    id: 'monitoring.manager-connect',
    phase: 'monitoring',
    when: (x) => x.c.manager !== undefined,
    build: (x) => {
      const t = x.t['monitoring.manager-connect'];
      return {
        title: t.title,
        detail: t.detail(x.c.manager!.address, x.d.usesPbs),
        commands: [
          t.onServer,
          'pvenode cert info',
          ...(x.d.usesPbs
            ? ['', t.onPbs, 'proxmox-backup-manager cert info | grep Fingerprint']
            : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'monitoring.watch',
    phase: 'monitoring',
    when: (x) => x.c.monitoring.system !== 'none',
    build: (x) => {
      const t = x.t['monitoring.watch'];
      const l = t.lines;
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          l.reach,
          ...(x.d.isCluster ? [l.quorum] : []),
          l.space(x.ceph ? Math.round(cephCapacity(x.c).safeRatio * 100) : 80),
          l.ram(x.d.isCluster && x.c.cluster.haRequired),
          l.disks,
          ...(x.ceph ? [l.ceph] : []),
          ...(x.d.hasBackup ? [l.backup] : []),
          ...(x.c.power.ups !== 'none' ? [l.ups] : []),
          l.certificate,
        ].join('\n'),
        listing: { title: t.listing, download: 'strataprox-monitoring.txt' },
      };
    },
  },

  // -------------------------------------------------------------------- power
  {
    id: 'power.ups',
    phase: 'power',
    when: (x) => serverPower(x.c) !== null,
    build: (x) => {
      const t = x.t['power.ups'];
      const p = serverPower(x.c)!;
      /** Not every server has one. */
      const some = p.rooms.flatMap((r) => r.hosts);
      const each =
        some.length < x.nodes.length ? t.eachOf(some.map((n) => n.hostname).join(', ')) : t.each;
      const usb = x.c.power.connection === 'usb';
      const shared =
        x.c.storage.primary === 'shared-block' || x.c.storage.primary === 'shared-file';
      const { ha, sharedNote, rooms } = t;
      return {
        title: t.title,
        detail: [
          t.detail(usb),
          x.d.isCluster && (x.c.cluster.haRequired || x.ceph) ? t.script.why(x.ceph) : '',
          p.rooms.length > 1 && x.c.cluster.haRequired ? rooms : '',
          x.d.isCluster && x.c.cluster.haRequired ? ha : '',
          shared ? sharedNote : '',
        ]
          .filter(Boolean)
          .join(' '),
        commands: [
          `apt install -y nut${usb ? '' : ' nut-snmp'}   ${each}`,
          `chown root:nut /etc/nut/* && chmod 640 /etc/nut/*   ${t.filesFirst}`,
          ...(x.d.isCluster && (x.c.cluster.haRequired || x.ceph)
            ? ['chmod 755 /usr/local/sbin/strataprox-powerdown']
            : []),
          usb
            ? `systemctl restart nut-driver-enumerator nut-server; systemctl restart nut-monitor   ${t.usbComment}`
            : 'systemctl restart nut-driver-enumerator nut-server nut-monitor',
          ...p.rooms.flatMap((r) =>
            r.ups.map((u, i) =>
              `upsc ${u}@localhost ups.status   ${i === 0 ? t.statusComment(usb ? r.hosts[0]!.hostname : r.name) : ''}`.trimEnd(),
            ),
          ),
        ].join('\n'),
      };
    },
  },

  // ------------------------------------------------------------------ operate
  // One-time steps first (no interval), then routines: a tick means the routine is in
  // the team's calendar.
  {
    // Nobody has read the rules of an imported cluster: switching it on could lock everyone out.
    id: 'operate.firewall-check',
    phase: 'operate',
    when: (x) => x.c.meta.running === true,
    build: (x) => {
      const t = x.t['operate.firewall-check'];
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          `pve-firewall status   ${t.statusComment}`,
          `cat /etc/pve/firewall/cluster.fw   ${t.rulesComment}`,
          `pve-firewall compile   ${t.compileComment}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'operate.firewall-on',
    phase: 'operate',
    when: (x) => !x.c.meta.running,
    build: (x) => {
      const t = x.t['operate.firewall-on'];
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          t.consoleComment,
          `pve-firewall compile > /root/firewall-rules.txt   ${t.compileComment}`,
          'pvesh set /cluster/firewall/options --enable 1',
          `pve-firewall status   ${t.statusComment}`,
          t.testComment,
          '',
          t.lockedOutComment,
          'pve-firewall stop',
          'pvesh set /cluster/firewall/options --enable 0',
        ].join('\n'),
      };
    },
  },
  {
    // Networks apart from each other stay so only by what the firewall lets through.
    id: 'operate.router-rules',
    phase: 'operate',
    when: (x) => !x.c.meta.running && keptApart(x.c, x.plan).length > 0,
    build: (x) => {
      const t = x.t['operate.router-rules'];
      const nets = keptApart(x.c, x.plan);
      const servers = routedNetworks(x.c, x.plan).find((n) => n.key === 'management');
      return {
        title: t.title,
        detail: t.detail,
        commands: nets
          .map((n) =>
            t.line(
              [networkLabel(n, x.locale), n.vlan === null ? '' : `VLAN ${n.vlan}`, n.subnet]
                .filter(Boolean)
                .join(', '),
              servers?.subnet ?? '',
            ),
          ) // prettier-ignore
          .join('\n'),
      };
    },
  },
  {
    // The installer took one password for all of them.
    id: 'operate.root-password',
    phase: 'operate',
    when: (x) => !x.c.meta.running && x.c.install.method === 'auto' && x.c.install.chosen === true,
    build: (x) => {
      const t = x.t['operate.root-password'];
      return {
        title: t.title,
        detail: t.detail,
        commands: x.nodes
          .map(
            (n) =>
              `ssh -t root@${roleIp(x.plan, 'management', n) ?? n.fqdn} passwd   # ${n.hostname}`,
          )
          .join('\n'),
      };
    },
  },
  {
    // Set up is not received: until one came, nobody knows that an alarm would.
    id: 'operate.test-message',
    phase: 'operate',
    when: (x) => !x.c.meta.running && x.c.notifications.channel !== 'none',
    build: (x) => {
      const t = x.t['operate.test-message'];
      const mail = x.ceph ? failureMail(x.c) : undefined;
      return {
        title: t.title,
        detail: [
          t.detail,
          ...(mail && mailLogin(x.c.notifications) && mailMode(x.c.notifications) === 'starttls'
            ? [t.cephSsl]
            : []),
        ].join(' '),
        commands: [
          ...targetsOf(x.c).map(
            ({ name }) => `pvesh create /cluster/notifications/targets/${name}/test`,
          ),
          ...(mail ? [`ceph alerts send   ${t.ceph}`] : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'operate.windows-activation',
    phase: 'operate',
    when: (x) => x.c.windows.vms > 0,
    build: (x) => {
      const t = x.t['operate.windows-activation'];
      const { channel, activation } = x.c.windows;
      const way = channel === 'oem' ? 'oem' : activation;
      const role = 'Install-WindowsFeature -Name VolumeActivation -IncludeManagementTools';
      const lines = {
        oem: [`slmgr /ipk <${t.sticker}>`, 'slmgr /ato'],
        mak: ['slmgr /ipk <MAK>', 'slmgr /ato'],
        kms: [t.host, role, `vmw.exe   ${t.kmsTool}`, t.everyVm, 'slmgr /ipk <GVLK>', 'slmgr /ato'],
        ad: [t.dc, role, `vmw.exe   ${t.adTool}`, t.everyVm, 'slmgr /ipk <GVLK>', 'slmgr /ato'],
      }[way];
      return {
        title: t.title,
        detail: `${t.ways[way]} ${t.avma}`,
        commands: [
          ...lines,
          `slmgr /xpr   ${t.check}`,
          ...(way === 'kms' ? [`Resolve-DnsName -Type SRV _vlmcs._tcp   ${t.dns}`] : []),
        ].join('\n'),
      };
    },
  },
  // Moving the VMs: once the firewall is on and before the routines.
  {
    id: 'migrate.inventory',
    phase: 'operate',
    when: (x) => migrates(x.c),
    build: (x) => {
      const t = x.t['migrate.inventory'];
      return {
        title: t.title(SOURCE_NAME[x.c.migration.source]),
        detail: t.detail(x.c.migration.vms),
        commands: [t.columns.join(';'), t.example.join(';')].join('\n'),
        listing: { title: t.listing, download: 'strataprox-vms.csv' },
      };
    },
  },
  {
    id: 'migrate.prepare',
    phase: 'operate',
    when: (x) => fromVmware(x.c),
    build: (x) => ({
      title: x.t['migrate.prepare'].title,
      detail: x.t['migrate.prepare'].detail(x.c.migration.vsan, x.c.migration.windows),
    }),
  },
  {
    id: 'migrate.connect',
    phase: 'operate',
    when: (x) => fromVmware(x.c),
    build: (x) => {
      const t = x.t['migrate.connect'];
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          `pvesm add esxi ${ESXI_STORAGE} --server ${x.c.migration.host || '<ESXI-IP>'} --username root --password --skip-cert-verification 1   ${t.certComment}`,
          `pvesm list ${ESXI_STORAGE}   ${t.listComment}`,
        ].join('\n'),
      };
    },
  },
  // From Hyper-V there is no importer: export the VM, build it anew, import its disks.
  {
    id: 'migrate.hyperv-prepare',
    phase: 'operate',
    when: (x) => fromHyperv(x.c),
    build: (x) => {
      const t = x.t['migrate.hyperv-prepare'];
      return {
        title: t.title,
        detail: t.detail(x.c.migration.windows),
        commands: [
          t.where,
          `$h = try { (Get-ClusterNode -ErrorAction Stop).Name } catch { $env:COMPUTERNAME }   ${t.allHosts}`,
          'Get-VM -ComputerName $h | Format-Table Name, ComputerName, Generation, ProcessorCount, MemoryStartup, DynamicMemoryEnabled, State',
          'Get-VM -ComputerName $h | Get-VMNetworkAdapter | Format-Table VMName, SwitchName, MacAddress, DynamicMacAddressEnabled, IPAddresses',
          'Get-VM -ComputerName $h | Get-VMHardDiskDrive | Format-Table VMName, ControllerType, Path',
          `Get-VM -ComputerName $h | Get-VMSnapshot   ${t.checkpoints}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'migrate.hyperv-connect',
    phase: 'operate',
    when: (x) => fromHyperv(x.c),
    build: (x) => {
      const t = x.t['migrate.hyperv-connect'];
      const { host, user = '' } = x.c.migration;
      const folder = pathPs(exportFolder(x.c));
      const quotedUser = user ? `'${user}'` : '<USER>';
      // `COMPANY\\anna` and `anna@company.example`: Proxmox VE wants both parts by themselves.
      const [, before = '', name = '', after = ''] =
        /^(?:([^\\]+)\\)?([^@]+)(?:@(.+))?$/.exec(user) ?? [];
      const domain = before || after;
      return {
        title: t.title,
        detail: t.detail,
        commands: [
          t.onHyperv,
          `New-Item -ItemType Directory ${folder}; New-SmbShare -Name ${HYPERV_SHARE} -Path ${folder} -FullAccess ${quotedUser}`,
          `icacls ${folder} /grant "${user || '<USER>'}:(OI)(CI)M"`,
          t.onServer,
          `pvesm add cifs ${HYPERV_STORAGE} --server ${host || '<HYPERV-IP>'} --share ${HYPERV_SHARE} --username ${name || '<USER>'}${domain && ` --domain ${domain}`} --password --content import`,
          `ls /mnt/pve/${HYPERV_STORAGE}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'migrate.pilot',
    phase: 'operate',
    when: (x) => migrates(x.c),
    build: (x) => {
      const t = x.t['migrate.pilot'];
      return {
        title: t.title(SOURCE_NAME[x.c.migration.source]),
        detail: t.detail(x.d.hasBackup),
      };
    },
  },
  {
    id: 'migrate.waves',
    phase: 'operate',
    when: (x) => fromVmware(x.c),
    build: (x) => {
      const t = x.t['migrate.waves'];
      const main = planStorages(x.c)[0]!.id;
      return {
        title: t.title,
        detail: t.detail(MAX_DISKS, likelyHours(x.c)),
        commands: `qm import <VMID> '${ESXI_STORAGE}:<VM.vmx>' --storage ${main} --net0 virtio,${guestBridge(x)}   ${t.importComment}`,
      };
    },
  },
  {
    id: 'migrate.after',
    phase: 'operate',
    when: (x) => fromVmware(x.c),
    build: (x) => {
      const t = x.t['migrate.after'];
      const ha = x.d.isCluster && x.c.cluster.haRequired;
      return {
        title: t.title,
        detail: t.detail(x.c.migration.windows, ha, x.d.hasBackup),
        commands: [
          `qm set <VMID> --agent enabled=1 --onboot 1   ${t.agentComment}`,
          ...replicaLine(x, ha),
          ...(ha ? [`ha-manager add vm:<VMID> --state started   ${t.haComment}`] : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'migrate.finish',
    phase: 'operate',
    when: (x) => fromVmware(x.c),
    build: (x) => ({
      title: x.t['migrate.finish'].title,
      detail: x.t['migrate.finish'].detail,
      commands: `pvesm remove ${ESXI_STORAGE}`,
    }),
  },
  {
    id: 'migrate.hyperv-waves',
    phase: 'operate',
    when: (x) => fromHyperv(x.c),
    build: (x) => {
      const t = x.t['migrate.hyperv-waves'];
      const main = planStorages(x.c)[0]!.id;
      const create = `qm create <VMID> --name <NAME> --cores <CORES> --memory <MB> --ostype ${x.c.migration.windows ? '<win11|l26>' : 'l26'} --scsihw virtio-scsi-single --net0 virtio,${guestBridge(x)}`;
      return {
        title: t.title,
        detail: t.detail(likelyHours(x.c)),
        commands: [
          t.onHyperv,
          `Stop-VM <NAME>; Export-VM -Name <NAME> -Path ${pathPs(exportFolder(x.c))}`,
          t.generation2,
          `${create} --machine q35 --bios ovmf --efidisk0 ${main}:1,efitype=4m,pre-enrolled-keys=1`,
          t.generation1,
          create,
          t.disks,
          `qm disk import <VMID> '/mnt/pve/${HYPERV_STORAGE}/<NAME>/Virtual Hard Disks/<DISK>.vhdx' ${main} --target-disk sata0`,
          'qm set <VMID> --boot order=sata0 && qm start <VMID>',
        ].join('\n'),
      };
    },
  },
  {
    id: 'migrate.hyperv-after',
    phase: 'operate',
    when: (x) => fromHyperv(x.c),
    build: (x) => {
      const t = x.t['migrate.hyperv-after'];
      const same = x.t['migrate.after'];
      const ha = x.d.isCluster && x.c.cluster.haRequired;
      return {
        title: t.title,
        detail: t.detail(x.c.migration.windows, ha, x.d.hasBackup),
        commands: [
          `qm set <VMID> --agent enabled=1 --onboot 1   ${same.agentComment}`,
          ...replicaLine(x, ha),
          ...(ha ? [`ha-manager add vm:<VMID> --state started   ${same.haComment}`] : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'migrate.hyperv-finish',
    phase: 'operate',
    when: (x) => fromHyperv(x.c),
    build: (x) => ({
      title: x.t['migrate.hyperv-finish'].title,
      detail: x.t['migrate.hyperv-finish'].detail(x.c.windows.vms > 0 || x.c.migration.windows),
      commands: `pvesm remove ${HYPERV_STORAGE}`,
    }),
  },
  {
    id: 'operate.updates',
    phase: 'operate',
    build: (x) => {
      const t = x.t['operate.updates'];
      const ha = x.d.isCluster && x.c.cluster.haRequired;
      const host = x.first.hostname;
      /** On disks only one server has: its guests cannot go anywhere meanwhile. */
      const bound = planStorages(x.c)
        .filter((p) => holdsDisks(p) && afterLoss(x.c, p) !== 'reached' && storageNodes(x.c, p).length === 1)
        .map((p) => `${p.id} (${x.nodes[storageNodes(x.c, p)[0]! - 1]?.hostname})`); // prettier-ignore
      const lines = [
        t.eachServer,
        ...(x.ceph ? [`ceph osd set noout   ${t.nooutComment}`] : []),
        ...(ha ? [`ha-manager crm-command node-maintenance enable ${host}`] : []),
        'apt update && apt full-upgrade',
        `reboot   ${t.rebootComment}`,
        ...(ha ? [`ha-manager crm-command node-maintenance disable ${host}`] : []),
        ...(x.ceph
          ? [`ceph -s   ${t.healthComment}`, `ceph osd unset noout   ${t.unsetComment}`]
          : []),
      ];
      return {
        title: t.title,
        detail: !x.d.isCluster ? t.detailSingle : `${ha ? t.detailHa : t.detailCluster}${bound.length > 0 ? ` ${t.bound(bound.join(', '))}` : ''}`, // prettier-ignore
        commands: lines.join('\n'),
        every: x.c.operations.updateEvery,
      };
    },
  },
  {
    id: 'operate.backup-check',
    phase: 'operate',
    when: (x) => x.d.hasBackup,
    build: (x) => ({
      title: x.t['operate.backup-check'].title,
      detail:
        x.d.usesPbs || x.d.onlyStorage
          ? x.t['operate.backup-check'].detail
          : x.t['operate.backup-check'].detailOther(
              x.d.usesVeeam ? 'Veeam' : (x.c.backup.product ?? ''),
            ),
      every: 'week',
    }),
  },
  {
    // Apart from the weekly look: no server of the cluster tells about it.
    id: 'operate.pbs-check',
    phase: 'operate',
    when: (x) => x.d.usesPbs,
    build: (x) => ({
      title: x.t['operate.pbs-check'].title,
      detail: x.t['operate.pbs-check'].detail,
      every: 'month',
    }),
  },
  {
    id: 'operate.restore-test',
    phase: 'operate',
    when: (x) => x.d.hasBackup,
    build: (x) => ({
      title: x.t['operate.restore-test'].title,
      detail: x.t['operate.restore-test'].detail,
      commands:
        x.d.usesPbs || x.d.onlyStorage
          ? [
              'pvesm list <BACKUP-STORAGE> --content backup',
              'qmrestore <VOLID> 9999 --unique 1 --storage <STORAGE>',
              `qm config 9999 | grep ^net   ${x.t['operate.restore-test'].isolateComment}`,
              "qm set 9999 --net0 '<NET0>,link_down=1'",
              'qm start 9999',
              'qm stop 9999 && qm destroy 9999',
            ].join('\n')
          : undefined,
      every: x.c.operations.restoreTestEvery,
    }),
  },
  {
    id: 'operate.ceph-health',
    phase: 'operate',
    when: (x) => x.ceph,
    build: (x) => {
      const cap = cephCapacity(x.c);
      const safe = `${Math.round(cap.safeRatio * 100)} %`;
      return {
        title: x.t['operate.ceph-health'].title,
        detail: x.t['operate.ceph-health'].detail(safe, cap.nodes > cap.size),
        commands: 'ceph -s\nceph health detail\nceph df\nceph osd df tree',
        every: 'week',
      };
    },
  },
  {
    id: 'operate.disk-health',
    phase: 'operate',
    build: (x) => {
      const zfs =
        x.c.storage.bootDisk === 'zfs-mirror' || x.c.storage.primary === 'zfs-replication';
      return {
        title: x.t['operate.disk-health'].title,
        detail: hasConsumerSsd(x.c)
          ? `${x.t['operate.disk-health'].detail(zfs, x.ceph)} ${x.t['operate.disk-health'].wear}`
          : x.t['operate.disk-health'].detail(zfs, x.ceph),
        commands: [
          'lsblk -d -o NAME,MODEL,SERIAL,SIZE',
          'for d in $(lsblk -dno PATH -e 7,11); do echo "$d"; smartctl -H "$d" | tail -n 2; done',
          ...(hasConsumerSsd(x.c)
            ? [
                `for d in $(lsblk -dno PATH -e 7,11); do echo "$d"; smartctl -A "$d" | grep -iE 'percentage used|wear|life|total_lbas_written|data units written'; done`,
              ]
            : []),
          ...(zfs ? ['zpool status -x'] : []),
          ...(x.ceph ? ['ceph device ls'] : []),
        ].join('\n'),
        every: 'month',
      };
    },
  },
  {
    id: 'operate.capacity',
    phase: 'operate',
    when: (x) => x.d.isCluster && x.c.cluster.haRequired,
    build: (x) => {
      const s = computeSizing(x.c);
      const room = s.guestRamAfterFailureGb;
      return {
        title: x.t['operate.capacity'].title,
        detail: x.t['operate.capacity'].detail(
          room !== null && room > 0 ? x.num(formatGb(room * RAM_TIGHT)) : null,
        ),
        commands: 'pvesh get /cluster/resources --type node',
        every: 'quarter',
      };
    },
  },
  {
    id: 'operate.lifecycle',
    phase: 'operate',
    build: (x) => ({
      title: x.t['operate.lifecycle'].title,
      detail: x.t['operate.lifecycle'].detail(x.c.meta.pveVersion, !x.noSub),
      commands: 'pveversion',
      every: 'year',
    }),
  },
];

function noSubRepoCommands(x: Ctx): string {
  if (x.pve9) {
    const lines = [
      '# /etc/apt/sources.list.d/proxmox.sources',
      'Types: deb',
      'URIs: http://download.proxmox.com/debian/pve',
      'Suites: trixie',
      'Components: pve-no-subscription',
      'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg',
      '',
      x.t['repos.configure'].disableEnterprise,
      '# /etc/apt/sources.list.d/pve-enterprise.sources',
    ];
    if (x.ceph) {
      lines.push(
        '',
        '# /etc/apt/sources.list.d/ceph.sources',
        'Types: deb',
        `URIs: http://download.proxmox.com/debian/ceph-${cephRelease(x.c)}`,
        'Suites: trixie',
        'Components: no-subscription',
        'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg',
      );
    }
    return lines.join('\n');
  }
  const lines = [
    "sed -i 's/^deb/# deb/' /etc/apt/sources.list.d/pve-enterprise.list",
    'echo "deb http://download.proxmox.com/debian/pve bookworm pve-no-subscription" > /etc/apt/sources.list.d/pve-no-subscription.list',
  ];
  if (x.ceph)
    lines.push(
      `echo "deb http://download.proxmox.com/debian/ceph-${cephRelease(x.c)} bookworm no-subscription" > /etc/apt/sources.list.d/ceph.list`,
    );
  return lines.join('\n');
}

export function generateChecklist(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
  locale: Locale = 'en',
  /** What of it is on the servers (onServers.ts): the tests are about that. */
  real: { config: ProjectConfig; plan: NetworkPlan } = { config, plan },
): ChecklistStep[] {
  const nodes = allNodes(config);
  const x: Ctx = {
    c: config,
    d: derive(config),
    plan,
    nodes,
    first: nodes[0]!,
    pve9: config.meta.pveVersion === 9,
    ceph: hasCeph(config),
    noSub: config.backup.repository === 'no-subscription',
    locale,
    t: MESSAGES[locale].engine.checklist,
    num: MESSAGES[locale].common.num,
    contents: MESSAGES[locale].storage.step.extra.contents,
  };
  const order = PHASES.map((p) => p.id);
  const steps: ChecklistStep[] = STEPS.filter((s) => !s.when || s.when(x))
    .map((s) => ({
      id: s.id,
      phase: s.phase,
      ...(MAIN_LOCAL.has(s.id)
        ? onItsServers(x, planStorages(config)[0]!, s.build(x))
        : s.build(x)),
    }))
    .sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase));
  // The extra storages close the storage phase, after the main one, in their order.
  const afterStorage = steps.findLastIndex((s) => s.phase === 'storage');
  const extras = planStorages(config).flatMap((p) => {
    const s = extraStep(x, p);
    return s ? [onItsServers(x, p, s)] : [];
  });
  const later = steps.findIndex((s) => order.indexOf(s.phase) > order.indexOf('storage'));
  steps.splice(
    afterStorage >= 0 ? afterStorage + 1 : later >= 0 ? later : steps.length,
    0,
    ...extras,
  );
  // The failover tests open the validate phase, before the restore test.
  const at = steps.findIndex((s) => s.phase === 'validate');
  steps.splice(
    at < 0 ? steps.length : at,
    0,
    ...failoverTests(real.config, real.plan, locale, { config, plan }),
  );
  return steps;
}

/** Steps that set up a main storage on the servers' own disks. */
const MAIN_LOCAL: ReadonlySet<string> = new Set(['storage.zfs-pools', 'storage.local']);

/** A step for a storage some servers lack: it names its servers, and limits the storage to them. */
function onItsServers<T extends Omit<ChecklistStep, 'id' | 'phase'>>(
  x: Ctx,
  p: PlanStorage,
  s: T,
): T {
  const hosts = storageHosts(x.c, p);
  if (!hosts) return s;
  const every = x.t['storage.extra'].everyNode.replace('# ', '');
  const here = (text: string) => text.replaceAll(every, x.t['storage.extra'].onNodes(hosts));
  return {
    ...s,
    title: here(s.title),
    detail: here(s.detail),
    commands: `${here(s.commands ?? '')}\npvesm set ${p.id} --nodes ${hosts.replaceAll(' ', '')}`,
  };
}

/**
 * The setup step of an extra storage (v1.13 item 5): a NAS share, a SAN with its own host side
 * and shared LVM, or a local ZFS or LVM-thin pool on every server, added with its content
 * types. An extra Ceph uses the Ceph steps (its pool is named after it). Null for the main one.
 */
function extraStep(x: Ctx, p: PlanStorage): ChecklistStep | null {
  if (p.main || p.kind === 'ceph') return null;
  const t = x.t['storage.extra'];
  const content = p.content.join(',');
  const holds = p.content.map((c) => x.contents[c]).join(', ');
  const base = { id: `storage.extra.${p.id}`, phase: 'storage' as const };
  const { place, disks } = storageDetails(x.c, p);
  if (isLocal(p) && place === 'system')
    return {
      ...base,
      title: t.systemTitle(p.id),
      detail: t.systemDetail(holds),
      commands: systemStorage(x, p, content),
    };
  switch (p.kind) {
    case 'shared-file': {
      const nfs = p.fileProtocol === 'nfs';
      return {
        ...base,
        title: t.nasTitle(p.id, nfs ? 'NFS' : 'SMB/CIFS'),
        detail: t.nasDetail(holds),
        commands: nfs
          ? `pvesm add nfs ${p.id} --server ${p.addresses[0] || '<NAS-IP>'} --export /export/${nasShare(p.id)} --content ${content}   ${t.nasPath}`
          : `pvesm add cifs ${p.id} --server ${p.addresses[0] || '<NAS-IP>'} --share ${nasShare(p.id)} --username <user> --password --content ${content}`,
      };
    }
    case 'shared-block':
      return { ...base, ...extraSan(x, p, content, holds) };
    case 'local-zfs':
      return {
        ...base,
        title: t.zfsTitle(p.id),
        detail: t.zfsDetail(holds),
        commands: disks
          ? poolCommands(x, p, false)
          : `zpool create -o ashift=12 ${p.id} mirror /dev/disk/by-id/<DISK-1> /dev/disk/by-id/<DISK-2>   ${t.everyNode}\npvesm add zfspool ${p.id} --pool ${p.id} --sparse 1 --content ${content}   ${t.once}`,
      };
    case 'local-lvm':
      return {
        ...base,
        title: t.lvmTitle(p.id),
        detail: t.lvmDetail(holds),
        commands: localDisks(x, p.kind, p.id, content),
      };
    case 'local-dir':
      return {
        ...base,
        title: t.dirTitle(p.id),
        detail: t.dirDetail(holds),
        commands: localDisks(x, p.kind, p.id, content),
      };
    default:
      return null;
  }
}

/** The volume group on the main SAN and the storage on it. */
const mainSanCommands = (c: ProjectConfig, device: string): string => {
  const id = mainStorageId(c);
  const vg = sanVolumeGroup(id);
  return `vgcreate ${vg} ${device}\npvesm add lvm ${id} --vgname ${vg} --shared 1 --content ${mainContent(c).join(',')}`;
};

/** A ZFS pool on every server, with other disks where a server has others, and its storage. */
function poolCommands(x: Ctx, p: PlanStorage, status: boolean): string {
  const t = x.t['storage.zfs-pools'];
  const { layout, disks } = storageDetails(x.c, p);
  const others = otherDisks(x.c, p);
  const usual = storageNodes(x.c, p).length > others.length;
  const host = (n: number) => x.nodes[n - 1]?.hostname ?? hostName(x.c, n);
  return [
    ...(usual
      ? [
          `${zpoolCreate(layout, disks!.disks, p.id)}   ${others.length ? t.otherNodes : t.everyNode}`,
        ]
      : []),
    ...others.map(
      (n) =>
        `${zpoolCreate(layout, disksOn(x.c, p, n)!.disks, p.id)}   # ${x.t['storage.extra'].onNodes(host(n))}`,
    ),
    ...(status ? [`zpool status ${p.id}`] : []),
    `pvesm add zfspool ${p.id} --pool ${p.id} --sparse 1 --content ${p.content.join(',')}   ${t.once}`,
  ].join('\n');
}

/** What the installer made on the boot disks, set to hold what is planned. */
const systemStorage = (x: Ctx, p: PlanStorage, content: string): string =>
  `pvesm set ${p.id} --content ${content}   ${x.t['storage.extra'].once}\npvesm status --storage ${p.id}   ${x.t['storage.extra'].everyNode}`;

/** LVM-thin or a directory on a disk of every server, then the storage itself. */
function localDisks(x: Ctx, kind: 'local-lvm' | 'local-dir', id: string, content: string) {
  const t = x.t['storage.extra'];
  return kind === 'local-dir'
    ? `pvesh create /nodes/$(hostname)/disks/directory --name ${id} --device /dev/<DISK> --filesystem ext4   ${t.everyNode}\npvesm add dir ${id} --path /mnt/pve/${id} --is_mountpoint 1 --content ${content}   ${t.once}`
    : `pvcreate /dev/disk/by-id/<DISK>   ${t.everyNode}\nvgcreate vg-${id} /dev/disk/by-id/<DISK>\nlvcreate -l 95%FREE --thinpool data vg-${id}   ${t.metaComment}\npvesm add lvmthin ${id} --vgname vg-${id} --thinpool data --content ${content}   ${t.once}`;
}

/** An extra SAN: its host side (iSCSI, FC, SAS or NVMe-oF), its paths, then shared LVM. */
function extraSan(
  x: Ctx,
  p: PlanStorage,
  content: string,
  holds: string,
): Omit<ChecklistStep, 'id' | 'phase'> {
  const t = x.t['storage.extra'];
  const proto = p.blockProtocol;
  const vg = sanVolumeGroup(p.id);
  const lvm = (dev: string) =>
    [
      `pvcreate ${dev}   ${t.oneNode}`,
      `vgcreate ${vg} ${dev}`,
      `pvesm add lvm ${p.id} --vgname ${vg} --shared 1 --content ${content}`,
    ].join('\n');
  const label = SAN_PROTOCOL_LABEL[proto];
  if (isNvme(proto)) {
    const transport = proto === 'nvme-roce' ? 'rdma' : 'tcp';
    const host = [
      'apt install nvme-cli',
      `cat /etc/nvme/hostnqn   ${x.t['storage.nvme-host'].nqnComment}`,
    ];
    const connect =
      proto === 'nvme-fc'
        ? [
            `cat /sys/class/fc_host/host*/port_name   ${x.t['storage.fc'].wwpnComment}`,
            'systemctl enable --now nvmefc-boot-connections.service',
          ]
        : [
            ...(proto === 'nvme-roce' ? ['modprobe nvme-rdma'] : []),
            `cat >> /etc/nvme/discovery.conf <<'EOF'`,
            ...Array.from(
              { length: p.paths },
              (_, i) =>
                `-t ${transport} -a ${p.addresses[i] || `<${p.id.toUpperCase()}-PORTAL-${i + 1}>`} -s 8009`,
            ),
            'EOF',
            `nvme connect-all   ${x.t['storage.nvme-connect'].connectComment}`,
            'systemctl enable nvmf-autoconnect.service',
          ];
    return {
      title: t.sanTitle(p.id, label),
      detail: t.sanDetailNvme(holds, p.paths),
      commands: [
        ...host,
        ...connect,
        `nvme list-subsys   ${x.t['storage.nvme-multipath'].pathsComment(p.paths)}`,
        lvm('/dev/disk/by-id/nvme-eui.<EUI>'),
      ].join('\n'),
    };
  }
  const hostSide =
    proto === 'iscsi'
      ? `pvesm add iscsi ${iscsiId(p.id)} --portal ${p.addresses[0] || `<${p.id.toUpperCase()}-PORTAL>`} --target <IQN> --content none\niscsiadm -m session`
      : proto === 'fc'
        ? `cat /sys/class/fc_host/host*/port_name   ${x.t['storage.fc'].wwpnComment}`
        : `cat /sys/class/scsi_host/host*/host_sas_address   ${x.t['storage.sas'].addressComment}`;
  return {
    title: t.sanTitle(p.id, label),
    detail: t.sanDetail(holds, p.paths),
    commands: [
      hostSide,
      'apt install multipath-tools',
      `multipath -a <WWID>   ${x.t['storage.multipath'].wwidComment}`,
      'multipath -ll',
      lvm(`/dev/mapper/<${p.id}-mpath>`),
    ].join('\n'),
  };
}

/** Progress over the steps that currently apply (stale ticks from removed steps are ignored). */
export function checklistProgress(steps: ChecklistStep[], state: Record<string, boolean>) {
  const done = steps.filter((s) => state[s.id]).length;
  return {
    done,
    total: steps.length,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
  };
}

/** The datastore size estimate as a sentence, or a pointer to the wizard when it is unknown. */
function sizeText(x: Ctx): string {
  const t = x.t['backup.pbs-install'];
  const size = backupSize(x.c);
  if (!size) return t.sizeUnknown;
  // With two small VMs it is not 0 TB (round 30).
  const tb = (n: number) => x.num(n < 1 ? formatTb(n) : `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)} TB`); // prettier-ignore
  return t.size(
    tb(size.diskTb),
    tb(size.storedTb),
    tb(size.dataTb),
    x.num(String(size.changeRatePct)),
  );
}
