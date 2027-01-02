// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestOs, isOver, monthOf } from '../../engine/guestOs.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { currentReads, type LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

/** The operating system of a guest on the servers, and how StrataProx knows it. */
export function GuestSystem({ guest, live }: { guest: Guest; live: LiveGuest }) {
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const t = useT().guests.os;
  const { name, from, until, template } = guestOs(guest, live, servers);
  const reads = Object.values(currentReads(servers));
  // None of them told one: also a current script finds nothing out where no agent answers (round 31).
  const asked = reads.some((f) => f.guestSystems || !f.outdated);
  const readAt =
    reads
      .map((f) => f.collectedAt)
      .sort()
      .at(-1) ?? '';
  const text = [
    name !== '' && t.from[from],
    from === 'type' && (!asked ? t.old : live.type === 'vm' ? t.howVm : t.howContainer),
    // The warnings of the page say it when it is over.
    until && !(from === 'guest' && isOver(until, readAt)) && t.until(monthOf(until, locale)),
  ];
  return (
    <section
      data-section="guest-system"
      className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
    >
      <h2 className="text-xs text-slate-600 dark:text-slate-400">{t.title}</h2>
      <p className="font-medium break-words">{name || t.unknown}</p>
      <p className="text-xs text-slate-600 dark:text-slate-400">{text.filter(Boolean).join(' ')}</p>
      {template && <p className="mt-1 text-xs">{t.linked(template.id, template.name)}</p>}
    </section>
  );
}
