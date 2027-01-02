// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Right } from './rights.ts';

/** Commands and scripts that are needed again (service/snippets.ts). */

/** Of no single customer: for the own team only. */
export const FOR_ALL = '';
export const SNIPPET_TITLE_MAX = 120;
export const SNIPPET_TEXT_MAX = 20_000;
export const SNIPPET_NOTE_MAX = 1000;
export const SNIPPET_TAGS_MAX = 8;
export const SNIPPET_TAG_MAX = 30;

export interface Snippet {
  id: string;
  /** '' = for all customers. */
  customer: string;
  title: string;
  /** With placeholders (engine/snippets.ts), as it was written. */
  text: string;
  note?: string;
  tags: string[];
  /** When it was last changed; a change names the state it began with. */
  at: string;
  /** Only for colleagues. */
  by?: string;
}
export interface ListedSnippet extends Snippet {
  right: Right;
}
export interface SnippetList {
  snippets: ListedSnippet[];
  /** Whether they may write some for all customers. */
  forAll: Right | null;
}
/** Without `id` a new one; `base` = `at` of the one that was changed. */
export interface SnippetDraft {
  id?: string;
  base?: string;
  customer: string;
  title: string;
  text: string;
  note: string;
  tags: string[];
}

/** `updates, ceph` as a person writes it. */
export const tagsFrom = (text: string): string[] =>
  [
    ...new Map(
      text
        .split(',')
        .map((t) => t.trim().replace(/\s+/g, ' ').slice(0, SNIPPET_TAG_MAX))
        .filter(Boolean)
        .map((t) => [t.toLowerCase(), t] as const),
    ).values(),
  ].slice(0, SNIPPET_TAGS_MAX);
