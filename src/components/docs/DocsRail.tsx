// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { FileText, PackageCheck, Paperclip, SquareTerminal } from 'lucide-react';
import { hasService } from '../../lib/service.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { askedQuestions } from '../../engine/confirm.ts';
import { chapterOn } from '../../engine/report/build.ts';
import { PageRail } from '../ui/PageRail.tsx';
import { JumpRail } from '../ui/JumpRail.tsx';
import { isHandedOver } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';
import { useDocumentConfig, useReport } from './useReport.ts';

/**
 * The left column of the Documentation page: the page's own sections as on the other pages,
 * then the document's chapters. Those keep the document's language, like the headings they
 * lead to; a mark names it when it is not the app's.
 */
export function DocsRail({ current }: { current: 'docs' | 'output' | 'files' | 'snippets' }) {
  const { report } = useReport();
  const config = useDocumentConfig();
  const settings = config.report;
  const running = config.meta.running === true;
  const ui = useLocale();
  const t = useT();
  const d = t.output.docs;
  // A cluster that is being built is handed over at the end of its plan.
  const over = useProject(isHandedOver);
  const pages = (over || hasService) && (
    <PageRail
      label={t.app.topBar.documentation}
      current={current}
      sections={false}
      pages={[
        { route: { view: 'docs' }, title: d.title, icon: FileText },
        ...(over
          ? [
              {
                ...{ route: { view: 'output', tab: 'export' } as const, icon: PackageCheck },
                title: t.output.operation.export,
              },
            ]
          : []),
        // Only the self-hosted StrataProx keeps any.
        ...(hasService
          ? [
              { route: { view: 'files' } as const, title: t.files.title, icon: Paperclip },
              {
                route: { view: 'snippets' } as const,
                title: t.snippets.title,
                icon: SquareTerminal,
              },
            ]
          : []),
      ]}
    />
  );
  if (current !== 'docs') return pages;
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      {pages}
      <JumpRail
        label={d.sectionsNav}
        {...(running ? { heading: d.onPage } : {})}
        items={[
          { id: 'docs-level', title: d.levelNav },
          { id: 'docs-set-contents', title: d.contents },
          ...(askedQuestions(config, (id) => chapterOn(settings, id, running)).length > 0
            ? [{ id: 'docs-confirm', title: d.questions.nav }]
            : []),
          { id: 'docs-set-help', title: d.help.title },
          ...(chapterOn(settings, 'security', running)
            ? [{ id: 'docs-set-security', title: d.security }]
            : []),
          { id: 'docs-set-title', title: d.titlePage },
          { id: 'docs-approval', title: d.approval.title },
          { id: 'docs-export', title: d.exportTitle },
          { id: 'docs-preview', title: d.preview },
        ]}
      />
      <JumpRail
        label={d.chaptersNav}
        heading={d.inDocument}
        mark={report.locale === ui ? undefined : report.locale}
        lang={report.locale}
        items={report.chapters.map((c) => ({ id: `docs-${c.id}`, title: c.title }))}
      />
    </div>
  );
}
