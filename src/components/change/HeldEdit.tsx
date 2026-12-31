import { TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { guestHomes, guestReach, reachLines } from '../../engine/guestReach.ts';
import { changePicture } from '../../engine/changePicture.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { networkMoves } from '../../engine/changedDevices.ts';
import { whatChanged } from '../../engine/whatChanged.ts';
import { isRepairing } from '../../lib/inUse.ts';
import { tellUndone } from '../../lib/undone.ts';
import type { ProjectConfig, ProjectData } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/** So many settings are named. */
const TOLD = 4;

/**
 * Somebody edited the design of a cluster that is set up: nothing has changed yet, and first it is
 * asked what the edit is.
 */
export function HeldEdit() {
  const T = useT();
  const t = T.projects.change;
  const locale = useLocale();
  const held = useProject((s) => s.held);
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const say = useProject((s) => s.answerHeld);
  /** What is being replaced; then the edit would become a part of that. */
  const repair = useProject((s) => (isRepairing(s) ? s.change!.name : null));
  const answer: typeof say = (what, name) => {
    say(what, name);
    // Fields with what was typed show the design again.
    if (what === 'leave') tellUndone();
  };
  const facts = useMemo(() => {
    if (!held) return [];
    const next = held.edit(config);
    // Which network goes where says more than how many VLANs there are.
    const moves = networkMoves(config, next, T).map((c, i) => ({
      ...{ group: `net ${i}`, label: c.label, from: c.from || null, to: c.to || null },
    }));
    const known = [
      ...moves,
      ...changePicture(config, next, [], {}, locale, undefined, servers).facts,
    ];
    if (known.length > 0) return known;
    // What does not show in the numbers of the cluster: the settings themselves.
    const as = (c: ProjectConfig) => ({ config: c }) as ProjectData;
    return whatChanged(as(config), as(next), T).map((c, i) => ({
      ...{ group: String(i), label: c.label, from: c.from || null, to: c.to || null },
    }));
  }, [held, config, locale, servers, T]);
  const vms = useMemo(() => {
    if (!held) return [];
    const next = held.edit(config);
    const now = held.guests?.(guests, config, next) ?? guests;
    return reachLines(
      guestReach(config, next, guests, { homes: guestHomes(servers), now }),
      locale,
    );
  }, [held, config, guests, servers, locale]);
  if (!held) return null;
  // What it changes says more than that something was edited.
  const first = facts[0];
  const full = first?.to ? `${first.label}: ${first.to}` : (first?.label ?? t.editsName);
  // Rather the setting alone than half of its value.
  const name = full.length > 60 ? first!.label.slice(0, 80) : full;
  return (
    <FormWindow title={repair ? t.held.repairTitle : t.held.title} onClose={() => answer('leave')}>
      <div className="flex flex-col gap-4 text-sm">
        {facts.length > 0 && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
            {facts.slice(0, TOLD).map((f) => (
              <div key={`${f.group} ${f.label}`} className="contents">
                <dt
                  className={
                    f.from || f.to
                      ? 'text-slate-600 dark:text-slate-400'
                      : 'col-span-2 font-medium wrap-anywhere'
                  }
                >
                  {f.label}
                </dt>
                {(f.from || f.to) && (
                  <dd className="font-medium wrap-anywhere">
                    {f.from ?? '–'} → {f.to ?? '–'}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        )}
        {facts.length > TOLD && <p>{T.projects.whatChanged.more(facts.length - TOLD)}</p>}
        {vms.length > 0 && (
          <div className="flex items-start gap-2 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 dark:bg-amber-500/10">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden
            />
            <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
              {vms.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </div>
        )}
        <p>{repair ? t.held.repairText(repair) : t.held.text}</p>
        <div className="flex flex-wrap gap-2">
          {repair ? (
            <Button variant="primary" onClick={() => answer('leave')}>
              {t.held.leave}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => answer('change', name)}>
              {t.held.change}
            </Button>
          )}
          <Button onClick={() => answer('runs')}>{t.editsAccept}</Button>
          <Button onClick={() => answer(repair ? 'join' : 'leave')}>
            {repair ? t.held.join : t.held.leave}
          </Button>
        </div>
        <p className="text-slate-600 dark:text-slate-400">{t.held.runs}</p>
      </div>
    </FormWindow>
  );
}
