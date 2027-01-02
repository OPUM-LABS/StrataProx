// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { creditOf } from './brand.ts';
import type { Block, Report, Rich } from './model.ts';

/**
 * A document as HTML for the clipboard, to paste into OneNote, Outlook or Teams. Those keep
 * headings, lists and tables but no style sheet, so the few styles are on the elements. The
 * diagram is left out: pasted pictures arrive in none or only some of them.
 */

const escape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const MONO = 'font-family:Consolas,monospace;font-size:9.5pt';
const CELL = 'border:1px solid #bfbfbf;padding:4px 8px;text-align:left;vertical-align:top';

function inline(r: Rich): string {
  return r
    .map((s) => {
      let out = escape(s.text);
      if (s.code) out = `<code style="${MONO}">${out}</code>`;
      if (s.href?.startsWith('https://')) out = `<a href="${escape(s.href)}">${out}</a>`;
      if (s.italic) out = `<i>${out}</i>`;
      if (s.bold) out = `<b>${out}</b>`;
      return out;
    })
    .join('');
}

function block(b: Block): string {
  switch (b.kind) {
    case 'heading':
      return `<h${b.level + 1}>${escape(b.text)}</h${b.level + 1}>`;
    case 'text':
      return `<p>${inline(b.text)}</p>`;
    case 'note':
      return `<p><i>${inline(b.text)}</i></p>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag}>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
    }
    case 'table': {
      const head = b.head
        ? `<tr>${b.head.map((h) => `<th style="${CELL};background:#eeeeee">${escape(h)}</th>`).join('')}</tr>`
        : '';
      const rows = b.rows.map(
        (r) =>
          `<tr>${r
            .map((c, i) => {
              const text = inline(c);
              return `<td style="${CELL}">${!b.head && i === 0 ? `<b>${text}</b>` : text}</td>`;
            })
            .join('')}</tr>`,
      );
      return `<table style="border-collapse:collapse">${head}${rows.join('')}</table>`;
    }
    case 'code':
      return `<pre style="${MONO};background:#f3f3f3;padding:6px">${escape(b.text)}</pre>`;
    case 'diagram':
    case 'picture':
      return '';
    case 'step':
      return `<p>${b.done ? '☑' : '☐'} <b>${escape(b.title)}</b> ${escape(b.note)}<br>${inline(b.detail)}</p>${b.blocks.map(block).join('')}`;
  }
}

export function reportHtml(report: Report): string {
  const f = report.footer;
  const chapters = report.chapters
    .map((c) => ({ title: c.title, html: c.blocks.map(block).join('\n') }))
    .filter((c) => c.html)
    .map((c) => `<h2>${escape(c.title)}</h2>\n${c.html}`);
  return [
    `<h1>${escape(report.title)}</h1>`,
    `<p><b>${escape(report.subtitle)}</b></p>`,
    `<p>${report.facts.map(([k, v]) => `${escape(k)}: ${escape(v)}`).join('<br>')}</p>`,
    ...report.intro.map((p) => `<p>${escape(p)}</p>`),
    ...chapters,
    `<p><small>${escape(`${creditOf(f)}${f.disclaimer}`)}</small></p>`,
  ].join('\n');
}
