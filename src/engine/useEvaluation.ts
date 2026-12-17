import { useMemo } from 'react';
import { useProject } from '../store/projectStore.ts';
import { evaluate, type Evaluation } from './rulesEngine.ts';

/** Live rule-engine result for the current project (recomputed only when inputs change). */
export function useEvaluation(): Evaluation {
  const config = useProject((s) => s.config);
  const acceptances = useProject((s) => s.riskAcceptances);
  return useMemo(() => evaluate(config, acceptances), [config, acceptances]);
}
