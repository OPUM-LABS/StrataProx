// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronUp, Maximize2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { buildTopology } from '../../engine/topology.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { STORAGE_PREFIX } from '../../lib/appInfo.ts';
import { useFailure } from '../../store/failureStore.ts';
import { useProject } from '../../store/projectStore.ts';
import { SavePicture } from './SavePicture.tsx';
import { TopologyDiagram } from './TopologyDiagram.tsx';
import { TopologyExpand } from './TopologyExpand.tsx';

const KEY = `${STORAGE_PREFIX}:topology-open`;
const THUMB_WIDTH = 760;

/** The live diagram on top of each step: small, so the questions come first, or in full. */
export function TopologyPanel({ step }: { step: WizardStep }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) === 'true');
  const t = useT().wizard.topology;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  // Where things stand and who looks after them is about all of it.
  // On another page of the design nobody remembers that something was simulated.
  useEffect(() => () => useFailure.getState().setScenario(null), [step]);
  const focus =
    step === 'rooms' || step === 'operations' ? null : step === 'servers' ? 'cluster' : step;
  const toggle = () => {
    localStorage.setItem(KEY, String(!open));
    setOpen(!open);
  };

  if (!open)
    return (
      <section
        aria-label={t.title}
        className="relative flex flex-wrap items-center gap-x-4 gap-y-2 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 p-3 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600 print:hidden"
      >
        <div aria-hidden className="pointer-events-none w-60 max-w-full shrink-0">
          <TopologyDiagram focus={focus} layoutWidth={THUMB_WIDTH} thumb />
        </div>
        <div className="flex min-w-0 flex-1 basis-56 flex-col items-start gap-1">
          <h2 className="text-sm font-semibold">{t.title}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {buildTopology(config, plan, locale, { width: THUMB_WIDTH }).caption}
          </p>
          {/* The whole panel can be clicked. */}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={false}
            className="mt-1 inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-accent-700 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent-500 dark:text-accent-400"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
            {t.show}
          </button>
        </div>
      </section>
    );
  return (
    <section
      aria-label={t.title}
      className="bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center gap-1 pr-3 max-sm:pb-2 max-sm:pl-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-4 py-2.5 text-left max-sm:basis-full max-sm:px-2"
        >
          <span className="text-sm font-semibold">{t.title}</span>
          <span className="hidden flex-1 truncate text-xs text-slate-600 sm:block dark:text-slate-400">
            {t.hint[step]}
          </span>
          <ChevronUp className="ml-auto h-4 w-4 text-slate-400" aria-hidden />
        </button>
        <SavePicture />
        <TopologyExpand />
      </div>
      <div className="border-t border-slate-200 px-3 pt-3 pb-3 dark:border-slate-800">
        <TopologyDiagram focus={focus} />
      </div>
    </section>
  );
}
