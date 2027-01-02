// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { parseProjectFile } from '../model/projectFile.ts';
import { projectLibrary, type LibraryResult } from './projectLibrary.ts';

export type ImportOutcome = { ok: true; name: string } | { ok: false; errors: string[] };

/**
 * A saved project becomes a project of its own; the open one stays in the list, unless empty. `library` when
 * the list could not take it.
 */
export function openProjectFile(
  text: string,
  /** What it is called from now on; '' = as in the file. */
  name = '',
): ImportOutcome | { library: LibraryResult } {
  const result = parseProjectFile(text);
  if (!result.ok) return { ok: false, errors: result.errors };
  const { meta } = result.project.config;
  // Loaded once more, the two must not look the same.
  meta.name = name ? name.slice(0, 80) : projectLibrary().nameFor(meta.name);
  const added = projectLibrary().begin(result.project);
  if (!added.ok) return { library: added };
  return { ok: true, name: result.project.config.meta.name };
}
