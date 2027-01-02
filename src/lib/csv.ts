// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** One CSV line, quoted where needed (RFC 4180). */
export const csvLine = (cells: readonly (string | number)[]): string =>
  cells
    .map((c) => {
      // A spreadsheet would run a text that begins like a formula.
      const s =
        typeof c === 'string' && /^[=+\-@\t\r]/.test(c) && !/^\+\d[\d ()/.-]*$/.test(c)
          ? `'${c}`
          : String(c);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(',');

/** A CSV file: header and rows, CRLF line ends, ending with a line break. */
export const csvFile = (header: readonly string[], rows: (string | number)[][]): string =>
  `${[header, ...rows].map(csvLine).join('\r\n')}\r\n`;
