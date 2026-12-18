import { ServerMark } from './ServerMark.tsx';
import { Info } from 'lucide-react';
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
    <section data-field={field} className="border-t border-slate-200 py-5 dark:border-slate-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {field && <ServerMark field={field} />}
        </span>
        {terms && terms.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Info aria-hidden className="h-3.5 w-3.5" />
              {t.common.termsLabel}
            </span>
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
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </section>
  );
}
