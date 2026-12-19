import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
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

function initialLocale(): Locale {
  try {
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

/** A fixed locale for a subtree (the print document is always English). */
export const LocaleOverride = createContext<Locale | null>(null);

export function useLocale(): Locale {
  const global = useSyncExternalStore(subscribe, () => current);
  return useContext(LocaleOverride) ?? global;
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
