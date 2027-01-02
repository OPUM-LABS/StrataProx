// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dateLocale } from '../src/i18n/locale.ts';
import { parseClock } from '../src/lib/clock.ts';
import { countriesOf } from '../src/lib/zoneCountries.ts';

/** The app as it starts at `address`, with what this browser keeps. */
async function startAt(address: string, kept: Record<string, string> = {}) {
  vi.resetModules();
  const store = new Map(Object.entries(kept));
  const shown = { url: address };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal('window', {
    location: { href: address },
    history: {
      state: null,
      replaceState: (_: unknown, __: string, u: URL) => (shown.url = u.href),
    },
  });
  vi.stubGlobal('navigator', { languages: ['en-GB'] });
  const { currentLocale, LOCALE_KEY } = await import('../src/i18n/locale.ts');
  return { locale: currentLocale(), kept: store.get(LOCALE_KEY), url: shown.url };
}
afterEach(() => vi.unstubAllGlobals());

const KEY = 'strataprox:locale';
const APP = 'https://192.0.2.5:8443/';

describe('the language the app starts in', () => {
  it('is the one chosen on the login page, which then stands no longer in the address', async () => {
    expect(await startAt(`${APP}?lang=de#/design/network`)).toEqual({
      ...{ locale: 'de', kept: 'de', url: `${APP}#/design/network` },
    });
    expect(await startAt(`${APP}?lang=en`, { [KEY]: 'de' })).toMatchObject({ locale: 'en' });
  });

  it('is otherwise the one kept here, then that of the browser', async () => {
    expect(await startAt(APP, { [KEY]: 'de' })).toMatchObject({ locale: 'de', url: APP });
    expect(await startAt(APP)).toEqual({ locale: 'en', kept: undefined, url: APP });
    expect(await startAt(`${APP}?lang=xx`)).toMatchObject({ locale: 'en', kept: undefined });
  });
});

describe('how dates and times are written', () => {
  const at = new Date(2026, 2, 4, 14, 5);
  const midnight = new Date(2026, 2, 4, 0, 5);
  const day = (tag: string) => at.toLocaleDateString(tag);
  const time = (d: Date, tag: string) => d.toLocaleTimeString(tag, { timeStyle: 'short' });

  it('is with 24 hours in every browser', () => {
    for (const languages of [['en-US'], ['en-US', 'de-CH'], ['en-AU'], ['de-AT'], []])
      for (const locale of ['en', 'de'] as const)
        for (const countries of [[], ['us'], ['ch']]) {
          const tag = dateLocale(locale, languages, countries);
          expect(time(at, tag), tag).toBe('14:05');
          expect(time(midnight, tag), tag).toBe('00:05');
        }
  });

  it('follows the country of the time zone, not an American browser elsewhere', () => {
    expect(day(dateLocale('en', ['en-US', 'de-CH', 'fr-CH'], ['ch']))).toBe('04.03.2026');
    expect(day(dateLocale('en', ['en-US'], ['ch']))).toBe('04.03.2026');
    expect(day(dateLocale('en', ['en-US'], ['us']))).toBe('3/4/2026');
    expect(dateLocale('de', ['en-US', 'de-CH'], ['ch'])).toBe('de-CH-u-hc-h23');
  });

  it('follows the languages of the browser when the country is not known', () => {
    expect(dateLocale('en', ['en-GB'])).toBe('en-GB-u-hc-h23');
    expect(dateLocale('en', ['de-CH'])).toBe('en-CH-u-hc-h23');
    expect(dateLocale('en', ['not a language'])).toBe('en-u-hc-h23');
  });

  it('knows the country of a time zone', () => {
    expect(countriesOf('Europe/Zurich')).toContain('ch');
    expect(countriesOf('UTC')).toEqual([]);
  });
});

describe('a time of day somebody types', () => {
  it('may be short', () => {
    for (const [typed, is] of Object.entries({
      ...{ '02:30': '02:30', '2:30': '02:30', '2.30': '02:30', '0230': '02:30', '230': '02:30' },
      ...{ '2': '02:00', '23': '23:00', ' 14:30 ': '14:30', '130': '01:30', '00:00': '00:00' },
    }))
      expect(parseClock(typed), typed).toBe(is);
  });
  it('is refused when there is none', () => {
    for (const typed of ['', '24:00', '12:60', '2 PM', '2:3', 'night'])
      expect(parseClock(typed), typed).toBeNull();
  });
});

describe('the pages', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => [f, readFileSync(`src/${f}`, 'utf8')] as const);

  it('write no time as the browser or a bare language would, with AM and PM', () => {
    const bare =
      /toLocale(Date|Time)String\((\)|\{|locale\b|'en)|DateTimeFormat\((locale|undefined)\b|Date\([^()]*\)\.toLocaleString\((\)|\{|locale\b)|type="(time|datetime-local)"/;
    const allowed = ['lib/days.ts', 'engine/guestOs.ts'];
    expect(files.filter(([f, s]) => bare.test(s) && !allowed.includes(f)).map(([f]) => f)).toEqual(
      [],
    );
  });

  it('take today from the clock on the wall, not from UTC', () => {
    expect(
      files.filter(([, s]) => /(new Date\(\)|now)\.toISOString\(\)\.slice\(0, 10\)/.test(s)),
    ).toEqual([]);
  });
});
