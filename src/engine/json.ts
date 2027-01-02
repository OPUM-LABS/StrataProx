// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What the collect script says is read defensively: each part may be missing or of another kind. */
export type Json = unknown;
export const obj = (v: Json): Record<string, Json> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {};
export const arr = (v: Json): Json[] => (Array.isArray(v) ? v : []);
export const str = (v: Json): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
export const num = (v: Json): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
