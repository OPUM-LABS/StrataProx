// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { formatTb } from '../../engine/cephCapacity.ts';
import { diskBytes, freeIn, tooLarge } from '../../engine/backupRoom.ts';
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
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';
import { GuestSelect } from './GuestSelect.tsx';
import { useLiveGuests } from './useLiveGuests.ts';

/**
 * A backup of one guest right away: by a button, as a command, or in Proxmox VE, with its own
 * names in every step.
 */
export function BackupNow({
  cover,
  guest: asked,
}: {
  cover: readonly GuestCover[];
  guest?: number | undefined;
}) {
  const t = useT().wizard.backup.stored.now;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const guests = useLiveGuests();
  const project = useProject((s) => s.guests);
  // Whose last run failed is the likely reason to come here. Of the others nobody can tell, and the
  // first without a backup may be the one with the most disks.
  const missed = cover.filter((c) => c.missed || c.worth === 'damaged');
  const [chosen, setChosen] = useState<number | null>(
    asked ?? (missed.length === 1 ? missed[0]!.guest.id : null),
  );
  /** Of whom one was just made. */
  const [done, setDone] = useState<number | null>(null);
  const [made, setMade] = useState<readonly number[]>([]);
  const runs = useMemo(
    () => runningState({ config, servers, change, asRuns }).config,
    [config, servers, change, asRuns],
  );
  const jobs = useRoundJob(
    ['backups'],
    (job) => {
      setDone(job.guest ?? null);
      if (job.guest !== undefined) setMade((all) => [...all, job.guest!]);
    },
    (job) => job.kind === 'backups' && job.step === 'save',
  );
  const running = jobs.job?.kind === 'backups' && jobs.job.step === 'save' && jobs.job.result === null ? jobs.job : null; // prettier-ignore
  if (guests.length === 0) return null;
  const called = (id: number) => {
    const name = guests.find((g) => g.id === id)?.name;
    return name ? `${name} (${id})` : String(id);
  };
  /** The next one without a good backup: four of them were four searches in a list (round 31). */
  const open = cover.filter((c) => !made.includes(c.guest.id) && (c.worth === 'none' || c.missed || c.worth === 'damaged')); // prettier-ignore
  const roomOf = (id: number | null) => freeIn(servers, backupNowWay(runs, servers, id)?.storage);
  // One that does not fit is not offered, and says so where somebody chooses it (round 32).
  const large = tooLarge(open.map((c) => c.guest.id), project, roomOf(open[0]?.guest.id ?? null)); // prettier-ignore
  const next = open.find((c) => !large.has(c.guest.id));
  const guest = guests.find((g) => g.id === chosen);
  const way = backupNowWay(runs, servers, chosen);
  const free = roomOf(chosen);
  const needs = chosen === null ? 0 : diskBytes(project, chosen);
  const fits = free === null || needs <= free;
  const node = serverUpdates(runs, servers).find((s) => s.host === guest?.node)?.node;
  const storage = way?.storage ?? '<STORAGE>';
  const command = (
    <Commands
      text={way ? backupNowCommand(way) : `vzdump ${chosen} --storage ${storage} --mode snapshot`}
      className=""
    />
  );
  return (
    <Fold
      id="backup-now"
      title={t.title}
      text={t.text}
      startsOpen={asked !== undefined || running !== null || done !== null}
    >
      {done !== null && (
        <div role="status">
          <Banner tone="success" title={t.done(called(done))} onDismiss={() => setDone(null)}>
            {next && (
              <Button
                className="mr-2"
                onClick={() => {
                  setChosen(next.guest.id);
                  setDone(null);
                }}
              >
                {t.next(called(next.guest.id))}
              </Button>
            )}
            <ReadLine primary />
          </Banner>
        </div>
      )}
      <GuestSelect label={t.which} empty={t.choose} value={chosen} onChange={setChosen} />
      {guest && (
        <>
          {way && <p className="text-sm">{t.to(guest.node, way.storage)}</p>}
          {!fits && way && (
            <Banner
              tone="warning"
              title={t.mayNotFit(formatTb(needs / 1e12), formatTb(free / 1e12), way.storage)}
            >
              <p>{t.mayNotFitText}</p>
            </Banner>
          )}
          {way && node !== undefined ? (
            <RoundJobContext value={jobs}>
              <MayRun />
              <RunStep
                key={guest.id}
                {...{ kind: 'backups', step: 'save', node, host: guest.node, guest: guest.id }}
                primary={fits}
                byHand={t.command(guest.node)}
              >
                {command}
              </RunStep>
            </RoundJobContext>
          ) : (
            command
          )}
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
