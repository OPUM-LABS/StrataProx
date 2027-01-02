// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { XML, escapeXml } from './xml.ts';
import { createZip } from './zip.ts';

/**
 * A sheet as an Excel file (SpreadsheetML, ECMA-376), written here so that nothing leaves the
 * browser and no library is needed. Texts are inline strings, so nothing typed in can become a
 * formula.
 */

/** The looks a cell can have; the order is that of `cellXfs` below. */
const STYLES = [
  ...(['plain', 'title', 'label', 'text', 'warnHead', 'warn', 'head', 'group', 'cell'] as const),
  ...(['strong', 'count', 'fill', 'fillPrice', 'price', 'sum', 'small'] as const),
] as const;
export type SheetStyle = (typeof STYLES)[number];

export interface SheetCell {
  value?: string | number;
  /** Without the `=`; Excel works it out when it opens the file. */
  formula?: string;
  /** What the formula gives now: a preview in a mail or on a phone does not work it out. */
  result?: number;
  style?: SheetStyle;
}
export interface SheetRow {
  cells: SheetCell[];
  /** In points; missing = as high as one line. */
  height?: number;
}
export interface Sheet {
  name: string;
  /** Widths in characters. */
  columns: number[];
  rows: SheetRow[];
  /** `A1:J1`. */
  merges: string[];
  /** The row with the headers (from 1), printed on every page. */
  repeat: number;
  title: string;
  author: string;
  /** Before the page number. */
  footer: string;
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';

const column = (i: number) => String.fromCharCode(65 + i);
/** Excel does not take these in the name of a sheet, nor more than 31 characters. */
const sheetName = (name: string) => name.replace(/[[\]:*?/\\']/g, ' ').slice(0, 31).trim() || 'Sheet'; // prettier-ignore

const FONTS = [
  '<sz val="11"/>',
  '<b/><sz val="16"/>',
  '<b/><sz val="11"/>',
  '<sz val="9"/><color rgb="FF595959"/>',
];
const FILLS = ['EDEDED', 'D9E2EC', 'FFF2CC', 'FFFBEB'];
const wrap = (more = '') => `<alignment vertical="top" wrapText="1"${more}/>`;
/** Font, fill (from 2, as Excel reserves two), border, number format, alignment. */
const LOOKS: Record<SheetStyle, [number, number, number, number, string]> = {
  plain: [0, 0, 0, 0, ''],
  title: [1, 0, 0, 0, '<alignment vertical="center"/>'],
  label: [2, 0, 0, 0, wrap()],
  text: [0, 0, 0, 0, wrap()],
  warnHead: [2, 4, 0, 0, wrap()],
  warn: [0, 4, 0, 0, wrap()],
  head: [2, 2, 1, 0, wrap()],
  group: [2, 3, 1, 0, '<alignment vertical="center"/>'],
  cell: [0, 0, 1, 0, wrap()],
  strong: [2, 0, 1, 0, wrap()],
  count: [0, 0, 1, 0, wrap(' horizontal="right"')],
  fill: [0, 5, 1, 0, wrap()],
  fillPrice: [0, 5, 1, 4, wrap()],
  price: [0, 0, 1, 4, wrap()],
  sum: [2, 2, 1, 4, '<alignment vertical="center"/>'],
  small: [3, 0, 0, 0, wrap()],
};

const STYLE_PART = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="${FONTS.length}">${FONTS.map((f) => `<font>${f}<name val="Calibri"/><family val="2"/></font>`).join('')}</fonts><fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FFBFBFBF"/></${s}>`).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${STYLES.length}">${STYLES.map(
  (s) => {
    const [font, fill, border, format, alignment] = LOOKS[s];
    return `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf>`;
  },
).join(
  '',
)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function xlsx(sheet: Sheet, now: Date = new Date()): Uint8Array {
  const name = escapeXml(sheetName(sheet.name));
  /** A merged cell has its frame only if every cell under it has one. */
  const under = new Map<string, SheetStyle>();
  for (const m of sheet.merges) {
    const [, from, row, to] = /^([A-Z])(\d+):([A-Z])\d+$/.exec(m)!;
    const style = sheet.rows[Number(row) - 1]?.cells[from!.charCodeAt(0) - 65]?.style;
    for (let i = from!.charCodeAt(0) + 1; style && i <= to!.charCodeAt(0); i++)
      under.set(`${String.fromCharCode(i)}${row}`, style);
  }
  const cell = (c: SheetCell | undefined, ref: string): string => {
    const style = c?.style ?? under.get(ref);
    const at = `r="${ref}"${style ? ` s="${STYLES.indexOf(style)}"` : ''}`;
    if (c?.formula)
      return `<c ${at}><f>${escapeXml(c.formula)}</f>${c.result === undefined ? '' : `<v>${c.result}</v>`}</c>`;
    if (typeof c?.value === 'number') return `<c ${at}><v>${c.value}</v></c>`;
    if (c?.value)
      return `<c ${at} t="inlineStr"><is><t${/^\s|\s$|\n/.test(c.value) ? ' xml:space="preserve"' : ''}>${escapeXml(c.value)}</t></is></c>`;
    return style ? `<c ${at}/>` : '';
  };
  const rows = sheet.rows
    .map(({ cells, height }, i) => {
      const n = i + 1;
      return `<row r="${n}"${height ? ` ht="${height}" customHeight="1"` : ''}>${sheet.columns.map((_, k) => cell(cells[k], `${column(k)}${n}`)).join('')}</row>`;
    })
    .join('');
  const stamp = `${now.toISOString().slice(0, 19)}Z`;
  const type = (part: string, t: string) =>
    `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-${t}+xml"/>`;
  const rel = (id: number, t: string, target: string) =>
    `<Relationship Id="rId${id}" Type="${t}" Target="${target}"/>`;
  const rels = (list: string) =>
    `${XML}<Relationships xmlns="${PACKAGE}/relationships">${list}</Relationships>`;
  return createZip(
    [
      {
        path: '[Content_Types].xml',
        data: `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('/xl/workbook.xml', 'officedocument.spreadsheetml.sheet.main')}${type('/xl/worksheets/sheet1.xml', 'officedocument.spreadsheetml.worksheet')}${type('/xl/styles.xml', 'officedocument.spreadsheetml.styles')}${type('/docProps/core.xml', 'package.core-properties')}</Types>`,
      },
      {
        path: '_rels/.rels',
        data: rels(
          rel(1, `${REL}/officeDocument`, 'xl/workbook.xml') +
            rel(2, `${PACKAGE}/relationships/metadata/core-properties`, 'docProps/core.xml'),
        ),
      },
      {
        path: 'docProps/core.xml',
        data: `${XML}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(sheet.title)}</dc:title><dc:creator>${escapeXml(sheet.author)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`,
      },
      {
        path: 'xl/workbook.xml',
        data: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$${sheet.repeat}:$${sheet.repeat}</definedName></definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
      },
      {
        path: 'xl/_rels/workbook.xml.rels',
        data: rels(
          rel(1, `${REL}/worksheet`, 'worksheets/sheet1.xml') +
            rel(2, `${REL}/styles`, 'styles.xml'),
        ),
      },
      { path: 'xl/styles.xml', data: STYLE_PART },
      {
        path: 'xl/worksheets/sheet1.xml',
        data: `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${sheet.columns.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w + 0.7}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${sheet.merges.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;R${escapeXml(sheet.footer.replace(/&/g, '&&'))} &amp;P / &amp;N</oddFooter></headerFooter></worksheet>`,
      },
    ],
    now,
  );
}
