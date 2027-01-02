// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
