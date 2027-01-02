// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Eye, Pencil, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { projectCode } from '../../lib/ownNumbers.ts';
import { customerName } from '../../lib/rightsText.ts';
import { MetaSchema } from '../../model/schema.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { inputClass } from '../ui/Field.tsx';

const parseName = zodParser(MetaSchema.shape.name);

/**
 * Whose project is open and what it is called, on every page: with several customers nobody may
 * wonder where they are. The name is changed on purpose only, and Escape takes it back.
 */
export function ProjectName() {
  const t = useT();
  const name = useProject((s) => s.config.meta.name);
  const updateMeta = useProject((s) => s.updateMeta);
  const mayEdit = useMayEdit();
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  const [draft, setDraft] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const own = access.projects[activeId];
  const customer =
    access.customers.length > 1 ? access.customers.find((c) => c.id === own?.customer) : undefined;
  const others = own?.open ?? [];
  const done = () => {
    if (draft === null) return;
    const r = parseName(draft);
    if (!r.ok) return setWrong(true);
    if (r.value !== name) updateMeta({ name: r.value });
    setDraft(null);
  };
  // Every other field keeps what was typed when the page is loaded again or closed: this one too.
  useEffect(() => {
    if (draft === null) return;
    const leave = () => {
      const r = parseName(draft);
      if (r.ok && r.value !== name) updateMeta({ name: r.value });
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [draft, name, updateMeta]);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {customer && (
        <span className="flex min-w-0 items-baseline gap-2 text-xs text-accent-700 dark:text-accent-400">
          <span className="truncate font-semibold" title={customerName(customer, t)}>
            {customerName(customer, t)}
          </span>
          {own?.number && (
            <span className="hidden shrink-0 font-mono sm:inline" title={t.projects.numbers.both}>
              {projectCode(customer.number, own.number)}
            </span>
          )}
        </span>
      )}
      <span className="flex min-w-0 items-center gap-2">
        {draft !== null ? (
          <input
            autoFocus
            value={draft}
            aria-label={t.app.topBar.projectName}
            aria-invalid={wrong || undefined}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setDraft(e.target.value);
              setWrong(false);
            }}
            onBlur={done}
            onKeyDown={(e) => {
              if (e.key === 'Enter') done();
              if (e.key === 'Escape') setDraft(null);
            }}
            className={`${inputClass} max-w-xs min-w-0`}
          />
        ) : mayEdit ? (
          <button
            type="button"
            title={t.projects.page.rename(name)}
            onClick={() => {
              setWrong(false);
              setDraft(name);
            }}
            className="group/name inline-flex min-w-0 cursor-text items-center gap-1.5 rounded-sm py-0.5 text-left focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            <span className="truncate text-sm font-semibold">{name}</span>
            <Pencil
              aria-hidden
              className="h-3.5 w-3.5 shrink-0 text-slate-500 opacity-60 group-hover/name:opacity-100"
            />
            <span className="sr-only">{t.projects.page.rename(name)}</span>
          </button>
        ) : (
          <>
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-500/15 px-1.5 py-0.5 text-xs">
              <Eye className="h-3 w-3" aria-hidden />
              {t.service.access.users.refusedShort}
            </span>
          </>
        )}
        {others.length > 0 && (
          <span
            title={t.projects.sync.here(others.join(', '))}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-accent-500/15 px-1.5 py-0.5 text-xs text-accent-800 dark:text-accent-300"
          >
            <Users className="h-3 w-3" aria-hidden />
            <span className="max-w-48 truncate" aria-hidden>
              {t.projects.sync.hereToo(others.join(', '))}
            </span>
            <span className="sr-only">{t.projects.sync.here(others.join(', '))}</span>
          </span>
        )}
      </span>
    </div>
  );
}
