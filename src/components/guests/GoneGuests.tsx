// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planAgain } from '../../engine/guestStatus.ts';
import { useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Guests that were on the servers and are not any more: the project cannot know why, so it asks. */
export function GoneGuests({ guests }: { guests: readonly Guest[] }) {
  const t = useT();
  const s = t.guests.status;
  const removeGuest = useProject((p) => p.removeGuest);
  const saveGuest = useProject((p) => p.saveGuest);
  if (guests.length === 0) return null;
  const buttons = (list: readonly Guest[], name?: string) => (
    <span className="flex flex-wrap gap-2">
      <Button
        aria-label={name && `${s.removeGone}: ${name}`}
        onClick={() => {
          if (list.length > 1 && !window.confirm(s.removeAllConfirm(list.length))) return;
          list.forEach((g) => removeGuest(g.id));
        }}
      >
        {list.length > 1 ? s.removeAll : s.removeGone}
      </Button>
      <Button
        aria-label={name && `${s.planAgain}: ${name}`}
        onClick={() => list.forEach((g) => saveGuest(planAgain(g)))}
      >
        {list.length > 1 ? s.planAllAgain : s.planAgain}
      </Button>
    </span>
  );
  return (
    <Banner tone="warning" title={s.goneTitle(guests.length)}>
      <p>{s.goneText}</p>
      <ul className="mt-2 flex max-h-72 flex-col gap-2 overflow-y-auto">
        {guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs break-all">
              {g.id} ({g.name})
            </span>
            {buttons([g], g.name)}
          </li>
        ))}
      </ul>
      {guests.length > 1 && (
        <div className="mt-3 border-t border-current/20 pt-3">{buttons(guests)}</div>
      )}
    </Banner>
  );
}
