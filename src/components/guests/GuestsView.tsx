// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { bringBack, forgetRemoved, useRemovedGuest } from '../../store/removedGuest.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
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
  const t = useT().guests.list;
  const guests = useProject((s) => s.guests);
  const [route] = useRoute();
  const openId = route.view === 'guests' ? route.guest : undefined;
  const guest = guests.find((g) => g.id === openId);
  const creating = useGuestJob();
  /** By its number now, the one it had when its form was opened. */
  const [first, setFirst] = useState<ReadonlyMap<number, number>>(new Map());
  const createdAt = useProject((s) => s.config.meta.createdAt);
  const removed = useRemovedGuest(createdAt);
  useEffect(() => forgetRemoved, []);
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
        <GuestEditor
          key={first.get(guest.id) ?? guest.id}
          guest={guest}
          creating={creating}
          // The same form under another number: what is typed next must not be lost.
          onRenumber={(from, to) => setFirst((m) => new Map(m).set(to, m.get(from) ?? from))}
        />
      ) : (
        <>
          {removed && (
            <Banner tone="info" title={t.removed(removed.name)} onDismiss={forgetRemoved}>
              <Button onClick={bringBack}>{t.bringBack}</Button>
            </Banner>
          )}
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
