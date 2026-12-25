import { Fragment, type ReactNode } from 'react';
import type { Block, Rich } from '../../engine/report/model.ts';
import { guiPaths } from '../../lib/commandBlocks.ts';
import { InlineCode } from '../ui/InlineCode.tsx';

/** A part of a document as a part of the app: the same words, in the app's own look. */
export function SheetBlocks({ blocks }: { blocks: readonly Block[] }) {
  return blocks.map((b, i) => <Fragment key={i}>{one(b)}</Fragment>);
}

function one(b: Block): ReactNode {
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
          className={`flex max-w-prose flex-col gap-1.5 pl-5 text-sm ${b.ordered ? 'list-decimal' : 'list-disc'}`}
        >
          {b.items.map((x, i) => (
            <li key={i}>
              <Words rich={x} />
            </li>
          ))}
        </Tag>
      );
    }
    case 'table':
      return (
        <div className="overflow-x-auto">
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
        </div>
      );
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
