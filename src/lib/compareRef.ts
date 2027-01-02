// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** A side of the comparison in the address: a project, or one of its older versions. */
export interface CompareRef {
  id: string;
  /** Kept by the self-hosted service; missing = as it is now. */
  revision?: number;
}

export const refText = ({ id, revision }: CompareRef): string =>
  revision === undefined ? id : `${id}~${revision}`;

export function parseRef(text: string | undefined): CompareRef | null {
  const m = /^([0-9A-Za-z-]{1,64})(?:~([1-9]\d{0,8}))?$/.exec(text ?? '');
  if (!m) return null;
  return m[2] ? { id: m[1]!, revision: Number(m[2]) } : { id: m[1]! };
}
