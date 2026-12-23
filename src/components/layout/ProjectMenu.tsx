import { Check, FolderOpen, LayoutGrid, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/** Projects in the menu, the open one among them; the others are on the Projects page. */
const RECENT = 5;

const ITEM =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800';

/**
 * The project menu in the top bar: the latest projects to switch between, a new one, and the way
 * to the Projects page with everything else. A disclosure: Escape or a click outside closes it
 * and focus goes back to its button.
 */
export function ProjectMenu({
  onResult,
  onCreate,
  making,
  onOpened,
}: {
  /** Called after the open project changed (to report a failure). */
  onResult: (result: LibraryResult) => void;
  onCreate: () => void;
  /** A new project is in the making: none of these is the one on the page. */
  making: boolean;
  /** Shows the open project, from a page that makes a new one. */
  onOpened: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const index = useLibraryIndex();
  // The open project's name and date are live in the store.
  const liveName = useProject((s) => s.config.meta.name);
  const liveUpdated = useProject((s) => s.config.meta.updatedAt);
  const p = useT().projects;
  const dates = useDateLocale();
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });

  const close = (focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const recent = index.projects
    .map((e) => (e.id === index.activeId ? { ...e, name: liveName, updatedAt: liveUpdated } : e))
    .sort(
      (a, b) =>
        Number(b.id === index.activeId) - Number(a.id === index.activeId) ||
        b.updatedAt.localeCompare(a.updatedAt),
    )
    .slice(0, RECENT);

  return (
    <div className="relative">
      <Button
        ref={button}
        variant="ghost"
        icon={<FolderOpen className="h-4 w-4" />}
        onClick={() => (open ? close() : setOpen(true))}
        title={p.menuTitle}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span className="hidden lg:inline">{p.menu}</span>
        <span className="sr-only lg:hidden">{p.menu}</span>
      </Button>
      {open && (
        <div
          ref={panel}
          id={panelId}
          className="absolute left-0 z-30 mt-1 flex w-80 max-w-[90vw] flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
        >
          <h2 className="px-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
            {p.list}
          </h2>
          <ul className="flex flex-col">
            {recent.map((e) => {
              const isOpen = e.id === index.activeId;
              const active = isOpen && !making;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => {
                      const r = isOpen ? null : projectLibrary().switchTo(e.id);
                      if (r) onResult(r);
                      close(!making);
                      if (making && r?.ok !== false) onOpened?.();
                    }}
                    className={`${ITEM} items-start! ${active ? 'font-medium' : ''}`}
                  >
                    <Check
                      className={`mt-0.5 h-4 w-4 shrink-0 text-accent-600 ${active ? '' : 'invisible'}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{e.name}</span>
                      <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
                        {active ? `${p.current} · ` : ''}
                        {p.changed(date.format(new Date(e.updatedAt)))}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col border-t border-slate-200 pt-2 dark:border-slate-800">
            <button
              type="button"
              className={ITEM}
              onClick={() => {
                close(false);
                onCreate();
              }}
            >
              <Plus className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
              {p.create}
            </button>
            <a href={toHash({ view: 'projects' })} className={ITEM} onClick={() => close(false)}>
              <LayoutGrid className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
              {p.all(index.projects.length)}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
