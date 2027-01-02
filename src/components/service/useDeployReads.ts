// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef, useState } from 'react';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useLocale } from '../../i18n/index.ts';
import { runOutput, runStep } from '../../lib/serviceApi.ts';
import { toRead, type Deployment } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore } from '../../store/projectStore.ts';
import { useServerReads } from '../output/useServerReads.ts';

/**
 * Reads a server by itself after every script that changed it, and puts each finished read
 * into the plan; returns, per server, what went wrong there. `state` is null without a deployment.
 */
export function useDeployReads(
  state: Deployment | null,
  act: (work: () => Promise<unknown>) => Promise<void>,
) {
  const locale = useLocale();
  const { load } = useServerReads();
  const [problems, setProblems] = useState<Record<number, CheckLine[]>>({});
  const loaded = useRef(new Set<number>());
  /** Finished before this page was opened: loaded only when the plan has nothing newer. */
  const before = useRef<number | null>(null);
  const started = useRef(new Set<string>());

  useEffect(() => {
    if (!state) {
      // A new deployment counts its runs from 1 again.
      before.current = null;
      loaded.current.clear();
      started.current.clear();
      return;
    }
    before.current ??= state.runs[0]?.n ?? 0;
    const old = before.current;
    const fresh = state.servers.flatMap((s) => {
      const r = state.runs.find((x) => x.server === s.index && x.step === 'read' && x.end);
      if (r?.result !== 'ok' || loaded.current.has(r.n)) return [];
      loaded.current.add(r.n);
      const facts = projectStore.getState().servers[String(s.index)];
      const known = facts?.outdated ? undefined : facts?.collectedAt;
      if (r.n <= old && known && Date.parse(known) >= Date.parse(r.at)) return [];
      return [{ index: s.index, source: s.hostname, n: r.n }];
    });
    if (fresh.length > 0)
      void act(async () => {
        const text = async (n: number) => new TextDecoder().decode(await runOutput(n, 0));
        const read = await Promise.all(fresh.map(async (f) => ({ ...f, text: await text(f.n) })));
        const found: Record<number, CheckLine[]> = {};
        for (const { index, source, text } of read)
          found[index] = load([{ source, text }]).filter((l) => l.state !== 'pass');
        setProblems((was) => ({ ...was, ...found }));
      });
  }, [state, act, load]);

  useEffect(() => {
    if (!state?.open) return;
    const due = toRead(state).filter((index) => {
      // Once for each change, also when the service does not take it.
      const key = `${index} ${state.runs[0]?.n}`;
      if (started.current.has(key)) return false;
      started.current.add(key);
      return true;
    });
    if (due.length === 0) return;
    const project = serializeProject(pickProjectData(projectStore.getState()));
    void act(() => Promise.all(due.map((i) => runStep(i, 'read', project, locale, false))));
  }, [state, act, locale]);

  return problems;
}
