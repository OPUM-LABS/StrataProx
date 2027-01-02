// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { lookAtStep } from '../../lib/lookAhead.ts';

/** What is not entered here, and the step of the deployment plan where it is. */
export function StepHint({ text, step, field }: { text: string; step?: string; field: string }) {
  const t = useT();
  return (
    <p className="text-[13px] text-slate-600 dark:text-slate-400">
      {text}{' '}
      {step && (
        <button
          type="button"
          onClick={() => lookAtStep('cluster', step, { step: 'operations', field })}
          className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {t.wizard.backup.showStep}
        </button>
      )}
    </p>
  );
}
