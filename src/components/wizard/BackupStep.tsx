import { hasBackup, plannedJobs, usesPbs } from '../../model/backupTargets.ts';
import { useProject } from '../../store/projectStore.ts';
import { QuietContext } from '../ui/short.ts';
import { BackupJobs } from './BackupJobs.tsx';
import { BackupServerSection } from './BackupServerSection.tsx';
import { BackupTargets } from './BackupTargets.tsx';
import { GuestBackupsSection } from './GuestBackupsSection.tsx';

/** Where the backups go, what is backed up and when, and what is there already. */
export function BackupStep() {
  const config = useProject((s) => s.config);
  return (
    <QuietContext value={true}>
      <BackupTargets />
      {usesPbs(config) && <BackupServerSection />}
      {plannedJobs(config).length > 0 && <BackupJobs />}
      {hasBackup(config) && <GuestBackupsSection />}
    </QuietContext>
  );
}
