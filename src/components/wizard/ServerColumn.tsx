// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { tableMuted } from './tableStyles.ts';

/** The head of a column: one server, or how many alike. */
export function ServerColumn({
  column: { servers, unread },
}: {
  column: { servers: { node: number; host: string }[]; unread: boolean };
}) {
  const r = useT().storage.real;
  const names = servers.map((s) => s.host);
  return (
    <th
      scope="col"
      className="px-2 pb-1 text-left align-bottom font-mono text-[13px] font-semibold"
    >
      <span
        translate="no"
        title={names.length > 1 ? names.join(', ') : undefined}
        className="wrap-anywhere"
      >
        {names.length > 2 ? `${names[0]} … ${names.at(-1)} (${names.length})` : names.join(', ')}
        {unread && <span className={`block font-sans font-normal ${tableMuted}`}>{r.unread}</span>}
      </span>
    </th>
  );
}
