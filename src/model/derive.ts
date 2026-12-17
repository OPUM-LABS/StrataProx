import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { NicSpeed, ProjectConfig } from './schema.ts';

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

export interface Derived {
  isCluster: boolean;
  nodeCount: number;
  isEvenNodeCount: boolean;
  hasQDevice: boolean;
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

/** Facts computed once from the config and shared by the rule engine and all generators. */
export function derive(config: ProjectConfig): Derived {
  const { cluster, network, storage, backup } = config;
  const isCluster = cluster.deployment === 'cluster';
  const nodeCount = isCluster ? cluster.nodeCount : 1;
  const hasQDevice = isCluster && cluster.qdevice === 'available';

  const expectedVotes = nodeCount + (hasQDevice ? 1 : 0);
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
    isHyperConverged: storage.primary === 'ceph',
    isFullMesh: isCluster && storage.storageTopology === 'full-mesh',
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
