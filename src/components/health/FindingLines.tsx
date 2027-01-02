// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { consequenceOf } from '../../engine/rules/consequence.ts';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { showDay } from '../../lib/days.ts';
import { reviewDue } from '../../lib/risks.ts';
import { localDay } from '../../lib/routines.ts';
import { LineGroup } from '../ui/Lines.tsx';
import { FindingLine } from './FindingLine.tsx';
import { byConsequence, namesOf } from './healthParts.ts';

interface FindingLinesProps {
  findings: Finding[];
  onAccept: (finding: Finding) => void;
  onRevoke: (ruleId: string) => void;
  /** Under what happens if they stay; else each line says so itself. */
  by?: 'consequence';
  /** Nothing else on the page says when the servers were read. */
  dated?: boolean;
  /** Critical ones are open anyway, so that nobody misses why. */
  startOpen?: boolean;
  onOperation?: boolean;
  hidden?: boolean;
}

/** Findings one line each, inside a `LineBox`. */
export function FindingLines({ findings, by, startOpen, ...rest }: FindingLinesProps) {
  const t = useT();
  const h = t.health;
  const dates = useDateLocale();
  const { dated = false, onOperation = false, hidden = false, onAccept, onRevoke } = rest;
  const today = localDay();
  const note = (f: Finding): string => {
    if (f.status === 'accepted') {
      const review = f.acceptance?.review;
      if (review) return h.review[reviewDue(f, today) ? 'since' : 'on'](showDay(review, dates));
      return f.acceptance ? `“${f.acceptance.reason}”` : '';
    }
    if (f.severity !== 'info' && !by) return h.consequence[consequenceOf(f.ruleId)];
    // On the servers: whom it is about. In the design: where it is changed.
    return (f.live && namesOf(f.items)) || t.common.steps[f.step].title;
  };
  const list = (some: Finding[]) => (
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {some.map((f) => (
        <FindingLine
          key={f.ruleId}
          finding={f}
          note={note(f)}
          startsOpen={
            startOpen || f.acceptanceVoided || (f.status === 'open' && f.severity === 'critical')
          }
          {...{ dated, onOperation, hidden, onAccept, onRevoke }}
        />
      ))}
    </ul>
  );
  if (!by) return list(findings);
  return byConsequence(findings).map((g) => (
    <LineGroup
      key={g.of}
      title={g.of === 'critical' ? t.common.labels.severity.critical : h.consequence[g.of]}
    >
      {list(g.findings)}
    </LineGroup>
  ));
}
