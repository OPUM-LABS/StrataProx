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
  if (name) result.project.config.meta.name = name.slice(0, 80);
  const added = projectLibrary().begin(result.project);
  if (!added.ok) return { library: added };
  return { ok: true, name: result.project.config.meta.name };
}
