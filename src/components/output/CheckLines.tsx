import { Check, CircleHelp, X } from 'lucide-react';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useT } from '../../i18n/index.ts';

const ICON = {
  pass: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  fail: { icon: X, className: 'text-red-600 dark:text-red-400' },
  unknown: { icon: CircleHelp, className: 'text-slate-500 dark:text-slate-400' },
} as const;

/** What passed, failed or is not known, one line each. */
export function CheckLines({
  lines,
  past = false,
}: {
  lines: CheckLine[];
  /** It was so at the last read; how it is now is not known. */
  past?: boolean;
}) {
  const c = useT().output.check;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {lines.map((l, i) => {
        const { icon: Icon, className } = ICON[l.state];
        const was = past && l.state === 'pass';
        return (
          <li key={i} className="flex items-start gap-2">
            <Icon
              className={`mt-0.5 h-4 w-4 shrink-0 ${was ? 'text-slate-400 dark:text-slate-500' : className}`}
              aria-hidden
            />
            <span className="sr-only">{was ? c.stateWas : c.state[l.state]}: </span>
            <span className="break-words">{l.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
