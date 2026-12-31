import { useState } from 'react';
import { storedBackups } from '../../engine/storedBackups.ts';
import { useT } from '../../i18n/index.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import type { GuestCover } from '../../engine/guestCover.ts';
import { GuestSelect } from './GuestSelect.tsx';
import { useLiveGuests } from './useLiveGuests.ts';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';

/** Making a backup of one guest right away, and having it checked: with its own names in every step. */
export function BackupNow({ cover }: { cover: readonly GuestCover[] }) {
  const t = useT().wizard.backup.stored.now;
  const servers = useProject((s) => s.servers);
  const guests = useLiveGuests();
  const stored = storedBackups(Object.values(currentReads(servers)));
  // Whose newest one is damaged, or who has none, is the likely reason to come here.
  const needs = cover.find((c) => c.worth === 'damaged') ?? cover.find((c) => c.worth === 'none');
  const [chosen, setChosen] = useState<number | null>(needs?.guest.id ?? null);
  if (guests.length === 0) return null;
  const guest = guests.find((g) => g.id === chosen);
  const own = cover.find((c) => c.guest.id === chosen)?.newest;
  const storage = own?.storage ?? stored?.[0]?.storage ?? '<STORAGE>';
  const pbs = (own?.type ?? stored?.[0]?.type) === 'pbs';
  return (
    <Fold id="backup-now" title={t.title} text={t.text}>
      <GuestSelect label={t.which} empty={t.choose} value={chosen} onChange={setChosen} />
      {guest && (
        <>
          <StepText
            text={t.steps(`${guest.name || guest.id} (${guest.id})`, guest.node, storage, pbs)}
            className="text-sm"
          />
          <Fold title={t.command(guest.node)}>
            <Commands
              text={`vzdump ${guest.id} --storage ${storage} --mode snapshot`}
              className=""
            />
          </Fold>
        </>
      )}
    </Fold>
  );
}
