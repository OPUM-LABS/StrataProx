import { useState, type ReactNode } from 'react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useProject } from '../../store/projectStore.ts';
import { RiskDialog } from './RiskDialog.tsx';

/** Accepting a warning, and taking that back: what a card needs, and the dialog for the page. */
export function useRisks(): {
  card: { onAccept: (finding: Finding) => void; onRevoke: (ruleId: string) => void };
  dialog: ReactNode;
} {
  const accept = useProject((s) => s.acceptRisk);
  const revoke = useProject((s) => s.revokeRisk);
  const [accepting, setAccepting] = useState<Finding | null>(null);
  return {
    card: { onAccept: setAccepting, onRevoke: revoke },
    dialog: (
      <RiskDialog
        finding={accepting}
        onClose={() => setAccepting(null)}
        onConfirm={(f, decision) => {
          accept(f.ruleId, { ...decision, fingerprint: f.fingerprint });
          setAccepting(null);
        }}
      />
    ),
  };
}
