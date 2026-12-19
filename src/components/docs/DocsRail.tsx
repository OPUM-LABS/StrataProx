import { useT } from '../../i18n/index.ts';
import { openSectionOf } from '../../lib/sections.ts';
import { useReport } from './useReport.ts';

/** The left column of the Documentation page: the document's chapters, each a jump to it. */
export function DocsRail() {
  const { report } = useReport();
  const t = useT();
  return (
    <nav aria-label={t.output.docs.chaptersNav} className="print:hidden">
      <ol className="flex gap-1 overflow-x-auto lg:flex-col">
        {report.chapters.map((c) => (
          <li key={c.id} className="shrink-0">
            <a
              href={`#docs-${c.id}`}
              onClick={(e) => {
                // The hash is the router's: scroll instead of navigating.
                e.preventDefault();
                const chapter = document.getElementById(`docs-${c.id}`);
                if (!chapter) return;
                openSectionOf(chapter);
                setTimeout(() => chapter.scrollIntoView({ block: 'start' }), 0);
              }}
              className="block rounded-lg px-3 py-1.5 text-sm whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-900"
            >
              {c.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
