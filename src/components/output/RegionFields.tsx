// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import {
  INSTALL_COUNTRIES,
  INSTALL_ZONES,
  regionProblems,
  withCountry,
  zonesOf,
} from '../../engine/installRegions.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** Country and time zone from the installer's own lists: it stops at any other value. */
export function RegionFields() {
  const s = useT().output.install;
  const locale = useLocale();
  const { country, timezone } = useProject((st) => st.config.install);
  const update = useProject((st) => st.updateInstall);
  const wrong = regionProblems({ country, timezone });

  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return INSTALL_COUNTRIES.map((code) => ({
      code,
      name: names.of(code.toUpperCase()) ?? code,
    })).sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [locale]);
  const own = zonesOf(country);
  const others = INSTALL_ZONES.filter((z) => z !== 'UTC' && !own.includes(z));
  const option = (z: string) => (
    <option key={z} value={z}>
      {z}
    </option>
  );
  const look = (field: 'country' | 'timezone') =>
    `${inputClass} ${wrong.includes(field) ? 'border-red-500! dark:border-red-500!' : ''}`;
  const unknown = (id: string) => (
    <p id={`${id}-error`} className="text-xs text-red-700 dark:text-red-400">
      {s.regionUnknown}
    </p>
  );
  const described = (id: string, hint: string | undefined, bad: boolean) =>
    [hint, bad ? `${id}-error` : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <>
      <Field label={s.country} hint={s.countryHint} field="install.country">
        {(id, hint) => {
          const bad = wrong.includes('country');
          return (
            <>
              <select
                id={id}
                aria-describedby={described(id, hint, bad)}
                aria-invalid={bad || undefined}
                className={look('country')}
                value={country}
                onChange={(e) => update(withCountry(e.target.value, timezone))}
              >
                {bad && <option value={country}>{country}</option>}
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              {bad && unknown(id)}
            </>
          );
        }}
      </Field>
      <Field label={s.timezone} hint={s.timezoneHint} field="install.timezone">
        {(id, hint) => {
          const bad = wrong.includes('timezone');
          return (
            <>
              <select
                id={id}
                aria-describedby={described(id, hint, bad)}
                aria-invalid={bad || undefined}
                className={look('timezone')}
                value={timezone}
                onChange={(e) => update({ timezone: e.target.value })}
              >
                {bad && option(timezone)}
                {own.map(option)}
                {option('UTC')}
                <optgroup label={s.otherZones}>{others.map(option)}</optgroup>
              </select>
              {bad && unknown(id)}
            </>
          );
        }}
      </Field>
    </>
  );
}
