import { useEffect } from 'react';
import { useRoute } from '../../lib/hashNav.ts';
import { keepEditsOf } from '../../store/guestEdits.ts';
import { useProject } from '../../store/projectStore.ts';
import { GuestEditor } from './GuestEditor.tsx';
import { GuestGuide } from './GuestGuide.tsx';
import { GuestLeave } from './GuestLeave.tsx';
import { GuestsIntro } from './GuestsIntro.tsx';
import { GuestList } from './GuestList.tsx';
import { GuestServerCheck } from './GuestServerCheck.tsx';
import { GuestTable } from './GuestTable.tsx';
import { ServerDevices } from './ServerDevices.tsx';
import { GuestUsage } from './GuestUsage.tsx';
import { useGuestJob } from './useGuestJob.ts';

/**
 * “VMs & containers” (PLAN.md v1.28): the guest chosen in the list on the left, all of them,
 * or the guide.
 */
export function GuestsView() {
  const guests = useProject((s) => s.guests);
  const [route] = useRoute();
  const openId = route.view === 'guests' ? route.guest : undefined;
  const guest = guests.find((g) => g.id === openId);
  const creating = useGuestJob();
  useEffect(() => keepEditsOf(openId), [openId]);
  useEffect(() => () => keepEditsOf(undefined), []);
  return (
    <div className="flex flex-col gap-5">
      {route.view === 'guests' && route.guide ? (
        <GuestGuide />
      ) : route.view === 'guests' && route.table ? (
        <GuestTable />
      ) : guest && route.view === 'guests' && route.leave ? (
        <GuestLeave guest={guest} />
      ) : guest ? (
        <GuestEditor key={guest.id} guest={guest} creating={creating} />
      ) : (
        <>
          <GuestsIntro />
          {guests.length > 0 && <GuestUsage />}
          <GuestList />
          <GuestServerCheck />
          <ServerDevices />
        </>
      )}
    </div>
  );
}
