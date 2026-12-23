import type { ProjectConfig } from '../model/schema.ts';

/**
 * Nobody has answered anything in it yet: a health score would rate the examples. Naming a new
 * project counts one millisecond on (see `namedProject`).
 */
export const untouched = ({ meta }: ProjectConfig): boolean =>
  Date.parse(meta.updatedAt) - Date.parse(meta.createdAt) <= 1 && !meta.running;
