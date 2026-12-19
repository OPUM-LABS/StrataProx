import { derive } from '../model/derive.ts';
import type { ProjectConfig, RiskAcceptance } from '../model/schema.ts';
import type { WizardStep } from '../lib/hashNav.ts';
import { backupRules } from './rules/backup.rules.ts';
import { clusterRules } from './rules/cluster.rules.ts';
import { networkRules } from './rules/network.rules.ts';
import { storageRules } from './rules/storage.rules.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Finding, PassedCheck, Rule, RuleHit, Severity } from './rules/types.ts';

export type { Finding, PassedCheck, Rule, Severity } from './rules/types.ts';

/**
 * All rules, in display order within a severity. To add a rule, append it to the matching
 * `*.rules.ts` file — it is picked up here automatically.
 */
export const registry: readonly Rule[] = [
  ...clusterRules,
  ...networkRules,
  ...storageRules,
  ...backupRules,
];

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** Score penalties for open findings; accepted risks count half. */
export const PENALTY: Record<Severity, number> = { critical: 25, warning: 8, info: 0 };

export interface Evaluation {
  findings: Finding[];
  /** Rules that ran and reported nothing. */
  passed: PassedCheck[];
  score: number;
  counts: { critical: number; warning: number; info: number; accepted: number };
  /** Open critical/warning counts per wizard step (for step badges). */
  byStep: Record<WizardStep, { critical: number; warning: number }>;
}

export function fingerprint(severity: Severity, inputs: RuleHit['inputs']): string {
  const parts = Object.keys(inputs)
    .sort()
    .map((k) => `${k}=${String(inputs[k])}`);
  return [`severity=${severity}`, ...parts].join(';');
}

const labelOf = (entry: unknown): string | undefined =>
  entry && typeof entry === 'object' && 'label' in entry && typeof entry.label === 'string'
    ? entry.label
    : undefined;

export function evaluate(
  config: ProjectConfig,
  acceptances: Record<string, RiskAcceptance> = {},
  rules: readonly Rule[] = registry,
  locale: Locale = 'en',
): Evaluation {
  const d = derive(config);
  const t = MESSAGES[locale].rules;
  const texts: Record<string, unknown> = {
    ...t.cluster,
    ...t.network,
    ...t.storage,
    ...t.backup,
  };
  const findings: Finding[] = [];
  const passed: PassedCheck[] = [];

  for (const rule of rules) {
    const hit = rule.evaluate({ config, d, t, locale });
    if (!hit) {
      passed.push({
        id: rule.id,
        category: rule.category,
        label: labelOf(texts[rule.id]) ?? rule.id,
      });
      continue;
    }
    const fp = fingerprint(hit.severity, hit.inputs);
    // Only warnings can be accepted: a critical finding must be fixed, info needs nothing.
    const overridable = (rule.overridable ?? true) && hit.severity === 'warning';
    const acc = acceptances[rule.id];
    const accepted = overridable && acc !== undefined && acc.fingerprint === fp;
    findings.push({
      ruleId: rule.id,
      category: rule.category,
      severity: hit.severity,
      title: hit.title,
      detail: hit.detail,
      step: rule.step,
      field: hit.field ?? rule.field,
      docs: rule.docs,
      overridable,
      fingerprint: fp,
      status: accepted ? 'accepted' : 'open',
      acceptance: accepted ? { reason: acc.reason, acceptedAt: acc.acceptedAt } : undefined,
      acceptanceVoided: acc !== undefined && !accepted,
    });
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const counts = { critical: 0, warning: 0, info: 0, accepted: 0 };
  const byStep: Evaluation['byStep'] = {
    servers: { critical: 0, warning: 0 },
    cluster: { critical: 0, warning: 0 },
    network: { critical: 0, warning: 0 },
    storage: { critical: 0, warning: 0 },
    backup: { critical: 0, warning: 0 },
  };
  let penalty = 0;
  for (const f of findings) {
    if (f.status === 'accepted') {
      counts.accepted++;
      penalty += PENALTY[f.severity] / 2;
      continue;
    }
    counts[f.severity]++;
    penalty += PENALTY[f.severity];
    if (f.severity !== 'info') byStep[f.step][f.severity]++;
  }

  return { findings, passed, score: Math.max(0, Math.round(100 - penalty)), counts, byStep };
}
