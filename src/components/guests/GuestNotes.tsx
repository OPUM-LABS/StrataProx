// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { GuestNotices } from '../../engine/guestList.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { Banner } from '../ui/Banner.tsx';
import { GuestMemory } from './GuestMemory.tsx';

/**
 * What the page says about a guest: a box for each warning, and one for all notes. Why its memory
 * ran out stands in the box that says so.
 */
export function GuestNotes({
  notices: { warnings, notes, memory = [] },
  live,
  readAt,
}: {
  notices: GuestNotices;
  /** The guest as last read; null = it is not on the servers. */
  live: LiveGuest | null;
  readAt: string;
}) {
  const about = (list: string[]) => list.filter((x) => memory.includes(x));
  const others = (list: string[]) => list.filter((x) => !memory.includes(x));
  const lines = (list: string[]) => list.map((x) => <p key={x}>{x}</p>);
  const why = live && <GuestMemory live={live} readAt={readAt} />;
  const urgent = about(warnings);
  // The explanation comes right after what it explains, so that comes last.
  const quiet = [...others(notes), ...about(notes)];
  return (
    <>
      {others(warnings).map((w) => (
        <Banner key={w} tone="warning" title={w} />
      ))}
      {urgent.length > 0 && (
        <Banner tone="warning" title={<div className="flex flex-col gap-1.5">{lines(urgent)}</div>}>
          {why}
        </Banner>
      )}
      {quiet.length > 0 && (
        <Banner tone="info" title={<div className="flex flex-col gap-1.5">{lines(quiet)}</div>}>
          {urgent.length === 0 && about(notes).length > 0 && why}
        </Banner>
      )}
    </>
  );
}
