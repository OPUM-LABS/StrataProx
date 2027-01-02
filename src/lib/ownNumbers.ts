// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The numbers of customers and projects. StrataProx gives each one, and whoever has numbers of their
 * own changes them. Two projects can have the same name, never the same number. Pure.
 */

export const NUMBER_KINDS = ['customers', 'projects'] as const;
export type NumberKind = (typeof NUMBER_KINDS)[number];

export const MAX_NUMBER = 10;
/**
 * Text, as a zero in front counts and some have letters in theirs. What it is made of fits into the
 * name of a file.
 */
const NUMBER = /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$/;
export const isNumber = (text: string): boolean => text.length <= MAX_NUMBER && NUMBER.test(text);

export const sameNumber = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** They do not begin with a zero and are of one length each, so one sees which is which. */
const FIRST: Record<NumberKind, number> = { customers: 10_001, projects: 100_001 };

/** The next free one: after the highest there is, so numbers somebody typed are counted on. */
export function nextNumber(kind: NumberKind, used: readonly string[]): string {
  const taken = new Set(used.map((n) => n.toLowerCase()));
  const from = (start: number, length: number): string | null => {
    for (let n = start; String(n).length <= MAX_NUMBER; n++) {
      const text = String(n).padStart(length, '0');
      if (!taken.has(text)) return text;
    }
    return null;
  };
  const highest = used
    .filter((n) => /^\d+$/.test(n))
    .sort((a, b) => Number(a) - Number(b) || a.length - b.length)
    .at(-1);
  return (
    (highest && Number(highest) >= 1 ? from(Number(highest) + 1, highest.length) : null) ??
    from(FIRST[kind], 0)!
  );
}

/** Both in one, as in the name of the installer ISO: `10001-100001`. */
export const projectCode = (customer = '', project = ''): string =>
  [customer, project].filter(Boolean).join('-');

/** What names a project outside of StrataProx: in the ISO, and on the screen of a server. */
export interface ProjectLabel {
  code: string;
  name: string;
}

/** Only what every file system and the console of a server can show. */
export const plainName = (name: string): string =>
  name
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();

/** `proxmox-ve_9.3-1_10001-100001_new-site.iso`; without a project, as before there were numbers. */
export function isoName(source: string, label: ProjectLabel | null): string {
  const base = source.replace(/\.iso$/, '');
  const parts = label ? [label.code, plainName(label.name).toLowerCase().replace(/ /g, '-')] : [];
  const of = parts.filter(Boolean).join('_');
  return of ? `${base}_${of}.iso` : `${base}-strataprox.iso`;
}
