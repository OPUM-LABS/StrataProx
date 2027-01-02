// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';

/** What needs somebody, one line each above a table; a click shows where it is. */
export function LooksList({
  looks,
}: {
  looks: readonly { where: string; what: string; onChoose: () => void }[];
}) {
  const r = useT().storage.real;
  if (looks.length === 0) return null;
  return (
    <section
      aria-label={r.looks(looks.length)}
      className="rounded-sm border-l-4 border-amber-500 bg-amber-50 px-4 py-2.5 text-sm dark:bg-amber-500/10"
    >
      <h3 className="font-semibold">{r.looks(looks.length)}</h3>
      <ul>
        {looks.map((x, i) => (
          <li key={i} className="py-0.5">
            <button
              type="button"
              onClick={x.onChoose}
              className="cursor-pointer text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent-500"
            >
              <span className="font-medium">{x.where}</span>
              {`: ${x.what}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
