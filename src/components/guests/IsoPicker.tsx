// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { driversOf, isDrivers, isoChoices } from '../../engine/guestImages.ts';
import { useT } from '../../i18n/index.ts';
import { ISO_VOLUME, type Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';

/** The ISO a VM is installed from and, for Windows, the one with its drivers. */
export function IsoPicker({
  guest,
  onChange,
}: {
  guest: Guest;
  onChange: (patch: Partial<Guest>) => void;
}) {
  const servers = useProject((s) => s.servers);
  const t = useT().guests.create.iso;
  const choices = isoChoices(servers);
  if (!choices && !guest.iso)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">{Object.keys(servers).length > 0 ? t.unread : t.noServers}</p>
        {Object.keys(servers).length > 0 && (
          <>
            <TypedIso label={t.byHand} hint={t.byHandHint} onIso={(iso) => onChange({ iso })} />
            {guest.kind === 'windows' && !guest.driverIso && (
              <TypedIso
                label={t.drivers}
                hint={t.driversByHand}
                onIso={(driverIso) => onChange({ driverIso })}
              />
            )}{' '}
            {/* prettier-ignore */}
          </>
        )}
      </div>
    );
  const pick = (
    label: string,
    hint: string,
    value: string | undefined,
    drivers: boolean,
    choose: (value: string | undefined) => void,
  ) => {
    const list = (choices ?? []).filter((c) => isDrivers(c.value) === drivers);
    return (
      <Field label={label} hint={hint}>
        {(id, describedBy) => (
          <select
            id={id}
            aria-describedby={describedBy}
            value={value ?? ''}
            onChange={(e) => choose(e.target.value || undefined)}
            className={inputClass}
          >
            <option value="">{t.none}</option>
            {value && !list.some((c) => c.value === value) && (
              <option value={value}>{value}</option>
            )}
            {list.map((c) => {
              const [storage, file] = c.value.split(':iso/');
              return (
                <option key={c.value} value={c.value}>
                  {file} ({storage}, {t.on(c.nodes.join(', '))})
                </option>
              );
            })}
          </select>
        )}
      </Field>
    );
  };
  const noDrivers = guest.kind === 'windows' && !driversOf(guest, servers) && !(choices ?? []).some((c) => isDrivers(c.value)); // prettier-ignore
  return (
    <PanelRow bare cols={2}>
      {pick(t.title, t.hint, guest.iso, false, (iso) => onChange({ iso }))}
      {noDrivers && (
        <TypedIso
          label={t.drivers}
          hint={t.driversByHand}
          onIso={(driverIso) => onChange({ driverIso })}
        />
      )}
      {guest.kind === 'windows' &&
        !noDrivers &&
        pick(t.drivers, t.driversHint, driversOf(guest, servers), true, (driverIso) =>
          onChange({ driverIso }),
        )}
    </PanelRow>
  );
}

/** Where the file is, for whoever has put it there and does not want to wait for a read. */
function TypedIso({
  label,
  hint,
  onIso,
}: {
  label: string;
  hint: string;
  onIso: (iso: string) => void;
}) {
  const [text, setText] = useState('');
  const good = ISO_VOLUME.test(text.trim());
  return (
    <Field label={label} hint={hint} className="max-w-xl">
      {(id, describedBy) => (
        <input
          id={id}
          aria-describedby={describedBy}
          value={text}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => good && onIso(text.trim())}
          className={`${inputClass} font-mono`}
        />
      )}
    </Field>
  );
}
