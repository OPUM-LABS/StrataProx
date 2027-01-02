// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import { problemsOf } from '../../lib/operation.ts';
import { useClusterState } from '../operation/useOperation.ts';
import { JumpRail } from '../ui/JumpRail.tsx';
import { healthParts } from './healthParts.ts';

/** The left column of the health page: its parts, with what is in them. */
export function HealthRail() {
  const t = useT();
  const h = t.health;
  const p = h.page;
  const evaluation = useEvaluation();
  const { first, live, design, recommendations, accepted } = healthParts(evaluation);
  const { unknown, unchecked, hidden, passed } = evaluation;
  const expert = useExpert();
  const wrong = problemsOf(useClusterState()).length;
  const part = (id: string, title: string, n: number) =>
    n > 0 ? [{ id, title: h.withCount(title, n) }] : [];
  return (
    <JumpRail
      label={p.parts}
      items={[
        ...part('health-now', p.now, wrong),
        ...(expert ? [] : [{ id: 'health-score', title: h.score.caption }]),
        ...(first ? [{ id: 'health-first', title: p.first }] : []),
        ...part('health-unknown', p.unknown, unknown.length),
        ...(live.length > 0 ? [{ id: 'health-live', title: p.live(live.length) }] : []),
        ...(design.length > 0 ? [{ id: 'health-design', title: p.design(design.length) }] : []),
        ...part('health-accepted', p.accepted, accepted.length),
        ...part('health-recommendations', p.recommendations, recommendations.length),
        ...part('health-hidden', p.hidden, hidden.length),
        ...part('health-unchecked', p.unchecked, unchecked.length),
        ...part('health-passed', p.passed, passed.length),
      ]}
    />
  );
}
