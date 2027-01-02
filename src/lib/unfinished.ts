// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isLeftOver, isUndone, leavingHost } from '../engine/changeLog.ts';
import type { ChangeLog, ProjectData } from '../model/schema.ts';
import { allStrays, type Strays } from './strays.ts';

/**
 * What was begun on the servers and is not finished, though no change and no round is open. Home,
 * Today, the list of projects and customers, the handover and every paper ask here: each of them
 * had a list of its own until January 2027, and each lacked something else. Whoever shows it
 * handles every kind; the compiler sees to it. Pure.
 */
export type Unfinished =
  /** Moved off a server for the work on it, and not back. */
  | { kind: 'strays'; strays: Strays }
  /** The new server is in, and the one it replaces is still there. */
  | { kind: 'leaves'; host: string }
  /** A change was cancelled, and some of its steps are still done on the servers. */
  | { kind: 'left'; entry: ChangeLog & { left: number } }
  /** A change was finished without these steps. */
  | { kind: 'undone'; entry: ChangeLog & { steps: string[] } };

type Of = Pick<
  ProjectData,
  'config' | 'servers' | 'history' | 'change' | 'updateRound' | 'leftRound' | 'handover'
>;

export function unfinished(p: Of): Unfinished[] {
  // While a round is open, it says itself who is out.
  const strays = p.updateRound ? [] : allStrays(p);
  const host = leavingHost(p);
  const open = (p.history ?? []).filter((h) => isLeftOver(h, p));
  return [
    ...strays.map((x) => ({ kind: 'strays', strays: x }) as const),
    ...(host ? [{ kind: 'leaves', host } as const] : []),
    ...open.flatMap((h) => (h.left !== undefined ? [{ kind: 'left', entry: { ...h, left: h.left } } as const] : [])), // prettier-ignore
    ...open.flatMap((h) => (isUndone(h) ? [{ kind: 'undone', entry: { ...h, steps: h.steps! } } as const] : [])), // prettier-ignore
  ];
}
