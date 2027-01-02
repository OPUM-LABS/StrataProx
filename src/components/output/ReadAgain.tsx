// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RefreshCw } from 'lucide-react';
import { useLocale, useT } from '../../i18n/index.ts';
import { runStep } from '../../lib/serviceApi.ts';
import { letsIn } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import type { DeploymentLink } from '../service/useDeployment.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * Reads the servers again, wherever that is asked for: with a deployment from the app its key
 * does it, otherwise the connected server or the collector.
 */
export function ReadAgain({
  link,
  primary,
  onServers,
}: {
  link: DeploymentLink;
  /** Reading is what comes next here. */
  primary: boolean;
  /** To the page of the deployment, to unlock its key; left out on that page itself. */
  onServers?: () => void;
}) {
  const t = useT();
  const c = t.output.check;
  const locale = useLocale();
  const deployment = link.state ?? null;
  const reachable = deployment?.servers.filter((s) => letsIn(s, deployment.runs)) ?? [];
  const reading = deployment?.runs.some((r) => r.step === 'read' && !r.end) ?? false;
  const unreachable =
    deployment?.servers.filter((s) => {
      const last = deployment.runs.find((r) => r.server === s.index && r.step === 'read');
      return last?.end && last.result !== 'ok';
    }) ?? [];
  const readAgain = () =>
    void link.act(async () => {
      await serviceProjects()?.pass();
      const project = serializeProject(pickProjectData(projectStore.getState()));
      await Promise.all(reachable.map((s) => runStep(s.index, 'read', project, locale, false)));
    });
  return (
    <>
      {link.error && <Banner tone="error" title={link.error} onDismiss={link.dismiss} />}
      {/* Whether it is needed is known once the deployment is. */}
      {!deployment && (link.state !== undefined || link.error) && <ReadLine primary={primary} />}
      {deployment && (
        <div className="flex flex-col items-start gap-2">
          {!deployment.open ? (
            <>
              <p className="text-sm">{c.locked}</p>
              {onServers && <Button onClick={onServers}>{c.unlock}</Button>}
            </>
          ) : reachable.length === 0 ? (
            <>
              <p className="text-sm">{c.notConnected}</p>
              {onServers && <Button onClick={onServers}>{t.output.view.mode.toServers}</Button>}
            </>
          ) : (
            <Button
              variant={primary ? 'primary' : 'secondary'}
              icon={<RefreshCw className="h-4 w-4" aria-hidden />}
              busy={reading}
              disabled={link.busy}
              onClick={readAgain}
            >
              {reading ? c.reading : c.readAgain}
            </Button>
          )}
          {!reading && unreachable.length > 0 && (
            <p className="text-sm text-red-700 dark:text-red-400">
              {c.unreachable(unreachable.map((s) => s.hostname).join(', '))}
            </p>
          )}
        </div>
      )}
    </>
  );
}
