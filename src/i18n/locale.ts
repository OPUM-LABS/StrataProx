import { useEffect, useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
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
  return useSyncExternalStore(subscribe, () => current);
}

/**
 * How dates and times are written: in the app's language, as the browser writes them. A
 * browser language of the same language wins (en-GB, de-CH); else the app's language with the
 * browser's region (English in a Swiss browser: en-CH, so day first and 24 hours).
 */
export function dateLocale(locale: Locale, languages: readonly string[]): string {
  const valid = (tag: string) => {
    try {
      return Intl.DateTimeFormat.supportedLocalesOf(tag).length > 0;
    } catch {
      return false;
    }
  };
  const same = languages.find((l) => l.toLowerCase().split('-')[0] === locale && valid(l));
  if (same) return same;
  const region = languages
    .map((l) => /^[a-z]{2,3}-([a-z]{2})\b/i.exec(l)?.[1])
    .find((r) => r !== undefined);
  return region && valid(`${locale}-${region.toUpperCase()}`)
    ? `${locale}-${region.toUpperCase()}`
    : locale;
}

/** For dates and times shown in the app: the language as `dateLocale` says. */
export function useDateLocale(): string {
  const locale = useLocale();
  return dateLocale(locale, typeof navigator === 'undefined' ? [] : navigator.languages);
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
