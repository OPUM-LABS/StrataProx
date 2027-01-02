// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { isUpToDate, serverUpdates } from '../../engine/updateRound.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useRunning } from '../guided/roundJob.ts';
import { RunStep } from '../guided/RunStep.tsx';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const head = 'py-1.5 pr-3 font-medium';

/** What waits on each server; the guide below installs it. */
export function WaitingUpdates() {
  const t = useT().guided.updates;
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const list = useMemo(
    () => serverUpdates(runningState({ config, servers, change, asRuns }).config, servers),
    [config, servers, change, asRuns],
  );
  const told = list.some((s) => s.updates);
  const jobs = useRunning();
  const read = Object.values(currentReads(servers)).map((f) => f.collectedAt).sort()[0]; // prettier-ignore
  const time = (at: string) =>
    new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <FormSection
      id="op-updates"
      title={t.waiting}
      {...(told && read ? { description: `${t.asOf(time(read))} ${t.lookedText}` } : {})}
    >
      {told ? (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[340px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className={head}>
                  {t.server}
                </th>
                <th scope="col" className={head}>
                  {t.waiting}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  {t.lookedAt}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr
                  key={s.node}
                  className="border-b border-slate-200 align-top last:border-0 dark:border-slate-800"
                >
                  <td className="py-2 pr-3 font-mono">{s.host}</td>
                  <td className="py-2 pr-3">
                    {!s.updates
                      ? t.unknown
                      : isUpToDate(s)
                        ? t.none
                        : [
                            s.updates.total > 0 && t.count(s.updates.total),
                            s.updates.security > 0 && t.security(s.updates.security),
                            s.updates.restart && t.restart,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                  </td>
                  <td className="py-2 tabular-nums">
                    {s.updates?.looked ? time(s.updates.looked) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm">{t.oldScript}</p>
      )}
      {jobs && list[0] && (
        <RunStep kind="updates" step="lists" node={list[0].node} host={list[0].host}>
          <Commands text="apt update" />
        </RunStep>
      )}
    </FormSection>
  );
}
