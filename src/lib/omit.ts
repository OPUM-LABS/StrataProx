// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The same without these: a missing key is not the same as one that is `undefined`. */
export function omit<T extends object, K extends keyof T>(from: T, ...keys: K[]): Omit<T, K> {
  const next = { ...from };
  for (const k of keys) Reflect.deleteProperty(next, k);
  return next;
}
