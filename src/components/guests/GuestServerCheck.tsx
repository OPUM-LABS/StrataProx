// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { templatesOf } from '../../engine/deviceChoice.ts';
import { adoptGuest, unknownGuests } from '../../engine/guestCompare.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestLoad } from './useGuestLoad.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ReadLine } from '../service/ReadLine.tsx';

/** Reads the servers again and offers the guests the project does not know (PLAN.md v1.27). */
export function GuestServerCheck() {
  const { live } = useGuestActions();
  const { run } = useGuestLoad();
  const t = useT();
  const c = t.guests.check;
  const l = t.guests.list;
  const guests = useProject((s) => s.guests);
  const saveGuest = useProject((s) => s.saveGuest);
  const servers = useProject((s) => s.servers);
  const unknown = live ? unknownGuests(guests, live.guests) : [];
  const templates = templatesOf(servers) ?? [];
  const num = (x: number) => t.common.num(String(x));
  return (
    <FormSection id="guests-check" title={c.title} description={c.intro} startsFolded={!run}>
      <ReadLine />
      {live && (
        <div className="flex flex-col gap-2">
          {!live.complete && (
            <p className="text-xs text-slate-600 dark:text-slate-400">{c.partial}</p>
          )}
          {templates.length > 0 && (
            <p className="text-sm">
              {c.templates(templates.map((x) => `${x.name} (${x.id}, ${x.node})`).join(', '))}
            </p>
          )}
          {unknown.length === 0 ? (
            <p className="text-sm">{c.none}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{c.unknownTitle}</h3>
                {unknown.length > 1 && (
                  <Button onClick={() => unknown.forEach((g) => saveGuest(adoptGuest(g, servers)))}>
                    {c.adoptAll}
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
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
                      onClick={() => saveGuest(adoptGuest(g, servers))}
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
