import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { copyText } from '../../lib/clipboard.ts';

/** Compact, copyable command block (checklist steps, guides). */
export function Commands({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const t = useT();
  return (
    <div className="group relative mt-2">
      <pre
        translate="no"
        // Long lines scroll sideways, so keyboard users must be able to reach the block.
        tabIndex={0}
        aria-label={t.app.ui.commandsLabel}
        className="overflow-x-auto rounded-md bg-slate-100 px-3 py-2 pr-16 font-mono text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200 print:whitespace-pre-wrap"
      >
        {text.split('\n').map((line, i) => (
          <span
            key={i}
            className={`block ${/^\s*#/.test(line) ? 'text-slate-600 dark:text-slate-400' : ''}`}
          >
            {line || ' '}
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
        className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-white dark:bg-slate-800/80 dark:text-slate-300 print:hidden"
        aria-label={t.app.ui.copyCommands}
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        {copied ? t.app.ui.copied : t.app.ui.copy}
      </button>
    </div>
  );
}
