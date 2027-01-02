// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { chosenSystem, isNewest, SYSTEMS, templateChoices } from '../../engine/containerSystems.ts';
import { guestOs, monthOf } from '../../engine/guestOs.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { CONTAINER_SYSTEMS, type Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** What a new container is made of: a system Proxmox VE offers, or a template on the servers. */
export function SystemPicker({
  guest,
  onChange,
}: {
  guest: Guest;
  onChange: (patch: Partial<Guest>) => void;
}) {
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const t = useT().guests.builder.system;
  const own = templateChoices(servers) ?? [];
  const { id: system, volume } = chosenSystem(guest);
  const { until } = guestOs(guest, null, servers);
  const file = own.find((x) => x.value === volume);
  const hint = [
    system ? t.download : file ? t.there(file.nodes.join(', ')) : t.gone,
    until && t.until(monthOf(until, locale)),
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Field label={t.title} hint={hint}>
      {(id, describedBy) => (
        <select
          id={id}
          aria-describedby={describedBy}
          value={volume ?? system ?? ''}
          onChange={(e) => onChange({ system: e.target.value })}
          className={inputClass}
        >
          <optgroup label={t.offered}>
            {CONTAINER_SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {isNewest(s) ? t.newest(SYSTEMS[s].label) : SYSTEMS[s].label}
              </option>
            ))}
          </optgroup>
          {(own.length > 0 || volume) && (
            <optgroup label={t.own}>
              {volume && !file && <option value={volume}>{volume}</option>}
              {own.map((x) => {
                const [storage = '', name = ''] = x.value.split(':vztmpl/');
                return (
                  <option key={x.value} value={x.value}>
                    {t.file(name, storage)}
                  </option>
                );
              })}
            </optgroup>
          )}
        </select>
      )}
    </Field>
  );
}
