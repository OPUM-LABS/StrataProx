import { Copy, Trash2 } from 'lucide-react';
import { checkGuest } from '../../engine/guestCompare.ts';
import {
  guestAddresses,
  guestDiskGb,
  guestNetworkIds,
  guestNotices,
  guestStorageIds,
  guestSystem,
  guestTotals,
} from '../../engine/guestList.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { GUEST_TAG } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { GuestState } from './GuestState.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { FormSection } from '../ui/FormSection.tsx';

/** The guests saved in the project, their totals and what collides (PLAN.md v1.27). */
export function GuestList() {
  const t = useT();
  const l = t.guests.list;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const { live, open, create, copy, remove } = useGuestActions();
  const plan = useNetworkPlan();
  const num = (x: number) => t.common.num(String(x));
  const total = guestTotals(guests);
  const { plannedVcpu, plannedRamGb } = config.cluster.compute;
  const real = guests.filter((g) => !g.draft);
  const drafts = guests.filter((g) => g.draft);
  const rows = (list: typeof guests) => (
    <ul className="divide-y divide-slate-200 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
      {list.map((g) => {
        const check = live && checkGuest(g, live.guests, locale);
        return (
          <li key={g.id} className="flex flex-col gap-1.5 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="font-mono text-sm font-semibold break-all">
                  <a
                    href={`#/guests/${g.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      open(g.id);
                    }}
                    className="underline decoration-slate-400 underline-offset-4 hover:decoration-accent-500"
                  >
                    {g.name}
                  </a>
                </h3>
                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">{g.id}</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {l.system[guestSystem(g)]}
                </span>
              </div>
              <div className="-mr-2 flex">
                <Button
                  variant="ghost"
                  className="px-2!"
                  aria-label={l.copy(g.name)}
                  title={l.copy(g.name)}
                  icon={<Copy className="h-4 w-4" aria-hidden />}
                  onClick={() => copy(g)}
                />
                <Button
                  variant="danger"
                  className="px-2!"
                  aria-label={l.remove(g.name)}
                  title={l.remove(g.name)}
                  icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  onClick={() => remove(g)}
                />
              </div>
            </div>
            {check && live && !(g.draft && !check.live) && (
              <GuestState check={check} complete={live.complete} />
            )}
            {g.purpose && <p className="text-sm">{g.purpose}</p>}
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {[
                l.size(g.cores, num(g.memoryGb), num(guestDiskGb(g))),
                ...[guestStorageIds(g), guestNetworkIds(g), guestAddresses(g)].map((x) =>
                  x.join(', '),
                ),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {g.adopted && <p className="text-xs text-slate-600 dark:text-slate-400">{l.adopted}</p>}
            {guestNotices(g, guests, config, plan, servers, locale).warnings.map((p) => (
              <p key={p} className="text-xs text-amber-800 dark:text-amber-300">
                {p}
              </p>
            ))}
          </li>
        );
      })}
    </ul>
  );
  return (
    <FormSection id="guests-list" title={l.title} description={l.intro(GUEST_TAG)}>
      {guests.length === 0 ? (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">{l.empty}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => create('linux')}>
              {l.createVm}
            </Button>
            <Button onClick={() => create('container')}>{l.createContainer}</Button>
          </div>
        </>
      ) : (
        <>
          {real.length > 0 && rows(real)}
          {drafts.length > 0 && (
            <section className="flex flex-col gap-2">
              <div>
                <h3 className="text-sm font-medium">{t.guests.rail.drafts}</h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{l.draftsHint}</p>
              </div>
              {rows(drafts)}
            </section>
          )}
          <div className="text-sm">
            <p className="font-medium">
              {l.total(total.count)}: {l.size(total.cores, num(total.memoryGb), num(total.diskGb))}
            </p>
            {(plannedVcpu > 0 || plannedRamGb > 0) && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {l.planned(plannedVcpu, plannedRamGb ? num(plannedRamGb) : '')}
              </p>
            )}
          </div>
        </>
      )}
    </FormSection>
  );
}
