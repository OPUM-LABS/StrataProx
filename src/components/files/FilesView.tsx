// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { customerName } from '../../lib/rightsText.ts';
import { hasService } from '../../lib/service.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Box } from '../ui/Box.tsx';
import { FilesPanel } from './FilesPanel.tsx';

/** What is kept for the open project. */
export function FilesView() {
  const T = useT();
  const t = T.files;
  const name = useProject((s) => s.config.meta.name);
  const { activeId, projects } = useLibraryIndex();
  const access = useAccess();
  const mayEdit = useMayEdit();
  const customer = access.projects[activeId]?.customer;
  const theirs = access.customers.find((c) => c.id === customer);
  const list = useMemo(
    () => projects.filter((p) => access.projects[p.id]?.customer === customer),
    [projects, access.projects, customer],
  );
  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
      </header>
      {!hasService || !customer || !theirs ? (
        <p className="text-sm">{hasService ? t.notYet : t.onlyService}</p>
      ) : (
        <Box>
          <FilesPanel
            key={activeId}
            customer={customer}
            customerName={customerName(theirs, T)}
            project={activeId}
            projects={list}
            mayAdd={mayEdit}
          />
          <p className="text-[13px] text-slate-600 dark:text-slate-400">{t.more}</p>
          <a
            href={toHash({ view: 'customers', customer })}
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.toCustomer(customerName(theirs, T))}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </Box>
      )}
    </div>
  );
}
