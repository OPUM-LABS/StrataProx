import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { adoptGuest, unknownGuests } from '../../engine/guestCompare.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { checkCommand } from '../../engine/verifyServers.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { useServerReads } from '../output/useServerReads.ts';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestLoad } from './useGuestLoad.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';

/** Reads the servers again and offers the guests the project does not know (PLAN.md v1.27). */
export function GuestServerCheck() {
  const { live } = useGuestActions();
  const { run } = useGuestLoad();
  const t = useT();
  const c = t.guests.check;
  const l = t.guests.list;
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const saveGuest = useProject((s) => s.saveGuest);
  const network = useNetworkPlan();
  const { messages, load } = useServerReads();
  const unknown = live ? unknownGuests(guests, live.guests) : [];
  const num = (x: number) => t.common.num(String(x));
  return (
    <FormSection id="guests-check" title={c.title} description={c.intro} startsFolded={!run}>
      {/* The full check of the plan: a shorter read would replace what it knows. */}
      <CollectorSteps command={checkCommand(config, network, COLLECTOR_FILENAME)} onLoad={load} />
      <div aria-live="polite">{messages.length > 0 && <CheckLines lines={messages} />}</div>
      {live && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {c.readAt(new Date(live.readAt).toLocaleString(dates))}
            {!live.complete && ` · ${c.partial}`}
          </p>
          {unknown.length === 0 ? (
            <p className="text-sm">{c.none}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{c.unknownTitle}</h3>
                {unknown.length > 1 && (
                  <Button onClick={() => unknown.forEach((g) => saveGuest(adoptGuest(g)))}>
                    {c.adoptAll}
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-slate-200 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {unknown.map((g) => (
                  <li
                    key={`${g.node}-${g.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm break-all">
                        {g.name} <span className="text-xs">{g.id}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {[
                          l.system[g.type],
                          c.state.created(g.node, g.running ? c.running : c.stopped),
                          l.size(g.cores, num(g.memoryGb), num(g.diskGb)),
                        ].join(' · ')}
                      </p>
                    </div>
                    <Button
                      aria-label={c.adoptOne(g.name)}
                      onClick={() => saveGuest(adoptGuest(g))}
                    >
                      {c.adopt}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </FormSection>
  );
}
