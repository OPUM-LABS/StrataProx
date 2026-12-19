import { Check, CircleHelp, Copy, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { checkGuest, type GuestCheck, type LiveGuests } from '../../engine/guestCompare.ts';
import { guestProblems, guestSystem, guestTotals } from '../../engine/guestList.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { GUEST_TAG, type Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

interface GuestListProps {
  /** The servers as last read; null = not read yet. */
  live: LiveGuests | null;
  onEdit: (guest: Guest) => void;
  onCopy: (guest: Guest) => void;
}

/** The guests saved in the project, their totals and what collides (PLAN.md v1.27). */
export function GuestList({ live, onEdit, onCopy }: GuestListProps) {
  const t = useT();
  const l = t.guests.list;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const removeGuest = useProject((s) => s.removeGuest);
  const plan = useNetworkPlan();
  const num = (x: number) => t.common.num(String(x));
  const total = guestTotals(guests);
  const { plannedVcpu, plannedRamGb } = config.cluster.compute;
  return (
    <FormSection id="guests-list" title={l.title} description={l.intro(GUEST_TAG)}>
      {guests.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">{l.empty}</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-200 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {guests.map((g) => (
              <li key={g.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="font-mono text-sm font-semibold break-all">{g.name}</h3>
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      {g.id}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {l.system[guestSystem(g)]}
                    </span>
                  </div>
                  <div className="-mr-2 flex">
                    <Button
                      variant="ghost"
                      className="px-2!"
                      aria-label={l.edit(g.name)}
                      title={l.edit(g.name)}
                      icon={<Pencil className="h-4 w-4" aria-hidden />}
                      onClick={() => onEdit(g)}
                    />
                    <Button
                      variant="ghost"
                      className="px-2!"
                      aria-label={l.copy(g.name)}
                      title={l.copy(g.name)}
                      icon={<Copy className="h-4 w-4" aria-hidden />}
                      onClick={() => onCopy(g)}
                    />
                    <Button
                      variant="danger"
                      className="px-2!"
                      aria-label={l.remove(g.name)}
                      title={l.remove(g.name)}
                      icon={<Trash2 className="h-4 w-4" aria-hidden />}
                      onClick={() => window.confirm(l.removeConfirm(g.name)) && removeGuest(g.id)}
                    />
                  </div>
                </div>
                {live && (
                  <OnServers check={checkGuest(g, live.guests, locale)} complete={live.complete} />
                )}
                {g.purpose && <p className="text-sm">{g.purpose}</p>}
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {[
                    l.size(g.cores, num(g.memoryGb), num(g.diskGb)),
                    g.storage,
                    g.network,
                    g.address,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {g.adopted && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{l.adopted}</p>
                )}
                {guestProblems(
                  g,
                  guests.filter((x) => x !== g),
                  config,
                  plan,
                  locale,
                ).map((p) => (
                  <p key={p} className="text-xs text-amber-800 dark:text-amber-300">
                    {p}
                  </p>
                ))}
              </li>
            ))}
          </ul>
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

const STATE = {
  created: { icon: Check, className: 'text-emerald-700 dark:text-emerald-400' },
  different: { icon: TriangleAlert, className: 'text-amber-800 dark:text-amber-300' },
  missing: { icon: CircleHelp, className: 'text-slate-600 dark:text-slate-400' },
} as const;

/** Where the guest really is, and what differs from the project. */
function OnServers({ check, complete }: { check: GuestCheck; complete: boolean }) {
  const t = useT().guests.check;
  const { icon: Icon, className } = STATE[check.state];
  return (
    <div className={`text-xs ${className}`}>
      <p className="flex items-center gap-1.5 font-medium">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {check.live
          ? t.state[check.state === 'different' ? 'different' : 'created'](
              check.live.node,
              check.live.running ? t.running : t.stopped,
            )
          : complete
            ? t.state.missing
            : t.state.unread}
      </p>
      {check.differences.map((d) => (
        <p key={d} className="mt-0.5 pl-5">
          {d}
        </p>
      ))}
      {check.tagCommand && (
        <p className="mt-0.5 pl-5 break-words text-slate-600 dark:text-slate-400">
          {t.tag(check.tagCommand)}
        </p>
      )}
    </div>
  );
}
