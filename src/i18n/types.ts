// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Typed translations. English catalogs (src/i18n/en) define the keys; each value is either
 * a string or a function returning a string (for texts with numbers, names or plurals).
 * Other languages must provide every key with the same function signatures, so a missing
 * or misspelled translation is a compile error.
 */
export type Locale = 'en' | 'de';
export const LOCALES: readonly Locale[] = ['en', 'de'];
export const LOCALE_LABEL: Record<Locale, string> = { en: 'English', de: 'Deutsch' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any parameter list is allowed
type MessageFn = (...args: any[]) => string;

/** Same shape as the English catalog `T`: strings stay strings, functions keep their signature. */
export type Translation<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends MessageFn
      ? T[K]
      : T[K] extends readonly string[]
        ? readonly string[]
        : Translation<T[K]>;
};
