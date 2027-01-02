// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../../i18n/types.ts';
import type { Logo } from './brand.ts';
import type { ReportChapter, ReportLevel } from '../../model/schema.ts';

/**
 * A document of the Documentation page, independent of its format. build.ts writes it once;
 * the preview, the PDF, Word, Markdown and the formatted copy only render these blocks, so
 * every format says the same.
 */

/** A run of text; `href` is always an https address. */
export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  href?: string;
}
export type Rich = Span[];

export type Block =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'text'; text: Rich }
  /** Set apart from the running text. */
  | { kind: 'note'; text: Rich }
  /** `ordered` = steps, one after the other. */
  | {
      kind: 'list';
      items: Rich[];
      ordered?: true;
      /** Of each server: a page that shows the chosen one leaves it out. */
      about?: 'servers';
    }
  /**
   * Without `head`, the first column names the row. `small` = many columns, `even` = to fill in,
   * `widths` = proportions of the columns (Word).
   */
  | {
      kind: 'table';
      head?: string[];
      rows: Rich[][];
      small?: boolean;
      even?: true;
      widths?: number[];
    }
  | { kind: 'code'; text: string; lang: string }
  | { kind: 'diagram'; alt: string }
  /** A picture of its own, as SVG in light colours, and its name in the ZIP. */
  | { kind: 'picture'; alt: string; svg: string; file: string }
  /** One step of the plan with its tick; `blocks` are its commands and files. */
  | { kind: 'step'; done: boolean; title: string; note: string; detail: Rich; blocks: Block[] };

export interface Chapter {
  /** `state`: how the cluster really is, before every chapter somebody can choose. */
  id: ReportChapter | 'state';
  title: string;
  blocks: Block[];
}

export interface Report {
  locale: Locale;
  level: ReportLevel;
  title: string;
  /** Name of the level, e.g. `Technical design`. */
  subtitle: string;
  /** Who wrote it; '' = not given. Also in `facts`. */
  company: string;
  /** Customer, author, date. */
  facts: [string, string][];
  /** The user's introduction, one entry per paragraph. */
  intro: string[];
  chapters: Chapter[];
  /** The picture as SVG in light colours, for every `diagram` block, and its name in the ZIP. */
  diagram: string;
  diagramFile: 'overview.svg' | 'topology.svg';
  /** The company's own at the top, or the mark of StrataProx at the end (brand.ts). */
  logo?: Logo;
  mark?: Logo;
  color?: string;
  /** On every page: that nothing of it is built yet. */
  onPages?: string;
  footer: { madeBy: string; org: string; orgUrl: string; disclaimer: string };
}

export const plain = (text: string | number): Rich => [{ text: String(text) }];

/** Plan texts mark commands and names with backticks and key words with `**`. */
export function rich(text: string): Rich {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((s) =>
      s.length > 2 && s.startsWith('`') && s.endsWith('`')
        ? { text: s.slice(1, -1), code: true }
        : s.length > 4 && s.startsWith('**') && s.endsWith('**')
          ? { text: s.slice(2, -2), bold: true }
          : { text: s },
    );
}

export const richText = (r: Rich): string => r.map((s) => s.text).join('');

/** The pictures of their own in a document. */
export const picturesIn = (report: Pick<Report, 'chapters'>) =>
  report.chapters.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'picture' ? [b] : [])));
