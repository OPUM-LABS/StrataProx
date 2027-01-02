// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readBeforeChange } from '../../lib/readBefore.ts';
import { useMemo } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { besideDesign } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { usePendingEdits } from '../change/usePendingEdits.ts';
import { CheckResult } from '../output/CheckResult.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { useRunning } from './useRunning.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/**
 * A running cluster beside its design: what differs, what is not known and what fits. While a
 * change is open, or edits wait for one, the design is ahead of the servers: they are compared
 * with the cluster as it runs then.
 */
export function DesignCheckView() {
  const t = useT();
  const o = t.output.operation;
  const locale = useLocale();
  const name = useProject((s) => s.config.meta.name);
  const change = useProject((s) => s.change);
  const pending = usePendingEdits();
  const known = useRunning();
  const report = useMemo(() => besideDesign(known, locale), [known, locale]);
  const read = report.oldest !== '';
  const before = useProject(readBeforeChange);
  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{o.against}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{o.againstText}</p>
      </header>
      {(change || pending) && (
        <Banner tone="info" title={change ? o.duringChange(change.name) : o.withEdits}>
          <p>{o.asItRuns}</p>
          <Button className="mt-2" onClick={() => openPage({ view: 'change' })}>
            {o.toChange}
          </Button>
        </Banner>
      )}
      <FormSection id="check-result" title={o.result} description={read ? undefined : o.neverRead}>
        {before !== null && (
          <Banner tone="warning" title={o.readBefore(before)}>
            <p>{o.readBeforeText}</p>
          </Banner>
        )}
        <ReadLine primary={!read || before !== null} />
        <CheckResult report={report} take={!change} />
        <p className="text-xs text-slate-600 dark:text-slate-400">{o.readText}</p>
      </FormSection>
    </div>
  );
}
