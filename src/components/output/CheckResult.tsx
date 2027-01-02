// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, type ReactNode } from 'react';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import type { VerifyReport } from '../../engine/verifyServers.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { goToStep } from '../../lib/goToStep.ts';
import type { OutputTab } from '../../lib/routes.ts';
import { portRef } from '../../model/noCable.ts';
import { useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CheckLines } from './CheckLines.tsx';
import { checkSummary, weightOf, type Told, type Weight } from './checkSummary.ts';

const WEIGHT: Record<Weight, string> = {
  stops: 'bg-red-500/15 text-red-800 dark:text-red-300',
  fix: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  note: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
};

/**
 * What came out of the check, in three groups: what differs, what is not known, and what fits.
 * Green only when everything could be checked and the read is recent.
 */
export function CheckResult({
  report,
  take = false,
  children,
}: {
  report: VerifyReport;
  /** Whether the design can take over what a server reports. */
  take?: boolean;
  children?: ReactNode;
}) {
  const t = useT();
  const c = t.output.check;
  const noCable = t.wizard.portTable.confirm;
  const dates = useDateLocale();
  const now = useNow();
  const takeOver = useProject((s) => s.takeFromServers);
  const setNoCable = useProject((s) => s.setNoCable);
  const config = useProject((s) => s.config);
  const plan = useDeploymentPlan();
  const running = useProject((s) => s.config.meta.running === true);
  /** The page of the plan with this step; none for a cluster in use, where nobody may run it. */
  const tabOf = (key: string | undefined): OutputTab | null =>
    !key || running
      ? null
      : plan.perNode.some((l) => l.some((s) => s.key === key))
        ? 'node'
        : plan.cluster.some((s) => s.key === key)
          ? 'cluster'
          : null;
  const toStep = (key: string) => goToStep(tabOf(key)!, key);
  const sum = useMemo(() => checkSummary(report, now), [report, now]);
  if (!sum.read) return null;
  const { differs, unknown, unread, old, fits } = sum;
  const open = unknown.length + unread.length;
  const line = (l: Told) => (
    <>
      {l.hosts.length > 0 && <span className="font-mono text-xs">{l.hosts.join(', ')}: </span>}
      {l.text}
    </>
  );
  const link =
    'cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
  return (
    <>
      <div role="status">
        <Banner
          tone={differs.length > 0 ? 'warning' : fits ? 'success' : 'info'}
          title={differs.length > 0 ? c.differs(differs.length) : fits ? c.fits : c.fitsSoFar(open)}
        >
          <p>
            {c.asOf(
              new Date(report.oldest).toLocaleString(dates, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            )}
            {old && ` ${c.old}`}
          </p>
          {children}
        </Banner>
      </div>
      {differs.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{c.groups.differs(differs.length)}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {take ? c.howTake : c.howFix}
          </p>
          <ul className="flex flex-col divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {differs.map((l) => (
              <li
                key={`${l.hosts.join()} ${l.text}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 basis-64 break-words">
                  <span
                    className={`mr-2 rounded px-1.5 py-0.5 text-xs font-medium ${WEIGHT[weightOf(l)]}`}
                  >
                    {c.weights[weightOf(l)]}
                  </span>
                  {line(l)}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {tabOf(l.step) && (
                    <button type="button" className={link} onClick={() => toStep(l.step!)}>
                      {c.toStep}
                    </button>
                  )}
                  {l.go && (
                    <button
                      type="button"
                      className={link}
                      onClick={() => goToField(l.go!.step, l.go!.field)}
                    >
                      {c.toSetting}
                    </button>
                  )}
                  {take && running && l.noLink && (
                    <Button
                      onClick={() => {
                        for (const node of l.nodes)
                          for (const name of l.noLink!) {
                            const ref = portRef(config, node, name);
                            if (ref) setNoCable(node, ref, true);
                          }
                      }}
                    >
                      {noCable}
                      <span className="sr-only">
                        : {`${l.hosts.join(', ')} ${l.noLink.join(', ')}`}
                      </span>
                    </Button>
                  )}
                  {take && l.take && (
                    <Button
                      onClick={() => takeOver(l.nodes.map((node) => ({ node, what: l.take! })))}
                    >
                      {c.take}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{c.groups.unknown(open)}</h3>
          <CheckLines
            lines={[
              ...(unread.length > 0
                ? [{ state: 'unknown' as const, text: c.unread(unread.join(', ')) }]
                : []),
              ...unknown.map((l) => ({
                state: l.state,
                text: l.hosts.length > 0 ? `${l.hosts.join(', ')}: ${l.text}` : l.text,
              })),
            ]}
          />
        </section>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">{c.groups.fits(sum.passes)}</summary>
        <div className="mt-3 flex flex-col gap-4">
          {[
            { name: c.cluster, at: '', lines: report.cluster },
            ...report.servers.map((s) => ({
              name: s.node.hostname,
              at: s.collectedAt,
              lines: s.lines,
            })),
          ]
            .map((p) => ({ ...p, lines: p.lines.filter((l) => l.state === 'pass') }))
            .filter((p) => p.lines.length > 0)
            .map((p) => (
              <div key={p.name} className="flex flex-col gap-1">
                <h4 className="text-sm font-medium">
                  {p.name}
                  {p.at && (
                    <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-400">
                      {c.readAt(
                        new Date(p.at).toLocaleString(dates, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }),
                      )}
                    </span>
                  )}
                </h4>
                <CheckLines lines={p.lines} />
              </div>
            ))}
        </div>
      </details>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {c.notCompared(report.notCompared.map((x) => c.notComparedParts[x]).join(', '))}
      </p>
    </>
  );
}
