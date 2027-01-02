// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** A record by server number without one of them; undefined when nothing is left. */
export function without<T>(
  record: Record<string, T> | undefined,
  node: number,
): Record<string, T> | undefined {
  const left = Object.entries(record ?? {}).filter(([key]) => key !== String(node));
  return left.length ? Object.fromEntries(left) : undefined;
}
