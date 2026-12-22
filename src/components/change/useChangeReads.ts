import { useState } from 'react';
import { provenSteps } from '../../engine/changeChecks.ts';
import { buildChangePlan } from '../../engine/changePlan.ts';
import { readCollectorFile } from '../../engine/collector.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { matchNode } from '../../engine/serverImport.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { Change } from '../../model/schema.ts';
import { projectStore } from '../../store/projectStore.ts';
import type { CollectorText } from '../wizard/CollectorInput.tsx';

/**
 * Keeps new reads of the servers while a change is open, and ticks the steps they show as done.
 * A server that leaves is still known from the state before.
 */
export function useChangeReads(change: Change) {
  const t = useT();
  const locale = useLocale();
  const c = t.output.check;
  const [problems, setProblems] = useState<CheckLine[]>([]);
  /** What the last read ticked; null = none was read here yet. */
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = (items: CollectorText[]) => {
    const wrong: CheckLine[] = [];
    let read = 0;
    for (const { source, text } of items)
      for (const { host, parse } of readCollectorFile(text)) {
        if (!parse.ok) {
          const e = t.wizard.inventory.errors;
          const why =
            parse.error === 'unreachable' ? e.unreachable(parse.detail ?? '') : e[parse.error];
          wrong.push({ state: 'fail', text: `${host || source}: ${why}` });
          continue;
        }
        const { config } = projectStore.getState();
        const node = matchNode(change.before, parse.value) ?? matchNode(config, parse.value);
        if (node === null) wrong.push({ state: 'fail', text: c.unmatched(parse.value.host) });
        else {
          projectStore.getState().storeServer(node, parse.value);
          read++;
        }
      }
    setProblems(wrong);
    if (read === 0) return;
    const at = Date.now();
    const { config, servers, checklistState, tickSteps } = projectStore.getState();
    const plan = buildChangePlan(config, change, locale);
    const done = (key: string) => isDone(checklistState, key);
    const keys = provenSteps(plan, change, config, servers, (s) => done(s.key), at, locale).filter(
      // One that was unticked by hand stays so.
      (k) => checklistState[k] === undefined,
    );
    tickSteps(keys);
    setNow(at);
    setTicked(
      [...plan.before, ...plan.change, ...plan.after]
        .filter((s) => keys.includes(s.key))
        .map((s) => s.title),
    );
  };
  return { load, problems, ticked, now };
}
