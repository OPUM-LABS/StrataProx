import { createDefaultProject } from '../model/defaults.ts';
import type { ProjectConfig } from '../model/schema.ts';

/** The design itself: not its name and dates, nor what this browser fills in for the installer. */
const designOf = (config: ProjectConfig): string =>
  JSON.stringify({ ...config, meta: null, install: null });
let empty: string | null = null;

/**
 * Nobody has answered anything in it yet: a health score would rate the examples. Naming a new
 * project counts one millisecond on (see `namedProject`). A plan from a file is one, even if
 * nobody has changed it here.
 */
export const untouched = (config: ProjectConfig): boolean =>
  Date.parse(config.meta.updatedAt) - Date.parse(config.meta.createdAt) <= 1 &&
  !config.meta.running &&
  designOf(config) === (empty ??= designOf(createDefaultProject().config));
