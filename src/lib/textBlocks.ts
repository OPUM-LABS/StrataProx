// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The texts of the steps are strings, so that a translator has nothing but text. A line that begins
 * with `- ` is a point of a list, one with `1. ` a step of one; other lines are paragraphs. The
 * pages, Markdown, Word and PDF all make their lists from this. Pure.
 */
export type TextBlock =
  { kind: 'text'; text: string } | { kind: 'list'; ordered: boolean; items: string[] };

const POINT = /^\s*(?:(-)|\d{1,2}\.)\s+(.+)$/;

export function textBlocks(text: string): TextBlock[] {
  const out: TextBlock[] = [];
  let gap = true;
  for (const line of text.split('\n')) {
    const point = POINT.exec(line);
    const last = out.at(-1);
    if (point) {
      const ordered = !point[1];
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(point[2]!);
      else out.push({ kind: 'list', ordered, items: [point[2]!] });
    } else if (!line.trim()) {
      gap = true;
      continue;
    } else if (last?.kind === 'text' && !gap) last.text += `\n${line}`;
    else out.push({ kind: 'text', text: line });
    gap = false;
  }
  return out;
}

/** The same as Markdown, with room around each list. */
export const asMarkdown = (text: string): string[] =>
  textBlocks(text).map((b) =>
    b.kind === 'text'
      ? b.text
      : b.items.map((x, i) => `${b.ordered ? `${i + 1}.` : '-'} ${x}`).join('\n'),
  );
