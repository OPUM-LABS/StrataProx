import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readPrivate, writePrivate } from './privateFile.ts';

/**
 * How the data folder is written. It goes up when an older StrataProx could not read the folder
 * any more, so also with SCHEMA_VERSION of the projects.
 */
export const DATA_FORMAT = 1;

/**
 * With an image, going back to an older version is one word in a file. That one must not start on
 * data it does not understand and save over it, so the folder says what wrote it.
 */
export function checkDataFormat(dataDir: string, log: (line: string) => void) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, 'format');
  const found = readPrivate(file, log, (v) => Number.isInteger(v)) as number | null;
  if (found !== null && found > DATA_FORMAT)
    throw new Error(
      `The data in ${dataDir} was written by a newer StrataProx (format ${found}, this one knows ${DATA_FORMAT}). ` +
        'Nothing was changed. Start the newer version again, or put back a backup from before the update.',
    );
  if (found !== DATA_FORMAT) writePrivate(file, `${DATA_FORMAT}\n`);
}
