// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** Which files of a shared graphics card a new container gets, and who may use them in it. */
export function DeviceAccess({
  guest,
  onChange,
}: {
  guest: Guest;
  onChange: (patch: Partial<Guest>) => void;
}) {
  const t = useT().guests.builder.share;
  return (
    <>
      <Segmented
        label={t.access}
        value={guest.deviceAccess ?? 'group'}
        options={[
          { value: 'group', label: t.group },
          { value: 'all', label: t.all },
        ]}
        onChange={(v) => onChange({ deviceAccess: v === 'all' ? 'all' : undefined })}
      />
      <p className="-mt-2 text-xs text-slate-600 dark:text-slate-400">
        <InlineCode text={guest.deviceAccess === 'all' ? t.allText : t.groupText} />
      </p>
      <Toggle
        label={t.card}
        description={<InlineCode text={t.cardHint} />}
        checked={guest.deviceCard === true}
        onChange={(on) => onChange({ deviceCard: on ? true : undefined })}
      />
    </>
  );
}
