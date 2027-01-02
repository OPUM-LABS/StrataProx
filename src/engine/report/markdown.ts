// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { code } from '../markdownExport.ts';
import type { Block, Report, Rich } from './model.ts';

/** A document as Markdown (CommonMark with tables and task lists). */

/** Prose that must not turn into marks, e.g. a name with an asterisk in the introduction. */
const escape = (s: string) =>
  s
    .replace(/[\\`*[\]<]/g, '\\$&')
    .replace(/(^|[^\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, (m) => m.replace('_', '\\_'));
/** A line of its own: also no heading, list or quote by accident. */
const line = (s: string) => s.replace(/^(\s*)([#>+-]|\d+[.)])(?=\s|$)/, '$1\\$2');

function inline(r: Rich): string {
  return r
    .map((s) => {
      if (s.code) {
        const tick = s.text.includes('`') ? '``' : '`';
        return tick + s.text + tick;
      }
      // Marks must touch the words, so spaces at the edges stay outside.
      const [, before = '', text = '', after = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s.text) ?? [];
      if (!text) return s.text;
      let out = escape(text);
      if (s.href) out = `[${out}](${s.href})`;
      if (s.italic) out = `_${out}_`;
      if (s.bold) out = `**${out}**`;
      return before + out + after;
    })
    .join('');
}

const cell = (r: Rich) => inline(r).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function block(b: Block, chapterLevel: number, picture: string): string {
  switch (b.kind) {
    case 'heading':
      return `${'#'.repeat(chapterLevel + b.level - 1)} ${escape(b.text)}`;
    case 'text':
      return line(inline(b.text));
    case 'note':
      return `> ${inline(b.text)}`;
    case 'list':
      return b.items.map((i, k) => `${b.ordered ? `${k + 1}.` : '-'} ${inline(i)}`).join('\n');
    case 'table': {
      const head = b.head ?? (b.rows[0] ?? []).map(() => '');
      return [
        `| ${head.map((h) => escape(h).replace(/\|/g, '\\|')).join(' | ')} |`,
        `| ${head.map(() => '---').join(' | ')} |`,
        ...b.rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
      ].join('\n');
    }
    case 'code':
      return code(b.text, b.lang === 'text' ? '' : b.lang);
    case 'diagram':
      // A Markdown file has no pictures of its own; they are in the ZIP.
      return `![${escape(b.alt)}](${picture})`;
    case 'picture':
      return `![${escape(b.alt)}](${b.file})`;
    case 'step':
      return [
        `- [${b.done ? 'x' : ' '}] **${escape(b.title)}**${b.note ? ` _${escape(b.note)}_` : ''} — ${inline(b.detail)}`,
        ...b.blocks.map((x) => block(x, chapterLevel, picture).replace(/^(?=.)/gm, '  ')),
      ].join('\n\n');
  }
}

/** `alone`: the file goes out without the pictures beside it, so it must not point to them. */
export function reportMarkdown(report: Report, alone = false): string {
  const f = report.footer;
  return (
    [
      `# ${escape(report.title)}`,
      `**${escape(report.subtitle)}**`,
      report.facts.map(([k, v]) => `- ${k}: ${escape(v)}`).join('\n'),
      ...report.intro.map((p) => line(escape(p))),
      ...report.chapters.flatMap((c) => {
        const blocks = c.blocks.filter(
          (b) => !alone || (b.kind !== 'diagram' && b.kind !== 'picture'),
        );
        // One that only had pictures would be a heading over nothing.
        return blocks.length === 0 && c.blocks.length > 0
          ? []
          : [`## ${escape(c.title)}`, ...blocks.map((b) => block(b, 2, report.diagramFile))];
      }),
      '---',
      f.madeBy && `${f.madeBy} [${f.org}](${f.orgUrl})`,
      `_${f.disclaimer}_`,
    ]
      .filter(Boolean)
      .join('\n\n')
      .replace(/[ \t]+$/gm, '') + '\n'
  );
}
