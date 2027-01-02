// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Server } from 'lucide-react';
import { useLocale } from '../../i18n/index.ts';
import { blockText, commandBlocks } from '../../lib/commandBlocks.ts';
import { Commands } from './Commands.tsx';
import { InlineCode } from './InlineCode.tsx';

/**
 * The commands of a plan step as blocks per place they run on, with what is said about them
 * as text instead of comments. Each block copies on its own, without the explanations.
 */
export function StepCommands({ text }: { text: string }) {
  const locale = useLocale();
  const parts = commandBlocks(text, locale);
  // Only comments, such as a list of cables or addresses: shown as written.
  if (!parts.some((p) => p.kind === 'code')) return <Commands text={text} />;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {parts.map((p, i) =>
        p.kind === 'note' ? (
          <p key={i} className="text-sm text-slate-700 dark:text-slate-300">
            <InlineCode text={p.text} />
          </p>
        ) : (
          <div key={i} className="flex flex-col gap-1">
            {p.place && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Server className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" aria-hidden />
                {p.place}
              </p>
            )}
            <Commands text={blockText(p.lines)} lines={p.lines} className="" />
          </div>
        ),
      )}
    </div>
  );
}
