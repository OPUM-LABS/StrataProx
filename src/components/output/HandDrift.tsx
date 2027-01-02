// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Download } from 'lucide-react';
import { scriptOfDesign } from '../../engine/scriptOfDesign.ts';
import { useT } from '../../i18n/index.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { downloadText } from '../../lib/download.ts';
import { projectStore } from '../../store/projectStore.ts';
import type { HandScript } from '../../lib/handDrift.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { useHandDrift } from './useHandDrift.ts';

/** It ran with the design as it is now. */
function ranAgain(s: HandScript) {
  const { config, ranWith, checklistState, setRanWith, setChecklistStep } = projectStore.getState();
  setRanWith({ ...ranWith, [s.key]: scriptOfDesign(config, s.step, s.index) });
  // Also what came to it since.
  for (const x of s.steps) if (!isDone(checklistState, x.key)) setChecklistStep(x.key, true);
}

/** Above the design and the plan, by hand: what has to run again after an edit. */
export function HandDrift() {
  const t = useT().wizard.guide.drift;
  const list = useHandDrift();
  const canEdit = useMayEdit();
  if (list.length === 0) return null;
  return (
    <>
      {list.map((s) => (
        <Banner key={s.key} tone="warning" title={t.againTitle(t.script[s.step](s.host))}>
          <p>
            <InlineCode text={t.handText(s.script.filename)} />
          </p>
          {s.step === 'cluster' && <p>{t.leaves}</p>}
          <span className="mt-2 flex flex-wrap gap-2">
            <Button
              icon={<Download className="h-4 w-4" aria-hidden />}
              onClick={() => downloadText(s.script.filename, s.script.code)}
            >
              {t.download}
            </Button>
            {canEdit && (
              <Button icon={<Check className="h-4 w-4" aria-hidden />} onClick={() => ranAgain(s)}>
                {t.ranAgain}
              </Button>
            )}
          </span>
        </Banner>
      ))}
    </>
  );
}
