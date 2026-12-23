import { useMemo } from 'react';
import { guestOs } from '../../engine/guestOs.ts';
import { type GuestRow, guestStatus } from '../../engine/guestStatus.ts';
import { useLocale } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestActions } from './useGuestActions.ts';

/** Every guest of the project with its state and system, for the lists and their search. */
export function useGuestRows(): GuestRow[] {
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const { live } = useGuestActions();
  return useMemo(
    () =>
      guests.map((guest) => {
        const status = guestStatus(guest, live, locale);
        const { name } = guestOs(guest, status.check?.live ?? null, servers);
        return { guest, ...status, system: name };
      }),
    [guests, live, locale, servers],
  );
}
