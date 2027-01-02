// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, ChevronRight, CircleHelp, X } from 'lucide-react';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { LINE_HELP, type HelpId } from '../../engine/lineHelp.ts';
import { useT } from '../../i18n/index.ts';
import { lineGo } from '../../lib/lineHelpGo.ts';
import { useProject } from '../../store/projectStore.ts';
import { goToElement } from '../../lib/focusField.ts';
import { goToPart } from '../../lib/places.ts';
import { toHash } from '../../lib/routes.ts';
import { FreshTag } from '../ui/FreshTag.tsx';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const ICON = {
  pass: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  fail: { icon: X, className: 'text-red-600 dark:text-red-400' },
  unknown: { icon: CircleHelp, className: 'text-slate-500 dark:text-slate-400' },
} as const;

/** What passed, failed or is not known, one line each. */
export function CheckLines({
  lines,
  past = false,
  rows = false,
}: {
  lines: CheckLine[];
  /** It was so at the last read; how it is now is not known. */
  past?: boolean;
  /** As lines of a `LineBox`. */
  rows?: boolean;
}) {
  const c = useT().output.check;
  return (
    <ul
      className={`text-sm ${rows ? 'divide-y divide-slate-200 dark:divide-slate-800' : 'flex flex-col gap-1'}`}
    >
      {lines.map((l, i) => {
        const { icon: Icon, className } = ICON[l.state];
        const was = past && l.state === 'pass';
        return (
          <li key={i} className={`flex items-start ${rows ? 'gap-2.5 px-3 py-2' : 'gap-2'}`}>
            <Icon
              className={`mt-0.5 h-4 w-4 shrink-0 ${was ? 'text-slate-400 dark:text-slate-500' : className}`}
              aria-hidden
            />
            <span className="sr-only">{was ? c.stateWas : c.state[l.state]}: </span>
            {l.help ? (
              <Explained line={l} help={l.help} wide={rows} />
            ) : (
              <span className="break-words">
                {l.text}
                {l.fresh && <FreshTag />}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const URGENCY = {
  now: 'bg-red-500/15 text-red-800 dark:text-red-300',
  today: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  week: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
} as const;

/** A line that opens: how urgent it is, what it means, what to do and where. */
function Explained({ line, help, wide }: { line: CheckLine; help: HelpId; wide: boolean }) {
  const t = useT().engine.lineHelp;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const go = lineGo(line, config, change);
  const { means, todo } = t.lines[help];
  const urgency = LINE_HELP[help];
  const link =
    'cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
  return (
    <details className="group/line min-w-0 flex-1">
      <summary className="flex cursor-pointer list-none flex-wrap items-start gap-x-2 gap-y-0.5 focus-visible:outline-2 focus-visible:outline-accent-500">
        <span className={`min-w-0 break-words ${wide ? 'flex-1 font-medium' : ''}`}>
          {line.brief?.text ?? line.text}
          {line.fresh && <FreshTag />}
        </span>
        {line.state === 'fail' && (
          <span className={`rounded px-1.5 text-xs leading-5 font-medium ${URGENCY[urgency]}`}>
            {t.urgency[urgency]}
          </span>
        )}
        <ChevronRight
          className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open/line:rotate-90"
          aria-hidden
        />
      </summary>
      <dl className="mt-1 mb-2 flex max-w-prose flex-col gap-1.5 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
        {line.brief && <dd className="wrap-anywhere">{line.brief.names.join(', ')}</dd>}
        <div>
          <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{t.means}</dt>
          <dd>
            <InlineCode text={means} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{t.todo}</dt>
          <dd>
            <InlineCode text={todo} />
            {line.command && <Commands text={line.command} className="mt-1.5" />}
          </dd>
        </div>
        {go && (
          <div>
            {'part' in go ? (
              <button type="button" className={link} onClick={() => goToPart(go.part)}>
                {t.go}
              </button>
            ) : go.at ? (
              <button
                type="button"
                className={link}
                onClick={() => goToElement(toHash(go.route), [go.at!])}
              >
                {t.go}
              </button>
            ) : (
              <a className={link} href={toHash(go.route)}>
                {t.go}
              </a>
            )}
          </div>
        )}
      </dl>
    </details>
  );
}
