// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { ShareContent } from '../../lib/shareLink.ts';

/** What a link holds, one line each: for whoever sends it and whoever opens it. */
export function ShareContents({ contents }: { contents: readonly ShareContent[] }) {
  const c = useT().projects.share.contents;
  return (
    <ul className="list-disc pl-5 text-sm">
      {contents.map((x) => (
        <li key={x.id}>
          {x.id === 'intro'
            ? c.intro
            : 'names' in x
              ? c[x.id](x.names.join(', '))
              : c[x.id](x.count)}
        </li>
      ))}
    </ul>
  );
}
