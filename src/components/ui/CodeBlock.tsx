// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, ChevronDown, Copy, Download } from 'lucide-react';
import { useId, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { copyText } from '../../lib/clipboard.ts';
import { downloadText } from '../../lib/download.ts';
import { Unfold } from './Unfold.tsx';

interface CodeBlockProps {
  title: string;
  code: string;
  /** Download file name; omit to hide the download button. */
  filename?: string;
  /** What the file holds, where that is not just the code. */
  saved?: string;
  description?: string;
  /** Limit the height and scroll inside (long previews). */
  scroll?: boolean;
  /** Start folded to the header (name, line count, show/copy/download). */
  foldable?: boolean;
}

const KEYWORDS =
  /^(\s*)(auto|iface|interface|router|hostname|frr|log|ip|no|service|line|net|ospf|pvecm|pveceph|apt|sed|migration:)\b/;

function highlight(line: string, i: number) {
  if (/^\s*[#!]/.test(line)) {
    return (
      <span key={i} className="text-slate-600 dark:text-slate-400">
        {line}
      </span>
    );
  }
  const m = KEYWORDS.exec(line);
  if (m) {
    return (
      <span key={i}>
        {m[1]}
        <span className="text-accent-700 dark:text-accent-400">{m[2]}</span>
        {line.slice(m[0].length)}
      </span>
    );
  }
  const opt = /^(\s+)([a-z0-9-]+)(\s.*)?$/.exec(line);
  if (opt) {
    return (
      <span key={i}>
        {opt[1]}
        <span className="text-slate-700 dark:text-slate-300">{opt[2]}</span>
        {opt[3]}
      </span>
    );
  }
  return <span key={i}>{line}</span>;
}

/** Read-only code/config viewer with copy and download. */
export function CodeBlock({
  title,
  code,
  filename,
  saved,
  description,
  scroll,
  foldable,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(!foldable);
  const bodyId = useId();
  const t = useT();
  const lines = code.replace(/\n$/, '').split('\n');

  return (
    <figure className="overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
      <figcaption
        className={`flex flex-wrap items-center gap-2 border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900 ${open ? 'border-b' : ''}`}
      >
        <div className="min-w-40 flex-1">
          <p className="truncate font-mono text-xs font-medium">{title}</p>
          {description && (
            <p className="text-xs text-slate-600 dark:text-slate-400">{description}</p>
          )}
        </div>
        {foldable && (
          <>
            <span className="text-xs text-slate-600 dark:text-slate-400">
              {t.output.view.lines(lines.length)}
            </span>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                aria-hidden
              />
              {open ? t.output.view.hide : t.output.view.show}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={async () => {
            if (await copyText(code)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }
          }}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? t.app.ui.copied : t.app.ui.copy}
        </button>
        {filename && (
          <button
            type="button"
            onClick={() => downloadText(filename, saved ?? code)}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 print:hidden"
          >
            <Download className="h-3.5 w-3.5" />
            {t.app.ui.download}
          </button>
        )}
      </figcaption>
      <Unfold open={open} keep id={bodyId}>
        <pre
          translate="no"
          // Long lines scroll sideways in every block, so keyboard users must be able to reach it.
          tabIndex={0}
          aria-label={title}
          className={`overflow-x-auto bg-white p-4 ${scroll ? 'max-h-[36rem] overflow-y-auto' : ''} font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200 print:whitespace-pre-wrap`}
        >
          <code>
            {lines.map((l, i) => (
              <span key={i} className="block">
                {highlight(l, i)}
                {'\n'}
              </span>
            ))}
          </code>
        </pre>
      </Unfold>
    </figure>
  );
}
