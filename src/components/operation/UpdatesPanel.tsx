import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { isUpToDate, serverUpdates } from '../../engine/updateRound.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const head = 'py-1.5 pr-3 font-medium';

/** What waits on each server, and the way through installing it. */
export function UpdatesPanel() {
  const t = useT().guided.updates;
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const round = useProject((s) => s.updateRound);
  const list = useMemo(
    () => serverUpdates(runningState({ config, servers, change, asRuns }).config, servers),
    [config, servers, change, asRuns],
  );
  const told = list.some((s) => s.updates);
  return (
    <FormSection id="op-updates" title={t.section} description={t.sectionText}>
      {told ? (
        <div className="overflow-x-auto">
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
                    {s.updates?.looked ? new Date(s.updates.looked).toLocaleDateString(dates) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm">{t.oldScript}</p>
      )}
      {round && (
        <p className="text-sm font-medium">
          {t.running(Object.keys(round.done).length, round.order.length)}
        </p>
      )}
      <div>
        <Button
          variant={round ? 'primary' : 'secondary'}
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => (window.location.hash = toHash({ view: 'updates' }))}
        >
          {round ? t.goOn : t.start}
        </Button>
      </div>
    </FormSection>
  );
}
