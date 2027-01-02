// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { SCHEMA_VERSION } from './schema.ts';

/**
 * Upgrades raw project data (from localStorage or an imported file) to the current schema.
 *
 * To change the schema: bump SCHEMA_VERSION and add an entry `[oldVersion]: (data) => newData`
 * that converts version N data to version N+1. Migrations operate on untyped data and run
 * BEFORE Zod validation, so they must not assume the input is valid.
 */
type Migration = (data: unknown) => unknown;

export const migrations: Record<number, Migration> = {
  // 1: (data) => ({ ...data, newField: 'default' }),   // v1 → v2 (example)
};

export class MigrationError extends Error {}

export function migrateProjectData(data: unknown, fromVersion: number): unknown {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    throw new MigrationError(`Unknown schema version "${String(fromVersion)}"`);
  }
  if (fromVersion > SCHEMA_VERSION) {
    throw new MigrationError(
      `This project was created with a newer StrataProx (schema v${fromVersion}; this app supports up to v${SCHEMA_VERSION}). Please update the app.`,
    );
  }
  let current = data;
  for (let v = fromVersion; v < SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (!step) throw new MigrationError(`No migration path from schema v${v} to v${v + 1}`);
    current = step(current);
  }
  return current;
}
