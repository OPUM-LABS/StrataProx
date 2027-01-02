// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Fragment, type ReactNode } from 'react';
import type { Block, Rich } from '../../engine/report/model.ts';
import { guiPaths, type CommandLine } from '../../lib/commandBlocks.ts';
import { useExpert } from '../../lib/expert.ts';
import { commandsOf } from '../../lib/stepCommands.ts';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { CommandStep } from './CommandStep.tsx';

/** A part of a document as a part of the app: the same words, in the app's own look. */
export function SheetBlocks({ blocks }: { blocks: readonly Block[] }) {
  const expert = useExpert();
  return blocks.map((b, i) => <Fragment key={i}>{one(b, expert)}</Fragment>);
}

/** The code in a piece of text. */
const codeIn = (rich: Rich): string[] => rich.filter((s) => s.code).map((s) => s.text);

/** A table of commands that only look, with what they should say: they copy as one. */
function commandTable(b: Extract<Block, { kind: 'table' }>): CommandLine[] | null {
  const lines = b.rows.map(([cmd, says]) => ({
    code: commandsOf(codeIn(cmd ?? [])).looks[0] ?? '',
    note: `${b.head?.[1] ?? ''}: ${(says ?? []).map((s) => s.text).join('')}`,
  }));
  return b.head?.length === 2 && lines.length > 0 && lines.every((l) => l.code) ? lines : null;
}

function one(b: Block, expert: boolean): ReactNode {
  switch (b.kind) {
    case 'heading':
      return <h4 className="text-sm font-semibold">{b.text}</h4>;
    case 'text':
    case 'note':
      return (
        <p className="max-w-prose text-sm">
          <Words rich={b.text} />
        </p>
      );
    case 'list': {
      const Tag = b.ordered ? 'ol' : 'ul';
      return (
        <Tag
          className={`flex flex-col gap-1.5 pl-5 text-sm ${b.ordered ? 'list-decimal' : 'list-disc'}`}
        >
          {b.items.map((x, i) => (
            <li key={i}>
              <CommandStep commands={commandsOf(codeIn(x))}>
                <Words rich={x} />
              </CommandStep>
            </li>
          ))}
        </Tag>
      );
    }
    case 'table': {
      const lines = expert ? commandTable(b) : null;
      if (lines)
        return <Commands text={lines.map((l) => l.code).join('\n')} lines={lines} className="" />;
      return (
        <PhoneTable>
          <table className="w-full text-left text-sm">
            {b.head && (
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  {b.head.map((h, i) => (
                    <th
                      key={i}
                      scope="col"
                      className="py-1.5 pr-4 text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {b.rows.map((r, i) => (
                <tr
                  key={i}
                  className="border-b border-slate-200 last:border-0 dark:border-slate-800"
                >
                  {r.map((c, k) => (
                    <td key={k} className="py-1.5 pr-4 align-top">
                      <Words rich={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneTable>
      );
    }
    default:
      return null;
  }
}

function Words({ rich }: { rich: Rich }) {
  return rich.map((s, i) => {
    if (s.href?.startsWith('https://'))
      return (
        <a
          key={i}
          href={s.href}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
        >
          {s.text}
        </a>
      );
    if (s.code) return <InlineCode key={i} text={`\`${s.text}\``} />;
    // Its paths through the GUI show as such.
    const words = guiPaths(s.text).length > 1 ? <InlineCode text={s.text} /> : s.text;
    return s.bold ? <strong key={i}>{words}</strong> : <Fragment key={i}>{words}</Fragment>;
  });
}
