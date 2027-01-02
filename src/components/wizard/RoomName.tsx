// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { ROOM_LETTER, roomName, type Room } from '../../model/derive.ts';
import { SiteNameSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(SiteNameSchema);
const INDEX: Record<Room, 0 | 1 | 2 | 3> = { a: 0, b: 1, c: 2, offsite: 3 };

/** What a room is called, to be changed right there; empty = its letter. */
export function RoomName({ room }: { room: Room }) {
  const config = useProject((s) => s.config);
  const updateRooms = useProject((s) => s.updateRooms);
  const t = useT();
  const c = t.wizard.cluster.sites;
  const [open, setOpen] = useState(false);
  const i = INDEX[room];
  const letter = ROOM_LETTER[i]!;
  const own = config.rooms.names[i];
  // The copy outside is in no room of the plan: a letter would only make somebody look for the others.
  const outside = room === 'offsite';
  const name = outside && !own ? c.elsewhere : c.roomOption(roomName(config, room));
  if (open)
    return (
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <span className="w-44" ref={(el) => el?.querySelector('input')?.focus()}>
          <ValidatedInput
            value={own}
            ariaLabel={c.name(letter)}
            placeholder={c.namePlaceholder(letter)}
            parse={parseName}
            onCommit={(n) => {
              const names: [string, string, string, string] = [...config.rooms.names];
              names[i] = n;
              updateRooms({ names });
            }}
          />
        </span>
        <Button type="submit" icon={<Check className="h-4 w-4" aria-hidden />}>
          {t.rooms.done}
        </Button>
      </form>
    );
  return (
    <h3 className="flex items-center gap-1.5 text-base font-semibold">
      <span className="wrap-anywhere">{name}</span>
      {own && !outside && (
        <span className="text-[13px] font-normal text-slate-600 dark:text-slate-400">
          {t.rooms.letter(letter)}
        </span>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t.rooms.rename(name)}
        title={t.rooms.rename(name)}
        className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
      </button>
    </h3>
  );
}
