// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FOR_ALL,
  SNIPPET_NOTE_MAX,
  SNIPPET_TAG_MAX,
  SNIPPET_TAGS_MAX,
  SNIPPET_TEXT_MAX,
  SNIPPET_TITLE_MAX,
  type ListedSnippet,
  type Snippet,
  type SnippetList,
} from '../src/lib/snippetTypes.ts';
import type { Right } from '../src/lib/rights.ts';
import type { Customers } from './customers.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import type { Scope } from './scope.ts';
import { ServiceError } from './servers.ts';

/**
 * Commands and scripts somebody keeps, for one customer or for all. StrataProx shows them and
 * never runs them. Those for all are of the own team: a customer who can sign in does not see them.
 */

const MAX_SNIPPETS = 2000;
const ID = /^[0-9a-f]{16}$/;
const CUSTOMER = /^(own|[0-9a-f]{12})?$/;

const isSnippet = (v: unknown): v is Snippet => {
  const s = v as Partial<Snippet> | null;
  return (
    !!s &&
    typeof s === 'object' &&
    ID.test(s.id ?? '') &&
    CUSTOMER.test(s.customer ?? '-') &&
    typeof s.title === 'string' &&
    typeof s.text === 'string' &&
    Array.isArray(s.tags) &&
    s.tags.every((t) => typeof t === 'string') &&
    !Number.isNaN(Date.parse(s.at ?? ''))
  );
};
interface Kept {
  version: 1;
  snippets: Snippet[];
}
const isKept = (v: unknown): v is Kept =>
  !!v && typeof v === 'object' && Array.isArray((v as Kept).snippets);

/** One line, without anything invisible. */
const line = (text: string, max: number) =>
  text
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .trim()
    .slice(0, max);
/** What turns text around makes a command look like another one, so it never stays. */
const block = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+$/, '');

type Given = Record<string, unknown>;
const textIn = (given: Given, name: string) => (typeof given[name] === 'string' ? given[name] : '');

export class Snippets {
  private readonly path: string;
  private readonly now: () => number;
  private data: Kept;

  constructor(dataDir: string, log: (line: string) => void = () => undefined, now = Date.now) {
    this.path = join(dataDir, 'snippets.json');
    this.now = now;
    const read = readPrivate(this.path, log, isKept) as Kept | null;
    this.data = { version: 1, snippets: (read?.snippets ?? []).filter(isSnippet) };
  }
  private save(snippets: Snippet[]) {
    this.data = { version: 1, snippets };
    writePrivate(this.path, `${JSON.stringify(this.data)}\n`);
  }
  list = (of: (s: Snippet) => boolean = () => true): Snippet[] => this.data.snippets.filter(of);
  find = (id: string): Snippet | undefined => this.data.snippets.find((s) => s.id === id);

  /** A new one, or another state of one that is here. */
  put(given: Given, by = ''): Snippet {
    const id = textIn(given, 'id');
    const now = id ? this.find(id) : undefined;
    if (id && !now) throw new ServiceError('snippetGone');
    // Somebody else was faster: theirs must not go without a word.
    if (now && now.at !== given.base) throw new ServiceError('snippetNewer');
    const title = line(textIn(given, 'title'), SNIPPET_TITLE_MAX);
    const text = block(textIn(given, 'text'));
    if (!title || !text.trim() || text.length > SNIPPET_TEXT_MAX) throw new ServiceError('input');
    const note = block(textIn(given, 'note')).trim().slice(0, SNIPPET_NOTE_MAX);
    const tags = (Array.isArray(given.tags) ? given.tags : [])
      .filter((t): t is string => typeof t === 'string')
      .map((t) => line(t, SNIPPET_TAG_MAX))
      .filter(Boolean)
      .slice(0, SNIPPET_TAGS_MAX);
    if (!now && this.data.snippets.length >= MAX_SNIPPETS) throw new ServiceError('input');
    const next: Snippet = {
      ...{ id: id || randomBytes(8).toString('hex'), customer: textIn(given, 'customer') },
      ...{ title, text, ...(note && { note }), tags: [...new Set(tags)] },
      ...{ at: this.stamp(now), ...(by && { by }) },
    };
    this.save(
      now ? this.data.snippets.map((s) => (s.id === id ? next : s)) : [...this.data.snippets, next],
    );
    return next;
  }
  /** Never the same as before, so that two changes in one moment are two states. */
  private stamp(before: Snippet | undefined): string {
    return new Date(Math.max(this.now(), before ? Date.parse(before.at) + 1 : 0)).toISOString();
  }
  remove(id: string) {
    if (!this.find(id)) throw new ServiceError('snippetGone');
    this.save(this.data.snippets.filter((s) => s.id !== id));
  }
  /** The customer leaves. */
  forget(customer: string) {
    const left = this.data.snippets.filter((s) => s.customer !== customer);
    if (left.length < this.data.snippets.length) this.save(left);
  }

  /** Those of a backup that are not here, of customers who are. */
  missing(dir: string, has: (customer: string) => boolean): Snippet[] {
    try {
      const read: unknown = JSON.parse(readFileSync(join(dir, 'snippets.json'), 'utf8'));
      return isKept(read)
        ? read.snippets.filter(
            (s) => isSnippet(s) && !this.find(s.id) && (s.customer === FOR_ALL || has(s.customer)),
          )
        : [];
    } catch {
      return [];
    }
  }
  takeBack(list: readonly Snippet[]) {
    this.save([...this.data.snippets, ...list].slice(0, MAX_SNIPPETS));
  }
}

export interface SnippetContext {
  snippets: Snippets;
  customers: Customers;
  scope: Scope;
  by?: string | undefined;
}

const rightFor = ({ customers, scope }: SnippetContext, customer: string): Right | null =>
  customer === FOR_ALL ? scope.everyone : customers.has(customer) ? scope.customer(customer) : null;

function listed(x: SnippetContext): SnippetList {
  const snippets = x.snippets.list().flatMap(({ by, ...s }): ListedSnippet[] => {
    const right = rightFor(x, s.customer);
    if (!right) return [];
    const colleague = s.customer === FOR_ALL || x.scope.team(s.customer);
    return [{ ...s, ...(by && colleague && { by }), right }];
  });
  return {
    snippets: snippets.sort((a, b) => a.title.localeCompare(b.title)),
    forAll: rightFor(x, FOR_ALL),
  };
}

/** Requests under `/api/snippets`; null = no such path. `given` null = only looks. */
export function snippetApi(x: SnippetContext, path: string, given: Given | null): object | null {
  if (!given) return path === '' ? listed(x) : null;
  const id = textIn(given, 'id');
  const now = id ? x.snippets.find(id) : undefined;
  /** The same answer for what is not theirs as for what is not there. */
  const need = (customer: string) => {
    const right = rightFor(x, customer);
    if (!right) throw new ServiceError('snippetGone');
    if (right !== 'edit') throw new ServiceError('denied');
  };
  switch (path) {
    case 'save':
      if (id && !now) throw new ServiceError('snippetGone');
      if (now) need(now.customer);
      need(textIn(given, 'customer'));
      return { id: x.snippets.put(given, x.by).id };
    case 'remove':
      if (!now) throw new ServiceError('snippetGone');
      need(now.customer);
      x.snippets.remove(id);
      return {};
    default:
      return null;
  }
}
