// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { parseHash } from '../../lib/routes.ts';
import type { ProjectData } from '../../model/schema.ts';
import { isUntouched } from '../../lib/emptyProject.ts';
import { Building2, Check, FolderOpen, History, LayoutGrid, Plus } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { mayMake, useAccess } from '../../store/access.ts';
import { projectCode } from '../../lib/ownNumbers.ts';
import { customerName } from '../../lib/rightsText.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { ProjectVersionsDialog } from '../projects/ProjectVersionsDialog.tsx';
import { Button } from '../ui/Button.tsx';
import { useMenu } from '../ui/useMenu.ts';

/** How a cluster was before a change is nothing somebody works on; what was not sent is. */
const isWorkedOn = (p: ProjectData | null) => !p?.config.meta.kept || !!p.config.meta.kept.unsent;

/** Projects in the menu, the open one among them; the others are on the Projects page. */
const RECENT = 5;

const ITEM =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800';

/**
 * The project menu in the top bar: the latest projects to switch between, a new one, and the way
 * to the Projects page with everything else.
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
  /** Shows the open project, from where the other one or a new one was. */
  onOpened: () => void;
}) {
  const { open, close, panel, panelId, toggle } = useMenu();
  const index = useLibraryIndex();
  // The open project's name and date are live in the store.
  const liveName = useProject((s) => s.config.meta.name);
  const liveUpdated = useProject((s) => s.config.meta.updatedAt);
  const t = useT();
  const p = t.projects;
  const access = useAccess();
  const canEdit = useMayEdit();
  const [versions, setVersions] = useState<{ id: string; name: string } | null>(null);
  const customerOf = (id: string) => {
    const c = access.customers.find((x) => x.id === access.projects[id]?.customer);
    return access.customers.length > 1 && c
      ? [customerName(c, t), projectCode(c.number, access.projects[id]?.number)].join(' ').trim()
      : '';
  };
  const dates = useDateLocale();
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });

  const untouched = useProject((s) => isUntouched(pickProjectData(s)));
  // Nobody made that one: it is open because one has to be.
  const made = index.projects.filter((e) => !e.standsIn || (e.id === index.activeId && !untouched));
  const recent = made
    .map((e) => (e.id === index.activeId ? { ...e, name: liveName, updatedAt: liveUpdated } : e))
    .sort(
      (a, b) =>
        Number(b.id === index.activeId) - Number(a.id === index.activeId) ||
        b.updatedAt.localeCompare(a.updatedAt),
    )
    .reduce<typeof index.projects>((list, e) => {
      // How a cluster was before a change is nothing somebody works on. Read only as far as needed.
      const ours = open && list.length < RECENT && (e.id === index.activeId || isWorkedOn(projectLibrary().read(e.id))); // prettier-ignore
      return ours ? [...list, e] : list;
    }, []);

  return (
    <div className="relative">
      <Button
        {...toggle}
        variant="ghost"
        icon={<FolderOpen className="h-4 w-4" />}
        title={p.menuTitle}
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
                      // The page was about something of the other project, such as a server.
                      // The same where the page is of no project at all, such as Customers (round 30).
                      const aside = ['customers', 'projects', 'access', 'log'].includes(parseHash(window.location.hash).view); // prettier-ignore
                      if ((making || r || aside) && r?.ok !== false) onOpened();
                    }}
                    className={`${ITEM} items-start! ${active ? 'font-medium' : ''}`}
                  >
                    <Check
                      className={`mt-0.5 h-4 w-4 shrink-0 text-accent-600 ${active ? '' : 'invisible'}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      {customerOf(e.id) && (
                        <span className="block truncate text-xs font-semibold text-accent-700 dark:text-accent-400">
                          {customerOf(e.id)}
                        </span>
                      )}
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
            {mayMake(access) && (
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
            )}
            {hasService && !making && canEdit && (
              <button
                type="button"
                className={ITEM}
                onClick={() => {
                  close(false);
                  setVersions({ id: index.activeId, name: liveName });
                }}
              >
                <History className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
                {p.versions.menu}
              </button>
            )}
            <a href={toHash({ view: 'projects' })} className={ITEM} onClick={() => close(false)}>
              <LayoutGrid className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
              {p.all(made.length)}
            </a>
            {hasService && (isAdmin || access.customers.length > 1) && (
              <a href={toHash({ view: 'customers' })} className={ITEM} onClick={() => close(false)}>
                <Building2 className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
                {t.customers.title}
              </a>
            )}
          </div>
        </div>
      )}
      {versions && <ProjectVersionsDialog {...versions} onClose={() => setVersions(null)} />}
    </div>
  );
}
