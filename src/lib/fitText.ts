// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Truncate text to roughly fit a width (SVG text does not wrap). */
export function fit(text: string, width: number, charW: number): string {
  const max = Math.max(4, Math.floor(width / charW));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * The same for a list: whole items, and how many more there are (`Mgmt +1`), rather than a word
 * that is cut. `sep` stands between them.
 */
export function fitList(text: string, width: number, charW: number, sep = ', '): string {
  const max = Math.max(4, Math.floor(width / charW));
  const items = text.split(sep);
  if (text.length <= max || items.length < 2) return fit(text, width, charW);
  for (let n = items.length - 1; n > 0; n--) {
    const short = `${items.slice(0, n).join(sep)} +${items.length - n}`;
    if (short.length <= max) return short;
  }
  return fit(text, width, charW);
}
