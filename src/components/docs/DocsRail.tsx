import { useLocale, useT } from '../../i18n/index.ts';
import { chapterOn } from '../../engine/report/build.ts';
import { useProject } from '../../store/projectStore.ts';
import { JumpRail } from '../ui/JumpRail.tsx';
import { useReport } from './useReport.ts';

/**
 * The left column of the Documentation page: the page's own sections as on the other pages,
 * then the document's chapters. Those keep the document's language, like the headings they
 * lead to; a mark names it when it is not the app's.
 */
export function DocsRail() {
  const { report } = useReport();
  const settings = useProject((s) => s.config.report);
  const ui = useLocale();
  const d = useT().output.docs;
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <JumpRail
        label={d.sectionsNav}
        items={[
          { id: 'docs-level', title: d.levelNav },
          { id: 'docs-set-contents', title: d.contents },
          ...(chapterOn(settings, 'security')
            ? [{ id: 'docs-set-security', title: d.security }]
            : []),
          { id: 'docs-set-title', title: d.titlePage },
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
