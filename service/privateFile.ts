import { renameSync, writeFileSync } from 'node:fs';

/** Writes a file only its owner can read, in one step. */
export function writeBinaryPrivate(path: string, data: Buffer) {
  writeFileSync(`${path}.new`, data, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

export function writePrivate(path: string, text: string) {
  writeFileSync(`${path}.new`, text, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}
