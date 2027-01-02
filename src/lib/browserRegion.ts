// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { countryOf, INSTALL_COUNTRIES, installerZone } from '../engine/installRegions.ts';
import { INSTALL_KEYBOARDS, type InstallConfig } from '../model/schema.ts';
import { countriesOf } from './zoneCountries.ts';

/**
 * Keyboard, country and time zone for the installer, guessed from what the browser tells
 * every page: its time zone and languages. Read locally, nothing is asked or sent. The time
 * zone names the country better than the language does: many run an English browser elsewhere.
 * Browsers do not name the keyboard layout, so it follows from the country and the languages.
 */

export type Region = Pick<InstallConfig, 'keyboard' | 'country' | 'timezone'>;
type Keyboard = InstallConfig['keyboard'];

/** Countries whose layout is not named like the country. */
const KEYBOARD_OF: Record<string, Keyboard> = {
  at: 'de',
  be: 'fr-be',
  br: 'pt-br',
  ch: 'de-ch',
  gb: 'en-gb',
  ie: 'en-gb',
  li: 'de-ch',
  lu: 'fr-ch',
  // The Netherlands mostly use US keyboards.
  nl: 'en-us',
};

const languageOf = (tag: string) => tag.split('-')[0]!.toLowerCase();
const regionOf = (tag: string) => /-([A-Za-z]{2})(?:-|$)/.exec(tag)?.[1]?.toLowerCase();

function keyboardOf(country: string, languages: readonly string[]): Keyboard {
  // Two layouts in one country: the first of its languages the browser lists decides.
  const spoken = languages.map(languageOf);
  if (country === 'ch' && spoken.find((l) => l === 'de' || l === 'fr') === 'fr') return 'fr-ch';
  if (country === 'ca' && spoken[0] === 'fr') return 'fr-ca';
  const own = KEYBOARD_OF[country] ?? country;
  return INSTALL_KEYBOARDS.find((k) => k === own) ?? 'en-us';
}

export function guessRegion(zone: string | undefined, languages: readonly string[]): Region | null {
  const timezone = installerZone(zone);
  if (!timezone) return null;
  const known = (c: string | undefined) => c !== undefined && INSTALL_COUNTRIES.includes(c);
  const spoken = languages.map(regionOf).filter((r) => r !== undefined && known(r)) as string[];
  const countries = timezone === 'UTC' ? [] : countriesOf(zone!);
  const country =
    spoken.find((r) => countries.includes(r)) ?? countryOf(timezone) ?? spoken[0] ?? 'us';
  return { keyboard: keyboardOf(country, languages), country, timezone };
}

/** The guess for this browser; null when it does not name a time zone. */
export function browserRegion(): Region | null {
  try {
    return guessRegion(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.languages);
  } catch {
    return null;
  }
}
