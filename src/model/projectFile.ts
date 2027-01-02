// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { z } from 'zod';
import { MigrationError, migrateProjectData } from './migrations.ts';
import { ProjectDataSchema, SCHEMA_VERSION, type ProjectData, type ProjectFile } from './schema.ts';

export type ParseResult = { ok: true; project: ProjectData } | { ok: false; errors: string[] };

/** Serialises project data into the `.strataprox.json` export format. */
export function serializeProject(project: ProjectData, now: Date = new Date()): string {
  const file: ProjectFile = {
    app: 'strataprox',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    project,
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/**
 * Parses an exported project file. Never throws and never returns partially valid data:
 * either the whole project validates (after migration) or a list of readable errors comes back.
 */
export function parseProjectFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }

  if (!isRecord(raw) || raw.app !== 'strataprox') {
    return {
      ok: false,
      errors: ['This is not a StrataProx project file (missing "app": "strataprox").'],
    };
  }
  if (typeof raw.schemaVersion !== 'number') {
    return { ok: false, errors: ['The file has no "schemaVersion".'] };
  }

  let migrated: unknown;
  try {
    migrated = migrateProjectData(raw.project, raw.schemaVersion);
  } catch (e) {
    if (e instanceof MigrationError) return { ok: false, errors: [e.message] };
    throw e;
  }

  const result = ProjectDataSchema.safeParse(migrated);
  if (!result.success) return { ok: false, errors: formatIssues(result.error) };
  return { ok: true, project: result.data };
}

/** Turns Zod issues into lines like `config.cluster.nodeCount: Too big: expected number to be <=32`. */
export function formatIssues(error: z.ZodError, max = 20): string[] {
  const lines = error.issues.map((issue) => {
    const path = issue.path.map(String).join('.');
    return path ? `${path}: ${issue.message}` : issue.message;
  });
  return lines.length > max ? [...lines.slice(0, max), `…and ${lines.length - max} more`] : lines;
}

/** Suggested download name, e.g. `homelab-cluster.strataprox.json`. */
export function projectFileName(name: string): string {
  const slug = name
    .toLowerCase()
    // As in the names of the other files.
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 60);
  return `${slug || 'project'}.strataprox.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
