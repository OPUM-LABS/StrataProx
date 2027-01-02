// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../../lib/omit.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { guestNetworks } from '../../engine/guestGuide.ts';
import { reachedByOthers } from '../../engine/serverLoss.ts';
import { useOnOldDisks } from './useOnOldDisks.ts';
import { type GuestStatus, planAgain, takeLiveValues } from '../../engine/guestStatus.ts';
import type { GuestCheck } from '../../engine/guestCompare.ts';
import { changedSince } from '../../engine/changeGuests.ts';
import { sameKind } from '../../engine/guestCompare.ts';
import { useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { goToSection } from '../../lib/sections.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { GuestState } from './GuestState.tsx';
import { GuestStatusTag } from './GuestStatusTag.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestWay } from './useGuestWay.ts';

/** Where the open guest stands, and the one thing that comes next. */
export function GuestNext({
  guest,
  status,
  check,
  onSave,
}: {
  guest: Guest;
  status: GuestStatus;
  check: GuestCheck | null;
  onSave: (guest: Guest) => void;
}) {
  const t = useT();
  const s = t.guests.status;
  const b = t.guests.builder;
  const config = useProject((p) => p.config);
  const plan = useNetworkPlan();
  const removeGuest = useProject((p) => p.removeGuest);
  const { open } = useGuestActions();
  const way = useGuestWay();
  const name = useProject((p) => p.change?.name);
  const guests = useProject((p) => p.guests);
  const before = useProject((p) => p.change?.guests);
  /** What differs is what the open change is to make of it. */
  const wanted = status === 'different' && before !== undefined && changedSince(guests, before).has(guest.id); // prettier-ignore
  const old = useOnOldDisks(guest.id);
  /** Its disks were in that server alone; others have theirs on a storage that is still there. */
  const only = useProject((p) => !reachedByOthers(p.change?.before ?? p.config, guest));
  if (status === 'gone' && !old)
    return (
      <Banner tone="warning" title={s.goneTitle(1)}>
        <p>{s.goneText}</p>
        <span className="mt-2 flex flex-wrap gap-2">
          <Button
            onClick={() => {
              open();
              removeGuest(guest.id);
            }}
          >
            {s.removeGone}
          </Button>
          <Button onClick={() => onSave(planAgain(guest))}>{s.planAgain}</Button>
        </span>
      </Banner>
    );
  if (status === 'incomplete')
    return (
      <Banner tone="info" title={t.guests.list.adopted}>
        <p>{b.adoptedText}</p>
        <span className="mt-2 block">
          <Button onClick={() => onSave({ ...guest, adopted: false })}>{b.adoptedDone}</Button>
        </span>
      </Banner>
    );
  const live = check?.live;
  return (
    <div className="flex flex-col gap-2 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 px-4 py-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <GuestStatusTag status={wanted ? 'planned' : status} />
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            {old
              ? (only ? s.onOldDisks : s.onNoServer)(old.node)
              : status === 'planned'
                ? s.planned[way]
                : wanted && name
                  ? s.inChange(name)
                  : status === 'matches' && live && !live.check?.nets
                    ? s.text.matchesNoNet
                    : s.text[status === 'gone' ? 'unread' : status]}
          </p>
        </div>
        <span className="flex flex-wrap gap-2">
          {status === 'different' && live && (
            <>
              {guest.storageWas !== undefined && (
                <Button onClick={() => onSave(omit(guest, 'storageWas'))}>{s.diskMoved}</Button>
              )}
              <Button onClick={() => goToSection('guest-commands')}>
                {s.changeServer(live.node)}
              </Button>
              {!wanted && sameKind(guest, live) && (
                <Button
                  onClick={() => onSave(takeLiveValues(guest, live, guestNetworks(config, plan)))} // prettier-ignore
                >
                  {s.takeValues}
                </Button>
              )}
            </>
          )}
          {status === 'planned' && way !== 'later' && (
            <Button variant="primary" onClick={() => goToSection('guest-commands')}>
              {s.create[way]}
            </Button>
          )}
          {status === 'draft' && (
            <Button onClick={() => onSave({ ...guest, draft: false })}>{s.next.draft}</Button>
          )}
          {status === 'unread' && !old && (
            <Button onClick={() => goToElement('#/guests', ['[data-section="guests-check"]'])}>
              {s.next.unread}
            </Button>
          )}
          {old && (
            <Button variant="primary" onClick={() => (window.location.hash = '#/change')}>
              {s.onOldDisksGo}
            </Button>
          )}
        </span>
      </div>
      {live && check && <GuestState check={check} complete />}
    </div>
  );
}
