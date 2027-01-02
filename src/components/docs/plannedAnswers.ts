// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { QuestionId } from '../../engine/confirm.ts';
import type { Messages } from '../../i18n/messages.ts';
import type { ProjectConfig } from '../../model/schema.ts';

/** What the design says, for the questions whether that fits. */
export function plannedAnswers(
  config: ProjectConfig,
  t: Messages,
): Partial<Record<QuestionId, string>> {
  const r = t.engine.report;
  const { retention, schedule } = config.backup;
  return {
    restoreTest: r.backup.every[config.operations.restoreTestEvery],
    updates: r.security.every[config.operations.updateEvery],
    schedule,
    retention: [
      ...(retention.last ? [r.backup.last(retention.last)] : []),
      ...(['daily', 'weekly', 'monthly', 'yearly'] as const).flatMap((l) =>
        retention[l] ? [r.backup.levels[l](retention[l])] : [],
      ),
    ].join(', '),
  };
}
