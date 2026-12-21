import { formatTb } from '../../engine/cephCapacity.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { mainSpace } from '../../engine/storageCapacity.ts';
import type { Messages } from '../../i18n/index.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { roomName } from '../../model/derive.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { SectionInfo } from '../ui/sectionInfo.ts';

/** The questions a design needs an answer to; everything else has a safe default. */
const MAIN = new Set([
  'servers',
  'install-done',
  'inventory',
  'ha',
  'compute',
  'ports',
  'switches',
  'storage',
  'ceph-capacity',
  'storage-capacity',
  'backup',
  'alerts',
  'admins',
  // Shown only when there is something to say.
  'zfs-cache',
  'ssd-wear',
]);

/** The settings behind each section, to tell whether any was changed. */
const SETTINGS: Record<string, (c: ProjectConfig) => unknown> = {
  mode: (c) => c.meta.mode,
  servers: ({ cluster: x }) => [x.deployment, x.nodeCount, x.qdevice, x.clusterName],
  ha: (c) => c.cluster.haRequired,
  rooms: (c) => c.rooms,
  compute: (c) => c.cluster.compute,
  licensing: ({ backup: b }) => [b.repository, b.subscription, b.pbsSubscription],
  windows: (c) => c.windows,
  ports: ({ network: n }) => [n.nicGroups, n.portLayout, n.nodePorts],
  switches: (c) => c.network.switch,
  oob: (c) => c.network.oob,
  'nic-names': ({ network: n }) => [n.nicGroups.map((g) => g.names ?? []), n.nodeNicNames ?? {}],
  stack: ({ network: n, backup: b }) => [n.stack, b.features.vlanAwareBridges],
  sdn: (c) => c.network.sdn,
  names: ({ network: n }) => [n.naming, n.addressing.nodeNamePrefix],
  addressing: ({ network: n, backup: b, cluster: x, storage: s }) => [
    { ...n.addressing, nodeNamePrefix: '' },
    [b.pbsAddress, x.qdeviceAddress, s.sharedAddresses],
  ],
  storage: ({ storage: s }) => [s.primary, s.sharedBlockProtocol, s.sharedFileProtocol],
  'ceph-capacity': ({ storage: s }) => [s.ceph, s.plannedDataTb],
  'storage-capacity': ({ storage: s }) => [s.zfs, s.local, s.sharedCapacityTb, s.plannedDataTb],
  'extra-storage': (c) => c.storage.extra,
  boot: (c) => c.storage.bootDisk,
  ssd: ({ storage: s }) => [s.dataSsd, s.bootSsd],
  'storage-network': ({ storage: s, network: n }) => [
    n.jumboFramesStorage,
    s.dedicatedStorageNetwork,
    s.storageTopology,
    s.meshMode,
    s.sharedDualUplink,
  ],
  backup: ({ backup: b }) => [b.solution, b.pbsPlacement, b.offsiteCopy, b.dualUplink],
  retention: ({ backup: b }) => [b.schedule, b.retention, b.jobs, b.encrypt],
  datastore: ({ backup: b }) => [b.dataTb, b.changeRatePct, b.pbsDiskTb],
  operate: (c) => c.operations,
  alerts: (c) => c.notifications,
  monitoring: (c) => c.monitoring,
  power: (c) => c.power,
  admins: ({ security: s }) => [s.admins, s.realm, s.adminSources],
  security: ({ security: s }) => [[s.sshKeysOnly, s.syslogServer, s.certificate, s.osdEncryption]],
  migration: (c) => c.migration,
  features: ({ backup: { features: f } }) => [f.gpuPassthrough, f.nestedVirt],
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

/** Whether the settings of a section are those a new project starts with. */
export const isUntouched = (id: string, config: ProjectConfig): boolean =>
  id in SETTINGS && canonical(SETTINGS[id]!(config)) === DEFAULT_OF[id];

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
  const usable = space ? s.usable(num(formatTb(space.usableTb))) : s.notGiven;
  const inB = [
    ...nodes.map((_, i) => config.rooms.servers[i] ?? 'a'),
    ...config.rooms.switches,
  ].includes('b');
  const names = network.nicGroups.flatMap((g) => g.names ?? []).filter(Boolean).length;
  const { last, daily, weekly, monthly, yearly } = backup.retention;
  const { features } = backup;
  const every = t.output.view.every;
  const texts: Record<string, string> = {
    servers: join(
      w.guide.rail.servers(d.nodeCount),
      d.isCluster && w.guide.rail.survives(d.toleratedNodeFailures),
    ),
    mode: meta.mode === 'new' ? w.mode.newLabel : w.mode.existingLabel,
    'install-done': config.install.done ? w.install.yes : w.install.no,
    ha: cluster.haRequired ? w.guide.questions.haYes : w.guide.questions.haNo,
    rooms: inB ? s.twoRooms(roomName(config, 'a'), roomName(config, 'b')) : s.oneRoom,
    compute:
      compute.coresPerSocket && compute.ramPerNodeGb
        ? s.compute(compute.socketsPerNode, compute.coresPerSocket, compute.ramPerNodeGb)
        : s.notGiven,
    licensing: backup.repository === 'enterprise' ? s.enterprise(backup.subscription) : s.noSub,
    windows: config.windows.vms > 0 ? s.vms(config.windows.vms) : s.none,
    ports: network.nicGroups.map((g) => `${g.count}× ${num(NIC_SPEED_LABEL[g.speed])}`).join(' + '),
    switches: join(
      network.switch.redundantSwitches ? s.twoSwitches : s.oneSwitch,
      network.switch.vlan8021q && 'VLAN',
      network.switch.lacp8023ad && 'LACP',
    ),
    oob: {
      separate: w.network.oobSeparate,
      shared: w.network.oobShared,
      none: w.network.oobNone,
    }[network.oob.placement],
    'nic-names': names > 0 ? s.namesGiven(names) : s.namesAuto,
    stack: network.stack === 'sdn' ? w.network.sdnLabel : w.network.linuxLabel,
    sdn: s.vnets(network.sdn.zoneType.toUpperCase(), network.sdn.vnets.length),
    names:
      nodes.length > 1 ? `${nodes[0]!.hostname} … ${nodes.at(-1)!.hostname}` : nodes[0]!.hostname,
    addressing: s.addresses(network.addressing.vlans.management.subnet, network.addressing.gateway),
    storage: t.common.labels.primaryStorage[storage.primary],
    'ceph-capacity': usable,
    'storage-capacity': usable,
    'extra-storage': storage.extra.length > 0 ? storage.extra.map((x) => x.id).join(', ') : s.none,
    boot: {
      'zfs-mirror': w.guide.rail.bootMirror,
      'hw-raid': w.guide.rail.bootHwRaid,
      single: w.guide.rail.bootSingle,
    }[storage.bootDisk],
    ssd:
      [storage.dataSsd, storage.bootSsd]
        .flatMap((x) => (x ? [t.common.labels.ssdClass[x]] : []))
        .filter((x, i, all) => all.indexOf(x) === i)
        .join(', ') || s.notGiven,
    'storage-network': join(
      storage.dedicatedStorageNetwork ? s.ownNetwork : s.sharedNetwork,
      d.isCluster && storage.storageTopology === 'full-mesh' && w.guide.outcome.fullMesh,
      network.jumboFramesStorage && s.jumbo,
    ),
    backup: join(
      t.common.labels.backupSolution[backup.solution],
      backup.solution !== 'none' && backup.offsiteCopy && w.guide.rail.offsite,
    ),
    retention: join(
      backup.jobs?.length ? s.jobs(backup.jobs.length) : backup.schedule,
      s.keeps(last + daily + weekly + monthly + yearly),
      backup.encrypt && s.encrypted,
    ),
    datastore: backup.dataTb > 0 ? s.data(num(formatTb(backup.dataTb))) : s.notGiven,
    operate: s.upkeep(
      every[config.operations.updateEvery],
      every[config.operations.restoreTestEvery],
    ),
    alerts: join(
      b.channels[config.notifications.channel].label,
      config.notifications.channel === 'smtp' && (config.notifications.mailto || s.noAddress),
    ),
    monitoring: b.monitoring.options[config.monitoring.system].label,
    power: config.power.ups === 'none' ? b.power.options.none.label : s.ups(config.power.ups === 'two' ? 2 : 1), // prettier-ignore
    admins: security.admins.length > 0 ? security.admins.join(', ') : s.onlyRoot,
    security: join(
      security.sshKeysOnly ? b.sshLabel : s.sshPassword,
      s.certificate(b.certificates[security.certificate].label),
    ),
    migration: b.migration.sources[config.migration.source].label,
    features:
      join(features.gpuPassthrough && 'GPU / PCIe', features.nestedVirt && b.nestedLabel) || s.none,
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
