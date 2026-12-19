import { RotateCcw } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

interface OwnServersProps {
  title: string;
  note: string;
  field?: string;
  rows: { node: number; host: string; lines: string[] }[];
  /** Puts a server back to what all the others have. */
  onReset: (node: number) => void;
}

/**
 * Servers that differ from what the fields above say (v1.35), as an imported cluster has them:
 * what each one has, and a way back to the shared values. Nothing without any.
 */
export function OwnServers({ title, note, field, rows, onReset }: OwnServersProps) {
  const t = useT().wizard.ownServers;
  if (rows.length === 0) return null;
  return (
    <SubPanel title={title} field={field}>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.node} className="flex flex-wrap items-start gap-x-4 gap-y-1.5 px-4 py-2.5">
            <span className="w-32 shrink-0 pt-1 font-mono text-sm break-all" translate="no">
              {r.host}
            </span>
            <div className="min-w-48 flex-1 pt-1 text-sm">
              {r.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <Button
              variant="ghost"
              icon={<RotateCcw className="h-4 w-4" />}
              aria-label={t.resetAria(r.host)}
              onClick={() => onReset(r.node)}
            >
              {t.reset}
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{note}</p>
    </SubPanel>
  );
}
