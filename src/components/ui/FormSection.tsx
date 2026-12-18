import { ServerMark } from './ServerMark.tsx';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { Term, type GlossaryTerm } from './Term.tsx';

interface FormSectionProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  field?: string;
  /** Technical terms of this section, shown as one-sentence glossary tips beside the title. */
  terms?: GlossaryTerm[];
}

/** A titled group of related fields inside a wizard step. */
export function FormSection({ title, description, children, field, terms }: FormSectionProps) {
  const t = useT();
  return (
    <section
      data-field={field}
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {field && <ServerMark field={field} />}
        </span>
        {terms && terms.length > 0 && (
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            {terms.map((id) => (
              <Term key={id} id={id} align="end">
                {t.common.termName[id]}
              </Term>
            ))}
          </span>
        )}
      </div>
      {description && (
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
      )}
      <div className="mt-4 flex flex-col gap-5">{children}</div>
    </section>
  );
}
