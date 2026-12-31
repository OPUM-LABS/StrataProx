import { useMemo, useState } from 'react';
import { backupNowCommand, backupNowWay } from '../../engine/backupNow.ts';
import type { GuestCover } from '../../engine/guestCover.ts';
import { serverUpdates } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { MayRun, RunStep } from '../guided/RunStep.tsx';
import { RoundJobContext, useRoundJob } from '../guided/roundJob.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';
import { GuestSelect } from './GuestSelect.tsx';
import { useLiveGuests } from './useLiveGuests.ts';

/**
 * A backup of one guest right away: by a button, as a command, or in Proxmox VE, with its own
 * names in every step.
 */
export function BackupNow({ cover }: { cover: readonly GuestCover[] }) {
  const t = useT().wizard.backup.stored.now;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const guests = useLiveGuests();
  // Whose newest one is damaged, or who has none, is the likely reason to come here.
  const needs = cover.find((c) => c.worth === 'damaged') ?? cover.find((c) => c.worth === 'none');
  const [chosen, setChosen] = useState<number | null>(needs?.guest.id ?? null);
  /** Of whom one was just made. */
  const [done, setDone] = useState<number | null>(null);
  const runs = useMemo(
    () => runningState({ config, servers, change, asRuns }).config,
    [config, servers, change, asRuns],
  );
  const jobs = useRoundJob(
    (job) => setDone(job.guest ?? null),
    (job) => job.kind === 'backups' && job.step === 'save',
  );
  if (guests.length === 0) return null;
  const guest = guests.find((g) => g.id === chosen);
  const way = backupNowWay(runs, servers, chosen);
  const node = serverUpdates(runs, servers).find((s) => s.host === guest?.node)?.node;
  const storage = way?.storage ?? '<STORAGE>';
  const command = (
    <Commands
      text={way ? backupNowCommand(way) : `vzdump ${chosen} --storage ${storage} --mode snapshot`}
      className=""
    />
  );
  return (
    <Fold id="backup-now" title={t.title} text={t.text}>
      <GuestSelect label={t.which} empty={t.choose} value={chosen} onChange={setChosen} />
      {guest && (
        <>
          {way && <p className="text-sm">{t.to(guest.node, way.storage)}</p>}
          {way && node !== undefined ? (
            <RoundJobContext value={jobs}>
              <MayRun />
              <RunStep
                key={guest.id}
                {...{ kind: 'backups', step: 'save', node, host: guest.node, guest: guest.id }}
                primary
                byHand={t.command(guest.node)}
              >
                {command}
              </RunStep>
            </RoundJobContext>
          ) : (
            command
          )}
          {done === guest.id && <ReadLine primary />}
          <Fold title={t.inPve}>
            <StepText
              text={t.steps(
                `${guest.name || guest.id} (${guest.id})`,
                guest.node,
                storage,
                way?.pbs ?? false,
              )}
              className="text-sm"
            />
          </Fold>
        </>
      )}
    </Fold>
  );
}
