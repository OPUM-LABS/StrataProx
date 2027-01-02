// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

type ZonedLocale = Intl.Locale & { getTimeZones?: () => string[] | undefined };

const known = new Map<string, string[]>();

/** The countries a time zone belongs to, like `ch`; empty when the browser cannot tell. */
export function countriesOf(zone: string): string[] {
  const before = known.get(zone);
  if (before) return before;
  const out: string[] = [];
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of letters)
    for (const b of letters) {
      const zones = (new Intl.Locale(`und-${a}${b}`) as ZonedLocale).getTimeZones?.();
      if (zones?.includes(zone)) out.push(`${a}${b}`.toLowerCase());
    }
  known.set(zone, out);
  return out;
}
