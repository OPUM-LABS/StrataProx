// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { dirname } from 'node:path';
import {
  closeSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';

/**
 * Writes a file only its owner can read, in one step: a crash, a power failure or a full disk
 * leaves the file as it was, never half of the new one.
 */
export function writeBinaryPrivate(path: string, data: Buffer | string) {
  const next = `${path}.new`;
  try {
    const fd = openSync(next, 'w', 0o600);
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(next, path);
    syncFolder(dirname(path));
  } catch (e) {
    try {
      rmSync(next, { force: true });
    } catch {
      // The reason it failed says more.
    }
    throw e;
  }
}

/** Only then does the new name survive a power failure as well. */
function syncFolder(dir: string) {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // Some file systems do not offer it; the file itself is complete.
  }
}

export function writePrivate(path: string, text: string) {
  writeBinaryPrivate(path, text);
}

/** Puts a file that cannot be read next to its place, for a look by hand. */
export function setAside(path: string, log: (line: string) => void) {
  const to = `${path}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  renameSync(path, to);
  log(`This file cannot be read and was set aside: ${to}`);
}

/**
 * A JSON file of the data folder; null when there is none. A damaged one is set aside, so one
 * broken file never keeps StrataProx from starting.
 */
export function readPrivate(
  path: string,
  log: (line: string) => void,
  fits: (value: unknown) => boolean,
): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  try {
    const value: unknown = JSON.parse(text);
    if (fits(value)) return value;
  } catch {
    // Not JSON.
  }
  setAside(path, log);
  return null;
}

/** Whether `bytes` more fit on the disk of `dir` and leave some room for everything else. */
export function hasRoom(dir: string, bytes: number): boolean {
  try {
    const { bavail, bsize } = statfsSync(dir);
    return bavail * bsize >= bytes + 200 * 1024 * 1024;
  } catch {
    // Not told: the download itself then finds out.
    return true;
  }
}
