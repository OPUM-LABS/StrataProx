// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef } from 'react';
import { handScripts, hasRun, noted } from '../../lib/handDrift.ts';
import { useHandDrift } from './useHandDrift.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { isInUse, isSetUp } from '../../lib/inUse.ts';
import { canDeploy } from '../../lib/service.ts';
import { useLocale } from '../../i18n/index.ts';
import { endSetup } from '../../store/endSetup.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useDeployment } from '../service/useDeployment.ts';

/**
 * Ends the deployment once its last step is ticked, whichever page is open: from then on the design
 * says how the cluster runs. One from the app ends where its servers are (DeployView.tsx).
 */
export function Settle() {
  const canEdit = useMayEdit();
  const waits = useProject(
    (s) =>
      !isInUse(s) &&
      s.deployed === undefined &&
      !s.change &&
      !s.preparing &&
      Object.values(s.checklistState).some(Boolean),
  );
  return canEdit && waits ? <WhenDone /> : null;
}

function WhenDone() {
  return canDeploy ? <UnlessOpen /> : <ByHand />;
}

/** Its key is still on the servers while one from the app is open. */
function UnlessOpen() {
  const { state } = useDeployment(true);
  return state === null ? <ByHand /> : null;
}

/** Notes what each script ran with, and ends once all is done and nothing has to run again. */
function ByHand() {
  const plan = useDeploymentPlan(false);
  const ticks = useProject((s) => s.checklistState);
  const config = useProject((s) => s.config);
  const ranWith = useProject((s) => s.ranWith);
  const note = useProject((s) => s.setRanWith);
  /** The scripts that were through before the last tick. */
  const before = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const scripts = handScripts(plan);
    const through = new Set(scripts.filter((s) => hasRun(s, ticks)).map((s) => s.key));
    // When the page opens, what is through already is no news.
    const next = noted(scripts, ticks, config, ranWith ?? {}, before.current ?? through);
    before.current = through;
    if (next !== (ranWith ?? next)) note(next);
    else if (!ranWith && Object.keys(next).length > 0) note(next);
  }, [plan, ticks, config, ranWith, note]);
  const again = useHandDrift();
  return isSetUp(plan, ticks) && again.length === 0 ? <End /> : null;
}

function End() {
  const locale = useLocale();
  useEffect(() => endSetup(true, locale), [locale]);
  return null;
}
