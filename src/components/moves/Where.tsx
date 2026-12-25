import { useT } from '../../i18n/index.ts';
import { useServerViews } from '../operation/useServerViews.ts';
import { Fold } from '../ui/Fold.tsx';

/** Where commands for Proxmox VE are typed: nobody new to it knows. */
export function Where() {
  const h = useT().moves.how;
  const first = useServerViews().find((s) => s.address)?.address ?? '';
  return (
    <Fold title={h.where}>
      <p className="max-w-3xl text-sm">{h.whereText(first)}</p>
    </Fold>
  );
}
