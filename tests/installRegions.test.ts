// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  countryOf,
  INSTALL_COUNTRIES,
  INSTALL_ZONES,
  installerZone,
  regionProblems,
  withCountry,
  zonesOf,
} from '../src/engine/installRegions.ts';
import { guessRegion } from '../src/lib/browserRegion.ts';
import { DEFAULT_INSTALL, InstallSchema } from '../src/model/schema.ts';

describe('countries and time zones of the installer', () => {
  it('has every country of ISO 3166 and only values a project can keep', () => {
    expect(INSTALL_COUNTRIES).toHaveLength(249);
    expect(new Set(INSTALL_ZONES).size).toBe(INSTALL_ZONES.length);
    for (const country of INSTALL_COUNTRIES)
      expect(InstallSchema.shape.country.safeParse(country).success, country).toBe(true);
    for (const zone of INSTALL_ZONES)
      expect(InstallSchema.shape.timezone.safeParse(zone).success, zone).toBe(true);
  });

  it('has a name for every country in both languages', () => {
    for (const locale of ['en', 'de']) {
      const names = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
      for (const c of INSTALL_COUNTRIES) expect(names.of(c.toUpperCase()), c).toBeTruthy();
    }
  });

  it('knows the installer’s name of every time zone a browser can report', () => {
    for (const zone of Intl.supportedValuesOf('timeZone'))
      expect(installerZone(zone), zone).not.toBeNull();
    expect(installerZone('Etc/UTC')).toBe('UTC');
    expect(installerZone('Europe/Kiev')).toBe('Europe/Kyiv');
    expect(installerZone('Europe/Zurrich')).toBeNull();
    expect(installerZone(undefined)).toBeNull();
  });

  it('lists the usual time zone of a country first', () => {
    expect(zonesOf('ch')).toEqual(['Europe/Zurich']);
    expect(zonesOf('de')[0]).toBe('Europe/Berlin');
    expect(zonesOf('us')[0]).toBe('America/New_York');
    expect(zonesOf('xx')).toEqual([]);
    expect(countryOf('Europe/Zurich')).toBe('ch');
    expect(countryOf('UTC')).toBeUndefined();
  });

  it('takes the time zone along with another country', () => {
    expect(withCountry('ch', 'UTC')).toEqual({ country: 'ch', timezone: 'Europe/Zurich' });
    // One that is there, too, stays; a country without any changes nothing.
    expect(withCountry('us', 'America/Denver').timezone).toBe('America/Denver');
    expect(withCountry('bv', 'Europe/Oslo').timezone).toBe('Europe/Oslo');
  });

  it('finds values typed by hand that the installer would stop at', () => {
    expect(regionProblems(DEFAULT_INSTALL)).toEqual([]);
    expect(regionProblems({ country: 'uk', timezone: 'Europe/Zurrich' })).toEqual([
      'country',
      'timezone',
    ]);
  });

  it('never suggests something else from the browser', () => {
    // Zones with several countries, an old name, none; Kosovo is no country of the installer.
    for (const zone of ['Europe/Belgrade', 'Europe/Berlin', 'Asia/Saigon', 'UTC']) {
      const region = guessRegion(zone, ['en-XK']);
      expect(region && regionProblems(region), zone).toEqual([]);
    }
  });
});
