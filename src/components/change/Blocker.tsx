// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { blockerText, type ChangeBlocker } from '../../engine/changePlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';

/** Why a change cannot work, and the ways out. */
export function Blocker({ blocker }: { blocker: ChangeBlocker }) {
  const b = useT().engine.change.blocked;
  const { text, ways } = blockerText(blocker, useLocale());
  return (
    <>
      <p>{text}</p>
      <p className="mt-2 font-medium">{b.wayOut}</p>
      <ul className="mt-1 list-disc pl-5">
        {ways.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </>
  );
}
