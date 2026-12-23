import { goToElement } from '../../lib/focusField.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { goToSection, openSectionOf } from '../../lib/sections.ts';

/**
 * A left column of jumps to the parts of a page; `id` is a section's or an element's id.
 * With a `heading` it is a group of its own, set in under it, e.g. the parts of a document.
 */
export function JumpRail({
  label,
  heading,
  mark,
  lang,
  items,
  page,
}: {
  label: string;
  heading?: string;
  /** Beside the heading, e.g. the language of the items. */
  mark?: string;
  /** Language of the items, when it can differ from the app's. */
  lang?: string;
  items: { id: string; title: string }[];
  /** The page they are on, when this column stands beside other pages too. */
  page?: string;
}) {
  return (
    <nav aria-label={label} className="print:hidden">
      {heading && (
        <p className="mb-1 flex items-center gap-2 px-3 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
          {heading}
          {mark && (
            <span className="rounded-sm border border-slate-300 px-1 font-mono text-[10px] dark:border-slate-700">
              {mark}
            </span>
          )}
        </p>
      )}
      <ol
        lang={lang}
        className={`flex gap-1 overflow-x-auto lg:flex-col ${heading ? 'lg:ml-3 lg:border-l lg:border-slate-300 lg:dark:border-slate-700' : ''}`}
      >
        {items.map((c) => (
          <li key={c.id} className="shrink-0">
            <a
              href={`#${c.id}`}
              onClick={(e) => {
                // The hash is the router's: scroll instead of navigating.
                e.preventDefault();
                const target = document.getElementById(c.id);
                if (!target && page && window.location.hash !== page)
                  return goToElement(page, [
                    `#${CSS.escape(c.id)}, [data-section="${CSS.escape(c.id)}"]`,
                  ]);
                if (!target) return goToSection(c.id);
                openSectionOf(target);
                scrollToElement(target);
              }}
              className="block rounded-lg px-3 py-1.5 text-sm whitespace-nowrap text-slate-600 lg:whitespace-normal transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-900"
            >
              {c.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
