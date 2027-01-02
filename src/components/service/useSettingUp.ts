// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { canDeploy } from '../../lib/service.ts';
import { deployment } from '../../lib/serviceApi.ts';
import { stillSettingUp } from '../../lib/serviceTypes.ts';
import { useActivity } from '../../store/activity.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';

/**
 * Whether StrataProx is setting up the servers of the open project: it reads them by itself then,
 * and reading them by hand would only show something half done. null while it is not known.
 */
export function useSettingUp(): boolean | null {
  const { activeId } = useLibraryIndex();
  // Something of a deployment has started or ended: then look again.
  const changed = useActivity()
    .items.filter((i) => i.kind === 'deploy' && i.project === activeId)
    .map((i) => `${i.id} ${i.state}`)
    .join('\n');
  const [found, setFound] = useState<{ project: string; busy: boolean } | null>(null);
  useEffect(() => {
    if (!canDeploy) return;
    let gone = false;
    const told = (busy: boolean) => !gone && setFound({ project: activeId, busy });
    deployment().then(
      (d) => told(d !== null && stillSettingUp(d)),
      // Whoever may not see it can still read.
      () => told(false),
    );
    return () => {
      gone = true;
    };
  }, [activeId, changed]);
  if (!canDeploy) return false;
  return found?.project === activeId ? found.busy : null;
}
