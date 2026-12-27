import { useEffect } from 'react';
import { useLocale, type Locale } from '../../i18n/index.ts';
import type { Route } from '../../lib/hashNav.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { endedReads, type Into } from '../../lib/pendingReads.ts';
import { canDeploy, hasService } from '../../lib/service.ts';
import { newestRead, serviceState } from '../../lib/serviceApi.ts';
import { useActivity } from '../../store/activity.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { offerRead } from '../../store/takeReads.ts';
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
      <Reads />
      {canDeploy && !running && mode === 'app' && view !== 'output' && <Deploying />}
      {canDeploy && view !== 'guests' && <Creating />}
    </>
  );
}

/** Takes in every read that was started in this tab, whichever page is open when it ends. */
function Reads() {
  const locale = useLocale();
  const { items } = useActivity();
  useEffect(() => {
    for (const { server, project, into, ok } of endedReads(items))
      if (ok) void take(server, project, into, locale);
  }, [items, locale]);
  return null;
}

async function take(server: string, project: string, into: Into, locale: Locale) {
  try {
    const [text, { servers }] = await Promise.all([newestRead(server), serviceState()]);
    const from = servers.find((s) => s.id === server);
    const open = () => projectLibrary().getIndex().activeId === project;
    offerRead(project, [{ source: from?.address ?? '', text }], into, locale, {
      then: () => {
        if (!open()) return;
        // From now on StrataProx puts its nightly reads into this project.
        const { follows, setFollows, setFollowsBackup } = projectStore.getState();
        if (from?.last?.backup) {
          // Connected before anybody knew what it is.
          if (follows === server) setFollows(null);
          setFollowsBackup(server);
        } else setFollows(server);
      },
      left: () => {
        // It was tied to the project when it was connected.
        const { follows, setFollows } = projectStore.getState();
        if (open() && follows === server) setFollows(null);
      },
    });
  } catch {
    // It stays with the connection, where it can be taken by hand.
  }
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
