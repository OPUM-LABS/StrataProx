import type { BackupStanding } from '../lib/backupTypes.ts';

/**
 * How well StrataProx itself is backed up, as the service last said; null = nobody here can tell. No
 * project says it, and still it belongs on the list of what is open when one is handed over.
 */
let standing: BackupStanding | null = null;
export const noteSelfBackup = (now: BackupStanding | null) => {
  standing = now;
};
export const selfBackup = (): BackupStanding | null => standing;
