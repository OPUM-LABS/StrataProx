import { useEffect } from 'react';
import { useLocale } from '../../i18n/index.ts';
import type { Route } from '../../lib/hashNav.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { endedReads, nobodyTakes } from '../../lib/pendingReads.ts';
import { canDeploy, hasService } from '../../lib/service.ts';
import { newestRead } from '../../lib/serviceApi.ts';
import { useActivity } from '../../store/activity.ts';
import { addReads } from '../../store/loadedReads.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useGuestJob } from '../guests/useGuestJob.ts';
import { usePlanTicks } from '../output/usePlanTicks.ts';
import { useDeployment } from '../service/useDeployment.ts';
import { useDeployReads } from '../service/useDeployReads.ts';

/**
 * Takes over what a page would do when something it started ends, for as long as another page is
 * open: a read goes into the project, and a script of the deployment is followed by its read.
 */
export function Followers({ view }: { view: Route['view'] }) {
  const mode = useDeployMode();
  const running = useProject((s) => s.config.meta.running === true);
  if (!hasService) return null;
  return (
    <>
      <Reads view={view} />
      {canDeploy && !running && mode === 'app' && view !== 'output' && <Deploying />}
      {canDeploy && view !== 'guests' && <Creating />}
    </>
  );
}

function Reads({ view }: { view: Route['view'] }) {
  const locale = useLocale();
  const { items } = useActivity();
  useEffect(() => {
    if (!nobodyTakes()) return;
    for (const { server, project, ok } of endedReads(items))
      // Of a cluster that runs, StrataProx has put it into the project itself.
      if (ok && !projectStore.getState().config.meta.running)
        newestRead(server).then(
          (text) => addReads(project, [{ source: '', text }], locale),
          // It stays with the connection, where it can be taken by hand.
          () => undefined,
        );
    // `view`: a page that has taken them in itself is left.
  }, [items, locale, view]);
  return null;
}

function Deploying() {
  const link = useDeployment(true);
  useDeployReads(link.state ?? null, link.act);
  usePlanTicks(link.state ?? null);
  return null;
}

function Creating() {
  useGuestJob();
  return null;
}
