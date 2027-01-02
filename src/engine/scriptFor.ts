// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { csvFile } from '../lib/csv.ts';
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

/**
 * A file with whom it is for inside: alone on a stick or in a mail, `interfaces.pve1` tells nobody
 * which of two customers has that pve1. Files nobody can write a line into stay as they are.
 */
export function fileFor(file: string, code: string, whose: string, locale: Locale): string {
  const name = whose.replace(/\s+/g, ' ').trim();
  const says = MESSAGES[locale].engine.script.forWhom(name);
  if (name === '' || code.includes(says)) return code;
  if (/\.sh$/.test(file))
    return scriptFor({ filename: file, code } as SetupScript, name, locale).code;
  if (/\.svg$/.test(file)) return code.replace(/^<svg[^>]*>/, (top) => `${top}<desc>${says.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</desc>`); // prettier-ignore
  // Under the table: what reads it finds its columns where they always are.
  if (/\.csv$/.test(file)) return `${code}\r\n${csvFile([says], [])}`;
  if (/\.txt$/.test(file)) return `${says}\n\n${code}`;
  if (/\.(toml|cfg|fw)$|(^|\/)(hosts|interfaces)[^/]*$/.test(file)) return `# ${says}\n${code}`;
  return code;
}

/** Names of files that say nothing of the customer: `strataprox-pve4.sh`, `answer-pve5.toml`. */
const OURS = /^(strataprox|answer|cluster\.fw-changes)-(?=.*\.(?:sh|toml|txt|csv)$)/;

/**
 * The same for every file of a step, and where the step names them: the files of a change lie in the
 * same folder as those of the other customers, whose servers are called pve1 as well.
 */
export function stepsFor<
  T extends {
    commands?: string | undefined;
    files: readonly { download: string; code: string }[];
    listing?: { download: string } | undefined;
  },
>(steps: readonly T[], whose: string, locale: Locale): T[] {
  const name = whose.replace(/\s+/g, ' ').trim();
  if (name === '') return [...steps];
  const slug = fileSlug(name);
  const called = (file: string) =>
    file.includes(slug) ? file : file.replace(OURS, (_, kind: string) => `${kind}-${slug}-`);
  return steps.map((s) => {
    const files = s.files.map((f) => ({ ...f, download: called(f.download), code: fileFor(f.download, f.code, name, locale).replaceAll(f.download, called(f.download)) })); // prettier-ignore
    let { commands } = s;
    s.files.forEach((f, i) => {
      if (files[i]!.download !== f.download)
        commands = commands?.replaceAll(f.download, files[i]!.download);
    });
    return {
      ...s,
      files,
      ...(commands !== undefined && { commands }),
      ...(s.listing && { listing: { ...s.listing, download: called(s.listing.download) } }),
    };
  });
}
