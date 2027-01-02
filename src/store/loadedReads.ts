// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { readCollectorFile } from '../engine/collector.ts';
import { isNewer, type LoadedRead, withRead } from '../engine/loadedReads.ts';
import { compareServer, matchNode } from '../engine/serverImport.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import { MESSAGES, type Locale } from '../i18n/index.ts';
import { projectLibrary } from './projectLibrary.ts';
import { projectStore } from './projectStore.ts';

/**
 * Reads that somebody still has to look at before they go into the design, by project. They stay
 * while the page is open, whichever of its parts is shown, so that nobody has to wait beside a read.
 */

const NONE: readonly LoadedRead[] = [];
const kept = new Map<string, readonly LoadedRead[]>();
const listeners = new Set<() => void>();
let nextId = 1;

const change = (project: string, to: (list: readonly LoadedRead[]) => readonly LoadedRead[]) => {
  kept.set(project, to(kept.get(project) ?? NONE));
  for (const l of listeners) l();
};

/** Takes in what the collector wrote. `project`: the one it was read for. */
export function addReads(
  project: string,
  items: readonly { source: string; text: string }[],
  locale: Locale,
): CheckLine[] {
  const active = projectLibrary().getIndex().activeId === project;
  const lines: CheckLine[] = [];
  // A bundle (--hosts, --cluster) holds several servers: one card each.
  const reads = items.flatMap(({ source, text }) =>
    readCollectorFile(text).flatMap(({ host, parse, backup }): LoadedRead[] => {
      // What a backup server says about itself is nothing to decide on.
      if (backup && !parse.ok && parse.error === 'backupServer') {
        if (active) {
          projectStore.getState().storeBackupServer(backup);
          lines.push({ state: 'pass', text: MESSAGES[locale].output.check.backupServer(backup.host) }); // prettier-ignore
        }
        return [];
      }
      return [
        {
          id: nextId++,
          source: host ? `${host} · ${source}` : source,
          host: parse.ok ? parse.value.host : host,
          parse,
          node: null,
          applied: false,
        },
      ];
    }),
  );
  change(project, (list) => reads.reduce<readonly LoadedRead[]>(withRead, list));
  // Another project was opened meanwhile: it waits for this one to come back.
  if (!active) return lines;
  // Where the plan says the same, there is nothing to decide: the project gets the newer read.
  for (const { parse } of reads) {
    if (!parse.ok) continue;
    const now = projectStore.getState();
    const node = matchNode(now.config, parse.value);
    const before = node === null ? undefined : now.servers[String(node)];
    if (
      node !== null &&
      !(before && !before.outdated && isNewer(before, parse.value)) &&
      compareServer(now.config, node, parse.value, now.servers, locale).changes === 0
    )
      now.storeServer(node, parse.value);
  }
  return lines;
}

export const updateRead = (project: string, id: number, patch: Partial<LoadedRead>): void =>
  change(project, (list) => list.map((l) => (l.id === id ? { ...l, ...patch } : l)));
export const dropRead = (project: string, id: number): void =>
  change(project, (list) => list.filter((l) => l.id !== id));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const waitingReads = (project: string): readonly LoadedRead[] => kept.get(project) ?? NONE;
export const useLoadedReads = (project: string): readonly LoadedRead[] =>
  useSyncExternalStore(subscribe, () => waitingReads(project));
