// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What a field for a time of day takes, for its `pattern`: 02:30, 2:30, 2.30, 0230 or 2. */
export const CLOCK = '\\s*([01]?\\d|2[0-3])(?:[:.]?([0-5]\\d))?\\s*';

/** `HH:MM` of what somebody typed; null = no time of day. */
export function parseClock(text: string): string | null {
  const m = new RegExp(`^${CLOCK}$`).exec(text);
  return m && `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`;
}
