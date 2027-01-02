// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/index.ts';

/**
 * The commands of a plan step, taken apart for reading (PLAN.md v2.0, usability): a block per
 * place they run on, and the explanations beside the code instead of in it. The steps keep
 * writing them as one shell text, which the exports and the downloads use as it is.
 */

export interface CommandLine {
  /** One command; several lines when it continues with `\`, or for a here-document. */
  code: string;
  /** What its comment said, without the `#`. */
  note?: string;
}

export type CommandPart =
  { kind: 'note'; text: string } | { kind: 'code'; place?: string; lines: CommandLine[] };

/** A comment that names where to run: “on pve2”, “once, on one node”, „auf jedem Server“. */
const PLACE: Record<Locale, RegExp> = {
  en: /^(?:once, |then )?on\s/i,
  de: /^(?:einmal, |dann )?auf\s/i,
};

/** Something to do first, then the place: “shut pve3 down, then on pve1:”. */
const THEN: Record<Locale, RegExp> = {
  en: /^(.+?)[,;] then (on [^:]+:)$/i,
  de: /^(.+?)[,;] dann (auf [^:]+:)$/i,
};

/** A comment at the end of a line, after at least two spaces, outside quotes. */
function splitComment(text: string): { code: string; note?: string } {
  // Only on the last line of a command: the lines above may be a here-document.
  const start = text.lastIndexOf('\n') + 1;
  const head = text.slice(0, start);
  const line = text.slice(start);
  const at = line.search(/\s{2,}# /);
  if (at < 0) return { code: text };
  const code = line.slice(0, at);
  // A ` # ` inside a quoted string is not a comment.
  if ((code.split("'").length - 1) % 2 === 1 || (code.split('"').length - 1) % 2 === 1)
    return { code: text };
  return { code: head + code.trimEnd(), note: line.slice(at).replace(/^\s*#\s*/, '') };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A sentence starts with a capital; a name, a path or a command stays as it is. */
const sentence = (s: string) => (/^\p{Ll}+[ ,:](?!-)/u.test(s) ? capital(s) : s);

/** “on the primary PBS: a token for the copy” → the place and what follows its colon. */
function placeOf(text: string, locale: Locale): { place: string; rest?: string } | null {
  if (!PLACE[locale].test(text)) return null;
  const colon = text.indexOf(': ');
  return colon < 0
    ? { place: capital(text) }
    : { place: capital(text.slice(0, colon)), rest: text.slice(colon + 2) };
}

/** Joins what belongs to one command: continued lines and here-documents. */
function logicalLines(text: string): string[] {
  const out: string[] = [];
  const raw = text.split('\n');
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i]!;
    const doc = /<<-?\s*'?(\w+)'?/.exec(line);
    if (doc) {
      while (i + 1 < raw.length) {
        line += `\n${raw[++i]}`;
        if (raw[i]!.trim() === doc[1]) break;
      }
    }
    while (/\\$/.test(line) && i + 1 < raw.length) line += `\n${raw[++i]}`;
    out.push(line);
  }
  return out;
}

export function commandBlocks(text: string, locale: Locale): CommandPart[] {
  const parts: CommandPart[] = [];
  /** The place a comment line above set, until a blank line or the next such comment. */
  let header: string | undefined;
  let block: Extract<CommandPart, { kind: 'code' }> | null = null;
  const close = () => {
    if (block && block.lines.length > 0) parts.push(block);
    block = null;
  };

  for (const line of logicalLines(text)) {
    const trimmed = line.trim();
    if (trimmed === '') {
      close();
      header = undefined;
      continue;
    }
    if (trimmed.startsWith('#')) {
      const comment = trimmed.replace(/^#+\s*/, '');
      if (comment === '') continue;
      const at = placeOf(comment, locale);
      const then = at ? null : THEN[locale].exec(comment);
      close();
      if (then) {
        parts.push({ kind: 'note', text: `${sentence(then[1]!)}.` });
        header = capital(then[2]!);
      } else if (at) {
        header = at.place;
        if (at.rest) parts.push({ kind: 'note', text: sentence(at.rest) });
      } else parts.push({ kind: 'note', text: sentence(comment) });
      continue;
    }
    const { code, note } = splitComment(line);
    const own = !header && note ? placeOf(note, locale) : null;
    const place = header ?? own?.place;
    if (!block || block.place !== place) {
      close();
      block = { kind: 'code', place, lines: [] };
    }
    block.lines.push({ code, ...(own ? own.rest && { note: own.rest } : note && { note }) });
  }
  close();
  return parts;
}

/** The text to copy from a block: its commands without the explanations. */
export const blockText = (lines: CommandLine[]) => lines.map((l) => l.code).join('\n');

/** A name in the GUI: words that start with a capital, a number or a bracket, e.g. “ZFS (RAID1)”. */
const WORD = String.raw`(?:[\p{Lu}\d](?:[\p{L}\d\-]|\.(?=[\p{L}\d]))*|\([^)]*\))`;
const NAME = String.raw`${WORD}(?:(?: | / | & )${WORD})*`;
const PATH = new RegExp(String.raw`${NAME}(?: → ${NAME})+`, 'gu');

/** Text with the paths through the GUI (“Datacenter → Options → Migration Settings”) apart. */
export function guiPaths(text: string): (string | string[])[] {
  const out: (string | string[])[] = [];
  let last = 0;
  for (const m of text.matchAll(PATH)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[0].split(' → '));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
