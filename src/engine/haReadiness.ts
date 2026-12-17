import type { Derived } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { Evaluation } from './rulesEngine.ts';

export type HaVerdict =
  | { status: 'not-requested'; label: string; detail: string }
  | {
      status: 'impossible' | 'blocked' | 'ready-with-warnings' | 'ready';
      label: string;
      detail: string;
    };

/** One-line HA readiness verdict for the summary and exports. */
export function haReadiness(config: ProjectConfig, d: Derived, e: Evaluation): HaVerdict {
  if (!config.cluster.haRequired) {
    return {
      status: 'not-requested',
      label: 'HA not requested',
      detail: 'Guests are not restarted automatically after a node failure.',
    };
  }
  if (!d.haCapable) {
    return {
      status: 'impossible',
      label: 'HA not possible',
      detail: d.isCluster
        ? `${d.expectedVotes} votes cannot keep quorum after a node failure — add a node or a QDevice.`
        : 'A standalone node cannot fail over to anything.',
    };
  }
  const critical = e.counts.critical;
  const warnings = e.counts.warning;
  if (critical > 0) {
    return {
      status: 'blocked',
      label: 'HA at risk',
      detail: `${critical} critical issue${critical === 1 ? '' : 's'} must be resolved or explicitly accepted.`,
    };
  }
  if (warnings > 0) {
    return {
      status: 'ready-with-warnings',
      label: 'HA ready, with warnings',
      detail: `Survives ${d.toleratedNodeFailures} node failure${d.toleratedNodeFailures === 1 ? '' : 's'}; ${warnings} warning${warnings === 1 ? '' : 's'} remain.`,
    };
  }
  return {
    status: 'ready',
    label: 'HA ready',
    detail: `Survives ${d.toleratedNodeFailures} node failure${d.toleratedNodeFailures === 1 ? '' : 's'} with quorum.`,
  };
}
