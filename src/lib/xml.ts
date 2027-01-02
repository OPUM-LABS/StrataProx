// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What the parts of an Office file (Word, Excel) have in common. */

export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Text for XML; characters XML 1.0 does not allow (typed or pasted in) are dropped. */
export const escapeXml = (s: string): string =>
  s
    .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
