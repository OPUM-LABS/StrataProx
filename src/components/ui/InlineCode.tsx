// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { guiPaths } from '../../lib/commandBlocks.ts';

/** Text with the paths through the GUI as the names to click, one after the other. */
function GuiPaths({ text }: { text: string }) {
  return text
    .split(/\*\*([^*]+)\*\*/)
    .map((part, i) =>
      i % 2 === 1 ? <strong key={i}>{part}</strong> : <Paths key={i} text={part} />,
    );
}

function Paths({ text }: { text: string }) {
  return guiPaths(text).map((part, i) =>
    typeof part === 'string' ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <span key={i} className="inline-flex flex-wrap items-center gap-0.5 align-baseline">
        {part.map((name, j) => (
          <Fragment key={j}>
            {j > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" aria-label="→" />}
            <span className="rounded border border-slate-300 bg-white px-1 text-[0.92em] font-medium whitespace-nowrap dark:border-slate-700 dark:bg-slate-900">
              {name}
            </span>
          </Fragment>
        ))}
      </span>
    ),
  );
}

/** An option such as `--apply` is not broken after its dashes: read aloud or typed it is one word. */
export function WholeWords({ text }: { text: string }) {
  return text.split(/(\s+)/).map((word, i) =>
    word.length <= 24 && word.includes('-') ? (
      <span key={i} className="whitespace-nowrap">
        {word}
      </span>
    ) : (
      word
    ),
  );
}

/** Renders text with `backtick` spans as inline code, and paths through the GUI as such. */
export function InlineCode({ text }: { text: string }) {
  const parts = text.split(/`([^`]+)`/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <code
            translate="no"
            key={i}
            className="rounded bg-slate-100 px-1 py-px font-mono text-[0.92em] wrap-anywhere dark:bg-slate-800"
          >
            <WholeWords text={p} />
          </code>
        ) : (
          <GuiPaths key={i} text={p} />
        ),
      )}
    </>
  );
}
