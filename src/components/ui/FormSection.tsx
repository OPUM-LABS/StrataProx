import type { ReactNode } from 'react';

interface FormSectionProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  field?: string;
}

/** A titled group of related fields inside a wizard step. */
export function FormSection({ title, description, children, field }: FormSectionProps) {
  return (
    <section
      data-field={field}
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && (
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      )}
      <div className="mt-4 flex flex-col gap-5">{children}</div>
    </section>
  );
}
