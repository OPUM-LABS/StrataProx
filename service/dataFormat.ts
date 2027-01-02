// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readPrivate, writePrivate } from './privateFile.ts';

/**
 * How the data folder is written. It goes up when an older StrataProx could not read the folder
 * any more, so also with SCHEMA_VERSION of the projects.
 */
export const DATA_FORMAT = 2;
/** As long as nobody's rights end at a customer, a StrataProx of before can go on with it. */
export const PLAIN_FORMAT = 1;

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
  if (found === null) writePrivate(file, `${PLAIN_FORMAT}\n`);
}

/**
 * Somebody may see only some customers: a StrataProx of before does not know that and would show
 * them everything, so it must not start on this folder any more.
 */
export function noteLimits(dataDir: string, limited: boolean) {
  const file = join(dataDir, 'format');
  const wanted = limited ? DATA_FORMAT : PLAIN_FORMAT;
  if (
    readPrivate(
      file,
      () => undefined,
      (v) => Number.isInteger(v),
    ) !== wanted
  )
    writePrivate(file, `${wanted}\n`);
}
