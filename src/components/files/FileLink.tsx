// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { fileAddress } from '../../lib/fileApi.ts';
import type { ListedFile } from '../../lib/fileTypes.ts';

/** Its name: shown in a new tab where a browser can, else downloaded. */
export function FileLink({ file: f }: { file: ListedFile }) {
  const t = useT().files;
  return (
    <a
      href={fileAddress(f, f.type !== undefined)}
      {...(f.type ? { target: '_blank', rel: 'noreferrer' } : { download: f.name })}
      aria-label={f.type ? t.open(f.name) : `${t.download}: ${f.name}`}
      className="text-sm font-medium wrap-anywhere text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
    >
      {f.name}
    </a>
  );
}
