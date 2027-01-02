// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ServerMark } from './ServerMark.tsx';
import { ChevronDown, Info, Lock } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import {
  isFolded,
  keepInView,
  registerSection,
  setFolded,
  useSections,
} from '../../lib/sections.ts';
import { useExpert } from '../../lib/expert.ts';
import { SectionInfoContext } from './sectionInfo.ts';
import { ShortContext, useQuiet } from './short.ts';
import { More } from './Info.tsx';
import { FindingDot } from './FindingDot.tsx';
import { Term, type GlossaryTerm } from './Term.tsx';
import { Unfold } from './Unfold.tsx';

interface FormSectionProps {
  /** Stable name, unique in its step: the rail's list and the folded state use it. */
  id: string;
  title: string;
  /** What the section asks, in plain words, as a line under the title. */
  question?: string;
  description?: ReactNode;
  children: ReactNode;
  field?: string;
  /**
   * Technical terms of this section, shown as one-sentence glossary tips beside the title; not in
   * the expert view.
   */
  terms?: GlossaryTerm[];
  /** Before the title: an icon, or the checkbox of a plan step. */
  lead?: ReactNode;
  /** After the title: tags, links or a button of the whole section. */
  aside?: ReactNode;
  /** Heading level: 3 for sections under a heading of their own. */
  level?: 2 | 3;
  /** Done: the title is struck through and the section starts folded. */
  done?: boolean;
  /** Folded until opened. */
  startsFolded?: boolean;
  /** Its turn has not come: closed, with this reason, and it cannot be opened yet. */
  locked?: string;
}

/**
 * A titled part of a page, in one frame: related fields in the wizard, a step of the plan. The header bar folds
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
  lead,
  aside,
  level = 2,
  done = false,
  startsFolded: given,
  locked,
}: FormSectionProps) {
  const t = useT();
  const quiet = useQuiet();
  const root = useRef<HTMLElement>(null);
  const bodyId = useId();
  const sections = useSections();
  const { marks } = sections;
  const info = useContext(SectionInfoContext)[id];
  const expert = useExpert();
  const inShort = useContext(ShortContext);
  const [explained, setExplained] = useState(false);
  const short = inShort && !explained;
  const startsFolded = given ?? (done || info?.folded === true);
  const open = !locked && !isFolded(sections, id, startsFolded);
  const Heading = `h${level}` as const;
  useEffect(
    () => registerSection(id, title, root.current!, startsFolded),
    [id, title, startsFolded],
  );

  const toggle = () => keepInView(root.current!, () => setFolded([id], open));

  return (
    <section
      ref={root}
      data-section={id}
      data-field={field}
      className="scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+1rem)] bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:border-slate-700"
    >
      <div className="sticky top-[calc(var(--header-h,4rem)+var(--guide-h,0px))] z-10 flex flex-wrap items-center gap-x-4 gap-y-1 bg-slate-100 pr-3 focus-within:z-[15] dark:bg-slate-800">
        {lead && <span className="-mr-4 flex items-center pl-3">{lead}</span>}
        <Heading className="min-w-0 flex-1 basis-40 text-base font-semibold sm:basis-60">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-disabled={locked ? true : undefined}
            onClick={locked ? undefined : toggle}
            className="flex w-full cursor-pointer aria-disabled:cursor-not-allowed items-center gap-2 rounded-sm px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            {locked ? (
              <Lock aria-hidden className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" />
            ) : (
              <ChevronDown
                aria-hidden
                className={`h-4 w-4 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`}
              />
            )}
            <span
              className={`min-w-0 break-words ${done ? 'font-medium text-slate-600 line-through dark:text-slate-400' : ''}`}
            >
              {title}
              {(locked ?? (!open && info?.text)) && (
                <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
                  {locked ?? info!.text}
                </span>
              )}
            </span>
            {!open && marks[id] && <FindingDot mark={marks[id]} />}
          </button>
        </Heading>
        {!open && !locked && info?.isDefault && (
          <span className="rounded-sm border border-slate-300 px-1.5 py-0.5 text-xs leading-4 text-slate-600 dark:border-slate-600 dark:text-slate-400">
            {t.common.sections.isDefault}
          </span>
        )}
        {aside && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 pl-3 text-xs">
            {aside}
          </span>
        )}
        {field && <ServerMark field={field} />}
        {inShort && open && (
          <button
            type="button"
            aria-pressed={explained}
            onClick={() => setExplained(!explained)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-accent-500 aria-pressed:font-semibold dark:text-slate-300 dark:hover:bg-slate-700 print:hidden"
          >
            <Info aria-hidden className="h-3.5 w-3.5" />
            {t.common.explain}
            <span className="sr-only">: {title}</span>
          </button>
        )}
        {open && terms && terms.length > 0 && (!expert || (inShort && explained)) && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 pl-3 text-xs text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1">
              <Info aria-hidden className="h-3.5 w-3.5" />
              {t.common.termsLabel}
            </span>
            {terms.map((term) => (
              <Term key={term} id={term}>
                {t.common.termName[term]}
              </Term>
            ))}
          </span>
        )}
      </div>
      <Unfold open={open} keep id={bodyId} data-section-body>
        <div className="px-4 pt-3 pb-5">
          {question && !short && (
            <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">{question}</p>
          )}
          {description && !short && quiet && (
            <div className="mb-3">
              <More>{description}</More>
            </div>
          )}
          {description && !short && !quiet && (
            <div className="mb-3 text-sm text-slate-600 dark:text-slate-400">{description}</div>
          )}
          <div className="flex flex-col gap-4">
            <ShortContext value={short}>{children}</ShortContext>
          </div>
        </div>
      </Unfold>
    </section>
  );
}
