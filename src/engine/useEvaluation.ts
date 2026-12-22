import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useProject } from '../store/projectStore.ts';
import { evaluate, type Evaluation } from './rulesEngine.ts';

/** Live rule-engine result for the current project, in the UI language (recomputed only when inputs change). */
export function useEvaluation(): Evaluation {
  const config = useProject((s) => s.config);
  const acceptances = useProject((s) => s.riskAcceptances);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const locale = useLocale();
  return useMemo(
    () => evaluate(config, acceptances, undefined, locale, servers, guests),
    [config, acceptances, locale, servers, guests],
  );
}
