// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Block } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import { Commands } from '../ui/Commands.tsx';

/** Commands, each under the server they run on. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  const t = useT().guided;
  return blocks.map((b) => (
    <div key={b.on} className="flex flex-col gap-1">
      <p className="text-sm font-medium">{b.on ? t.on(b.on) : t.onAny}</p>
      <Commands text={b.commands} className="" />
    </div>
  ));
}
