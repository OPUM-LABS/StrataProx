import { ArrowRight, Check, CircleHelp } from 'lucide-react';
import type { UnknownCheck } from '../../engine/rulesEngine.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { useProject } from '../../store/projectStore.ts';

const action =
  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

/** Something no server told after an import: the user changes it or says that it is right. */
export function UnknownCard({ check }: { check: UnknownCheck }) {
  const c = useT().health.card;
  const mode = useProject((s) => s.config.meta.mode);
  const confirm = useProject((s) => s.confirmCheck);
  return (
    <li className="flex gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
      <CircleHelp
        className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug">{check.title}</p>
        <div className="mt-1 -ml-1.5 flex flex-wrap gap-1">
          <button
            type="button"
            className={action}
            onClick={() => goToField(check.step, check.field, mode)}
          >
            <ArrowRight className="h-3 w-3" aria-hidden />
            {c.goToSetting}
          </button>
          <button
            type="button"
            className={action}
            aria-label={c.confirmLabel(check.title)}
            onClick={() => confirm(check.ruleId)}
          >
            <Check className="h-3 w-3" aria-hidden />
            {c.confirm}
          </button>
        </div>
      </div>
    </li>
  );
}
