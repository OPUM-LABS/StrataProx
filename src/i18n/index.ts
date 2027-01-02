// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

export { LOCALES, LOCALE_LABEL, type Locale, type Translation } from './types.ts';
export { MESSAGES, en, type Messages } from './messages.ts';
export {
  currentLocale,
  dateLocale,
  setLocale,
  useDateLocale,
  useDocumentLang,
  useLocale,
  useT,
} from './locale.ts';
