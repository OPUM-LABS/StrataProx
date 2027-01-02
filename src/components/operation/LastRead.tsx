// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import type { Day } from './useToday.ts';

/** What the last read tells beside the faults, which stand above: what is not known, what is well. */
export function LastRead({ day }: { day: Day }) {
  const T = useT();
  const o = T.output.operation;
  const { state, failedAt } = day;
  if (!state.readAt) return null;
  const all = [...state.health, ...state.backups];
  const unknown = all.filter((l) => l.state === 'unknown');
  const well = all.filter((l) => l.state === 'pass');
  return (
    <FormSection id="op-health" terms={['quorum', 'corosync', 'osd']} title={o.lastRead}>
      <ReadLine stale={state.stale} />
      {unknown.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{o.notKnown(unknown.length)}</h3>
          <CheckLines lines={unknown} />
        </div>
      )}
      {well.length > 0 && (
        <Fold id="read-well" title={o.inOrder(well.length)}>
          <CheckLines lines={well} past={state.stale || failedAt !== undefined} />
        </Fold>
      )}
    </FormSection>
  );
}
