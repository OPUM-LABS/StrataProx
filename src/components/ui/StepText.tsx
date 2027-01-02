// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { textBlocks } from '../../lib/textBlocks.ts';
import { InlineCode } from './InlineCode.tsx';

/** The text of a step: paragraphs, points and numbered steps, as it is written. */
export function StepText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`flex max-w-3xl flex-col gap-2 wrap-anywhere ${className}`}>
      {textBlocks(text).map((b, i) => {
        if (b.kind === 'text')
          return (
            <p key={i} className="whitespace-pre-line">
              <InlineCode text={b.text} />
            </p>
          );
        const List = b.ordered ? 'ol' : 'ul';
        return (
          <List
            key={i}
            className={`flex flex-col gap-1.5 pl-5 marker:text-slate-500 ${b.ordered ? 'list-decimal marker:font-semibold' : 'list-disc'}`}
          >
            {b.items.map((x) => (
              <li key={x} className="pl-1">
                <InlineCode text={x} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
