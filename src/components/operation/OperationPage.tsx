// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { isBuilt } from '../../engine/changePicture.ts';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { BeingSetUp } from '../service/StillOpen.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** One of the pages under Operation: its title, and what is on it once there is a cluster. */
export function OperationPage({
  title,
  intro,
  always = false,
  children,
}: {
  title: string;
  intro: string;
  /** Also of use before there is a cluster. */
  always?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const o = t.output.operation;
  const name = useProject((s) => s.config.meta.name);
  const built = useProject((s) => isBuilt(s.config, s.servers, s.checklistState, s.deployed));
  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{intro}</p>
      </header>
      {built && <BeingSetUp />}
      {built || always ? (
        children
      ) : (
        <Banner tone="info" title={o.notBuilt}>
          <p>{o.notBuiltText}</p>
          <Button
            className="mt-2"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => openPage({ view: 'output', tab: 'overview' })}
          >
            {t.app.topBar.deploymentPlan}
          </Button>
        </Banner>
      )}
    </div>
  );
}
