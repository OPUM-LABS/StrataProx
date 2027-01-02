// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isYearly } from './budget.ts';
import { isHomelab } from '../model/derive.ts';
import { asksDataSsd, ssdClasses } from './ssdWear.ts';
import { rackOpen, subscriptionOpen, vmsOpen } from './openItems.ts';
import { SERVERS_LINE } from '../model/hardware.ts';
import { TEXT_DATES } from '../i18n/dates.ts';
import { APP_NAME, APP_ORG, APP_ORG_URL } from '../lib/appInfo.ts';
import type { SheetCell, SheetRow } from '../lib/xlsx.ts';
import { xlsx } from '../lib/xlsx.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { BOM_GROUPS, toOrder, type BomLine, priceOfLine } from './billOfMaterials.ts';
import { footerOf, lookOf, type Brand } from './report/brand.ts';
import { reportDocx, type WordDocument } from './report/docx.ts';
import { plain, type Block, type Rich } from './report/model.ts';

/**
 * The order as a document for people who have no StrataProx: servers as whole configurations,
 * then everything else, with empty columns for article number and price. Takes the lines worded
 * for them (`forSales`). Pure; the same content as Excel and as Word.
 */

export interface OrderRow {
  /** `2.1`: the block and the line in it. */
  pos: string;
  count: number;
  each?: number;
  item: string;
  model: string;
  purpose: string;
  /** What one costs, in the list for one's own finance department only. */
  price?: number;
  /** Paid every year: in a sum of its own. */
  yearly?: true;
  /** May something else be delivered? */
  swap: 'any' | 'equivalent' | 'exact';
}

export interface OrderDocument {
  locale: Locale;
  title: string;
  project: string;
  company: string;
  /** Customer, contact, delivery: only what was given. */
  facts: [string, string][];
  /** What nobody can order before it is decided. */
  open: string[];
  blocks: { title: string; rows: OrderRow[] }[];
  /** `EUR, without VAT`: what a price in it is. */
  money: string;
  /** For one's own company: nobody is asked anything in it. */
  priced?: true;
  /** To the dealer, at the prices that were agreed: no question, but the order itself. */
  agreed?: true;
}

/** What no line of the list says, and whoever orders has to know: on the page and in every file. */
export function orderGaps(config: ProjectConfig, locale: Locale): string[] {
  const t = MESSAGES[locale].engine.bom.document.gaps;
  return [
    // The servers cost the most, and nobody knows whether they are large enough.
    ...(vmsOpen(config) ? [t.load] : []),
    ...(asksDataSsd(config) && !ssdClasses(config).data && !config.meta.running && !isHomelab(config) ? [t.dataClass] : []), // prettier-ignore
    ...(rackOpen(config) ? [t.rack] : []),
    ...(subscriptionOpen(config) ? [t.subscription] : []),
  ];
}

/** The top of the order as rows for a table: whom it is for, and what is open. */
export const orderHead = (d: OrderDocument): string[][] => [
  ...d.facts.map(([k, v]) => [k, v]),
  [MESSAGES[d.locale].engine.bom.document.prices, d.money],
  ...d.open.map((x) => [MESSAGES[d.locale].engine.bom.document.open, x]),
];

export function orderDocument(
  config: ProjectConfig,
  /** Worded for the sales department. */
  lines: readonly BomLine[],
  locale: Locale,
  now: Date = new Date(),
  /** What the design check calls critical: with it nobody should order yet. */
  critical: readonly string[] = [],
  /** With the prices somebody entered: for their own company, or as the order at what was agreed. */
  priced: boolean | 'agreed' = false,
  /** The change it is for, or that it is what an order lacks; '' = the whole design. */
  about = '',
): OrderDocument {
  const M = MESSAGES[locale];
  const t = M.engine.bom.document;
  const wanted = toOrder(lines);
  const blocks: OrderDocument['blocks'] = [];
  const add = (title: string, rows: { line: BomLine; count?: number; each?: number }[]) => {
    if (rows.length === 0) return;
    const no = blocks.length + 1;
    blocks.push({
      title,
      rows: rows.map(({ line: l, count = l.count, each }, i) => ({
        ...{ pos: `${no}.${i + 1}`, count, item: M.common.num(l.item) },
        ...{ model: l.model ?? '', purpose: M.common.num(l.reason) },
        ...(each !== undefined ? { each } : {}),
        ...(isYearly(l) && { yearly: true as const }),
        ...(priced && priceOfLine(config, l) !== undefined && { price: priceOfLine(config, l)! }), // prettier-ignore
        // A licence is what it is; of the rest, only what has a name can be exactly that.
        swap:
          l.group === 'licences' || config.order?.exact?.[l.key ?? l.id]
            ? 'exact'
            : l.model || l.group === 'own'
              ? 'equivalent'
              : 'any',
      })),
    });
  };

  const isServer = (l: BomLine) => l.id === SERVERS_LINE || /^server-\d+$/.test(l.id);
  const machines = wanted.filter(isServer);
  const parts = wanted.filter((l) => l.perServer && !isServer(l));
  if (machines.length > 0 && parts.length > 0) {
    // Servers of the same model with the same parts are one configuration.
    const types = new Map<string, { server: BomLine; each: number[]; count: number }>();
    const last = parts[0]!.perServer!.length;
    for (let i = 0; i < last; i++) {
      const server = machines.find((l) => !l.perServer || l.perServer[i]! > 0);
      if (!server) continue;
      const each = parts.map((l) => l.perServer![i]!);
      const key = [server.id, ...each].join('|');
      types.set(key, { server, each, count: (types.get(key)?.count ?? 0) + 1 });
    }
    [...types.values()].forEach(({ server, each, count }, k) => {
      add(types.size > 1 ? t.serversOf(String.fromCharCode(65 + k), count) : t.servers(count), [
        { line: server, count },
        ...parts.flatMap((line, i) =>
          each[i] ? [{ line, count: each[i] * count, each: each[i] }] : [],
        ),
      ]);
    });
  } else if (machines.length > 0)
    add(
      t.changeParts,
      wanted.filter(inServer).map((line) => ({ line })),
    );
  else
    add(
      t.parts,
      wanted.filter((l) => l.perServer || inServer(l)).map((line) => ({ line })),
    );
  const done = new Set([...parts, ...machines].map((l) => l.id));
  // Beside new servers, more of something for those that are there.
  if (machines.length > 0 && parts.length > 0)
    add(t.parts, wanted.filter((l) => inServer(l) && !done.has(l.id)).map((line) => ({ line }))); // prettier-ignore
  for (const g of BOM_GROUPS.filter((x) => x !== 'servers' && x !== 'disks'))
    add(
      g === 'own' ? t.own : M.engine.bom.groups[g],
      wanted.filter((l) => l.group === g && !done.has(l.id)).map((line) => ({ line })),
    );

  const { to, contact, address, date, note } = config.order?.delivery ?? {};
  const day = (d: Date, timeZone?: string) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'long', ...(timeZone ? { timeZone } : {}) }).format(d); // prettier-ignore
  return {
    ...{
      locale,
      title: priced === 'agreed' ? t.titleAgreed : priced ? t.titlePrices : t.title,
      project: config.meta.name,
      blocks,
    },
    // Nobody has chosen one: then the supplier says it, and no currency is asked for by mistake.
    money: t.money(config.order?.currency ?? (priced ? 'EUR' : ''), config.order?.vat ?? 'open'),
    ...(priced === true && { priced: true as const }),
    ...(priced === 'agreed' && { agreed: true as const }),
    company: config.report.company.trim(),
    facts: (
      [
        [t.about, about],
        // Whom it goes to and what it asks of them is nothing for one's own company.
        [t.to, priced === true ? undefined : to],
        [t.customer, config.report.customer.trim()],
        [t.company, config.report.company.trim()],
        [t.date, day(now)],
        [t.contact, contact],
        [t.address, address],
        [t.deliverBy, date && day(new Date(`${date}T00:00:00Z`), 'UTC')],
        [t.note, priced === true ? undefined : note],
      ] as [string, string | undefined][]
    ).flatMap(([k, v]) => (v ? [[k, v]] : [])),
    // Two switches ask the same question: once is enough.
    open: [
      ...new Set([
        ...critical.map((x) => t.critical(x)),
        ...wanted.filter((l) => l.open || l.ask).map((l) => `${M.common.num(l.item)}${l.ask ? `: ${l.ask}` : ''}`), // prettier-ignore
        ...orderGaps(config, locale),
      ]),
    ],
  };
}

const inServer = (l: BomLine) => l.group === 'servers' || l.group === 'disks';

// ---------------------------------------------------------------------------

/** Characters that fit, by which a row is made high enough; Excel does it only for some. */
const linesOf = (text: string, width: number) =>
  text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / width)), 0);
const LINE_PT = 15;

/** One sheet, ready to print; the totals follow the prices that are filled in. */
export function orderXlsx(
  doc: OrderDocument,
  now: Date = new Date(),
  brand: Brand | null = null,
): Uint8Array {
  const t = MESSAGES[doc.locale].engine.bom.document;
  const c = t.columns;
  const columns = [6, 8, 10, 40, 26, 44, 24, 18, 13, 14];
  const [ITEM, MODEL, PURPOSE, SWAP] = [3, 4, 5, 6] as const;
  const rows: SheetRow[] = [];
  const merges: string[] = [];
  /** A text over the whole table. */
  const wide = (value: string, style: SheetCell['style'], height?: number) => {
    rows.push({ cells: [{ value, ...(style ? { style } : {}) }], ...(height ? { height } : {}) });
    merges.push(`A${rows.length}:J${rows.length}`);
  };
  const over = columns.reduce((a, b) => a + b, 0);
  const paragraph = (text: string, style: SheetCell['style'] = 'text') =>
    wide(text, style, linesOf(text, over) * LINE_PT + 3);

  wide(`${doc.title}: ${doc.project}`, 'title', 26);
  for (const [k, v] of doc.facts) {
    rows.push({
      cells: [{ value: k, style: 'label' }, {}, {}, { value: v, style: 'text' }],
      height: linesOf(v, columns[ITEM]! + columns[MODEL]! + columns[PURPOSE]!) * LINE_PT + 3,
    });
    merges.push(`A${rows.length}:C${rows.length}`, `D${rows.length}:F${rows.length}`);
  }
  rows.push({ cells: [] });
  paragraph(
    doc.agreed
      ? t.guideAgreed(doc.money)
      : doc.priced
        ? t.guidePrices(doc.money)
        : `${t.guide(doc.money)} ${t.check}`,
  );
  if (doc.open.length > 0) {
    paragraph(doc.priced ? t.openOwn : t.open, 'warnHead');
    for (const o of doc.open) paragraph(`•  ${o}`, 'warn');
  }
  rows.push({ cells: [] });

  rows.push({
    cells: [c.pos, c.count, c.each, c.item, c.model, c.purpose, c.swap, c.article, c.price, c.total].map((value) => ({ value, style: 'head' as const })), // prettier-ignore
  });
  const head = rows.length;
  const yearly: number[] = [];
  const cents = (n: number) => Math.round(n * 100) / 100;
  const sumOf = (every: boolean) =>
    cents(doc.blocks.flatMap((b) => b.rows).filter((r) => !!r.yearly === every).reduce((n, r) => n + r.count * (r.price ?? 0), 0)); // prettier-ignore
  for (const b of doc.blocks) {
    wide(b.title, 'group', 21);
    for (const r of b.rows) {
      const no = rows.length + 1;
      if (r.yearly) yearly.push(no);
      rows.push({
        cells: [
          { value: r.pos, style: 'cell' },
          { value: r.count, style: 'count' },
          { ...(r.each !== undefined ? { value: r.each } : {}), style: 'count' },
          { value: r.item, style: 'strong' },
          { value: r.model, style: 'cell' },
          { value: r.purpose, style: 'cell' },
          { value: t.swap[r.swap], style: 'cell' },
          { style: 'fill' },
          { ...(r.price !== undefined ? { value: r.price } : {}), style: 'fillPrice' },
          {
            formula: `IF(I${no}="","",B${no}*I${no})`,
            ...(r.price !== undefined && { result: cents(r.count * r.price) }),
            style: 'price',
          },
        ],
        height:
          Math.max(
            linesOf(r.item, columns[ITEM]! - 3),
            linesOf(r.model, columns[MODEL]!),
            linesOf(r.purpose, columns[PURPOSE]!),
            linesOf(t.swap[r.swap], columns[SWAP]!),
          ) *
            LINE_PT +
          4,
      });
    }
  }
  if (doc.blocks.length > 0)
    rows.push({
      cells: [
        ...Array.from({ length: 8 }, () => ({ style: 'sum' as const })),
        { value: t.sum, style: 'sum' },
        { formula: `SUM(J${head + 1}:J${rows.length})${yearly.length > 0 ? `-SUM(${yearly.map((n) => `J${n}`).join()})` : ''}`, result: sumOf(false), style: 'sum' }, // prettier-ignore
      ],
      height: 21,
    });
  // Paid every year: added to what is paid once it would be a number nobody can use.
  if (yearly.length > 0)
    rows.push({
      cells: [
        ...Array.from({ length: 8 }, () => ({ style: 'sum' as const })),
        { value: t.sumYearly, style: 'sum' },
        { formula: `SUM(${yearly.map((n) => `J${n}`).join()})`, result: sumOf(true), style: 'sum' },
      ],
      height: 21,
    });
  rows.push({ cells: [] });
  paragraph(
    brand && !brand.credit ? t.disclaimer : `${t.disclaimer} ${madeBy(doc.locale)}`,
    'small',
  );
  return xlsx(
    {
      ...{ name: doc.title, columns, rows, merges, repeat: head },
      ...{ title: `${doc.title}: ${doc.project}`, author: doc.company, footer: t.page },
    },
    now,
  );
}

const madeBy = (locale: Locale) => {
  return `${MESSAGES[locale].engine.report.createdWith(APP_NAME)} ${APP_ORG}.`;
};

/** The same as a Word file, a table for each block. */
export function orderWord(doc: OrderDocument, brand: Brand | null = null): WordDocument {
  const M = MESSAGES[doc.locale];
  const t = M.engine.bom.document;
  const c = t.columns;
  const item = (r: OrderRow): Rich => [
    { text: r.item, bold: true },
    ...(r.model ? [{ text: `\n${t.model}: ${r.model}` }] : []),
    ...[r.each !== undefined ? t.each(r.each) : '', r.purpose]
      .filter(Boolean)
      .map((text) => ({ text: `\n${text}` })),
  ];
  const lead: Block[] = [
    { kind: 'text', text: plain(`${t.guide(doc.money)} ${t.check}`) },
    ...(doc.open.length > 0
      ? ([
          { kind: 'note', text: [{ text: t.open, bold: true }] },
          { kind: 'list', items: doc.open.map(plain) },
        ] satisfies Block[])
      : []),
  ];
  return {
    ...{ locale: doc.locale, title: `${doc.title}: ${doc.project}`, subtitle: '' },
    ...{ company: doc.company, facts: doc.facts, intro: [] },
    lead,
    chapters: doc.blocks.map((b) => ({
      title: b.title,
      blocks: [
        {
          kind: 'table',
          head: [c.pos, c.count, c.item, c.swap, c.article, c.price],
          rows: b.rows.map((r) => [
            ...[plain(r.pos), plain(r.count), item(r), plain(t.swap[r.swap]), [], []],
          ]),
          widths: [8, 9, 44, 17, 17, 14],
        },
      ],
    })),
    ...lookOf(brand),
    footer: footerOf(
      {
        madeBy: M.engine.report.createdWith(APP_NAME),
        ...{ org: APP_ORG, orgUrl: APP_ORG_URL, disclaimer: t.disclaimer },
      },
      brand,
    ),
  };
}

export const orderDocx = (
  doc: OrderDocument,
  now: Date = new Date(),
  brand: Brand | null = null,
): Uint8Array => reportDocx(orderWord(doc, brand), { now });
