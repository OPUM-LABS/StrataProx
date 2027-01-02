// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Info, Plus, Terminal, TriangleAlert } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { summarizeOutput, type OutputLine, type OutputMark } from '../../lib/scriptOutput.ts';

const ICONS: Record<Exclude<OutputMark, 'text'>, { icon: typeof Check; className: string }> = {
  ok: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  change: { icon: Plus, className: 'text-accent-600 dark:text-accent-400' },
  command: { icon: Terminal, className: 'text-slate-500 dark:text-slate-400' },
  problem: { icon: TriangleAlert, className: 'text-red-600 dark:text-red-400' },
  note: { icon: Info, className: 'text-slate-500 dark:text-slate-400' },
};

function Line({ line, mono }: { line: OutputLine; mono: boolean }) {
  const t = useT().service.deploy.summary;
  const known = line.mark === 'text' ? null : ICONS[line.mark];
  return (
    <li className="flex items-start gap-2">
      {known ? (
        <known.icon className={`mt-0.5 h-4 w-4 shrink-0 ${known.className}`} aria-hidden />
      ) : (
        <span className="w-4 shrink-0" />
      )}
      <span className="min-w-0 break-words">
        {line.mark !== 'text' && <span className="sr-only">{t.marks[line.mark]}: </span>}
        <span
          className={
            line.mark === 'command'
              ? 'font-mono text-xs'
              : line.mark === 'problem'
                ? 'text-red-700 dark:text-red-400'
                : ''
          }
        >
          {line.text}
        </span>
        {line.details.map((d, i) => (
          <span
            key={i}
            className={`block text-xs text-slate-600 dark:text-slate-400 ${mono ? 'font-mono break-words' : ''}`}
          >
            {d}
          </span>
        ))}
        {line.diff && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-400">
              {t.diff}
            </summary>
            <pre className="mt-1 overflow-x-auto rounded bg-slate-100 px-2 py-1 font-mono text-xs dark:bg-slate-800/60">
              {line.diff.join('\n')}
            </pre>
          </details>
        )}
      </span>
    </li>
  );
}

/** The output of a script by its sections: problems and changes open, the rest folded. */
export function ScriptSummary({
  text,
  mono = false,
  going = false,
}: {
  text: string;
  /** It still runs, or asks something: nothing is all right yet. */
  going?: boolean;
  /** The details of its lines are commands. */
  mono?: boolean;
}) {
  const t = useT().service.deploy.summary;
  const sections = summarizeOutput(text);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {sections.map((s, i) => {
        const lines = (
          <ul className="mt-1 flex flex-col gap-1">
            {s.lines.map((l, j) => (
              <Line key={j} line={l} mono={mono} />
            ))}
          </ul>
        );
        if (!s.title) return <div key={i}>{lines}</div>;
        // A command alone tells only that something runs or would run.
        const right = s.lines.some((l) => l.mark === 'ok' || l.mark === 'note');
        const quiet = s.lines.every((l) => l.mark !== 'command');
        const counts =
          [
            s.problems > 0 && t.problems(s.problems),
            s.changes > 0 && t.changes(s.changes),
            s.open && t.stillOpen,
          ]
            .filter(Boolean)
            .join(', ') ||
          (right && quiet && !(going && i === sections.length - 1) ? t.allRight : '');
        return (
          <details
            key={i}
            open={s.problems > 0 || s.changes > 0 || s.open || i === sections.length - 1}
          >
            <summary className="cursor-pointer">
              <span className="font-medium">{s.title}</span>
              <span
                className={
                  s.problems > 0
                    ? 'text-red-700 dark:text-red-400'
                    : s.open
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-400'
                }
              >
                {counts && ` · ${counts}`}
              </span>
            </summary>
            <div className="pl-4">{lines}</div>
          </details>
        );
      })}
    </div>
  );
}
