import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useShown } from '../store/asItRuns.ts';
import { useProject } from '../store/projectStore.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { builtConfig } from './asBuilt.ts';
import { evaluate, rulesDuring, type Evaluation } from './rulesEngine.ts';

/** Live rule-engine result for the current project, in the UI language (recomputed only when inputs change). */
export function useEvaluation(
  /** Another state than the open project's, e.g. the cluster before an open change. */
  other?: ProjectConfig,
  /** The cluster as it runs, as for the network plan. */
  running?: boolean,
): Evaluation {
  const { config: open, servers } = useShown(running);
  const deployed = useProject((s) => s.deployed);
  const config = useMemo(() => builtConfig(other ?? open, { deployed }), [other, open, deployed]);
  const acceptances = useProject((s) => s.riskAcceptances);
  const guests = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  const locale = useLocale();
  const runs = useProject((s) => s.change?.before ?? s.asRuns);
  const before = other ? undefined : runs;
  const change = useProject((s) => s.change);
  const rules = useMemo(() => rulesDuring(change), [change]);
  return useMemo(
    () => evaluate(config, acceptances, rules, locale, servers, guests, moves, before),
    [config, acceptances, rules, locale, servers, guests, moves, before],
  );
}
