import { useState } from 'react';
import { newestBackup, storedBackups } from '../../engine/backupState.ts';
import { useT } from '../../i18n/index.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { GuestSelect } from '../operation/GuestSelect.tsx';
import { useLiveGuests } from '../operation/useLiveGuests.ts';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';

/** Making a backup of one guest right away, and having it checked: with its own names in every step. */
export function BackupNow() {
  const t = useT().wizard.backup.stored.now;
  const servers = useProject((s) => s.servers);
  const guests = useLiveGuests();
  const stored = storedBackups(Object.values(currentReads(servers)));
  // Whose newest one is damaged, or who has none, is the likely reason to come here.
  const newest = (id: number) => (stored ? newestBackup(stored, id) : null);
  const needs = stored
    ? (guests.find((g) => newest(g.id)?.verified === false) ?? guests.find((g) => !newest(g.id)))
    : undefined;
  const [chosen, setChosen] = useState<number | null>(needs?.id ?? null);
  if (guests.length === 0) return null;
  const guest = guests.find((g) => g.id === chosen);
  const own = chosen === null ? null : newest(chosen);
  const storage = own?.storage ?? stored?.[0]?.storage ?? '<STORAGE>';
  const pbs = (own?.type ?? stored?.[0]?.type) === 'pbs';
  return (
    <Fold title={t.title} text={t.text} startsOpen={needs !== undefined}>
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
