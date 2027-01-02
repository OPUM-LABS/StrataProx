// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef } from 'react';
import { currentServer } from '../../engine/updateRound.ts';
import { canDeploy } from '../../lib/service.ts';
import { forgetRoundJob, roundJob, roundRead } from '../../lib/serviceApi.ts';
import type { RoundJob, RoundKind } from '../../lib/serviceTypes.ts';
import { useActivity } from '../../store/activity.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useServerReads } from '../output/useServerReads.ts';

/** Steps that need nobody once they went through, by the page they are of. */
const TAKEN: Partial<Record<RoundKind, RoundJob['step']>> = {
  backups: 'save',
  restore: 'restore',
  // Somebody looks at Home while the server goes down: it has to know there as well.
  updates: 'off',
};
/** Their own page takes them first, as it says a word to it. */
const WAIT_MS = 4000;

/**
 * A backup or a copy that was begun on its page and ended while somebody was on another one: what the
 * servers say since then counts everywhere at once, and not only when that page is opened again.
 */
export function JobReads() {
  const { items } = useActivity();
  const project = useProject((s) => s.config.meta.createdAt);
  const { load } = useServerReads();
  const taken = useRef(new Set<string>());
  const over = items
    .filter(
      (i) => i.kind === 'round' && i.state === 'done' && i.round !== undefined && TAKEN[i.round],
    ) // prettier-ignore
    .map((i) => `${i.round} ${i.id}`)
    .join('\n');
  useEffect(() => {
    if (!canDeploy || over === '') return;
    const timer = window.setTimeout(() => {
      for (const one of over.split('\n')) {
        if (taken.current.has(one)) continue;
        taken.current.add(one);
        const kind = one.split(' ')[0] as RoundKind;
        void (async () => {
          try {
            const job = await roundJob([kind]);
            if (!job || job.result !== 'ok' || job.kind !== kind || job.step !== TAKEN[kind])
              return;
            if (job.step === 'off') {
              const { updateRound: r, setUpdateRound } = projectStore.getState();
              if (r?.for === 'maintenance' && !r.away && currentServer(r) === job.server)
                setUpdateRound({ ...r, away: job.startedAt });
            }
            const text = job.read ? await roundRead([kind]) : null;
            await forgetRoundJob([kind]);
            if (kind === 'restore') {
              const { restoreTests, setRestoreTests } = projectStore.getState();
              const { open, done = [] } = restoreTests ?? {};
              if (open) setRestoreTests({ done, open: { ...open, there: true } });
            }
            if (text) load([{ source: job.host, text }]);
          } catch {
            // Not reachable for a moment: its page takes it.
          }
        })();
      }
    }, WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [over, project, load]);
  return null;
}
