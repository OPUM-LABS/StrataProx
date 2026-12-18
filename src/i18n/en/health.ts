import type { Severity } from '../../engine/rulesEngine.ts';

/** English texts — namespace "health". Keys are referenced as t.health.<key>. */
export const health = {
  sidebar: {
    ariaLabel: 'Architecture health',
    title: 'Architecture Health',
    criticalCount: (n: number) => `${n} critical`,
    warningCount: (n: number) => `${n} warning${n === 1 ? '' : 's'}`,
    tipCount: (n: number) => `${n} tips`,
    acceptedCount: (n: number) => `${n} accepted`,
    thisStep: 'This step',
    thisStepClear: 'Nothing to fix in this step.',
    otherSteps: (critical: number, warnings: number) =>
      `Other steps: ${[critical && `${critical} critical`, warnings && `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`].filter(Boolean).join(', ')}`,
    allClear: 'No open critical issues or warnings.',
    ports: 'Ports per server',
    portsHint: 'Width = speed, colour = what the port carries.',
    portUnused: 'not used',
    hbaLegend: (speed: string) => `SAN via HBA (${speed})`,
    portTitle: (name: string, speed: string, carries: string) => `${name} · ${speed} · ${carries}`,
    portsRow: (host: string, ports: string) => `${host}: ${ports}`,
    groupCritical: 'Critical',
    groupWarnings: 'Warnings',
    groupAccepted: 'Accepted risks',
    groupRecommendations: 'Recommendations',
    withCount: (title: string, n: number) => `${title} (${n})`,
    passedChecks: (n: number) => `Passed checks (${n})`,
    clusterFacts: 'Cluster facts',
    facts: {
      topology: 'Topology',
      nodeCluster: (n: number) => `${n}-node cluster`,
      standalone: 'Standalone node',
      corosyncVotes: 'Corosync votes',
      votesInclQDevice: (n: number) => `${n} (incl. QDevice)`,
      quorum: 'Quorum',
      votes: (n: number) => `${n} votes`,
      toleratedFailures: 'Tolerated node failures',
      haCapable: 'HA capable',
      nicsPerNode: 'NICs per node',
      primaryStorage: 'Primary storage',
    },
  },
  card: {
    acceptedOn: (date: string, severity: Severity) => `Accepted ${date} · was ${severity}`,
    acceptanceVoided:
      'Your earlier risk acceptance no longer applies — the inputs behind this finding changed.',
    goToSetting: 'Go to setting',
    docs: 'Docs',
    acceptRisk: 'Accept risk',
    revoke: 'Revoke',
  },
  dialog: {
    title: (finding: string) => `Accept risk: ${finding}`,
    justification: 'Justification',
    justificationHint: '(required, appears in exported documentation)',
    placeholder: 'e.g. Homelab only — no production data; downtime acceptable.',
    understood:
      'I understand this configuration is not recommended and may cause data loss or downtime. The finding will reappear if the related settings change.',
    cancel: 'Cancel',
    confirm: 'Accept risk',
  },
  score: {
    ariaLabel: (score: number, verdict: string) => `Health score ${score} of 100: ${verdict}`,
    caption: 'Health score / 100',
    verdict: {
      critical: 'Critical issues',
      healthy: 'Healthy',
      attention: 'Needs attention',
      atRisk: 'At risk',
    },
  },
  acceptedRisk: 'Accepted risk',
};
