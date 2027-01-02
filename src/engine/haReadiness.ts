// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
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
export function haReadiness(
  config: ProjectConfig,
  d: Derived,
  e: Evaluation,
  locale: Locale = 'en',
): HaVerdict {
  const t = MESSAGES[locale].engine.summary.ha;
  if (!config.cluster.haRequired) {
    return {
      status: 'not-requested',
      label: t.notRequested.label,
      detail: t.notRequested.detail,
    };
  }
  if (!d.haCapable) {
    return {
      status: 'impossible',
      label: t.impossible.label,
      detail: d.isCluster
        ? t.impossible.detailCluster(d.expectedVotes)
        : t.impossible.detailStandalone,
    };
  }
  // Without a backup guests still start on another server: that is no matter of HA.
  const critical = e.findings.filter(
    (f) => f.status === 'open' && f.severity === 'critical' && f.category !== 'backup',
  ).length;
  // Someone answers for an accepted critical finding: it no longer waits, but is named.
  const answered = e.findings.filter((f) => f.status === 'accepted' && f.severity === 'critical');
  const warnings = e.counts.warning + (e.counts.critical - critical);
  if (critical > 0) {
    return {
      status: 'blocked',
      label: t.blocked.label,
      detail: t.blocked.detail(critical),
    };
  }
  if (warnings > 0) {
    return {
      status: 'ready-with-warnings',
      label: t.readyWithWarnings.label,
      detail: t.readyWithWarnings.detail(d.survives, warnings),
    };
  }
  return {
    status: 'ready',
    label: t.ready.label,
    detail: [
      t.ready.detail(d.survives),
      ...(answered.length > 0 ? [t.ready.accepted(answered.length)] : []),
    ].join(' '),
  };
}
