// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { publishedIn } from '../../src/lib/versionTypes.ts';

/**
 * Writes the list of versions beside the published page (.github/workflows/deploy.yml), so that a
 * StrataProx can tell whether there is a newer one:
 *
 *   node service/tools/versions.ts dist/versions.json
 */
const file = process.argv[2];
if (!file) throw new Error('Where to?');
const out = execFileSync(
  'git',
  [
    'log',
    '-500',
    '--first-parent',
    '--decorate-refs=refs/tags/v*',
    '--format=%H%x00%cI%x00%D%x00%s',
  ],
  { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
);
const versions = out
  .trim()
  .split('\n')
  .map((line) => {
    const [hash = '', at = '', refs = '', title = ''] = line.split('\0');
    const tag = /tag: (v\d[^,]*)/.exec(refs)?.[1];
    return { id: hash.slice(0, 7), at, title: title.slice(0, 300), ...(tag ? { tag } : {}) };
  });
const text = `${JSON.stringify({ versions })}\n`;
if (publishedIn(text)?.length !== versions.length)
  throw new Error('A version cannot be read again');
writeFileSync(file, text);
console.log(`${versions.length} versions, the newest is ${versions[0]!.id}`);
