import { ServerMark } from './ServerMark.tsx';
import { ChevronDown, Info } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { registerSection, setFolded, useSections } from '../../lib/sections.ts';
import { FindingDot } from './FindingDot.tsx';
import { Term, type GlossaryTerm } from './Term.tsx';

interface FormSectionProps {
  /** Stable name, unique in its step: the rail's list and the folded state use it. */
  id: string;
  title: string;
  /** What the section asks, in plain words, as a line under the title. */
  question?: string;
  description?: ReactNode;
  children: ReactNode;
  field?: string;
  /** Technical terms of this section, shown as one-sentence glossary tips beside the title. */
  terms?: GlossaryTerm[];
}

/**
 * A titled group of related fields inside a wizard step, in one frame. The header bar folds
 * it and stays below the top bar while its content scrolls, so it is always clear which
 * section a field belongs to. A folded section stays mounted, so findings in it still count.
 */
export function FormSection({
  id,
  title,
  question,
  description,
  children,
  field,
  terms,
}: FormSectionProps) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  const bodyId = useId();
  const { folded, marks } = useSections();
  const open = !folded.has(id);
  useEffect(() => registerSection(id, title, root.current!), [id, title]);

  const toggle = () => {
    const el = root.current!;
    // Folded from the stuck header, the section shrinks to a spot above the window: go there.
    const stuck =
      open &&
      el.getBoundingClientRect().top < el.firstElementChild!.getBoundingClientRect().top - 1;
    setFolded([id], open);
    if (stuck) setTimeout(() => el.scrollIntoView({ block: 'start' }), 0);
  };

  return (
    <section
      ref={root}
      data-section={id}
      data-field={field}
      className="scroll-mt-[calc(var(--header-h,4rem)+1rem)] rounded-sm border border-slate-300 dark:border-slate-700"
    >
      <div className="sticky top-[var(--header-h,4rem)] z-10 flex flex-wrap items-center gap-x-4 gap-y-1 bg-slate-200 pr-3 focus-within:z-[15] dark:bg-slate-800">
        <h2 className="min-w-0 flex-1 basis-60 text-base font-semibold">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={toggle}
            className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`}
            />
            {title}
            {!open && marks[id] && <FindingDot mark={marks[id]} />}
          </button>
        </h2>
        {field && <ServerMark field={field} />}
        {terms && terms.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 pl-3 text-xs text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1">
              <Info aria-hidden className="h-3.5 w-3.5" />
              {t.common.termsLabel}
            </span>
            {terms.map((term) => (
              <Term key={term} id={term} align="end">
                {t.common.termName[term]}
              </Term>
            ))}
          </span>
        )}
      </div>
      <div id={bodyId} data-section-body hidden={!open} className="px-4 pt-3 pb-5">
        {question && <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">{question}</p>}
        {description && (
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        )}
        <div className="flex flex-col gap-4">{children}</div>
      </div>
    </section>
  );
}
