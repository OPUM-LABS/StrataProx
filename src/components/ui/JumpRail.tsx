import { goToSection, openSectionOf } from '../../lib/sections.ts';

/** A left column of jumps to the parts of a page; `id` is a section's or an element's id. */
export function JumpRail({
  label,
  items,
}: {
  label: string;
  items: { id: string; title: string }[];
}) {
  return (
    <nav aria-label={label} className="print:hidden">
      <ol className="flex gap-1 overflow-x-auto lg:flex-col">
        {items.map((c) => (
          <li key={c.id} className="shrink-0">
            <a
              href={`#${c.id}`}
              onClick={(e) => {
                // The hash is the router's: scroll instead of navigating.
                e.preventDefault();
                const target = document.getElementById(c.id);
                if (!target) return goToSection(c.id);
                openSectionOf(target);
                setTimeout(() => target.scrollIntoView({ block: 'start' }), 0);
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
