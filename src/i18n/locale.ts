// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { countriesOf } from '../lib/zoneCountries.ts';
import { MESSAGES, type Messages } from './messages.ts';
import { LOCALES, type Locale } from './types.ts';

export const LOCALE_KEY = `${STORAGE_PREFIX}:locale`;

/** The first of the browser's languages (most wanted first) the app has; else English. */
export function preferredLocale(languages: readonly string[]): Locale {
  for (const l of languages) {
    const base = l.toLowerCase().split('-')[0];
    const match = LOCALES.find((x) => x === base);
    if (match) return match;
  }
  return 'en';
}

/** `?lang=de`: chosen on the login page. Taken over once, and out of the address again. */
function takeAsked(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const asked = url.searchParams.get('lang');
  if (!asked) return;
  if ((LOCALES as readonly string[]).includes(asked)) localStorage.setItem(LOCALE_KEY, asked);
  url.searchParams.delete('lang');
  window.history.replaceState(window.history.state, '', url);
}

function initialLocale(): Locale {
  try {
    takeAsked();
    const saved = localStorage.getItem(LOCALE_KEY);
    if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale;
  } catch {
    // Storage unavailable: fall through to the browser language.
  }
  const langs = typeof navigator === 'undefined' ? [] : navigator.languages;
  return preferredLocale(langs);
}

// A tiny external store, so every component re-renders when the language changes.
let current: Locale = initialLocale();
const listeners = new Set<() => void>();

export function setLocale(locale: Locale) {
  current = locale;
  try {
    localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    // Not remembered in private mode — still switches for this session.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The language now, outside of React. */
export const currentLocale = (): Locale => current;

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, currentLocale, currentLocale);
}

/**
 * How dates and times are written: in the app's language, as usual in the country of the time
 * zone, always with 24 hours like Proxmox and its logs. The browser's language alone says too
 * little: many run an American one elsewhere and would read 3/4 as the 3rd of April.
 */
export function dateLocale(
  locale: Locale,
  languages: readonly string[],
  /** Of the time zone; empty = not known, then the browser's languages decide. */
  countries: readonly string[] = [],
): string {
  const with24 = (tag: string) => {
    try {
      const full = new Intl.Locale(tag, { hourCycle: 'h23' }).toString();
      return Intl.DateTimeFormat.supportedLocalesOf(full).length > 0 ? full : null;
    } catch {
      return null;
    }
  };
  const regionOf = (tag: string) => /^[a-z]{2,3}-([a-z]{2})\b/i.exec(tag)?.[1]?.toLowerCase();
  const here = (tag: string) => countries.length === 0 || countries.includes(regionOf(tag) ?? '');
  for (const l of languages) {
    const own = l.toLowerCase().split('-')[0] === locale && here(l) && with24(l);
    if (own) return own;
  }
  const region = languages.filter(here).map(regionOf).find(Boolean) ?? countries[0];
  return (region && with24(`${locale}-${region}`)) || `${locale}-u-hc-h23`;
}

/** For dates and times shown in the app: the language as `dateLocale` says. */
export function useDateLocale(): string {
  const locale = useLocale();
  if (typeof navigator === 'undefined') return dateLocale(locale, []);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return dateLocale(locale, navigator.languages, countriesOf(zone));
}

/** The messages of the active language: `const t = useT(); t.wizard.title`. */
export function useT(): Messages {
  return MESSAGES[useLocale()];
}

/** Keeps `<html lang>` in sync, so screen readers and hyphenation use the right language. */
export function useDocumentLang() {
  const locale = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
}
