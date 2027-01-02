// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { restorePlace } from '../../engine/restoreTest.ts';
import { offNow } from '../../engine/serverState.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { ArrowLeft, ArrowRight, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { newestBackup, storedBackups } from '../../engine/storedBackups.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { cameFrom, toHash, type Route } from '../../lib/hashNav.ts';
import { commandsIn } from '../../lib/stepCommands.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { CommandStep } from './CommandStep.tsx';
import { GuestSelect } from './GuestSelect.tsx';
import { useLiveGuests } from './useLiveGuests.ts';

const link =
  'inline-flex items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
type Kind = 'files' | 'copy' | 'whole' | 'gone' | 'dead';

/** A file, a folder or a whole guest from a backup: where to click, for this guest and storage. */
export function BringBackView({ guest }: { guest?: number | undefined }) {
  const T = useT();
  const t = T.trouble.back;
  const st = t.steps;
  const dates = useDateLocale();
  const name = useProject((s) => s.config.meta.name);
  const servers = useProject((s) => s.servers);
  const guests = useLiveGuests();
  const [chosen, setChosen] = useState<number | null>(guest ?? null);
  const [kind, setKind] = useState<Kind>('files');
  const [back] = useState<Route>(() => {
    const from = cameFrom();
    return from.view === 'loss' || from.view === 'guests' ? from : { view: 'trouble' };
  });
  const stored = useMemo(() => storedBackups(Object.values(currentReads(servers))), [servers]);
  const live = guests.find((g) => g.id === chosen);
  /** In a backup, but on no server any more. */
  const gone = useMemo(() => {
    const here = new Set(guests.map((g) => g.id));
    const ids = (stored ?? []).flatMap((s) => s.guests.map((g) => g.id));
    return [...new Set(ids)].filter((id) => !here.has(id)).sort((a, b) => a - b);
  }, [stored, guests]);
  const isGone = chosen !== null && !live && gone.includes(chosen);
  const config = useProject((s) => s.config);
  const planned = useProject((s) => s.guests);
  /** Its server is off: everything that is done to the present one cannot be done. */
  const dead = live !== undefined && offNow(servers).has(live.node);
  const place = dead ? restorePlace(config, servers, planned, live) : null;
  const shown = isGone ? 'gone' : dead ? 'dead' : kind;
  const kinds = isGone
    ? (['gone'] as const)
    : dead
      ? (['dead'] as const)
      : (['files', 'copy', 'whole', 'gone'] as const);
  const newest = stored && chosen !== null ? newestBackup(stored, chosen) : null;
  /** It was read, and there is none of this one. */
  const nothing = stored !== null && chosen !== null && !newest;
  const storage = newest?.storage ?? stored?.[0]?.storage ?? '<STORAGE>';
  // Only a backup server opens single files in the browser.
  const pbs = (newest?.type ?? stored?.[0]?.type ?? 'pbs') === 'pbs';
  const called = live ? `${live.name || live.id} (${live.id})` : st.theGuest;
  const host = live?.node ?? '';
  const snapshots = live?.check?.snapshots?.count ?? 0;
  const list = [st.open(called, host), st.storage(storage), st.pick];
  const gb = (n: number) => formatTb((n * 2 ** 30) / 1e12);
  const steps: Record<Kind, string[]> = {
    dead: [
      st.deadWait(host),
      place ? st.deadOn(place.host, storage) : st.newId(storage),
      st.pick,
      st.open2,
      place ? (place.fits ? st.deadPlace(place.storage, gb(place.needsGb)) : st.deadTight(place.storage, gb(place.needsGb), gb(place.freeGb ?? 0))) : st.deadAnywhere, // prettier-ignore
      st.deadId(String(chosen ?? '<VMID>')),
      st.startGone,
      st.deadBack(host, called),
    ],
    files: pbs
      ? [...list, st.fileRestore, st.download, st.cli]
      : [st.noFiles(storage), live?.type === 'container' ? st.tar(live.id) : st.vmFiles],
    copy: [st.newId(storage), st.pick, st.open2, st.free, st.network, st.after],
    whole: [st.saveFirst, st.stop, ...list, st.restore],
    gone: [
      ...[
        st.reallyGone,
        st.newId(storage),
        st.pick,
        st.open2,
        st.oldId(String(chosen ?? '<VMID>')),
      ],
      ...[st.startGone, st.jobsGone],
    ],
  };
  return (
    <div className="flex flex-col gap-5">
      <header>
        <a href={toHash(back)} className={link}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {back.view === 'loss'
            ? T.output.operation.loss
            : back.view === 'guests'
              ? T.guests.title
              : T.trouble.title}
        </a>
        <p className="mt-2 font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 max-w-prose text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
      </header>
      <FormSection id="back-guest" title={t.which}>
        <GuestSelect
          label={t.which}
          empty={t.choose}
          value={chosen}
          onChange={setChosen}
          gone={gone}
        />
        {chosen !== null && (
          <div className="flex flex-col gap-1 text-sm" aria-live="polite">
            {!stored ? (
              <p>{t.unread}</p>
            ) : newest ? (
              <p>
                {t.there(
                  newest.count,
                  new Date(newest.newest * 1000).toLocaleString(dates, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                  newest.storage,
                )}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
                {t.noBackup}
              </p>
            )}
            {newest?.verified === false && (
              <p className="font-medium text-red-700 dark:text-red-400">{t.damaged}</p>
            )}
            {snapshots > 0 && <p>{t.snapshots(snapshots)}</p>}
          </div>
        )}
      </FormSection>
      {nothing ? (
        <Banner tone="info" title={t.nothing}>
          <p>{t.nothingText}</p>
        </Banner>
      ) : (
        <FormSection id="back-how" title={t.what}>
          <Segmented
            label={t.what}
            hideLabel
            variant="cards"
            columns={2}
            value={shown}
            options={kinds.map((v) => ({ value: v, ...t.kinds[v] }))}
            onChange={setKind}
          />
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            {steps[shown].map((x) => (
              <li key={x}>
                <CommandStep commands={commandsIn(x)}>
                  <InlineCode text={x} />
                </CommandStep>
              </li>
            ))}
          </ol>
          <a href={toHash({ view: 'restore-test' })} className={link}>
            {t.otherwise}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </FormSection>
      )}
    </div>
  );
}
