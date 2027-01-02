// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo, useState } from 'react';
import type { DaySummary } from '../../engine/readHistory.ts';
import { useLocale } from '../../i18n/index.ts';
import { dayRead } from '../../lib/serviceApi.ts';
import { dayBefore, mattersThen } from '../../lib/sinceThen.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';

/** The last one that was asked for: Home and Operation look at the same. */
let kept: { id: string; text: Promise<string> } | null = null;
const readOf = (server: string, day: string): Promise<string> => {
  const id = `${server} ${day}`;
  if (kept?.id !== id) {
    const text = dayRead(server, day);
    kept = { id, text };
    text.catch(() => {
      if (kept?.id === id) kept = null;
    });
  }
  return kept!.text;
};

/** What was wrong at the read of the day before; null = no day is kept, or not known yet. */
export function useThen(
  days: DaySummary[],
  readAt: string,
): { day: string; matters: ReadonlySet<string> } | null {
  const follows = useProject((s) => s.follows ?? null);
  const live = useProject((s) => s);
  const locale = useLocale();
  const day = useMemo(() => dayBefore(days, readAt), [days, readAt]);
  const [read, setRead] = useState<{ id: string; text: string } | null>(null);
  const id = follows && day ? `${follows} ${day}` : null;
  useEffect(() => {
    if (!follows || !day) return;
    let gone = false;
    readOf(follows, day).then(
      (text) => !gone && setRead({ id: `${follows} ${day}`, text }),
      // Then nothing is called new; the list itself is complete.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [follows, day]);
  return useMemo(() => {
    if (!day || !read || read.id !== id) return null;
    const matters = mattersThen(pickProjectData(live), read.text, day, days, locale);
    return matters && { day, matters };
  }, [day, read, id, live, days, locale]);
}
