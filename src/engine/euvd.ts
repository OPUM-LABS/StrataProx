// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The vulnerability database of the European Union (EUVD), as far as a maker reports there which
 * versions are affected: Ubiquiti does so for each of its products. Pure.
 */

export interface EuRange {
  /** In small letters. */
  product: string;
  /** The first one affected; '' = all before. */
  from: string;
  /** `?`: it is named, but no program can read which versions. */
  op: '<' | '<=' | '=' | '?';
  version: string;
}
export interface EuNotice {
  id: string;
  title: string;
  url: string;
  day: string;
  cves: string[];
  affects: EuRange[];
}

/** `2.29 (Core Update 198)`, `IPFire 2.21 - Core Update 127`: with IPFire the number behind counts. */
const plain = (v: string) =>
  v
    .replace(/^IPFire\s+/i, '')
    .replace(/\s*[-(]*\s*Core[- ]?Update\s*(\d+)\)?$/i, '-core$1')
    .trim();
const VERSION = /^\d+(?:\.\d+)*(?:-core\d+)?$/;

/** `0 <5.1.31`, `8.4.62 ≤8.4.62`, `versions prior to 2.27`, `patch: 3.21.27`; null = something else. */
export function euRange(text: string): Omit<EuRange, 'product'> | null {
  const t = text.trim();
  const bound = /^(?:(.*?)\s*)?(<|≤)\s*(.+)$/.exec(t);
  if (bound) {
    const [from, version] = [plain(bound[1] ?? ''), plain(bound[3]!)];
    if (!VERSION.test(version) || (from && !VERSION.test(from))) return null;
    // Some name the repaired version twice, and mean everything before it.
    return { from: from === '0' || from === version ? '' : from, op: bound[2] === '<' ? '<' : '<=', version }; // prettier-ignore
  }
  const before = /^(?:versions?\s+)?(?:prior to|before|patch:)\s*(.+)$/i.exec(t)?.[1];
  const version = plain(before ?? t);
  return VERSION.test(version) ? { from: '', op: before ? '<' : '=', version } : null;
}

/** One page of a search: how many there are in all, and those on it. null = not that. */
export function euPage(json: string): { total: number; ids: string[]; notices: EuNotice[] } | null {
  const d = JSON.parse(json) as { total?: unknown; items?: unknown };
  if (typeof d.total !== 'number' || !Array.isArray(d.items)) return null;
  const items = d.items as Record<string, unknown>[];
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    total: d.total,
    ids: items.map((x) => s(x.id)),
    notices: items.flatMap((x): EuNotice[] => {
      const id = /^EUVD-\d{4}-\d+$/.exec(s(x.id))?.[0];
      if (!id) return [];
      const cves = [...new Set(s(x.aliases).match(/CVE-\d{4}-\d{4,}/g) ?? [])];
      const day = Date.parse(`${s(x.datePublished)} UTC`);
      const products = Array.isArray(x.enisaIdProduct) ? (x.enisaIdProduct as { product?: { name?: unknown }; product_version?: unknown }[]) : []; // prettier-ignore
      // The bulletin of the maker says more than the entry.
      const own = s(x.references).split('\n').find((r) => /^https:\/\/community\.ui\.com\/releases\/[\w/-]+$/.test(r)); // prettier-ignore
      return [
        {
          id: cves[0] ?? id,
          title: s(x.description).replace(/\s+/g, ' ').trim().slice(0, 300),
          url: own ?? `https://euvd.enisa.europa.eu/vulnerability/${id}`,
          day: Number.isNaN(day) ? '' : new Date(day).toISOString().slice(0, 10),
          cves,
          affects: products.flatMap((p) => {
            const range = euRange(s(p.product_version)) ?? {
              from: '',
              op: '?' as const,
              version: '',
            };
            return [{ product: s(p.product?.name).trim().toLowerCase(), ...range }];
          }),
        },
      ];
    }),
  };
}
