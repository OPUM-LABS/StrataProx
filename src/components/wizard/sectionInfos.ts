// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { nodesWithOwnPorts } from '../../model/nicNames.ts';
import { openQuestions, type QuestionId } from '../../engine/confirm.ts';
import { roomsUsed } from '../../model/rooms.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { plannedJobs } from '../../model/backupTargets.ts';
import { channelsOf } from '../../engine/notifications.ts';
import { spaceText } from './outcomes.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { formatGb } from '../../engine/computeSizing.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import { addressRange, allNodes } from '../../engine/networkRenderer.ts';
import { networkRows } from '../../engine/networks.ts';
import { rackPlan, usedUnits } from '../../engine/rackPlan.ts';
import { portsInUse, switchFaces } from '../../engine/switchFaces.ts';
import { ssdClasses } from '../../engine/ssdWear.ts';
import { mainSpace, mainStorageLabel } from '../../engine/storageCapacity.ts';
import type { Messages } from '../../i18n/index.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { isHomelab, ramSpan, roomName } from '../../model/derive.ts';
import { bootDiskGb, planStorages, storageDetails } from '../../model/extraStorage.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { oobPlan } from '../../engine/oobPlan.ts';
import { actingAsOne, allSwitches, roomOfSwitch, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { WizardStep } from '../../lib/routes.ts';
import { serverState } from '../../lib/serverState.ts';
import type { SectionInfo } from '../ui/sectionInfo.ts';
import { backupLabel } from '../../model/labels.ts';

/** The questions a design needs an answer to; everything else has a safe default. */
const MAIN = new Set([
  'purpose',
  'servers',
  'quorum',
  'compute',
  'load',
  'licensing',
  'ports',
  'switch-ports',
  'networks',
  'storage',
  'disks',
  'backup',
  'admins',
  'alerts',
  'security',
  'rooms',
  'power',
  // Shown only when there is something to say.
  'zfs-cache',
  'ssd-wear',
]);

/** The settings behind each section, to tell whether any was changed. */
const SETTINGS: Record<string, (c: ProjectConfig) => unknown> = {
  purpose: (c) => [isHomelab(c), serverState(c), c.meta.pveVersion],
  servers: ({ cluster: x }) => [x.deployment, x.nodeCount, x.clusterName],
  quorum: ({ cluster: x }) => [x.qdevice, x.qdeviceDualUplink, x.qdeviceUplink, x.qdeviceAddress],
  rooms: ({ rooms, racks, power: p }) => [
    rooms,
    racks ?? null,
    p.ups,
    p.rooms ?? null,
    p.runtimeMin,
  ],
  compute: ({ cluster: { compute: c }, backup: { features: f }, order }) => [
    [c.coresPerSocket, c.socketsPerNode, c.ramPerNodeGb, c.nodes],
    [f.gpuPassthrough, f.gpuServers, order?.models?.servers],
  ],
  load: ({ cluster: { compute: c, haRequired, vmIds }, backup: { features: f }, migration }) => [
    [c.loadFrom, c.plannedRamGb, c.plannedVcpu, haRequired, f.nestedVirt, migration.source, vmIds ?? null], // prettier-ignore
  ],
  licensing: ({ backup: b, windows }) => [
    [b.repository, b.subscription, b.pbsSubscription, windows],
  ],
  ports: ({ network: n, storage: s, backup: b }) => [
    n.nicGroups.map(({ speed, count, rdma }) => [speed, count, rdma ?? false]),
    [n.nodePorts, n.portLayout, n.portSwitch, n.nodeSwitches],
    [n.nicGroups.map((g) => g.names ?? []), n.nodeNicNames ?? {}],
    [n.bridge ?? '', n.bridges ?? [], b.features.vlanAwareBridges, n.jumboFramesStorage],
    [s.dedicatedStorageNetwork, s.twoNetworks, s.storageTopology, s.meshMode, s.sharedDualUplink],
  ],
  networks: ({ network: n }) => [
    [n.addressing.vlans, n.addressing.uses, n.addressing.gateway, n.addressing.dnsServer],
    [n.addressing.timeServers ?? []],
    [n.oneCorosyncLink, n.router, n.oob.subnet, n.oob.vlan, n.oob.uses, n.vlanColors],
    [n.stack, n.sdn, n.guestVlans, n.serverNets ?? []],
  ],
  names: ({ network: n }) => [n.naming, n.addressing.nodeNamePrefix, n.addressing.domain],
  addresses: ({ network: n, backup: b, cluster: x, storage: s }) => [
    [n.addressing.firstHostId, n.addressing.own, n.addressing.hostIds],
    [b.pbsAddress, x.qdeviceAddress, s.sharedAddresses, n.devices, n.oob.addresses, n.oob.given],
  ],
  storage: ({ storage: s }) => [
    [s.primary, s.mainName, s.mainNodes, s.mainContent, s.extra],
    [s.sharedBlockProtocol, s.sharedFileProtocol, s.multipathPaths, s.sanMirror.mode],
    [
      s.sharedCapacityTb,
      s.arrayDisks ?? '',
      s.plannedDataTb,
      s.ceph.plannedDataTb,
      s.ceph.replicas,
    ],
    [s.ceph, s.zfs, s.local, s.bootDisk, s.bootDiskGb, s.bootSsd, s.dataSsd],
  ],
  disks: ({ storage: s }) => [
    [s.bootDisk, s.bootDiskGb, s.bootSsd, s.dataSsd],
    [s.ceph, s.zfs, s.local, s.extra.map((e) => [e.disks, e.diskNodes, e.ssd])],
  ],
  backup: ({ backup: b }) => [
    [b.solution, b.pbsPlacement, b.offsiteCopy, b.encrypt, b.dualUplink],
    [b.pbsDiskTb, b.offsiteDiskTb ?? 0, b.pbsNamespace ?? ''],
  ],
  retention: ({ backup: b }) => [
    [b.schedule, b.retention, b.jobs, b.times],
    [b.dataTb, b.changeRatePct],
  ],
  operate: ({ operations: o }) => [o.updateEvery, o.restoreTestEvery],
  alerts: (c) => c.notifications,
  monitoring: (c) => c.monitoring,
  manager: (c) => c.manager ?? null,
  'switch-ports': (c) => [
    [c.network.switch, c.network.lldp, c.switchFaces],
    [c.network.oob.placement, c.network.oob.on],
  ],
  power: ({ power: p }) => [p.serverWatts, p.otherWatts, p.connection, p.watts ?? null],
  admins: ({ security: s }) => [
    s.admins,
    s.realm,
    s.adminSources,
    s.about ?? null,
    s.sourceNames ?? null,
  ],
  security: ({ security: s }) => [
    [s.sshKeysOnly, s.syslogServer, s.certificate, s.osdEncryption, s.acme ?? null],
  ],
};

/** The same whatever the order of the keys, and without those that are not set. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) =>
    typeof x === 'object' && x !== null && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );

const DEFAULTS = createDefaultConfig(new Date(0));
const DEFAULT_OF = Object.fromEntries(
  Object.entries(SETTINGS).map(([id, of]) => [id, canonical(of(DEFAULTS))]),
);

/** Sections that are only there for some designs. */
const SHOWN: Record<string, (c: ProjectConfig) => boolean> = {
  quorum: (c) => c.cluster.deployment === 'cluster',
  rooms: () => true,
  retention: (c) => plannedJobs(c).length > 0,
};

/** Where each section stands, in the order of the page. */
const PLACE: [WizardStep, string[]][] = [
  ['servers', ['purpose', 'servers', 'names', 'quorum']],
  ['cluster', ['compute', 'load', 'licensing']],
  ['storage', ['storage', 'disks']],
  ['network', [...['networks', 'addresses', 'switch-ports', 'ports']]],
  ['backup', ['backup', 'retention']],
  ['rooms', ['rooms', 'power']],
  ['operations', ['admins', 'alerts', 'security', 'monitoring', 'manager', 'operate']],
];

/** The lines of the summary: the main answers, and whatever else is not the default. */
export function summaryOf(
  config: ProjectConfig,
  infos: Record<string, SectionInfo>,
  t: Messages,
): { step: WizardStep; id: string; title: string; text: string }[] {
  return PLACE.flatMap(([step, ids]) =>
    ids.flatMap((id) => {
      const info = infos[id];
      if (!info || SHOWN[id]?.(config) === false) return [];
      if (info.folded && info.isDefault) return [];
      return [{ step, id, title: sectionTitle(id, t), text: info.text }];
    }),
  );
}

/** As the section is called on its page. */
function sectionTitle(id: string, t: Messages): string {
  const titles: Partial<Record<string, string>> = t.wizard.guide.titles;
  const other: Record<string, string> = {
    names: t.wizard.names.title,
    rooms: t.rooms.title,
    power: t.rooms.power.title,
    'switch-ports': t.wizard.guide.titles.switchPorts,
  };
  return other[id] ?? titles[id] ?? id;
}

/** How many ports got a name of their own. */
export const nicNamesGiven = (n: ProjectConfig['network']): number =>
  [...n.nicGroups, ...Object.values(n.nodeNicNames ?? {}).flat()]
    .flatMap((g) => (Array.isArray(g) ? g : 'names' in g ? (g.names ?? []) : []))
    .filter(Boolean).length;

/** Whether the settings of a section are those a new project starts with. */
export const isUntouched = (id: string, config: ProjectConfig): boolean =>
  id in SETTINGS && canonical(SETTINGS[id]!(config)) === DEFAULT_OF[id];

/** How many racks, and how full they are. */
export function racksText(config: ProjectConfig, t: Messages): string {
  const w = t.wizard.racks;
  if (!config.racks) return t.wizard.guide.summary.notGiven;
  const plan = rackPlan(config);
  if (!plan) return w.options.none.label;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return w.summary(
    plan.racks.length,
    sum(plan.racks.map(usedUnits)),
    sum(plan.racks.map((r) => r.units)),
  );
}

/** How many ports of the drawn switches are in use. */
function facesText(config: ProjectConfig, plan: NetworkPlan, t: Messages): string | false {
  if (!config.switchFaces) return false;
  const drawn = switchFaces(config, plan).filter((f) => f.ports.length > 0);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return t.wizard.faces.summary(sum(drawn.map(portsInUse)), sum(drawn.map((f) => f.ports.length)));
}

/** Each section of the design in one line (pure; tested). */
export function sectionInfos(
  config: ProjectConfig,
  plan: NetworkPlan,
  t: Messages,
): Record<string, SectionInfo> {
  const s = t.wizard.guide.summary;
  const { cluster, network, storage, backup, security, meta } = config;
  const { compute } = cluster;
  const d = plan.derived;
  const w = t.wizard;
  const b = w.backup;
  const num = t.common.num;
  const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
  const nodes = allNodes(config);
  const space = mainSpace(config);
  const usable = space ? spaceText(space, t) : s.notGiven;
  const ssd = ssdClasses(config);
  const { gb: bootGb } = bootDiskGb(config);
  /** `vm-pool: 4 × 1.92 TB SSD`, for each storage on disks of the servers. */
  const dataDisks = planStorages(config).flatMap((p) => {
    const { disks } = storageDetails(config, p);
    return disks
      ? [
          `${p.id}: ${t.storage.disks.group(disks.disks, num(formatTb(disks.sizeTb)), t.storage.disks.media[disks.media])}`,
        ]
      : [];
  });
  const inB = [
    ...nodes.map((_, i) => config.rooms.servers[i] ?? 'a'),
    ...allSwitches(config).map((i) => roomOfSwitch(config, i)),
  ].includes('b');
  const { last, daily, weekly, monthly, yearly } = backup.retention;
  const every = t.output.view.every;
  const maintenance = {
    separate: w.portLayout.switchTo(switchWord(config, oobPlan(config).on ?? THIRD_SWITCH), 1),
    shared: w.network.oobShared,
    none: w.network.oobNone,
  }[network.oob.placement];
  /** What no read tells and nobody has said yet is no fact. */
  const open = new Set(openQuestions(config));
  const assumedIf = (id: QuestionId, text: string) =>
    open.has(id) ? w.guide.outcome.assumed(text) : text;
  const texts: Record<string, string> = {
    servers: join(
      w.guide.rail.servers(d.nodeCount),
      d.isCluster && w.guide.rail.survives(d.survives),
    ),
    purpose: join(
      isHomelab(config) ? w.purpose.homelab : w.purpose.production,
      !meta.running && w.mode.states[serverState(config)].label,
      `Proxmox VE ${meta.pveVersion}`,
    ),
    quorum: join(
      w.guide.outcome.quorum(d.quorum, d.expectedVotes),
      d.hasQDevice && t.common.termName.qdevice,
    ),
    rooms: join(
      inB
        ? s.twoRooms(roomName(config, 'a'), roomName(config, 'b'))
        : roomsUsed(config) > 1
          ? s.rooms(roomsUsed(config))
          : s.oneRoom,
      config.racks && racksText(config, t),
    ),
    compute:
      compute.coresPerSocket && compute.ramPerNodeGb
        ? s.compute(compute.socketsPerNode, compute.coresPerSocket, ramSpan(config))
        : s.notGiven,
    load: join(
      compute.plannedRamGb > 0 && `${num(formatGb(compute.plannedRamGb))} RAM`,
      compute.plannedVcpu > 0 && `${compute.plannedVcpu} vCPUs`,
      cluster.haRequired ? w.guide.rail.ha : w.guide.rail.noHa,
      config.migration.source !== 'none' && b.migration.sources[config.migration.source].label,
    ),
    licensing: join(
      backup.repository === 'enterprise' ? s.enterprise(backup.subscription) : s.noSub,
      config.windows.vms > 0 && `Windows Server: ${s.vms(config.windows.vms)}`,
    ),
    ports: join(
      nodesWithOwnPorts(config).length > 0
        ? s.otherPorts(nodesWithOwnPorts(config).length)
        : network.nicGroups.map((g) => `${g.count}× ${num(NIC_SPEED_LABEL[g.speed])}`).join(' + '),
      s.bonds(plan.links.filter((l) => l.kind === 'bond').length),
    ),
    networks: join(
      s.networks(networkRows(config, plan).filter((r) => r.kind === 'own').length),
      s.addresses(network.addressing.vlans.management.subnet, network.addressing.gateway),
      network.stack === 'sdn' ? `SDN ${network.sdn.zoneType.toUpperCase()}` : 'Linux bridge',
    ),
    names: join(
      nodes.length > 1 ? `${nodes[0]!.hostname} … ${nodes.at(-1)!.hostname}` : nodes[0]!.hostname,
      network.addressing.domain,
    ),
    addresses: join(
      `${w.names.servers}: ${addressRange(config, plan, 'management') ?? s.notGiven}`,
    ),
    storage: join(
      mainStorageLabel(config, t),
      usable,
      storage.extra.length > 0 && `+ ${storage.extra.map((x) => x.id).join(', ')}`,
    ),
    disks: join(
      {
        'zfs-mirror': w.guide.rail.bootMirror,
        'hw-raid': w.guide.rail.bootHwRaid,
        single: w.guide.rail.bootSingle,
      }[storage.bootDisk],
      bootGb > 0 && `${num(String(bootGb))} GB`,
      ssd.boot && t.common.labels.ssdClass[ssd.boot],
      ...dataDisks,
    ),
    backup: join(
      backupLabel(config, t.common.labels.backupSolution),
      d.hasBackup && backup.offsiteCopy && w.guide.rail.offsite,
      d.usesPbs && backup.encrypt && s.encrypted,
    ),
    retention: join(
      (backup.jobs?.length ?? 0) > 1
        ? s.jobs(backup.jobs!.length)
        : plannedJobs(config)[0]?.schedule,
      d.usesPbs && s.keeps(last + daily + weekly + monthly + yearly),
    ),
    operate: s.upkeep(
      every[config.operations.updateEvery],
      d.hasBackup ? every[config.operations.restoreTestEvery] : '',
    ),
    alerts: join(
      channelsOf(config)
        .map((c) => b.channels[c].label)
        .join(' + ') || b.channels.none.label,
      channelsOf(config).includes('smtp') && (config.notifications.mailto || s.noAddress),
      channelsOf(config).includes('gotify') && (config.notifications.gotifyUrl || s.noAddress),
    ),
    monitoring: b.monitoring.options[config.monitoring.system].label,
    manager: join(
      t.admin.manager.options[config.manager?.place ?? 'none'].label,
      config.manager?.address,
    ),
    'switch-ports': join(
      assumedIf('switches', s.switches(allSwitches(config).length)),
      actingAsOne(config).length > 0 && s.asOne,
      network.switch.vlan8021q && 'VLAN',
      network.switch.lacp8023ad && 'LACP',
      facesText(config, plan, t),
      assumedIf('oob', `${w.network.oobTitle}: ${maintenance}`),
    ),
    power: config.power.ups === 'none' ? b.power.options.none.label : s.ups(config.power.ups === 'two' ? 2 : 1), // prettier-ignore
    admins: security.admins.length > 0 ? security.admins.join(', ') : s.onlyRoot,
    security: join(
      security.sshKeysOnly ? b.sshLabel : s.sshPassword,
      s.certificate(b.certificates[security.certificate].label),
    ),
  };
  return Object.fromEntries(
    Object.entries(texts).map(([id, text]) => [
      id,
      {
        text,
        folded: !MAIN.has(id),
        // Of a running cluster nothing is a default: it was read.
        isDefault: !meta.running && isUntouched(id, config),
      },
    ]),
  );
}
