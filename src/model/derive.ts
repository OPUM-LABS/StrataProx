import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  SAN_PORT_SPEEDS,
  type HbaProtocol,
  type MetroVendor,
  type NicSpeed,
  type ProjectConfig,
  type SanPortSpeed,
  type SanProtocol,
} from './schema.ts';
import { fullMeshInEffect } from './inactive.ts';
import { hasCeph } from './extraStorage.ts';

export const NIC_SPEED_GBPS: Record<NicSpeed, number> = {
  '1G': 1,
  '2.5G': 2.5,
  '10G': 10,
  '25G': 25,
  '40G': 40,
  '100G': 100,
};

export const NIC_SPEED_LABEL: Record<NicSpeed, string> = {
  '1G': '1 GbE',
  '2.5G': '2.5 GbE',
  '10G': '10 GbE',
  '25G': '25 GbE',
  '40G': '40 GbE',
  '100G': '100 GbE',
};

export const SAN_PROTOCOL_LABEL: Record<SanProtocol, string> = {
  iscsi: 'iSCSI',
  fc: 'Fibre Channel',
  sas: 'SAS',
  'nvme-tcp': 'NVMe/TCP',
  'nvme-roce': 'NVMe/RoCE',
  'nvme-fc': 'NVMe/FC',
};

/** NVMe over Fabrics (any transport) rather than SCSI. */
export const isNvme = (p: SanProtocol): boolean => p.startsWith('nvme-');
/** Runs on HBAs of its own (FC, SAS, NVMe/FC) rather than on the Ethernet NICs. */
export const usesHba = (p: SanProtocol): p is HbaProtocol => p in SAN_PORT_SPEEDS;

/** Default host port speed when switching to a protocol (FC 32G, SAS-3 12G). */
export const SAN_DEFAULT_SPEED = { fc: '32G', sas: '12G', 'nvme-fc': '32G' } as const;

/**
 * The HBA port speed of a Fibre Channel or SAS SAN, in Gbit/s and as a label; null for
 * iSCSI (it uses the NICs). A speed the protocol does not offer falls back to its default.
 */
export function sanPortSpeed(
  storage: Pick<ProjectConfig['storage'], 'sharedBlockProtocol' | 'sanPortSpeed'>,
): { speed: SanPortSpeed; gbps: number; label: string } | null {
  const p = storage.sharedBlockProtocol;
  if (!usesHba(p)) return null;
  const offered: readonly SanPortSpeed[] = SAN_PORT_SPEEDS[p];
  const speed = offered.includes(storage.sanPortSpeed)
    ? storage.sanPortSpeed
    : SAN_DEFAULT_SPEED[p];
  return { speed, gbps: parseInt(speed, 10), label: `${speed} ${p === 'sas' ? 'SAS' : 'FC'}` };
}

/** `iSCSI`, `Fibre Channel 32G`, `SAS 12G`: the SAN protocol with its port speed. */
export function sanLabel(
  storage: Pick<ProjectConfig['storage'], 'sharedBlockProtocol' | 'sanPortSpeed'>,
): string {
  const speed = sanPortSpeed(storage);
  return `${SAN_PROTOCOL_LABEL[storage.sharedBlockProtocol]}${speed ? ` ${speed.speed}` : ''}`;
}

/**
 * The array feature of a metro pair and its witness, by vendor; null for `other`, whose
 * names come from the texts.
 */
export const METRO_NAMES: Record<
  MetroVendor,
  { feature: string; short: string; witness: string } | null
> = {
  'huawei-hypermetro': {
    feature: 'Huawei HyperMetro',
    short: 'HyperMetro',
    witness: 'HyperMetro quorum server',
  },
  'ibm-hyperswap': {
    feature: 'IBM HyperSwap',
    short: 'HyperSwap',
    witness: 'IP quorum application',
  },
  'dell-powerstore-metro': {
    feature: 'Dell PowerStore Metro Volume',
    short: 'Metro',
    witness: 'Metro Witness',
  },
  'netapp-smas': {
    feature: 'NetApp SnapMirror active sync',
    short: 'SM-as',
    witness: 'ONTAP Mediator',
  },
  'pure-activecluster': {
    feature: 'Pure Storage ActiveCluster',
    short: 'ActiveCluster',
    witness: 'Pure mediator',
  },
  other: null,
};

/** A cluster on two sites: at least two servers, at least one at each site. */
export const isTwoSites = (config: ProjectConfig): boolean =>
  config.cluster.deployment === 'cluster' &&
  config.cluster.nodeCount >= 2 &&
  config.cluster.sites.mode === 'two';

/** Servers at site A, kept so that each site has at least one. */
export const serversAtA = (config: ProjectConfig): number =>
  Math.min(Math.max(1, config.cluster.sites.inA), config.cluster.nodeCount - 1);

/** The site of a server (1-based): 0 for A, 1 for B; always 0 on one site. */
export const siteOf = (config: ProjectConfig, node: number): 0 | 1 =>
  isTwoSites(config) && node > serversAtA(config) ? 1 : 0;

/** The servers (1-based) at a site. */
export const serversAt = (config: ProjectConfig, site: 0 | 1): number[] =>
  Array.from({ length: config.cluster.nodeCount }, (_, i) => i + 1).filter(
    (n) => siteOf(config, n) === site,
  );

export const SITE_LETTER = ['A', 'B'] as const;

/** A site as the plan names it: its own name, else its letter (`Site A`, `Standort A`). */
export const siteName = (config: ProjectConfig, site: 0 | 1): string =>
  config.cluster.sites.names[site].trim() || SITE_LETTER[site];

/** A SAN of two mirrored arrays (metro pair). Not over SAS: it is cabled to one array. */
export const isMetro = (storage: ProjectConfig['storage']): boolean =>
  storage.primary === 'shared-block' &&
  storage.sharedBlockProtocol !== 'sas' &&
  storage.sanMirror.mode === 'metro';

export interface Derived {
  isCluster: boolean;
  nodeCount: number;
  isEvenNodeCount: boolean;
  hasQDevice: boolean;
  /** Votes the QDevice holds: 1 on an even node count, N−1 on an odd one; 0 without. */
  qdeviceVotes: number;
  /** Corosync votes: one per node plus one for a QDevice. */
  expectedVotes: number;
  /** Votes required for quorum (strict majority). */
  quorum: number;
  /** Node failures the cluster survives while keeping quorum (QDevice assumed reachable). */
  toleratedNodeFailures: number;
  /** HA needs a quorate cluster that can lose a node: ≥ 3 votes. */
  haCapable: boolean;
  totalNics: number;
  /** Per-NIC speeds in Gbit/s, sorted ascending. */
  nicSpeedsGbps: number[];
  slowestNicGbps: number;
  fastestNicGbps: number;
  /** Number of NICs at or above 10 GbE. */
  fastNicCount: number;
  hasRedundantNics: boolean;
  isHyperConverged: boolean;
  isFullMesh: boolean;
  hasBackup: boolean;
  usesPbs: boolean;
  usesVeeam: boolean;
}

/**
 * `pvecm qdevice setup` refuses an odd node count unless forced: there the QDevice holds N−1
 * votes (lms algorithm).
 */
export const qdeviceSetupCommand = (config: ProjectConfig, witness: string): string =>
  `pvecm qdevice setup ${witness}${
    config.cluster.deployment === 'cluster' && config.cluster.nodeCount % 2 === 1 ? ' --force' : ''
  }`;

/** Facts computed once from the config and shared by the rule engine and all generators. */
export function derive(config: ProjectConfig): Derived {
  const { cluster, network, backup } = config;
  const isCluster = cluster.deployment === 'cluster';
  const nodeCount = isCluster ? cluster.nodeCount : 1;
  const hasQDevice = isCluster && cluster.qdevice === 'available';

  // corosync-qdevice: one vote on an even count (ffsplit), N−1 on an odd count (lms), as
  // `pvecm qdevice setup` configures it.
  const qdeviceVotes = hasQDevice ? (nodeCount % 2 === 0 ? 1 : nodeCount - 1) : 0;
  const expectedVotes = nodeCount + qdeviceVotes;
  const quorum = Math.floor(expectedVotes / 2) + 1;
  const toleratedNodeFailures = isCluster ? Math.min(nodeCount - 1, expectedVotes - quorum) : 0;

  const nicSpeedsGbps = network.nicGroups
    .flatMap((g) => Array<number>(g.count).fill(NIC_SPEED_GBPS[g.speed]))
    .sort((a, b) => a - b);

  return {
    isCluster,
    nodeCount,
    isEvenNodeCount: nodeCount % 2 === 0,
    hasQDevice,
    qdeviceVotes,
    expectedVotes,
    quorum,
    toleratedNodeFailures,
    haCapable: isCluster && expectedVotes >= 3 && toleratedNodeFailures >= 1,
    totalNics: nicSpeedsGbps.length,
    nicSpeedsGbps,
    slowestNicGbps: nicSpeedsGbps[0] ?? 0,
    fastestNicGbps: nicSpeedsGbps.at(-1) ?? 0,
    fastNicCount: nicSpeedsGbps.filter((s) => s >= 10).length,
    hasRedundantNics: nicSpeedsGbps.length >= 2,
    isHyperConverged: hasCeph(config),
    isFullMesh: fullMeshInEffect(config),
    hasBackup: backup.solution !== 'none',
    usesPbs: backup.solution === 'pbs' || backup.solution === 'pbs+veeam',
    usesVeeam: backup.solution === 'veeam' || backup.solution === 'pbs+veeam',
  };
}

export function describeNics(config: ProjectConfig, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  return config.network.nicGroups
    .map((g) => m.engine.network.nicGroup(g.count, m.common.num(NIC_SPEED_LABEL[g.speed])))
    .join(' + ');
}
