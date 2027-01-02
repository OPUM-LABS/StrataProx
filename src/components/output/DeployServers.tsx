// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { canConnect, serverWay, type Guide, type InstallPath } from '../../lib/deployGuide.ts';
import { deployProgress, type Deployment, type InstallMachine } from '../../lib/serviceTypes.ts';
import { Track } from '../ui/GuidePart.tsx';

/** From the app: how far each server is, where the plan tells what follows from it. */
export function DeployServers({
  deployment,
  guide,
  path,
  machines,
}: {
  deployment: Deployment;
  guide: Guide;
  path: InstallPath | null;
  machines: InstallMachine[];
}) {
  const v = useT().output.view.servers;
  const t = useT().service.deploy.guide.track;
  const { cluster, servers } = deployment;
  const progress = deployProgress(deployment);
  return (
    <section aria-labelledby="plan-servers" className="flex flex-col gap-2">
      <h2 id="plan-servers" className="text-lg font-semibold">
        {v.title}
      </h2>
      <ul className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
        {servers.map((s, i) => (
          <li key={s.index} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2.5">
            <span className="min-w-20 font-mono text-sm">{s.hostname}</span>
            <Track
              steps={serverWay(
                progress[i]!,
                i === 0,
                cluster !== '',
                canConnect(s.index, path, guide.installed, machines),
              ).map((w) => ({
                label: t[w.id === 'services' && !cluster ? 'storage' : w.id],
                state: w.state,
              }))}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
