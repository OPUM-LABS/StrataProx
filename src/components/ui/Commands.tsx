import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { copyText } from '../../lib/clipboard.ts';
import type { CommandLine } from '../../lib/commandBlocks.ts';

/** Compact, copyable command block (checklist steps, guides). */
export function Commands({
  text,
  lines,
  className = 'mt-2',
}: {
  text: string;
  /** Commands with what their comments said, shown under them and left out of the copy. */
  lines?: CommandLine[];
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const t = useT();
  return (
    // The button has its own column: over the text it would hide the end of a long command.
    <div
      className={`group flex min-w-0 items-start rounded-md bg-slate-100 dark:bg-slate-800/60 ${className}`}
    >
      <pre
        translate="no"
        // Long lines scroll sideways, so keyboard users must be able to reach the block.
        tabIndex={0}
        aria-label={t.app.ui.commandsLabel}
        className="min-w-0 flex-1 overflow-x-auto rounded-md px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 print:whitespace-pre-wrap"
      >
        {lines
          ? lines.map((line, i) => (
              <span key={i} className="block">
                <span className="block">{line.code}</span>
                {line.note && (
                  <span className="mb-1 block font-sans text-xs whitespace-normal text-slate-600 select-none dark:text-slate-400">
                    {line.note}
                  </span>
                )}
              </span>
            ))
          : text.split('\n').map((line, i) => (
              <span
                key={i}
                className={`block ${/^\s*#/.test(line) ? 'text-slate-600 dark:text-slate-400' : ''}`}
              >
                {line || ' '}
              </span>
            ))}
      </pre>
      <button
        type="button"
        onClick={async () => {
          if (await copyText(text)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
        className="m-1.5 inline-flex shrink-0 items-center gap-1 rounded bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-white dark:bg-slate-800/80 dark:text-slate-300 print:hidden"
        aria-label={t.app.ui.copyCommands}
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        {copied ? t.app.ui.copied : t.app.ui.copy}
      </button>
    </div>
  );
}
