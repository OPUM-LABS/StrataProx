// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Clock } from 'lucide-react';
import { beforeYouBegin } from '../../engine/beforeYouBegin.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { chosenPath } from '../../lib/deployGuide.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

/** How long it takes, what to have at hand, and that nothing is erased yet. */
export function BeforeYouBegin() {
  const t = useT().service.deploy.begin;
  const config = useProject((s) => s.config);
  const ticks = useProject((s) => s.checklistState);
  const plan = useDeploymentPlan();
  const install = chosenPath(config.install, config.meta.mode) !== 'have';
  const b = beforeYouBegin(config, install);
  // The ISO and the stick are part of the way below.
  const open = plan.prepare.filter((s) => s.phase === 'prep' && !isDone(ticks, s.key));
  return (
    <section
      aria-labelledby="deploy-begin"
      className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-4 text-sm dark:border-slate-700"
    >
      <h2 id="deploy-begin" className="flex items-center gap-2 text-base font-semibold">
        <Clock className="h-4 w-4" aria-hidden />
        {t.title}
      </h2>
      <p>
        {t.time(b.minutes)} {install && t.rack(b.servers, b.atRack)}
      </p>
      <div>
        <p className="font-medium">{t.need}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {b.needs.map((n) => (
            <li key={n}>{t.needs[n]}</li>
          ))}
        </ul>
      </div>
      {open.length > 0 && (
        <p>
          {t.prepare(open.map((s) => s.title).join(' · '))}{' '}
          <a
            href={toHash({ view: 'output', tab: 'prepare' })}
            className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.toPrepare}
          </a>
        </p>
      )}
      <p className="font-medium">{install ? t.erased : t.erasedHave}</p>
    </section>
  );
}
