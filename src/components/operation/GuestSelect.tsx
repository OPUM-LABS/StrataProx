// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { inputClass } from '../ui/Field.tsx';
import { useLiveGuests } from './useLiveGuests.ts';

/** One of the guests that are on the servers. */
export function GuestSelect({
  label,
  empty,
  value,
  onChange,
  gone = [],
}: {
  label: string;
  /** What stands there while none is chosen. */
  empty: string;
  value: number | null;
  onChange: (id: number | null) => void;
  /** Those that are only in a backup any more. */
  gone?: readonly number[];
}) {
  const list = useLiveGuests();
  const t = useT().trouble.back;
  return (
    <label className="flex w-fit max-w-full flex-col gap-1 text-sm font-medium">
      {label}
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className={`${inputClass} w-auto! font-normal`}
      >
        <option value="">{empty}</option>
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name ? `${g.name} (${g.id})` : g.id} · {g.node}
          </option>
        ))}
        {gone.map((id) => (
          <option key={id} value={id}>
            {t.goneGuest(id)}
          </option>
        ))}
      </select>
    </label>
  );
}
