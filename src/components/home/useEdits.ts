// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { changedKeys } from '../../engine/whatChanged.ts';
import { editDays, editedKeys, type HomeEvent, type Version } from '../../lib/projectHome.ts';
import { hasService } from '../../lib/service.ts';
import { parseProjectFile } from '../../model/projectFile.ts';
import {
  projectRevision,
  projectRevisions,
  serviceProjectApi,
  serviceProjects,
} from '../../store/serviceProjects.ts';

const TRIES = 3;

/** What was changed in the project on the last days, from the versions StrataProx keeps of it. */
async function load(id: string): Promise<HomeEvent[]> {
  await serviceProjects()?.pass();
  const [kept, current] = await Promise.all([projectRevisions(id), serviceProjectApi.get(id)]);
  const texts = new Map<number | null, Promise<string>>([[null, Promise.resolve(current.text)]]);
  const read = async ({ revision }: Version) => {
    if (!texts.has(revision))
      texts.set(
        revision,
        projectRevision(id, revision!).then((r) => r.text),
      );
    const r = parseProjectFile(await texts.get(revision)!);
    return r.ok ? r.project : null;
  };
  const now = parseProjectFile(current.text);
  if (!now.ok) return [];
  const all: Version[] = [
    { revision: null, savedAt: now.project.config.meta.updatedAt, by: current.by },
    ...kept,
  ];
  const days = await Promise.all(
    editDays(all).map(async (d): Promise<HomeEvent[]> => {
      const b = await read(d.after);
      // The empty project that was there first is no earlier version of this one.
      for (const v of d.before.slice(0, TRIES)) {
        const a = await read(v);
        if (!a || !b || a.config.meta.createdAt !== b.config.meta.createdAt) continue;
        const keys = editedKeys(changedKeys(a, b));
        return keys.length > 0 ? [{ kind: 'edited', at: d.at, who: d.who, keys }] : [];
      }
      return [];
    }),
  );
  // Of one person on one day, what they did in several turns is one line.
  const out: HomeEvent[] = [];
  for (const e of days.flat()) {
    const known = out.find((x) => x.kind === 'edited' && x.who === e.who && x.at.slice(0, 10) === e.at.slice(0, 10)); // prettier-ignore
    if (known?.kind === 'edited' && e.kind === 'edited')
      known.keys = [...new Set([...known.keys, ...e.keys])]; // prettier-ignore
    else out.push({ ...e });
  }
  return out;
}

/** Only the self-hosted StrataProx keeps versions; without them the project tells what it knows. */
export function useEdits(id: string): HomeEvent[] {
  const [edits, setEdits] = useState<HomeEvent[]>([]);
  useEffect(() => {
    if (!hasService || !id) return;
    let gone = false;
    load(id).then(
      (list) => !gone && setEdits(list),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [id]);
  return edits;
}
