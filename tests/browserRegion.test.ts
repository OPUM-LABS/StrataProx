// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { guessRegion } from '../src/lib/browserRegion.ts';

describe('region from the browser', () => {
  it.each([
    ['Europe/Zurich', ['de-CH'], 'de-ch', 'ch'],
    // An English browser in Switzerland: the time zone decides.
    ['Europe/Zurich', ['en-US', 'en'], 'de-ch', 'ch'],
    ['Europe/Zurich', ['en-US', 'fr-CH'], 'fr-ch', 'ch'],
    ['Europe/Berlin', ['de-DE'], 'de', 'de'],
    ['Europe/Vienna', ['de'], 'de', 'at'],
    ['Europe/London', ['en-GB'], 'en-gb', 'gb'],
    ['America/New_York', ['en-US'], 'en-us', 'us'],
    ['America/Toronto', ['fr-CA'], 'fr-ca', 'ca'],
    ['America/Toronto', ['en-CA'], 'en-us', 'ca'],
    ['Europe/Amsterdam', ['nl-NL'], 'en-us', 'nl'],
    ['Asia/Tokyo', ['ja'], 'jp', 'jp'],
  ])('%s with %j', (zone, languages, keyboard, country) => {
    expect(guessRegion(zone, languages)).toEqual({ keyboard, country, timezone: zone });
  });

  it('uses the new name of a renamed time zone', () => {
    expect(guessRegion('Asia/Calcutta', ['en-IN'])).toMatchObject({
      timezone: 'Asia/Kolkata',
      country: 'in',
    });
  });

  it('falls back to the language without a country for the time zone', () => {
    expect(guessRegion('UTC', ['de-CH'])).toEqual({
      keyboard: 'de-ch',
      country: 'ch',
      timezone: 'UTC',
    });
    expect(guessRegion('UTC', ['en'])).toMatchObject({ country: 'us', keyboard: 'en-us' });
  });

  it('suggests nothing without a time zone', () => {
    expect(guessRegion(undefined, ['de-CH'])).toBeNull();
  });
});
