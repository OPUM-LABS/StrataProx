// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { XML, escapeXml as escape } from '../../lib/xml.ts';
import { createZip } from '../../lib/zip.ts';
import { creditOf, inkOf, MARK_ALT, within, type Logo } from './brand.ts';
import { richText, type Block, type Chapter, type Report, type Rich } from './model.ts';

/**
 * A document as a Word file (Office Open XML, ECMA-376): WordprocessingML parts in a ZIP,
 * written here so that nothing leaves the browser and no library is needed. Everything uses
 * Word's built-in style names (Title, Heading 1–3, List Bullet …), so a company can apply
 * its own template and get its own look.
 */

export interface DocxPicture {
  png: Uint8Array;
  width: number;
  height: number;
}

/** A4 with 2 cm margins, in twentieths of a point. */
const PAGE = { w: 11906, h: 16838, margin: 1134 };
const TEXT_WIDTH = PAGE.w - 2 * PAGE.margin;
/** English Metric Units per twentieth of a point. */
const EMU = 635;
const MAX_PICTURE = { w: TEXT_WIDTH * EMU, h: 11900 * EMU };

/** The largest the company's logo gets, in millimetres. */
const LOGO_MM = { width: 60, height: 22 };
const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const run = (text: string, props = '') =>
  text
    .split('\n')
    .map(
      (l, i) =>
        `<w:r>${props && `<w:rPr>${props}</w:rPr>`}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${escape(l)}</w:t></w:r>`,
    )
    .join('');

const para = (runs: string, style?: string, props = '') =>
  `<w:p>${style || props ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${props}</w:pPr>` : ''}${runs}</w:p>`;

/** What Word needs to know: a document of the Documentation page, or one that only looks like it. */
export interface WordDocument extends Omit<
  Report,
  'level' | 'chapters' | 'diagram' | 'diagramFile'
> {
  level?: Report['level'];
  /** Before the first chapter. */
  lead?: Block[];
  chapters: Omit<Chapter, 'id'>[];
}

export function reportDocx(
  report: WordDocument,
  {
    picture,
    drawn = new Map(),
    now = new Date(),
  }: {
    picture?: DocxPicture;
    /** The pictures of the `picture` blocks, by their SVG; without them, they are left out. */
    drawn?: ReadonlyMap<string, DocxPicture>;
    now?: Date;
  } = {},
): Uint8Array {
  const links: string[] = [];
  const contents: { text: string; level: 1 | 2; id: number }[] = [];
  let pictures = 0;
  /** Those in the document, each once. */
  const media: DocxPicture[] = [];

  const inline = (r: Rich): string =>
    r
      .map((s) => {
        const props = [
          s.href && '<w:rStyle w:val="Hyperlink"/>',
          s.code && '<w:rStyle w:val="CodeChar"/>',
          s.bold && '<w:b/>',
          s.italic && '<w:i/>',
        ]
          .filter(Boolean)
          .join('');
        if (!s.href?.startsWith('https://')) return run(s.text, props);
        links.push(s.href);
        return `<w:hyperlink r:id="rIdLink${links.length}" w:history="1">${run(s.text, props)}</w:hyperlink>`;
      })
      .join('');

  const heading = (text: string, level: 1 | 2 | 3) => {
    if (level === 3) return para(run(text), 'Heading3');
    const id = contents.length + 1;
    contents.push({ text, level, id });
    return para(
      `<w:bookmarkStart w:id="${id}" w:name="_Toc${id}"/>${run(text)}<w:bookmarkEnd w:id="${id}"/>`,
      `Heading${level}`,
    );
  };

  const table = (b: Extract<Block, { kind: 'table' }>): string => {
    const all = [...(b.head ? [b.head] : []), ...b.rows.map((r) => r.map(richText))];
    const widths = b.widths
      ? share(b.widths)
      : columnWidths(b.even ? [all[0]!.map(() => '')] : all);
    const style = b.small ? 'TableSmall' : 'TableText';
    const row = (cells: string[], head: boolean) =>
      `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${cells
        .map(
          (c, i) =>
            `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr>${para(c, style)}</w:tc>`,
        )
        .join('')}</w:tr>`;
    return (
      `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${TEXT_WIDTH}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="${b.head ? 1 : 0}" w:lastRow="0" w:firstColumn="${b.head ? 0 : 1}" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
      `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
      (b.head
        ? row(
            b.head.map((h) => run(h, '<w:b/>')),
            true,
          )
        : '') +
      b.rows
        .map((r) =>
          row(
            r.map((c, i) => inline(!b.head && i === 0 ? c.map((s) => ({ ...s, bold: true })) : c)),
            false,
          ),
        )
        .join('') +
      // Word joins tables that touch; the paragraph also gives the space below.
      `</w:tbl>${para('', 'TableText')}`
    );
  };

  const drawing = (alt: string, picture: DocxPicture | undefined): string => {
    if (!picture) return '';
    if (!media.includes(picture)) media.push(picture);
    const scale = Math.min(MAX_PICTURE.w / picture.width, MAX_PICTURE.h / picture.height);
    const cx = Math.round(picture.width * scale);
    const cy = Math.round(picture.height * scale);
    return para(picturePart(alt, picture, cx, cy));
  };
  const picturePart = (alt: string, picture: DocxPicture, cx: number, cy: number): string => {
    const id = ++pictures;
    const name = `id="${id}" name="Diagram ${id}" descr="${escape(alt)}"`;
    return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr ${name}/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr ${name}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPicture${media.indexOf(picture) + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  /** The company's logo, or the small mark beside the last line; without a paragraph of its own. */
  const small = (logo: Logo | undefined, alt: string, mm: { width: number; height: number }) => {
    if (!logo) return '';
    const picture = { png: bytesOf(logo.png), width: logo.width, height: logo.height };
    // Three pixels a millimetre: a small logo is not blown up.
    const box = { width: mm.width * 3, height: mm.height * 3 };
    const size = within(logo, mm.height < 10 ? { width: 1e9, height: box.height } : box);
    media.push(picture);
    return picturePart(alt, picture, Math.round(size.width * 12_000), Math.round(size.height * 12_000)); // prettier-ignore
  };

  const block = (b: Block): string => {
    switch (b.kind) {
      case 'heading':
        return heading(b.text, b.level);
      case 'text':
        return para(inline(b.text));
      case 'note':
        return para(inline(b.text), 'Quote');
      case 'list':
        // The numbers are text, so that every list starts at 1 again.
        return b.ordered
          ? b.items
              .map((i, k) =>
                para(
                  `${run(`${k + 1}.`)}<w:r><w:tab/></w:r>${inline(i)}`,
                  undefined,
                  '<w:tabs><w:tab w:val="left" w:pos="397"/></w:tabs><w:spacing w:before="40" w:after="40"/><w:ind w:left="397" w:hanging="397"/>',
                ),
              )
              .join('')
          : b.items.map((i) => para(inline(i), 'ListBullet')).join('');
      case 'table':
        return table(b);
      case 'code':
        return para(run(b.text), 'Code');
      case 'diagram':
        return drawing(b.alt, picture);
      case 'picture':
        return drawing(b.alt, drawn.get(b.svg));
      case 'step':
        return (
          para(
            run(`${b.done ? '☑' : '☐'} `) +
              run(b.title, '<w:b/>') +
              (b.note ? run(` ${b.note}`) : ''),
            undefined,
            '<w:keepNext/>',
          ) +
          para(inline(b.detail)) +
          b.blocks.map(block).join('')
        );
    }
  };

  const chapters = report.chapters
    .map((c) => heading(c.title, 1) + c.blocks.map(block).join(''))
    .join('');
  const f = report.footer;
  const body =
    (report.logo
      ? para(small(report.logo, report.company, LOGO_MM), undefined, '<w:spacing w:after="240"/>')
      : '') +
    para(run(report.title), 'Title') +
    (report.subtitle ? para(run(report.subtitle), 'Subtitle') : '') +
    report.facts.map(([k, v]) => para(run(`${k}: `) + run(v, '<w:b/>'), 'Facts')).join('') +
    report.intro
      .map((p, i) => para(run(p), undefined, i ? '' : '<w:spacing w:before="240"/>'))
      .join('') +
    (report.lead ?? []).map(block).join('') +
    // The overview, the emergency sheet and an order are short: they need no table of contents.
    (report.level === 'design' || report.level === 'full' ? toc(contents) : '') +
    chapters +
    para(
      (report.mark ? `${small(report.mark, MARK_ALT, { width: 4, height: 4 })}${run('  ')}` : '') +
        run(`${creditOf(f)}${f.disclaimer}`),
      'Disclaimer',
    ) +
    `<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;

  const part = (name: string, type: string) =>
    `<Override PartName="${name}" ContentType="application/vnd.openxmlformats-${type}+xml"/>`;
  const wml = 'officedocument.wordprocessingml';
  const rel = (id: string, type: string, target: string, external = false) =>
    `<Relationship Id="${id}" Type="${type}" Target="${escape(target)}"${external ? ' TargetMode="External"' : ''}/>`;
  const rels = (list: string) =>
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
  const stamp = `${now.toISOString().slice(0, 19)}Z`;

  return createZip(
    [
      {
        path: '[Content_Types].xml',
        data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${part('/word/document.xml', `${wml}.document.main`)}${part('/word/styles.xml', `${wml}.styles`)}${part('/word/numbering.xml', `${wml}.numbering`)}${part('/word/footer1.xml', `${wml}.footer`)}${part('/docProps/core.xml', 'package.core-properties')}</Types>`,
      },
      {
        path: '_rels/.rels',
        data: rels(
          rel('rId1', `${REL}/officeDocument`, 'word/document.xml') +
            rel(
              'rId2',
              'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
              'docProps/core.xml',
            ),
        ),
      },
      {
        path: 'docProps/core.xml',
        data: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escape(report.subtitle ? `${report.title}: ${report.subtitle}` : report.title)}</dc:title><dc:creator>${escape(report.company)}</dc:creator><dc:language>${report.locale}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`,
      },
      {
        path: 'word/document.xml',
        data: `${XML}<w:document ${NS}><w:body>${body}</w:body></w:document>`,
      },
      {
        path: 'word/_rels/document.xml.rels',
        data: rels(
          rel('rIdStyles', `${REL}/styles`, 'styles.xml') +
            rel('rIdNumbering', `${REL}/numbering`, 'numbering.xml') +
            rel('rIdFooter', `${REL}/footer`, 'footer1.xml') +
            media
              .map((_, i) => rel(`rIdPicture${i + 1}`, `${REL}/image`, `media/picture${i + 1}.png`))
              .join('') +
            links.map((href, i) => rel(`rIdLink${i + 1}`, `${REL}/hyperlink`, href, true)).join(''),
        ),
      },
      {
        path: 'word/styles.xml',
        data: styles(report.locale, report.level === 'emergency', report.color),
      },
      { path: 'word/numbering.xml', data: NUMBERING },
      {
        path: 'word/footer1.xml',
        data: footer([report.title, report.onPages].filter(Boolean).join(' · ')),
      },
      ...media.map((p, i) => ({ path: `word/media/picture${i + 1}.png`, data: p.png })),
    ],
    now,
  );
}

/** Column widths by content: long texts get the room, short values stay on one line. */
function columnWidths(rows: string[][]): number[] {
  const count = Math.max(...rows.map((r) => r.length));
  const need = Array.from({ length: count }, (_, c) =>
    Math.min(60, Math.max(6, ...rows.map((r) => (r[c] ?? '').length)) + 2),
  );
  return share(need);
}

/** The width of the text, shared out in these proportions. */
function share(need: number[]): number[] {
  const sum = need.reduce((a, b) => a + b, 0);
  const widths = need.map((n) => Math.floor((n / sum) * TEXT_WIDTH));
  widths[widths.length - 1]! += TEXT_WIDTH - widths.reduce((a, b) => a + b, 0);
  return widths;
}

/**
 * A table of contents field, already filled with links to the headings: Word would ask
 * before updating one by itself. “Update field” adds the page numbers.
 */
function toc(entries: { text: string; level: 1 | 2; id: number }[]): string {
  const char = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
  return entries
    .map((e, i) => {
      const start =
        i === 0
          ? `${char('begin')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r>${char('separate')}`
          : '';
      const end = i === entries.length - 1 ? char('end') : '';
      return para(
        `${start}<w:hyperlink w:anchor="_Toc${e.id}" w:history="1">${run(e.text)}</w:hyperlink>${end}`,
        `TOC${e.level}`,
      );
    })
    .join('');
}

const footer = (title: string) =>
  `${XML}<w:ftr ${NS}>${para(
    `${run(title)}<w:r><w:tab/></w:r><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>`,
    'Footer',
  )}</w:ftr>`;

const NUMBERING = `${XML}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="357" w:hanging="357"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

/** `compact`: the emergency sheet, small enough for two pages. */
function styles(locale: string, compact: boolean, color = ''): string {
  const ink = inkOf(color) && `<w:color w:val="${color.slice(1).toUpperCase()}"/>`;
  const style = (
    id: string,
    name: string,
    { p = '', r = '', base = 'Normal', next = '', type = 'paragraph' } = {},
  ) =>
    `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${base && `<w:basedOn w:val="${base}"/>`}${next && `<w:next w:val="${next}"/>`}<w:qFormat/>${p && `<w:pPr>${p}</w:pPr>`}${r && `<w:rPr>${r}</w:rPr>`}</w:style>`;
  const room = compact ? 0.4 : 1;
  const space = (before: number, after: number) =>
    `<w:spacing w:before="${Math.round(before * room)}" w:after="${Math.round(after * room)}"/>`;
  // Word counts in half points.
  const size = (pt: number) => {
    const half = Math.round(pt * 2 * (compact ? 0.82 : 1));
    return `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`;
  };
  const mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>';
  const title = (level: number, pt: number, before: number) =>
    style(`Heading${level}`, `heading ${level}`, {
      next: 'Normal',
      p: `<w:keepNext/><w:keepLines/>${space(before, 100)}<w:outlineLvl w:val="${level - 1}"/>`,
      r: `<w:b/>${level === 3 ? '' : ink}${size(pt)}`,
    });
  const border = (side: string) =>
    `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
  return `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>${size(11)}<w:lang w:val="${locale === 'de' ? 'de-DE' : 'en-US'}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${compact ? 50 : 120}" w:line="${compact ? 240 : 264}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders></w:tblPr></w:style>${[
    style('Title', 'Title', { next: 'Subtitle', p: space(0, 60), r: `<w:b/>${ink}${size(26)}` }),
    style('Subtitle', 'Subtitle', {
      next: 'Normal',
      p: space(0, 240),
      r: `<w:color w:val="595959"/>${size(14)}`,
    }),
    style('Facts', 'Document Facts', { p: space(0, 40) }),
    title(1, 18, 400),
    title(2, 13, 280),
    title(3, 11, 200),
    style('TOC1', 'toc 1', { p: space(100, 20) }),
    style('TOC2', 'toc 2', { p: `${space(0, 20)}<w:ind w:left="284"/>` }),
    style('ListBullet', 'List Bullet', {
      p: `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>${space(0, 60)}`,
    }),
    style('Quote', 'Quote', {
      p: `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="BFBFBF"/></w:pBdr><w:ind w:left="227"/>`,
      r: '<w:color w:val="404040"/>',
    }),
    style('TableText', 'Table Text', { p: space(40, 40), r: size(10) }),
    style('TableSmall', 'Table Text Small', { base: 'TableText', p: space(20, 20), r: size(8) }),
    style('Code', 'Code', {
      p: `<w:shd w:val="clear" w:color="auto" w:fill="F3F3F3"/><w:spacing w:before="60" w:after="160" w:line="240" w:lineRule="auto"/>`,
      r: `${mono}<w:noProof/>${size(8)}`,
    }),
    style('Disclaimer', 'Disclaimer', {
      p: space(480, 0),
      r: `<w:color w:val="595959"/>${size(8)}`,
    }),
    style('Footer', 'footer', {
      p: `<w:tabs><w:tab w:val="right" w:pos="${TEXT_WIDTH}"/></w:tabs>${space(0, 0)}`,
      r: `<w:color w:val="595959"/>${size(8)}`,
    }),
    style('Hyperlink', 'Hyperlink', {
      type: 'character',
      base: 'DefaultParagraphFont',
      r: '<w:color w:val="0563C1"/><w:u w:val="single"/>',
    }),
    style('CodeChar', 'Code Char', {
      type: 'character',
      base: 'DefaultParagraphFont',
      r: mono,
    }),
  ].join('')}</w:styles>`;
}
