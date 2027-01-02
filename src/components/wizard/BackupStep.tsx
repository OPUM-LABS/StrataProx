// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { plannedJobs } from '../../model/backupTargets.ts';
import { useProject } from '../../store/projectStore.ts';
import { QuietContext } from '../ui/short.ts';
import { BackupJobs } from './BackupJobs.tsx';
import { BackupsThere } from './BackupsThere.tsx';
import { BackupTargets } from './BackupTargets.tsx';

/** Where the backups go, and what is backed up when; what is there already is under Operation. */
export function BackupStep() {
  const config = useProject((s) => s.config);
  return (
    <QuietContext value={true}>
      <BackupsThere />
      <BackupTargets />
      {plannedJobs(config).length > 0 && <BackupJobs />}
    </QuietContext>
  );
}
