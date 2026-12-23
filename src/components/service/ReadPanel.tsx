import { canEdit, hasService, isAdmin } from '../../lib/service.ts';
import { useT } from '../../i18n/index.ts';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';
import type { CollectorText } from '../wizard/CollectorInput.tsx';
import { ReadCluster } from './ReadCluster.tsx';
import { ReadServers } from './ReadServers.tsx';

/**
 * Every way to read the servers of a cluster that is there: with a connected server, once with a
 * root password, or by hand with the script. The first two only with the self-hosted service.
 */
export function ReadPanel({
  onLoad,
  peers,
  command,
  openByHand = true,
}: {
  onLoad: (items: CollectorText[]) => void;
  /** Addresses the servers try to reach. */
  peers?: string[];
  /** Without it: the one for all servers of a cluster. */
  command?: string;
  /** Without the service: whether the way by hand starts open. */
  openByHand?: boolean;
}) {
  const c = useT().projects.change.check;
  const only = useT().service.access.users.onlyLook;
  if (!canEdit) return <p className="text-sm">{only}</p>;
  return (
    <>
      {hasService && (
        <>
          <ReadServers onLoad={onLoad} peers={peers} />
          {isAdmin && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">{c.withPassword}</summary>
              <div className="mt-3">
                <ReadCluster onLoad={onLoad} />
              </div>
            </details>
          )}
        </>
      )}
      <details open={!hasService && openByHand} className="text-sm">
        <summary className="cursor-pointer font-medium">{c.byHand}</summary>
        <div className="mt-3">
          <CollectorSteps command={command} onLoad={onLoad} />
        </div>
      </details>
    </>
  );
}
