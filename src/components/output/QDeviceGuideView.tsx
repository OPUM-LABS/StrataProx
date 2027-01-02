// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShown } from '../../store/asItRuns.ts';
import { AlertTriangle, BookOpen, Vote } from 'lucide-react';
import { useMemo } from 'react';
import {
  qdeviceGuide,
  QDEVICE_DOCS,
  type QDeviceApplicability,
} from '../../engine/qdeviceGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const TONE: Record<QDeviceApplicability, { cls: string }> = {
  required: {
    cls: 'border-amber-400/60 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/30',
  },
  recommended: {
    cls: 'border-slate-400/60 bg-slate-50 dark:border-slate-500/40 dark:bg-slate-950/30',
  },
  discouraged: {
    cls: 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900',
  },
  'not-applicable': {
    cls: 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900',
  },
};

/** What explains the choice; the rest is how to set it up. */
const EXPLAINS = new Set(['how', 'witness', 'ha']);

/** QDevice / 2-node HA guide. `explain`: in the design, only what helps to decide, without commands. */
export function QDeviceGuideView({ explain = false }: { explain?: boolean }) {
  const locale = useLocale();
  const { config } = useShown();
  const plan = useNetworkPlan();
  const guide = useMemo(() => qdeviceGuide(config, plan, locale), [config, plan, locale]);
  const tone = TONE[guide.applicability];
  const t = useT();

  return (
    <div className="flex flex-col gap-5">
      <div className={`rounded-xl border p-4 sm:p-5 ${tone.cls}`}>
        <div className="flex flex-wrap items-start gap-4">
          <Vote
            className="mt-0.5 h-6 w-6 shrink-0 text-accent-700 dark:text-accent-400"
            aria-hidden
          />
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-sm font-semibold">{t.output.qdevice.tone[guide.applicability]}</p>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{guide.verdict}</p>
            {guide.applicability !== 'not-applicable' && (
              <p className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                {t.output.qdevice.votes(guide.votes.nodes, guide.votes.total, guide.votes.quorum)}
                <span translate="no">{guide.witness}</span>
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1 text-xs print:hidden">
            <a
              href={QDEVICE_DOCS}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent-700 dark:text-accent-400 hover:underline dark:text-accent-400"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden /> {t.output.qdevice.docs}
            </a>
            {!explain && config.cluster.deployment === 'cluster' && (
              <button
                type="button"
                onClick={() => goToField('cluster', 'cluster.qdevice')}
                className="text-slate-600 hover:underline dark:text-slate-400"
              >
                {t.output.qdevice.changeSettings}
              </button>
            )}
          </div>
        </div>
      </div>

      {guide.sections
        .filter((s) => !explain || EXPLAINS.has(s.id))
        .map((s, i) => (
          <section
            key={s.id}
            className="border-t border-slate-200 py-4 break-inside-avoid-page dark:border-slate-800"
          >
            <h2 className="flex items-center gap-3 text-sm font-semibold">
              <span className="font-mono text-xs text-accent-700 dark:text-accent-400">
                {String(i + 1).padStart(2, '0')}
              </span>
              {s.title}
            </h2>
            <div className="mt-2 flex flex-col gap-2 text-sm text-slate-700 dark:text-slate-300">
              {s.paragraphs.map((p) => (
                <p key={p}>
                  <InlineCode text={p} />
                </p>
              ))}
              {s.bullets && (
                <ul className="list-disc space-y-1 pl-5">
                  {s.bullets.map((b) => (
                    <li key={b}>
                      <InlineCode text={b} />
                    </li>
                  ))}
                </ul>
              )}
              {s.warning && (
                <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {s.warning}
                </p>
              )}
              {!explain &&
                s.commands?.map((c, j) => (
                  <div key={j}>
                    <p className="mt-1 text-xs font-medium tracking-wide text-slate-600 dark:text-slate-400 uppercase">
                      {t.output.qdevice.on}{' '}
                      <span translate="no" className="normal-case">
                        {c.on}
                      </span>
                    </p>
                    <Commands text={c.code} />
                  </div>
                ))}
            </div>
          </section>
        ))}
    </div>
  );
}
