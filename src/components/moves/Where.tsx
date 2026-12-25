import { useT } from '../../i18n/index.ts';
import { useServerViews } from '../operation/useServerViews.ts';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';

/** Where commands for Proxmox VE are typed: nobody new to it knows. */
export function Where() {
  const h = useT().moves.how;
  const first = useServerViews().find((s) => s.address)?.address ?? '';
  return (
    <Fold title={h.where}>
      <StepText text={h.whereText(first)} className="text-sm" />
    </Fold>
  );
}
