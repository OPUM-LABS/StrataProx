import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { fileSlug } from '../lib/fileSlug.ts';
import type { SetupScript } from './setupScript.ts';

/**
 * A script that says whose it is, in its name, at its beginning and when it runs: two customers
 * often have a pve1 with the same address, and both files lie in one folder. Pure.
 */
export function scriptFor<T extends SetupScript | null>(
  script: T,
  whose: string,
  locale: Locale,
): T {
  const name = whose.replace(/\s+/g, ' ').trim();
  if (!script || name === '') return script;
  const filename = script.filename.replace(/^strataprox-/, `strataprox-${fileSlug(name)}-`);
  const says = MESSAGES[locale].engine.script.forWhom(name);
  const quoted = `'${says.replaceAll("'", `'\\''`)}'`;
  const code = script.code
    .replaceAll(script.filename, filename)
    .replace(/^(#!.*\n#[^\n]*\n)/, (top) => `${top}# ${says}\n`)
    .replace(/^set -euo pipefail\n/m, (line) => `${line}printf '%s\\n' ${quoted}\n`);
  return { ...script, filename, code };
}
