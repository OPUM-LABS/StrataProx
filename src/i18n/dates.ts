// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from './types.ts';

/**
 * How dates and times stand in texts and documents that are the same for every reader: the day
 * first and 24 hours, as Proxmox writes them. The pages use `useDateLocale`.
 */
export const TEXT_DATES: Record<Locale, string> = {
  en: 'en-GB-u-hc-h23',
  de: 'de-CH-u-hc-h23',
};
