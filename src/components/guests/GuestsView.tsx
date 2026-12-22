import { useEffect } from 'react';
import { useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import { keepEditsOf } from '../../store/guestEdits.ts';
import { useProject } from '../../store/projectStore.ts';
import { GuestEditor } from './GuestEditor.tsx';
import { GuestGuide } from './GuestGuide.tsx';
import { GuestList } from './GuestList.tsx';
import { GuestServerCheck } from './GuestServerCheck.tsx';
import { ServerDevices } from './ServerDevices.tsx';
import { GuestUsage } from './GuestUsage.tsx';
import { useGuestJob } from './useGuestJob.ts';

/**
 * “VMs & containers” (PLAN.md v1.28): the guest chosen in the list on the left, all of them,
 * or the guide.
 */
export function GuestsView() {
  const name = useProject((s) => s.config.meta.name);
  const guests = useProject((s) => s.guests);
  const [route] = useRoute();
  const t = useT().guests;
  const openId = route.view === 'guests' ? route.guest : undefined;
  const guest = guests.find((g) => g.id === openId);
  const creating = useGuestJob();
  useEffect(() => keepEditsOf(openId), [openId]);
  useEffect(() => () => keepEditsOf(undefined), []);
  return (
    <div className="flex flex-col gap-5">
      {route.view === 'guests' && route.guide ? (
        <GuestGuide />
      ) : guest ? (
        <GuestEditor key={guest.id} guest={guest} creating={creating} />
      ) : (
        <>
          <header>
            <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
          </header>
          {guests.length > 0 && <GuestUsage />}
          <GuestList />
          <GuestServerCheck />
          <ServerDevices />
        </>
      )}
    </div>
  );
}
