import { useEffect } from 'react';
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
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  if (!isSetUp(plan, ticks)) return null;
  return canDeploy ? <UnlessOpen /> : <End />;
}

/** Its key is still on the servers while one from the app is open. */
function UnlessOpen() {
  const { state } = useDeployment(true);
  return state === null ? <End /> : null;
}

function End() {
  const locale = useLocale();
  useEffect(() => endSetup(true, locale), [locale]);
  return null;
}
