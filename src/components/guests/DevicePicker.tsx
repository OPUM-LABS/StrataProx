// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { chosenDevice, deviceChoices } from '../../engine/deviceChoice.ts';
import { useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** Which card or USB device of the servers the guest gets. */
export function DevicePicker({
  guest,
  onChange,
}: {
  guest: Guest;
  onChange: (deviceId: string | undefined) => void;
}) {
  const servers = useProject((s) => s.servers);
  const t = useT().guests.builder.which;
  const container = guest.kind === 'container';
  // The commands for NVIDIA cards in containers name no card.
  if (guest.device === 'none' || guest.device === 'nvidia') return null;
  const choices = deviceChoices(guest.device, container, servers);
  if (!choices || (choices.length === 0 && !guest.deviceId))
    return (
      <p className="text-xs text-slate-600 dark:text-slate-400">{choices ? t.none : t.unread}</p>
    );
  const value = chosenDevice(guest, container, servers)?.value ?? guest.deviceId ?? '';
  return (
    <Field label={t.title} hint={container ? t.hintContainer : t.hint}>
      {(id, describedBy) => (
        <select
          id={id}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => onChange(e.target.value || undefined)}
          className={inputClass}
        >
          <option value="">{t.byHand}</option>
          {value && !choices.some((c) => c.value === value) && (
            <option value={value}>{value}</option>
          )}
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.name} {c.mapping ? `(${t.mapping})` : `[${c.value}]`} ·{' '}
              {t.nodes(c.nodes.join(', '))}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
