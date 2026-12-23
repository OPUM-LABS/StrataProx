import type { Evaluation, Finding } from '../../engine/rulesEngine.ts';
import { reviewsOf } from '../../lib/risks.ts';
import type { WizardStep } from '../../lib/routes.ts';

/** The findings as the health page shows them; its left column has the same parts. */
export interface HealthParts {
  /** Where to begin. */
  first: Finding | null;
  /** Problems on the servers as they run, and those of the design by area. */
  live: Finding[];
  areas: { step: WizardStep; findings: Finding[] }[];
  recommendations: Finding[];
  accepted: Finding[];
}

const AREAS: readonly WizardStep[] = [
  ...(['servers', 'cluster', 'storage', 'network', 'backup', 'rooms', 'operations'] as const),
];

/** `findings` come in the order of their importance. */
export function healthParts({ findings }: Evaluation): HealthParts {
  const open = findings.filter((f) => f.status === 'open');
  const problems = open.filter((f) => f.severity !== 'info');
  const first = problems[0] ?? null;
  // It stands at the top, not a second time in its group.
  const rest = problems.filter((f) => f !== first);
  const design = rest.filter((f) => !f.live);
  return {
    first,
    live: rest.filter((f) => f.live),
    areas: AREAS.flatMap((step) => {
      const own = design.filter((f) => f.step === step);
      return own.length > 0 ? [{ step, findings: own }] : [];
    }),
    recommendations: open.filter((f) => f.severity === 'info'),
    // Those to look at again first.
    accepted: [...reviewsOf(findings), ...findings.filter((f) => f.status === 'accepted' && !f.acceptance?.review)], // prettier-ignore
  };
}
